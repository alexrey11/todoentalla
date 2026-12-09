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

    useEffect(() => {
        onDetectadoRef.current = onDetectado;
    }, [onDetectado]);

    useEffect(() => {
        let activo = true;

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
                        if (procesando.current) return;
                        procesando.current = true;
                        if (navigator.vibrate) navigator.vibrate(60);
                        scanner.stop().catch(() => { });
                        if (activo) onDetectadoRef.current(decodedText);
                    },
                    () => { /* ignorar errores de frame */ }
                );
            } catch (e: any) {
                if (activo) {
                    setError(e?.message || 'No se pudo abrir la cámara');
                }
            }
        };

        iniciar();

        return () => {
            activo = false;
            const s = scannerRef.current;
            if (s) {
                s.stop().catch(() => { });
                try { s.clear(); } catch { /* noop */ }
            }
        };
    }, []);

    return (
        <div className="fixed inset-0 z-[9999] flex flex-col bg-black">
            <div className="relative z-10 flex items-center justify-between p-4 pt-6">
                <button
                    onClick={onCancelar}
                    className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-slate-900/80 text-xl font-black text-white"
                    aria-label="Cancelar"
                >
                    ✕
                </button>
                <div className="rounded-full border border-white/20 bg-slate-900/80 px-4 py-2 text-xs font-bold text-white">
                    📷 Apunta al código
                </div>
                <div className="w-11" />
            </div>

            <div className="relative flex-1">
                <div id={ID_REGION} className="w-full h-full" />
            </div>

            <div className="relative z-10 bg-slate-900 p-5 pb-8">
                {error ? (
                    <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 p-3 text-center text-sm font-bold text-rose-200">
                        ⚠️ {error}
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