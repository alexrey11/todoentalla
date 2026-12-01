import { db, type Producto, type Produccion, type Receta } from '@/db';

// ===== CONVERSIÓN DE UNIDADES =====

const CONVERSIONES: Record<string, { base: 'masa' | 'volumen' | 'unidad'; factor: number }> = {
    g: { base: 'masa', factor: 1 },
    gramo: { base: 'masa', factor: 1 },
    kg: { base: 'masa', factor: 1000 },
    kilo: { base: 'masa', factor: 1000 },
    lb: { base: 'masa', factor: 453.592 },
    libra: { base: 'masa', factor: 453.592 },
    oz: { base: 'masa', factor: 28.3495 },
    onza: { base: 'masa', factor: 28.3495 },
    ml: { base: 'volumen', factor: 1 },
    l: { base: 'volumen', factor: 1000 },
    litro: { base: 'volumen', factor: 1000 },
    unidad: { base: 'unidad', factor: 1 },
    u: { base: 'unidad', factor: 1 },
    docena: { base: 'unidad', factor: 12 },
    metro: { base: 'unidad', factor: 1 },
    m: { base: 'unidad', factor: 1 },
};

/**
 * Convierte una cantidad de una unidad a otra.
 * Lanza error si las unidades no son compatibles (ej. kg → ml).
 */
export function convertirCantidad(cantidad: number, desde: string, hacia: string): number {
    const uDesde = CONVERSIONES[desde.toLowerCase().trim()];
    const uHacia = CONVERSIONES[hacia.toLowerCase().trim()];
    if (!uDesde) throw new Error(`Unidad no soportada: "${desde}"`);
    if (!uHacia) throw new Error(`Unidad no soportada: "${hacia}"`);
    if (uDesde.base !== uHacia.base) {
        throw new Error(
            `No se puede convertir ${desde} (${uDesde.base}) a ${hacia} (${uHacia.base})`
        );
    }
    const enBase = cantidad * uDesde.factor;
    return enBase / uHacia.factor;
}

/**
 * Calcula el costo de un ingrediente en una receta.
 * Convierte la cantidad de la receta a la unidad de compra del producto.
 * Aplica merma si se indica (%).
 */
export function costoIngrediente(
    producto: Producto,
    cantidadReceta: number,
    unidadReceta: string,
    mermaPorcentaje: number = 0
): { costo: number; cantidadEnUnidadProducto: number } {
    const unidadProducto = (producto.unidadMedida || 'unidad').toLowerCase();
    const cantidadConvertida = convertirCantidad(cantidadReceta, unidadReceta, unidadProducto);
    const factorMerma = mermaPorcentaje > 0 ? 1 + mermaPorcentaje / 100 : 1;
    const cantidadNeta = cantidadConvertida * factorMerma;
    const costo = cantidadNeta * (producto.precioCompra || 0);
    return { costo, cantidadEnUnidadProducto: cantidadNeta };
}

/**
 * Calcula el resumen completo de una receta guardada en DB.
 */
export async function calcularCostoReceta(
    recetaId: number,
    lotes: number = 1
): Promise<{
    costoIngredientes: number;
    costoAdicionales: number;
    costoTotalLote: number;
    costoPorUnidad: number;
    detalle: { ingrediente: Producto; cantidad: number; unidad: string; costo: number }[];
}> {
    const receta = await db.recetas.get(recetaId);
    if (!receta) throw new Error('Receta no encontrada');

    const ingredientesReceta = await db.recetaIngredientes
        .where('recetaId')
        .equals(recetaId)
        .toArray();

    const productos = await db.productos.bulkGet(ingredientesReceta.map((i) => i.productoId));

    let costoIngredientes = 0;
    const detalle = [];

    for (let i = 0; i < ingredientesReceta.length; i++) {
        const ing = ingredientesReceta[i];
        const prod = productos[i];
        if (!prod) continue;
        const { costo } = costoIngrediente(prod, ing.cantidad, ing.unidadMedida, ing.mermaPorcentaje);
        costoIngredientes += costo;
        detalle.push({
            ingrediente: prod,
            cantidad: ing.cantidad,
            unidad: ing.unidadMedida,
            costo,
        });
    }

    const costoAdicionales = (receta.costosAdicionales || []).reduce((s, c) => s + c.monto, 0);
    const costoTotalLote = (costoIngredientes + costoAdicionales) * lotes;
    const cantidadTotal = receta.cantidadProducida * lotes;
    const costoPorUnidad = cantidadTotal > 0 ? costoTotalLote / cantidadTotal : 0;

    return {
        costoIngredientes: costoIngredientes * lotes,
        costoAdicionales: costoAdicionales * lotes,
        costoTotalLote,
        costoPorUnidad,
        detalle,
    };
}

/**
 * Ejecuta la producción de una receta:
 * - Valida stock ANTES de tocar la DB (todo o nada)
 * - Agrupa descuentos por producto (si un ingrediente aparece 2 veces, suma)
 * - Descuenta ingredientes, suma producto final, registra movimientos
 * - Devuelve la Produccion creada
 */
export async function producirReceta(
    recetaId: number,
    lotes: number,
    usuarioNombre: string
): Promise<Produccion> {
    const receta = await db.recetas.get(recetaId);
    if (!receta) throw new Error('Receta no encontrada');

    const ingredientes = await db.recetaIngredientes.where('recetaId').equals(recetaId).toArray();
    if (ingredientes.length === 0) {
        throw new Error('La receta no tiene ingredientes');
    }

    // Cargar todos los productos necesarios + producto final
    const idsNecesarios = [...new Set([
        ...ingredientes.map((i) => i.productoId),
        receta.productoFinalId,
    ])];
    const productosArr = await db.productos.bulkGet(idsNecesarios);
    const productosMap = new Map<number, Producto>();
    idsNecesarios.forEach((id, idx) => {
        const p = productosArr[idx];
        if (p) productosMap.set(id, p);
    });

    // ===== 1) AGRUPAR DESCUENTOS POR PRODUCTO =====
    // Si un ingrediente está repetido en la receta (ej. harina para masa + harina para empanar),
    // se suma en un único descuento para no sobreescribir el stock.
    const descuentosPorProducto = new Map<number, number>();
    for (const ing of ingredientes) {
        const prod = productosMap.get(ing.productoId);
        if (!prod) {
            throw new Error(`Producto del ingrediente "${ing.productoNombre}" no existe (¿eliminado?)`);
        }
        const { cantidadEnUnidadProducto } = costoIngrediente(
            prod, ing.cantidad, ing.unidadMedida, ing.mermaPorcentaje
        );
        const cantidadTotal = cantidadEnUnidadProducto * lotes;
        const actual = descuentosPorProducto.get(ing.productoId) || 0;
        descuentosPorProducto.set(ing.productoId, actual + cantidadTotal);
    }

    // ===== 2) VALIDAR STOCK ANTES DE TOCAR LA DB =====
    for (const [prodId, cantidadTotal] of descuentosPorProducto) {
        const prod = productosMap.get(prodId)!;
        if ((prod.stockActual || 0) < cantidadTotal) {
            throw new Error(
                `Stock insuficiente de "${prod.nombre}". ` +
                `Necesitas ${cantidadTotal.toFixed(2)} ${prod.unidadMedida || 'unidad'}, ` +
                `tienes ${(prod.stockActual || 0).toFixed(2)}.`
            );
        }
    }

    // ===== 3) CALCULAR COSTO =====
    const { costoTotalLote, costoPorUnidad } = await calcularCostoReceta(recetaId, lotes);

    // ===== 4) EJECUTAR TRANSACCIÓN =====
    let produccionId: number | null = null;
    const descuentosRegistrados: Produccion['ingredientesDescontados'] = [];

    await db.transaction(
        'rw',
        db.productos,
        db.producciones,
        db.movimientosInventario,
        async () => {
            // 4.a Descontar ingredientes (agrupados)
            for (const [prodId, cantidadTotal] of descuentosPorProducto) {
                const prod = productosMap.get(prodId)!;
                if (!prod.id) continue;
                const stockAnterior = prod.stockActual || 0;
                const stockNuevo = stockAnterior - cantidadTotal;

                await db.productos.update(prod.id, { stockActual: stockNuevo });
                await db.movimientosInventario.add({
                    productoId: prod.id,
                    productoNombre: prod.nombre,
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
                    productoId: prod.id,
                    cantidad: cantidadTotal,
                    unidad: prod.unidadMedida || 'unidad',
                });
            }

            // 4.b Sumar al producto final
            const prodFinal = productosMap.get(receta.productoFinalId);
            if (prodFinal && prodFinal.id) {
                const cantidadProducida = receta.cantidadProducida * lotes;
                const stockAntes = prodFinal.stockActual || 0;
                const stockDespues = stockAntes + cantidadProducida;

                await db.productos.update(prodFinal.id, { stockActual: stockDespues });
                await db.movimientosInventario.add({
                    productoId: prodFinal.id,
                    productoNombre: prodFinal.nombre,
                    tipo: 'entrada',
                    cantidad: cantidadProducida,
                    motivo: `Producción de receta: ${receta.nombre}`,
                    fecha: new Date(),
                    realizadoPor: usuarioNombre,
                    stockAnterior: stockAntes,
                    stockNuevo: stockDespues,
                    puntoDeVentaId: receta.puntoDeVentaId,
                });
            } else {
                throw new Error('Producto final de la receta no existe');
            }

            // 4.c Registrar producción
            produccionId = await db.producciones.add({
                recetaId,
                recetaNombre: receta.nombre,
                puntoDeVentaId: receta.puntoDeVentaId,
                cantidadProducida: receta.cantidadProducida * lotes,
                costoTotalLote,
                costoPorUnidad,
                fecha: new Date(),
                realizadoPor: usuarioNombre,
                ingredientesDescontados: descuentosRegistrados,
            });
        }
    );

    if (!produccionId) throw new Error('Error inesperado al registrar la producción');

    const produccion = await db.producciones.get(produccionId);
    if (!produccion) throw new Error('Producción no encontrada tras crearla');
    return produccion;
}