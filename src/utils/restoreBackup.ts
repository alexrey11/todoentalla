// ============================================================
// Restauración automática del backup más reciente
// ============================================================
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';

const CARPETA = 'backups';

interface BackupRef {
    name: string;
    dir: Directory;
}

async function listarBackupsOrdenados(): Promise<BackupRef[]> {
    if (!Capacitor.isNativePlatform()) return [];
    const results: BackupRef[] = [];

    // Buscar en Documents
    try {
        const r = await Filesystem.readdir({ path: CARPETA, directory: Directory.Documents });
        r.files.forEach((f) => {
            if (f.name.endsWith('.json')) results.push({ name: f.name, dir: Directory.Documents });
        });
    } catch { /* noop */ }

    // Buscar en Data (evitar duplicados)
    try {
        const r = await Filesystem.readdir({ path: CARPETA, directory: Directory.Data });
        r.files.forEach((f) => {
            if (f.name.endsWith('.json') && !results.find((x) => x.name === f.name)) {
                results.push({ name: f.name, dir: Directory.Data });
            }
        });
    } catch { /* noop */ }

    // Nombres tipo auto_2026-12-09.json → orden descendente = más reciente primero
    return results.sort((a, b) => b.name.localeCompare(a.name));
}

/**
 * Restaura el backup más reciente disponible.
 * Intenta hasta 3 backups por si el primero está corrupto.
 */
export async function restaurarUltimoBackup(): Promise<{
    ok: boolean;
    archivo?: string;
    error?: string;
}> {
    try {
        const backups = await listarBackupsOrdenados();
        if (backups.length === 0) {
            return { ok: false, error: 'No hay backups disponibles' };
        }

        const errores: string[] = [];
        const intentos = Math.min(backups.length, 3);

        for (let i = 0; i < intentos; i++) {
            const backup = backups[i];
            try {
                const result = await Filesystem.readFile({
                    path: `${CARPETA}/${backup.name}`,
                    directory: backup.dir,
                    encoding: Encoding.UTF8,
                });
                const datos = JSON.parse(result.data as string);

                // Validación mínima
                const tieneDatos =
                    Array.isArray(datos.productos) ||
                    Array.isArray(datos.categorias) ||
                    Array.isArray(datos.ventas) ||
                    Array.isArray(datos.clientes);

                if (!tieneDatos) {
                    errores.push(`${backup.name}: sin datos válidos`);
                    continue;
                }

                // Usar tu función existente
                const { mergeBackup } = await import('@/utils/mergeBackup');
                const informe = await mergeBackup(datos);
                if (informe.errores.length > 0) {
                    errores.push(`${backup.name}: ${informe.errores.join('; ')}`);
                    continue;
                }

                return { ok: true, archivo: backup.name };
            } catch (e: any) {
                errores.push(`${backup.name}: ${e?.message ?? 'error'}`);
                // Intentar siguiente backup
            }
        }

        return { ok: false, error: errores.join(' | ') };
    } catch (e: any) {
        return { ok: false, error: e?.message ?? 'Error desconocido' };
    }
}