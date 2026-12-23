// ============================================================
// Auto-backup semanal a almacenamiento privado de la aplicación
// ============================================================
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { db } from '@/db';

const CLAVE_ULTIMO = 'cc.last-auto-backup';
const INTERVALO_MS = 7 * 24 * 60 * 60 * 1000; // 7 días
const CARPETA = 'backups';

async function recolectarDatos() {
    const [
        categorias, productos, ventas, clientes, usuarios, tasasCambio,
        puntosDeVenta, proveedores, compras, gastos, movimientosInventario,
        cierres, devoluciones, cotizaciones, pagosFiados, movimientosCaja, logsSeguridad,
    ] = await Promise.all([
        db.categorias.toArray(),
        db.productos.toArray(),
        db.ventas.toArray(),
        db.clientes.toArray(),
        db.usuarios.toArray(),
        db.tasasCambio.toArray(),
        db.puntosDeVenta.toArray(),
        db.proveedores.toArray(),
        db.compras.toArray(),
        db.gastos.toArray(),
        db.movimientosInventario.toArray(),
        db.cierres.toArray(),
        db.devoluciones.toArray(),
        db.cotizaciones.toArray(),
        db.pagosFiados.toArray(),
        db.movimientosCaja.toArray(),
        db.logsSeguridad.toArray(),
    ]);

    return {
        _meta: {
            app: 'TodoenTalla',
            version: 2,
            fecha: new Date().toISOString(),
            auto: true,
        },
        categorias, productos, ventas, clientes, usuarios, tasasCambio,
        puntosDeVenta, proveedores, compras, gastos, movimientosInventario,
        cierres, devoluciones, cotizaciones, pagosFiados, movimientosCaja, logsSeguridad,
    };
}

async function escribirBackupPrivado(nombre: string, data: string): Promise<string> {
    // El backup incluye usuarios, PIN y datos de clientes: no debe quedar
    // en Documents, donde otras aplicaciones pueden acceder al archivo.
    await Filesystem.writeFile({
        path: `${CARPETA}/${nombre}`,
        data,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
    });
    return 'data';
}

/**
 * Ejecuta un backup si han pasado 7+ días desde el último.
 * Silencioso: si falla, solo loguea por consola y no molesta al usuario.
 */
export async function runAutoBackup(): Promise<{ ok: boolean; reason?: string; path?: string }> {
    if (!Capacitor.isNativePlatform()) return { ok: false, reason: 'solo nativo' };

    try {
        let ultimo: string | null = null;
        try { ultimo = localStorage.getItem(CLAVE_ULTIMO); } catch { /* continuar sin preferencia local */ }
        const ahora = Date.now();
        if (ultimo && Number.isFinite(Number(ultimo)) && ahora - Number(ultimo) < INTERVALO_MS) {
            return { ok: false, reason: 'demasiado pronto' };
        }

        const datos = await recolectarDatos();
        const json = JSON.stringify(datos, null, 2);
        const fecha = new Date().toISOString().split('T')[0];
        const nombre = `auto_${fecha}.json`;

        const destino = await escribirBackupPrivado(nombre, json);
        try { localStorage.setItem(CLAVE_ULTIMO, String(ahora)); } catch { /* el backup ya quedó guardado */ }

        console.log(`[auto-backup] Guardado en ${destino}: ${CARPETA}/${nombre}`);
        return { ok: true, path: `${CARPETA}/${nombre} (${destino})` };
    } catch (e: any) {
        console.warn('[auto-backup] Error:', e);
        return { ok: false, reason: e?.message ?? 'desconocido' };
    }
}

/** Lista los backups existentes (para UI futura de "ver backups"). */
export async function listarBackups(): Promise<string[]> {
    const nombres = new Set<string>();
    for (const directory of [Directory.Documents, Directory.Data]) {
        try {
            const resultado = await Filesystem.readdir({ path: CARPETA, directory });
            resultado.files.forEach((archivo) => {
                if (archivo.name.endsWith('.json')) nombres.add(archivo.name);
            });
        } catch {
            // La carpeta puede no existir en uno de los directorios.
        }
    }
    return Array.from(nombres).sort((a, b) => b.localeCompare(a));
}
