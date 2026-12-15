import { db, type UnidadMedida } from '@/db';

export async function crearUnidad(data: Omit<UnidadMedida, 'id' | 'creadoEn'>): Promise<number> {
    const id = await db.unidadesMedida.add({ ...data, creadoEn: new Date() } as UnidadMedida);
    window.dispatchEvent(new Event('unidades-cambiadas'));
    return id;
}

export async function actualizarUnidad(id: number, data: Partial<UnidadMedida>): Promise<void> {
    await db.unidadesMedida.update(id, data);
    window.dispatchEvent(new Event('unidades-cambiadas'));
}

export async function eliminarUnidad(id: number): Promise<{ ok: boolean; error?: string }> {
    const unidad = await db.unidadesMedida.get(id);
    if (!unidad) return { ok: false, error: 'Unidad no encontrada' };
    if (unidad.esSistema) return { ok: false, error: 'Las unidades del sistema no se pueden eliminar, solo desactivar' };

    // Verificar si hay productos usándola
    const enUso = await db.productos
        .filter(p => p.unidadMedida?.toLowerCase() === unidad.abreviatura.toLowerCase()
            || p.unidadMedida?.toLowerCase() === unidad.nombre.toLowerCase())
        .count();

    if (enUso > 0) {
        return { ok: false, error: `No se puede eliminar: ${enUso} producto(s) la están usando` };
    }

    await db.unidadesMedida.delete(id);
    window.dispatchEvent(new Event('unidades-cambiadas'));
    return { ok: true };
}

export async function toggleActivaUnidad(id: number, activa: boolean): Promise<void> {
    await db.unidadesMedida.update(id, { activa });
    window.dispatchEvent(new Event('unidades-cambiadas'));
}

export async function contarProductosPorUnidad(abreviatura: string): Promise<number> {
    return db.productos
        .filter(p => p.unidadMedida?.toLowerCase() === abreviatura.toLowerCase())
        .count();
}