import { db, stockTotalProducto, type Producto, type Produccion, type Receta } from '@/db';

// Las cantidades de receta se convierten a la unidad de inventario del producto.
// La masa, el volumen y los conteos se mantienen como dimensiones diferentes.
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
    const nombreDesde = normalizarUnidad(desde);
    const nombreHacia = normalizarUnidad(hacia);
    const uDesde = CONVERSIONES[nombreDesde];
    const uHacia = CONVERSIONES[nombreHacia];
    if (!uDesde) throw new Error(`Unidad no soportada: "${desde}"`);
    if (!uHacia) throw new Error(`Unidad no soportada: "${hacia}"`);
    if (uDesde.dimension !== uHacia.dimension) {
        throw new Error(`No se puede convertir ${desde} (${uDesde.dimension}) a ${hacia} (${uHacia.dimension})`);
    }
    return (cantidad * uDesde.factor) / uHacia.factor;
}

/** Costo y cantidad de ingrediente expresados en la unidad registrada en inventario. */
export function costoIngrediente(
    producto: Producto,
    cantidadReceta: number,
    unidadReceta: string,
    mermaPorcentaje = 0
): { costo: number; cantidadEnUnidadProducto: number } {
    const unidadProducto = producto.unidadMedida || 'unidad';
    const cantidadConvertida = convertirCantidad(cantidadReceta, unidadReceta, unidadProducto);
    const factorMerma = mermaPorcentaje > 0 ? 1 + mermaPorcentaje / 100 : 1;
    const cantidadNeta = cantidadConvertida * factorMerma;
    return { costo: cantidadNeta * (producto.precioCompra || 0), cantidadEnUnidadProducto: cantidadNeta };
}

export async function calcularCostoReceta(
    recetaId: number,
    lotes = 1
): Promise<{
    costoIngredientes: number;
    costoAdicionales: number;
    costoTotalLote: number;
    costoPorUnidad: number;
    detalle: { ingrediente: Producto; cantidad: number; unidad: string; costo: number }[];
}> {
    const receta = await db.recetas.get(recetaId);
    if (!receta) throw new Error('Receta no encontrada');
    const ingredientesReceta = await db.recetaIngredientes.where('recetaId').equals(recetaId).toArray();
    const productos = await db.productos.bulkGet(ingredientesReceta.map((i) => i.productoId));
    let costoIngredientes = 0;
    const detalle: { ingrediente: Producto; cantidad: number; unidad: string; costo: number }[] = [];

    for (let i = 0; i < ingredientesReceta.length; i++) {
        const ing = ingredientesReceta[i];
        const prod = productos[i];
        if (!prod) throw new Error(`No se encontró el ingrediente "${ing.productoNombre}"`);
        const { costo } = costoIngrediente(prod, ing.cantidad, ing.unidadMedida, ing.mermaPorcentaje);
        costoIngredientes += costo;
        detalle.push({ ingrediente: prod, cantidad: ing.cantidad, unidad: ing.unidadMedida, costo });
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

/**
 * Produce lotes reales: valida antes de escribir, descuenta materias primas,
 * suma existencias del producto final y registra movimientos en una transacción.
 */
export async function producirReceta(
    recetaId: number,
    lotes: number,
    usuarioNombre: string
): Promise<Produccion> {
    if (!Number.isFinite(lotes) || lotes <= 0) throw new Error('La cantidad de lotes debe ser mayor a cero');
    const receta = await db.recetas.get(recetaId);
    if (!receta) throw new Error('Receta no encontrada');
    const ingredientes = await db.recetaIngredientes.where('recetaId').equals(recetaId).toArray();
    if (ingredientes.length === 0) throw new Error('La receta no tiene ingredientes');

    const idsNecesarios = [...new Set([...ingredientes.map((i) => i.productoId), receta.productoFinalId])];
    const productosArr = await db.productos.bulkGet(idsNecesarios);
    const productosMap = new Map<number, Producto>();
    idsNecesarios.forEach((id, idx) => {
        const producto = productosArr[idx];
        if (producto) productosMap.set(id, producto);
    });

    const productoFinal = productosMap.get(receta.productoFinalId);
    if (!productoFinal?.id) throw new Error('Producto final de la receta no existe');
    if (productoFinal.puntoDeVentaId !== receta.puntoDeVentaId) {
        throw new Error('El producto final pertenece a otro punto de venta');
    }
    if (productoFinal.tieneVariantes && productoFinal.variantes?.length) {
        throw new Error('El producto final tiene variantes. Elige un producto sin variantes para registrar la producción.');
    }

    const descuentosPorProducto = new Map<number, number>();
    for (const ing of ingredientes) {
        if (ing.productoId === receta.productoFinalId) {
            throw new Error('El producto final no puede ser también un ingrediente de la misma receta');
        }
        const producto = productosMap.get(ing.productoId);
        if (!producto?.id) throw new Error(`El ingrediente "${ing.productoNombre}" no existe`);
        if (producto.puntoDeVentaId !== receta.puntoDeVentaId) {
            throw new Error(`El ingrediente "${producto.nombre}" pertenece a otro punto de venta`);
        }
        if (producto.tieneVariantes && producto.variantes?.length) {
            throw new Error(`El ingrediente "${producto.nombre}" tiene variantes; usa una materia prima sin variantes`);
        }
        const { cantidadEnUnidadProducto } = costoIngrediente(
            producto, ing.cantidad, ing.unidadMedida, ing.mermaPorcentaje
        );
        descuentosPorProducto.set(
            ing.productoId,
            (descuentosPorProducto.get(ing.productoId) || 0) + cantidadEnUnidadProducto * lotes
        );
    }

    for (const [prodId, cantidadTotal] of descuentosPorProducto) {
        const producto = productosMap.get(prodId)!;
        const stockDisponible = stockTotalProducto(producto);
        if (stockDisponible < cantidadTotal) {
            throw new Error(
                `Stock insuficiente de "${producto.nombre}". Necesitas ${cantidadTotal.toFixed(3)} ${producto.unidadMedida || 'unidad'} y tienes ${stockDisponible.toFixed(3)}.`
            );
        }
    }

    const { costoTotalLote, costoPorUnidad } = await calcularCostoReceta(recetaId, lotes);
    let produccionId: number | null = null;
    const descuentosRegistrados: Produccion['ingredientesDescontados'] = [];

    await db.transaction('rw', db.productos, db.producciones, db.movimientosInventario, async () => {
        for (const [prodId, cantidadTotal] of descuentosPorProducto) {
            const producto = productosMap.get(prodId)!;
            const stockAnterior = producto.stockActual || 0;
            const stockNuevo = stockAnterior - cantidadTotal;
            await db.productos.update(producto.id!, { stockActual: stockNuevo });
            await db.movimientosInventario.add({
                productoId: producto.id!,
                productoNombre: producto.nombre,
                tipo: 'salida',
                cantidad: cantidadTotal,
                motivo: `Producción: ${receta.nombre} (${lotes} lote${lotes > 1 ? 's' : ''})`,
                fecha: new Date(),
                realizadoPor: usuarioNombre,
                stockAnterior,
                stockNuevo,
                puntoDeVentaId: receta.puntoDeVentaId,
            });
            descuentosRegistrados.push({
                productoId: producto.id!,
                cantidad: cantidadTotal,
                unidad: producto.unidadMedida || 'unidad',
            });
        }

        const stockAntes = productoFinal.stockActual || 0;
        const cantidadProducida = receta.cantidadProducida * lotes;
        const stockDespues = stockAntes + cantidadProducida;
        await db.productos.update(productoFinal.id!, { stockActual: stockDespues });
        await db.movimientosInventario.add({
            productoId: productoFinal.id!,
            productoNombre: productoFinal.nombre,
            tipo: 'entrada',
            cantidad: cantidadProducida,
            motivo: `Producción de receta: ${receta.nombre}`,
            fecha: new Date(),
            realizadoPor: usuarioNombre,
            stockAnterior: stockAntes,
            stockNuevo: stockDespues,
            puntoDeVentaId: receta.puntoDeVentaId,
        });

        produccionId = await db.producciones.add({
            recetaId,
            recetaNombre: receta.nombre,
            puntoDeVentaId: receta.puntoDeVentaId,
            cantidadProducida,
            costoTotalLote,
            costoPorUnidad,
            fecha: new Date(),
            realizadoPor: usuarioNombre,
            ingredientesDescontados: descuentosRegistrados,
        });
    });

    if (!produccionId) throw new Error('Error inesperado al registrar la producción');
    const produccion = await db.producciones.get(produccionId);
    if (!produccion) throw new Error('Producción no encontrada tras crearla');
    return produccion;
}
