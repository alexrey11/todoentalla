import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

interface EscanerCamaraProps {
    onDetectado: (codigo: string) => void;
    onCancelar: () => void;
}

const ID_REGION = 'html5-scanner-region';

export default function EscanerCamara({ onDetectado, onCancelar }: EscanerCamaraProps) {
    const [error, setError] = useState<string | null>(null);
    const scannerRef = useRef<Html5Qrcode | null>(null);
    const procesando = useRef(false);
    const onDetectadoRef = useRef(onDetectado);

    // Mantener la referencia actualizada sin re-ejecutar el useEffect
    useEffect(() => {
        onDetectadoRef.current = onDetectado;
    }, [onDetectado]);

    useEffect(() => {
        let activo = true;

        // 👇 Ocultar el menú hamburguesa mientras el escáner está abierto
        document.body.classList.add('scanner-activo');

        const iniciar = async () => {
            try {
                const scanner = new Html5Qrcode(ID_REGION, {
                    formatsToSupport: [
                        Html5QrcodeSupportedFormats.EAN_13,
                        Html5QrcodeSupportedFormats.EAN_8,
                        Html5QrcodeSupportedFormats.UPC_A,
                        Html5QrcodeSupportedFormats.UPC_E,
                        Html5QrcodeSupportedFormats.CODE_128,
                        Html5QrcodeSupportedFormats.CODE_39,
                        Html5QrcodeSupportedFormats.CODE_93,
                        Html5QrcodeSupportedFormats.ITF,
                        Html5QrcodeSupportedFormats.QR_CODE,
                        Html5QrcodeSupportedFormats.DATA_MATRIX,
                        Html5QrcodeSupportedFormats.PDF_417,
                        Html5QrcodeSupportedFormats.AZTEC,
                        Html5QrcodeSupportedFormats.CODABAR,
                    ],
                    verbose: false,
                });

                scannerRef.current = scanner;

                await scanner.start(
                    { facingMode: 'environment' },
                    {
                        fps: 10,
                        qrbox: { width: 280, height: 180 },
                    },
                    (decodedText) => {
                        if (!activo || procesando.current) return;
                        procesando.current = true;

                        // Vibración al detectar (si el cel lo soporta)
                        if (navigator.vibrate) navigator.vibrate(60);

                        // Detener el escáner antes de notificar
                        scanner.stop().catch(() => { });

                        onDetectadoRef.current(decodedText);
                    },
                    () => { /* ignorar errores de frame (normales mientras busca) */ }
                );

                // Si el modal se cerró mientras el permiso/cámara se estaba iniciando,
                // detener la cámara al terminar el start para no dejarla activa en segundo plano.
                if (!activo) {
                    try { await scanner.stop(); } catch { /* ya estaba detenido */ }
                    try { scanner.clear(); } catch { /* noop */ }
                }
            } catch (error: unknown) {
                console.error('[EscanerCamara]', error);
                if (activo) {
                    setError(error instanceof Error ? error.message : 'No se pudo abrir la cámara');
                }
            }
        };

        iniciar();

        // Cleanup al desmontar
        return () => {
            activo = false;

            const s = scannerRef.current;
            scannerRef.current = null;
            if (s) {
                void (async () => {
                    try { await s.stop(); } catch { /* puede no haber llegado a iniciar */ }
                    try { s.clear(); } catch { /* noop */ }
                })();
            }

            // 👇 Restaurar el menú hamburguesa al cerrar
            document.body.classList.remove('scanner-activo');
        };
    }, []);

    return (
        <div className="scanner-modal fixed inset-0 z-[9999] flex flex-col bg-black">
            {/* ===== HEADER: botón ✕ arriba a la DERECHA (lejos del hamburguesa) ===== */}
            <div className="relative z-10 flex items-center justify-between p-4 pt-6">
                {/* Espacio vacío a la izquierda (donde estaría el hamburguesa) */}
                <div className="w-11" />

                {/* Texto central */}
                <div className="rounded-full border border-white/20 bg-slate-900/80 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm">
                    📷 Apunta al código
                </div>

                {/* Botón cerrar a la DERECHA */}
                <button
                    onClick={onCancelar}
                    className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-slate-900/80 text-xl font-black text-white backdrop-blur-sm transition-colors hover:bg-slate-900 active:scale-95"
                    aria-label="Cancelar"
                >
                    ✕
                </button>
            </div>

            {/* ===== REGIÓN DEL ESCÁNER (video en directo) ===== */}
            <div className="relative flex-1">
                <div id={ID_REGION} className="w-full h-full" />

                {/* Marco visual decorativo (esquinas verdes) */}
                {!error && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="relative h-[180px] w-[280px]">
                            <div className="absolute -top-1 -left-1 h-8 w-8 rounded-tl-lg border-t-4 border-l-4 border-emerald-400" />
                            <div className="absolute -top-1 -right-1 h-8 w-8 rounded-tr-lg border-t-4 border-r-4 border-emerald-400" />
                            <div className="absolute -bottom-1 -left-1 h-8 w-8 rounded-bl-lg border-b-4 border-l-4 border-emerald-400" />
                            <div className="absolute -bottom-1 -right-1 h-8 w-8 rounded-br-lg border-b-4 border-r-4 border-emerald-400" />
                        </div>
                    </div>
                )}
            </div>

            {/* ===== PANEL INFERIOR: instrucciones o error ===== */}
            <div className="relative z-10 bg-slate-900 p-5 pb-8">
                {error ? (
                    <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 p-3 text-center text-sm font-bold text-rose-200">
                        ⚠️ {error}
                        <p className="mt-2 text-xs font-normal text-rose-300/80">
                            Revisa los permisos de cámara en Ajustes de Android
                        </p>
                    </div>
                ) : (
                    <>
                        <p className="mb-1 text-center text-sm font-bold text-gray-100">
                            Centra el código de barras en el recuadro
                        </p>
                        <p className="text-center text-xs text-gray-400">
                            El producto se agregará automáticamente al carrito
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}