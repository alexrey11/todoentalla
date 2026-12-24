export interface LecturaExcel {
    nombresHojas: string[];
    hojas: Record<string, string[][]>;
}

const TAMANO_MAXIMO_BYTES = 15 * 1024 * 1024;
const TIEMPO_MAXIMO_MS = 30_000;

export async function leerArchivoExcel(file: File):
    Promise<{ ok: true; data: LecturaExcel } | { ok: false; error: string }> {
    if (file.size > TAMANO_MAXIMO_BYTES) {
        return { ok: false, error: 'El archivo supera el límite de 15 MB' };
    }

    try {
        const buffer = await file.arrayBuffer();
        return await new Promise((resolve) => {
            const worker = new Worker(new URL('../workers/excel.worker.ts', import.meta.url), {
                type: 'module',
            });
            let finalizado = false;

            const terminar = (resultado: { ok: true; data: LecturaExcel } | { ok: false; error: string }) => {
                if (finalizado) return;
                finalizado = true;
                window.clearTimeout(timeout);
                worker.terminate();
                resolve(resultado);
            };

            const timeout = window.setTimeout(() => {
                terminar({ ok: false, error: 'El archivo tardó demasiado en procesarse. Prueba con uno más pequeño.' });
            }, TIEMPO_MAXIMO_MS);

            worker.onmessage = (event: MessageEvent<
                | { ok: true; nombresHojas: string[]; hojas: Record<string, string[][]> }
                | { ok: false; error: string }
            >) => {
                if (!event.data.ok) {
                    terminar({ ok: false, error: `No se pudo leer el archivo: ${event.data.error}` });
                    return;
                }
                terminar({
                    ok: true,
                    data: {
                        nombresHojas: event.data.nombresHojas,
                        hojas: event.data.hojas,
                    },
                });
            };

            worker.onerror = (event) => {
                event.preventDefault();
                terminar({ ok: false, error: 'El lector de Excel falló al procesar el archivo' });
            };

            worker.postMessage({ buffer }, [buffer]);
        });
    } catch (error: unknown) {
        return {
            ok: false,
            error: `No se pudo leer el archivo: ${error instanceof Error ? error.message : 'error desconocido'}`,
        };
    }
}

// ============ DETECCIÓN AUTOMÁTICA DE HEADERS ============

const SINONIMOS: Record<string, string[]> = {
    nombre: ['nombre', 'producto', 'articulo', 'artículo', 'item', 'name', 'descripcion producto', 'detalle'],
    categoria: ['categoria', 'categoría', 'rubro', 'grupo', 'familia', 'seccion', 'sección', 'cat', 'linea', 'línea'],
    precioVenta: ['precioventa', 'precio venta', 'precio', 'pvp', 'venta', 'precio_venta', 'precio al publico'],
    precioCompra: ['preciocompra', 'precio compra', 'costo', 'compra', 'precio_compra', 'precio costo'],
    stockActual: ['stockactual', 'stock actual', 'stock', 'cantidad', 'existencia', 'qty', 'inventario', 'saldo'],
    stockMinimo: ['stockminimo', 'stock minimo', 'mínimo', 'minimo', 'min', 'stock_min'],
    codigoBarras: ['codigobarras', 'codigo barras', 'código de barras', 'codigo', 'código', 'barcode', 'ean', 'upc', 'cod', 'sku'],
    unidadMedida: ['unidadmedida', 'unidad medida', 'unidad', 'medida', 'um', 'presentacion', 'presentación'],
    descripcion: ['descripcion', 'descripción', 'detalle', 'observaciones', 'notas'],
    fechaVencimiento: ['fechavencimiento', 'vencimiento', 'fecha vencimiento', 'vence', 'caduca', 'expira'],
    lote: ['lote', 'batch'],
    numeroSerie: ['numeroserie', 'numero serie', 'serie', 'serial'],
};

function normalizar(s: string): string {
    return s
        .toLowerCase()
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[_\-\s]+/g, ' ')
        .trim();
}

/** Dado un array de headers, sugiere un mapeo campo → índice */
export function detectarMapeo(headers: string[]): Record<string, number> {
    const mapeo: Record<string, number> = {};
    const headersNorm = headers.map(normalizar);

    for (const [campo, sinonimos] of Object.entries(SINONIMOS)) {
        for (const sin of sinonimos) {
            const sinNorm = normalizar(sin);
            const idx = headersNorm.findIndex(h => h === sinNorm);
            if (idx >= 0 && !Object.values(mapeo).includes(idx)) {
                mapeo[campo] = idx;
                break;
            }
        }
    }

    // Fallback por posición si no hay headers claros
    if (!('nombre' in mapeo) && headers.length > 0) mapeo.nombre = 0;
    if (!('categoria' in mapeo) && headers.length > 1) mapeo.categoria = 1;
    if (!('precioVenta' in mapeo) && headers.length > 2) mapeo.precioVenta = 2;

    return mapeo;
}

/** ¿La primera fila parece cabecera? (todas las celdas son texto no numérico) */
export function pareceCabecera(fila: string[]): boolean {
    if (!fila || fila.length === 0) return false;
    let texto = 0;
    let numeros = 0;
    for (const c of fila) {
        if (!c) continue;
        if (/^-?\d+([.,]\d+)?$/.test(c)) numeros++;
        else texto++;
    }
    return texto >= numeros && texto > 0;
}