// ============================================================
// Auto-backup semanal a Filesystem (Documents)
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
        cierres, devoluciones, cotizaciones, pagosFiados,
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
    ]);

    return {
        _meta: {
            app: 'TodoenTalla',
            version: 1,
            fecha: new Date().toISOString(),
            auto: true,
        },
        categorias, productos, ventas, clientes, usuarios, tasasCambio,
        puntosDeVenta, proveedores, compras, gastos, movimientosInventario,
        cierres, devoluciones, cotizaciones, pagosFiados,
    };
}

async function escribirConFallback(nombre: string, data: string): Promise<string> {
    // Intentar Documents (visible al usuario en algunos dispositivos)
    try {
        await Filesystem.writeFile({
            path: `${CARPETA}/${nombre}`,
            data,
            directory: Directory.Documents,
            encoding: Encoding.UTF8,
            recursive: true,
        });
        return 'documents';
    } catch {
        // Fallback a Data (app-privada, siempre funciona)
        await Filesystem.writeFile({
            path: `${CARPETA}/${nombre}`,
            data,
            directory: Directory.Data,
            encoding: Encoding.UTF8,
            recursive: true,
        });
        return 'data';
    }
}

/**
 * Ejecuta un backup si han pasado 7+ días desde el último.
 * Silencioso: si falla, solo loguea por consola y no molesta al usuario.
 */
export async function runAutoBackup(): Promise<{ ok: boolean; reason?: string; path?: string }> {
    if (!Capacitor.isNativePlatform()) return { ok: false, reason: 'solo nativo' };

    try {
        const ultimo = localStorage.getItem(CLAVE_ULTIMO);
        const ahora = Date.now();
        if (ultimo && ahora - Number(ultimo) < INTERVALO_MS) {
            return { ok: false, reason: 'demasiado pronto' };
        }

        const datos = await recolectarDatos();
        const json = JSON.stringify(datos, null, 2);
        const fecha = new Date().toISOString().split('T')[0];
        const nombre = `auto_${fecha}.json`;

        const destino = await escribirConFallback(nombre, json);
        localStorage.setItem(CLAVE_ULTIMO, String(ahora));

        console.log(`[auto-backup] Guardado en ${destino}: ${CARPETA}/${nombre}`);
        return { ok: true, path: `${CARPETA}/${nombre} (${destino})` };
    } catch (e: any) {
        console.warn('[auto-backup] Error:', e);
        return { ok: false, reason: e?.message ?? 'desconocido' };
    }
}

/** Lista los backups existentes (para UI futura de "ver backups"). */
export async function listarBackups(): Promise<string[]> {
    try {
        const r = await Filesystem.readdir({ path: CARPETA, directory: Directory.Documents });
        return r.files.map((f) => f.name);
    } catch {
        try {
            const r = await Filesystem.readdir({ path: CARPETA, directory: Directory.Data });
            return r.files.map((f) => f.name);
        } catch {
            return [];
        }
    }
}