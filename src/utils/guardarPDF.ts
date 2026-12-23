// src/utils/guardarPDF.ts
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

interface GuardarPDFOptions {
    nombreArchivo: string;
    /** Base64 (sin prefijo data:) o Uint8Array con el contenido del PDF */
    contenido: string | Uint8Array;
    /** true si `contenido` ya es base64 (string). Ignorado si es Uint8Array */
    base64?: boolean;
    /** Subtítulo opcional para el diálogo de compartir */
    titulo?: string;
}

export interface GuardarPDFResult {
    ok: boolean;
    metodo: 'filesystem+share' | 'download-web';
    ruta?: string;
    mensaje: string;
    error?: string;
}

/** Convierte Uint8Array a base64 en chunks (para PDFs grandes no explota el stack) */
function uint8ToBase64(bytes: Uint8Array): string {
    let bin = '';
    const chunk = 0x8000; // 32 KB
    for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
}

/**
 * Guarda un PDF en el dispositivo.
 *
 * - En **nativo (Android/iOS)**: escribe el archivo en `Documentos/` y
 *   abre el diálogo "Compartir" del sistema para que el usuario elija
 *   dónde quiere guardarlo (Drive, WhatsApp, Archivos, etc.). Si cancela
 *   el diálogo, el PDF queda igualmente guardado en Documentos.
 * - En **web**: descarga normal con `blob` + `a.download`.
 */
export async function guardarPDF({
    nombreArchivo,
    contenido,
    base64 = false,
    titulo,
}: GuardarPDFOptions): Promise<GuardarPDFResult> {
    const esNativo = Capacitor.isNativePlatform();

    // Normalizar a base64
    let base64Data: string;
    try {
        if (typeof contenido === 'string') {
            base64Data = base64 ? contenido : contenido.replace(/^data:[^,]+,/, '');
        } else {
            base64Data = uint8ToBase64(contenido);
        }
    } catch (e: unknown) {
        return {
            ok: false,
            metodo: esNativo ? 'filesystem+share' : 'download-web',
            mensaje: 'Error al preparar el PDF',
            error: (e instanceof Error ? e.message : String(e)),
        };
    }

    // ============ NATIVO (Android / iOS) ============
    if (esNativo) {
        try {
            // 1. Guardar en Documentos (siempre queda guardado aquí)
            const res = await Filesystem.writeFile({
                path: nombreArchivo,
                data: base64Data,
                directory: Directory.Documents,
                recursive: true,
            });

            // 2. Ofrecer compartir/guardar en otro lugar (diálogo nativo)
            let compartido = false;
            try {
                await Share.share({
                    title: titulo ?? nombreArchivo,
                    text: 'PDF generado por TodoenTalla',
                    url: res.uri,
                    dialogTitle: '¿Dónde quieres guardar el PDF?',
                });
                compartido = true;
            } catch (shareErr: unknown) {
                // Si el usuario canceló el diálogo, no es un error real
                const esCancelado =
                    shareErr?.message?.toLowerCase().includes('cancel') ||
                    shareErr?.message?.toLowerCase().includes('abort');
                if (!esCancelado) {
                    console.warn('[guardarPDF] Error al compartir:', shareErr);
                }
            }

            return {
                ok: true,
                metodo: 'filesystem+share',
                ruta: res.uri,
                mensaje: compartido
                    ? `Guardado en Documentos/${nombreArchivo}`
                    : `Guardado en Documentos/${nombreArchivo}`,
            };
        } catch (e: unknown) {
            console.error('[guardarPDF] Error nativo:', e);
            return {
                ok: false,
                metodo: 'filesystem+share',
                mensaje: 'No se pudo guardar el PDF',
                error: (e instanceof Error ? e.message : String(e)) ?? 'Error desconocido',
            };
        }
    }

    // ============ WEB (fallback) ============
    try {
        const byteChars = atob(base64Data);
        const byteNumbers = new Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
            byteNumbers[i] = byteChars.charCodeAt(i);
        }
        const bytes = new Uint8Array(byteNumbers);
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = nombreArchivo;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        return {
            ok: true,
            metodo: 'download-web',
            mensaje: `Descargado: ${nombreArchivo}`,
        };
    } catch (e: unknown) {
        console.error('[guardarPDF] Error web:', e);
        return {
            ok: false,
            metodo: 'download-web',
            mensaje: 'No se pudo descargar el PDF',
            error: (e instanceof Error ? e.message : String(e)) ?? 'Error desconocido',
        };
    }
}