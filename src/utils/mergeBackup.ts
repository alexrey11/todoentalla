// Restauración segura de backups.
// La fusión entre bases de datos con IDs distintos requiere remapeo de todas
// las relaciones; hasta implementarlo, solo se restaura sobre una base vacía.
import { db } from '../db';

export interface MergeReport {
    nuevos: Record<string, number>;
    omitidos: Record<string, number>;
    totalNuevos: number;
    totalOmitidos: number;
    stockAjustado: number;
    stockSinMatch: string[];
    pdvRemapeados: number;
    errores: string[];
}

const CAMPOS_FECHA = new Set([
    'creadoEn', 'fechaCreacion', 'fechaVencimiento', 'fecha',
    'fechaActualizacion', 'fechaPagoFiado', 'validaHasta',
    'fechaActivacion', 'abiertoEn', 'cerradoEn', 'fechaModificacion',
]);

/** JSON convierte Date a texto ISO; rehidratamos los campos de fecha antes de Dexie. */
function rehidratarFechas(valor: unknown): unknown {
    if (Array.isArray(valor)) return valor.map(rehidratarFechas);
    if (!valor || typeof valor !== 'object') return valor;

    const resultado: Record<string, unknown> = {};
    for (const [clave, contenido] of Object.entries(valor)) {
        if (CAMPOS_FECHA.has(clave) && typeof contenido === 'string') {
            const fecha = new Date(contenido);
            resultado[clave] = Number.isFinite(fecha.getTime()) ? fecha : contenido;
        } else {
            resultado[clave] = rehidratarFechas(contenido);
        }
    }
    return resultado;
}

export async function mergeBackup(datos: Record<string, unknown>): Promise<MergeReport> {
    const report: MergeReport = {
        nuevos: {},
        omitidos: {},
        totalNuevos: 0,
        totalOmitidos: 0,
        stockAjustado: 0,
        stockSinMatch: [],
        pdvRemapeados: 0,
        errores: [],
    };

    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
        report.errores.push('El archivo de backup no tiene un formato válido.');
        return report;
    }

    const tablas = db.tables;
    try {
        await db.transaction('rw', tablas, async () => {
            const cantidades = await Promise.all(tablas.map((tabla) => tabla.count()));
            const tablasConDatos = tablas
                .filter((_, indice) => cantidades[indice] > 0)
                .map((tabla) => tabla.name);

            if (tablasConDatos.length > 0) {
                throw new Error(
                    'Restauración detenida para proteger los datos existentes. ' +
                    'La fusión de backups de distintos dispositivos no es segura todavía. ' +
                    'Primero exporta los datos actuales y restaura en una base vacía.'
                );
            }

            for (const tabla of tablas) {
                const registros = datos[tabla.name];
                if (!Array.isArray(registros) || registros.length === 0) continue;

                // Se conservan los IDs originales para mantener las relaciones
                // entre ventas, clientes, productos, compras y devoluciones.
                const registrosRehidratados = registros.map(rehidratarFechas);
                await tabla.bulkAdd(registrosRehidratados);
                report.nuevos[tabla.name] = registros.length;
                report.totalNuevos += registros.length;
            }
        });

        // Esta restauración no fusiona ni recalcula stock: conserva los registros del backup.
        return report;
    } catch (error: unknown) {
        report.nuevos = {};
        report.totalNuevos = 0;
        report.stockAjustado = 0;
        report.errores.push(error instanceof Error ? error.message : 'No se pudo restaurar el backup');
        return report;
    }
}
