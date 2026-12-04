import { db, stockTotalProducto, type Producto, type Produccion, type Receta } from '@/db';

// Las cantidades de receta se convierten a la unidad de inventario del producto.
type Dimension = 'masa' | 'volumen' | 'unidad' | 'longitud';
interface UnidadConvertida { dimension: Dimension; factor: number }
const CONVERSIONES: Record<string, UnidadConvertida> = {};
const registrarUnidades = (unidad: UnidadConvertida, alias: string[]) => {
    alias.forEach((nombre) => { CONVERSIONES[nombre] = unidad; });
};
registrarUnidades({ dimension: 'masa', factor: 1 }, ['g', 'gr', 'gramo', 'gramos']);
registrarUnidades({ dimension: 'masa', factor: 1000 }, ['kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos']);
registrarUnidades({ dimension: 'masa', factor: 453.59237 }, ['lb', 'lbs', 'libra', 'libras']);
registrarUnidades({ dimension: 'masa', factor: 28.349523125 }, ['oz', 'onza', 'onzas']);
registrarUnidades({ dimension: 'volumen', factor: 1 }, ['ml', 'mililitro', 'mililitros']);
registrarUnidades({ dimension: 'volumen', factor: 1000 }, ['l', 'lt', 'litro', 'litros']);
registrarUnidades({ dimension: 'unidad', factor: 1 }, ['u', 'ud', 'unidad', 'unidades', 'pieza', 'piezas']);
registrarUnidades({ dimension: 'unidad', factor: 12 }, ['docena', 'docenas']);
registrarUnidades({ dimension: 'longitud', factor: 1 }, ['m', 'metro', 'metros']);
registrarUnidades({ dimension: 'longitud', factor: 0.01 }, ['cm', 'centimetro', 'centimetros']);

function normalizarUnidad(unidad: string): string {
    return unidad.toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Convierte una cantidad entre unidades compatibles (por ejemplo, gramos a kg). */
export function convertirCantidad(cantidad: number, desde: string, hacia: string): number {
    const uDesde = CONVERSIONES[normalizarUnidad(desde)];
    const uHacia = CONVERSIONES[normalizarUnidad(hacia)];
    if (!uDesde) throw new Error(`Unidad no soportada: "${desde}"`);
    if (!uHacia) throw new Error(`Unidad no soportada: "${hacia}"`);
    if (uDesde.dimension !== uHacia.dimension) {
        throw new Error(`No se puede convertir ${desde} (${uDesde.dimension}) a ${hacia} (${uHacia.dimension})`);
    }
    return (cantidad * uDesde.factor) / uHacia.factor;
}

/** Devuelve costo y cantidad expresados en la unidad de inventario del producto. */
export function costoIngrediente(producto: Producto, cantidadReceta: number, unidadReceta: string, mermaPorcentaje = 0): { costo: number; cantidadEnUnidadProducto: number } {
    const cantidadConvertida = convertirCantidad(cantidadReceta, unidadReceta, producto.unidadMedida || 'unidad');
    const cantidadNeta = cantidadConvertida * (mermaPorcentaje > 0 ? 1 + mermaPorcentaje / 100 : 1);
    return { costo: cantidadNeta * (producto.precioCompra || 0), cantidadEnUnidadProducto: cantidadNeta };
}

export async function calcularCostoReceta(recetaId: number, lotes = 1): Promise<{
    costoIngredientes: number; costoAdicionales: number; costoTotalLote: number; costoPorUnidad: number;
    detalle: { ingrediente: Producto; cantidad: number; unidad: string; costo: number }[];
}> {
    const receta = await db.recetas.get(recetaId);
    if (!receta) throw new Error('Receta no encontrada');
    const filas = await db.recetaIngredientes.where('recetaId').equals(recetaId).toArray();
    const productos = await db.productos.bulkGet(filas.map((i) => i.productoId));
    let costoIngredientes = 0;
    const detalle: { ingrediente: Producto; cantidad: number; unidad: string; costo: number }[] = [];
    for (let i = 0; i < filas.length; i++) {
        const ingrediente = filas[i];
        const producto = productos[i];
        if (!producto) throw new Error(`No se encontró el ingrediente "${ingrediente.productoNombre}"`);
        const { costo } = costoIngrediente(producto, ingrediente.cantidad, ingrediente.unidadMedida, ingrediente.mermaPorcentaje);
        costoIngredientes += costo;
        detalle.push({ ingrediente: producto, cantidad: ingrediente.cantidad, unidad: ingrediente.unidadMedida, costo });
    }
    const costoAdicionales = (receta.costosAdicionales || []).reduce((s, c) => s + c.monto, 0);
    const costoTotalLote = (costoIngredientes + costoAdicionales) * lotes;
    const cantidadTotal = receta.cantidadProducida * lotes;
    return {
        costoIngredientes: costoIngredientes * lotes,
        costoAdicionales: costoAdicionales * lotes,
        costoTotalLote,
        costoPorUnidad: cantidadTotal > 0 ? costoTotalLote / cantidadTotal : 0,
        detalle,
    };
}

/** Produce lotes de forma atómica: descuenta materias primas, añade el producto final y registra movimientos. */
export async function producirReceta(recetaId: number, lotes: number, usuarioNombre: string): Promise<Produccion> {
    if (!Number.isFinite(lotes) || lotes <= 0) throw new Error('La cantidad de lotes debe ser mayor a cero');
    const receta = await db.recetas.get(recetaId);
    if (!receta) throw new Error('Receta no encontrada');
    const ingredientes = await db.recetaIngredientes.where('recetaId').equals(recetaId).toArray();
    if (ingredientes.length === 0) throw new Error('La receta no tiene ingredientes');

    const ids = [...new Set([...ingredientes.map((i) => i.productoId), receta.productoFinalId])];
    const encontrados = await db.productos.bulkGet(ids);
    const productos = new Map<number, Producto>();
    ids.forEach((id, idx) => { if (encontrados[idx]) productos.set(id, encontrados[idx]!); });
    const productoFinal = productos.get(receta.productoFinalId);
    if (!productoFinal?.id) throw new Error('Producto final de la receta no existe');
    if (productoFinal.puntoDeVentaId !== receta.puntoDeVentaId) throw new Error('El producto final pertenece a otro punto de venta');
    if (productoFinal.tieneVariantes && productoFinal.variantes?.length) throw new Error('El producto final tiene variantes; elige un producto sin variantes para producir.');

    const consumos = new Map<number, number>();
    for (const ingrediente of ingredientes) {
        if (ingrediente.productoId === receta.productoFinalId) throw new Error('El producto final no puede ser también ingrediente de su propia receta');
        const producto = productos.get(ingrediente.productoId);
        if (!producto?.id) throw new Error(`El ingrediente "${ingrediente.productoNombre}" no existe`);
        if (producto.puntoDeVentaId !== receta.puntoDeVentaId) throw new Error(`El ingrediente "${producto.nombre}" pertenece a otro punto de venta`);
        if (producto.tieneVariantes && producto.variantes?.length) throw new Error(`El ingrediente "${producto.nombre}" tiene variantes; usa una materia prima sin variantes.`);
        const { cantidadEnUnidadProducto } = costoIngrediente(producto, ingrediente.cantidad, ingrediente.unidadMedida, ingrediente.mermaPorcentaje);
        consumos.set(ingrediente.productoId, (consumos.get(ingrediente.productoId) || 0) + cantidadEnUnidadProducto * lotes);
    }

    const { costoTotalLote, costoPorUnidad } = await calcularCostoReceta(recetaId, lotes);
    let produccionId: number | null = null;
    const descontados: Produccion['ingredientesDescontados'] = [];

    await db.transaction('rw', db.productos, db.producciones, db.movimientosInventario, async () => {
        // Releer y validar dentro de la transacción para evitar que una producción concurrente
        // use datos de stock obsoletos y deje existencias negativas.
        for (const [productoId, cantidad] of consumos) {
            const actual = await db.productos.get(productoId);
            if (!actual?.id) throw new Error('No se encontró una materia prima');
            if (actual.puntoDeVentaId !== receta.puntoDeVentaId) throw new Error(`El ingrediente "${actual.nombre}" pertenece a otro punto de venta`);
            if (actual.tieneVariantes && actual.variantes?.length) throw new Error(`El ingrediente "${actual.nombre}" tiene variantes y no se puede descontar como stock simple.`);
            const stockActual = stockTotalProducto(actual);
            if (stockActual < cantidad) throw new Error(`Stock insuficiente de "${actual.nombre}". Se necesitan ${cantidad.toFixed(3)} ${actual.unidadMedida || 'unidad'} y hay ${stockActual.toFixed(3)}.`);
        }
        const finalActual = await db.productos.get(receta.productoFinalId);
        if (!finalActual?.id) throw new Error('Producto final de la receta no existe');
        if (finalActual.puntoDeVentaId !== receta.puntoDeVentaId) throw new Error('El producto final pertenece a otro punto de venta');
        if (finalActual.tieneVariantes && finalActual.variantes?.length) throw new Error('No se puede producir directamente en un producto con variantes.');

        for (const [productoId, cantidad] of consumos) {
            const actual = (await db.productos.get(productoId))!;
            const anterior = actual.stockActual || 0;
            const nuevo = anterior - cantidad;
            await db.productos.update(actual.id!, { stockActual: nuevo });
            await db.movimientosInventario.add({
                productoId: actual.id!, productoNombre: actual.nombre, tipo: 'salida', cantidad,
                motivo: `Producción: ${receta.nombre} (${lotes} lote${lotes > 1 ? 's' : ''})`,
                fecha: new Date(), realizadoPor: usuarioNombre, stockAnterior: anterior, stockNuevo: nuevo,
                puntoDeVentaId: receta.puntoDeVentaId,
            });
            descontados.push({ productoId: actual.id!, cantidad, unidad: actual.unidadMedida || 'unidad' });
        }

        const stockAnteriorFinal = finalActual.stockActual || 0;
        const cantidadProducida = receta.cantidadProducida * lotes;
        const stockFinal = stockAnteriorFinal + cantidadProducida;
        await db.productos.update(finalActual.id!, {
            stockActual: stockFinal,
            precioCompra: costoPorUnidad,
        });
        await db.movimientosInventario.add({
            productoId: finalActual.id!, productoNombre: finalActual.nombre, tipo: 'entrada', cantidad: cantidadProducida,
            motivo: `Producción de receta: ${receta.nombre}`, fecha: new Date(), realizadoPor: usuarioNombre,
            stockAnterior: stockAnteriorFinal, stockNuevo: stockFinal, puntoDeVentaId: receta.puntoDeVentaId,
        });
        produccionId = await db.producciones.add({
            recetaId, recetaNombre: receta.nombre, puntoDeVentaId: receta.puntoDeVentaId,
            cantidadProducida, costoTotalLote, costoPorUnidad, fecha: new Date(), realizadoPor: usuarioNombre,
            ingredientesDescontados: descontados,
        });
    });

    if (!produccionId) throw new Error('Error inesperado al registrar la producción');
    const produccion = await db.producciones.get(produccionId);
    if (!produccion) throw new Error('Producción no encontrada tras crearla');
    return produccion;
}
