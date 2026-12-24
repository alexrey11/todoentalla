// ============================================================
// Restauración automática del backup más reciente
// ============================================================
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';


const CARPETA = 'backups';

interface BackupRef {
    name: string;
    dir: Directory;
}

async function listarBackupsOrdenados(): Promise<BackupRef[]> {
    const results: BackupRef[] = [];

    // Priorizar el almacenamiento privado de la aplicación.
    for (const dir of [Directory.Data, Directory.Documents]) {
        try {
            const r = await Filesystem.readdir({ path: CARPETA, directory: dir });
            r.files.forEach((f) => {
                if (f.name.endsWith('.json') && !results.some((x) => x.name === f.name)) {
                    results.push({ name: f.name, dir });
                }
            });
        } catch {
            // La carpeta puede no existir en uno de los directorios.
        }
    }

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
            } catch (e: unknown) {
                errores.push(`${backup.name}: ${(e instanceof Error ? e.message : String(e)) ?? 'error'}`);
                // Intentar siguiente backup
            }
        }

        return { ok: false, error: errores.join(' | ') };
    } catch (e: unknown) {
        return { ok: false, error: (e instanceof Error ? e.message : String(e)) ?? 'Error desconocido' };
    }
}