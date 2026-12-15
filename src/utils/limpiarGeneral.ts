// src/utils/limpiarGeneral.ts
import { db } from '@/db';

/**
 * Limpia la categoría "General" si ya no hace falta:
 * - Solo se elimina si está VACÍA (0 productos)
 * - Solo si existe al menos OTRA categoría en ese PDV (no dejar PDV sin categorías)
 *
 * Devuelve `true` si la borró, `false` en caso contrario.
 */
export async function limpiarGeneralSiVacia(pdvId: number): Promise<boolean> {
    try {
        const general = await db.categorias
            .where('puntoDeVentaId')
            .equals(pdvId)
            .filter((c) => c.nombre.toLowerCase() === 'general')
            .first();

        if (!general) return false; // no existe General en este PDV

        // ¿Tiene productos?
        const productosEnGeneral = await db.productos
            .where('categoriaId')
            .equals(general.id!)
            .count();

        if (productosEnGeneral > 0) {
            return false; // tiene productos → se queda
        }

        // ¿Hay otras categorías en este PDV?
        const totalCategorias = await db.categorias
            .where('puntoDeVentaId')
            .equals(pdvId)
            .count();

        if (totalCategorias <= 1) {
            return false; // es la única categoría → se queda (no dejar PDV huérfano)
        }

        // Cumple las condiciones → borrar
        await db.categorias.delete(general.id!);
        console.log(`[limpiarGeneral] 🗑️ Categoría "General" eliminada del PDV ${pdvId} (vacía)`);
        return true;
    } catch (e) {
        console.error('[limpiarGeneral] Error:', e);
        return false;
    }
}