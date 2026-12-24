import { useState } from 'react';
import type { Venta } from '../db';
import { generarHTMLTicket, imprimirConRawBT, imprimirTicket } from '../utils/impresion';
import { Capacitor } from '@capacitor/core';
import {
    impresoraGuardada,
    olvidarImpresora,
    imprimirTicketTermico,
    imprimirPruebaTermica,
    listarImpresoras,
    mensajeErrorImpresora,
    seleccionarImpresora,
    type ImpresoraTermica,
    type TransporteImpresora,
} from '../utils/impresoraTermica';

interface TicketPreviewProps {
    venta: Venta;
    nombreNegocio?: string;
    direccionNegocio?: string;
    telefonoNegocio?: string;
    onCerrar: () => void;
}

export default function TicketPreview({
    venta,
    nombreNegocio,
    direccionNegocio,
    telefonoNegocio,
    onCerrar,
}: TicketPreviewProps) {
    const [copiado, setCopiado] = useState(false);
    const [impresora, setImpresora] = useState<ImpresoraTermica | null>(() => impresoraGuardada());
    const [impresoras, setImpresoras] = useState<ImpresoraTermica[]>([]);
    const [buscandoImpresoras, setBuscandoImpresoras] = useState(false);
    const [imprimiendoDirecto, setImprimiendoDirecto] = useState(false);
    const [imprimiendoPrueba, setImprimiendoPrueba] = useState(false);
    const [mensajeImpresora, setMensajeImpresora] = useState<string | null>(null);
    const esAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

    const datos = { venta, nombreNegocio, direccionNegocio, telefonoNegocio };
    const html = generarHTMLTicket(datos);

    const handleImprimir = () => imprimirTicket(datos);

    const handleBuscarImpresoras = async (transporte: TransporteImpresora) => {
        setBuscandoImpresoras(true);
        setMensajeImpresora(null);
        try {
            const dispositivos = await listarImpresoras(transporte);
            setImpresoras(dispositivos);
            if (dispositivos.length === 0) {
                setMensajeImpresora(
                    transporte === 'usb'
                        ? 'No se detecta impresora USB. Conecta una impresora compatible mediante adaptador OTG y vuelve a buscar.'
                        : 'No hay impresoras Bluetooth emparejadas. Empareja la impresora desde Ajustes de Android y vuelve a buscar.'
                );
            }
        } catch (error) {
            setMensajeImpresora(mensajeErrorImpresora(error));
        } finally {
            setBuscandoImpresoras(false);
        }
    };

    const handleSeleccionarImpresora = async (dispositivo: ImpresoraTermica) => {
        setMensajeImpresora(null);
        try {
            await seleccionarImpresora(dispositivo);
            setImpresora(dispositivo);
            setMensajeImpresora(`Impresora seleccionada: ${dispositivo.name}`);
        } catch (error) {
            setMensajeImpresora(mensajeErrorImpresora(error));
        }
    };

    const handleOlvidarImpresora = () => {
        olvidarImpresora();
        setImpresora(null);
        setMensajeImpresora('Impresora desvinculada de esta app. Puedes buscar y seleccionar otra.');
    };

    const handleImprimirPrueba = async () => {
        if (!impresora) {
            setMensajeImpresora('Busca y selecciona una impresora primero.');
            return;
        }
        setImprimiendoPrueba(true);
        setMensajeImpresora(null);
        try {
            await imprimirPruebaTermica(impresora);
            setMensajeImpresora('Prueba enviada. Comprueba que el papel haya salido correctamente.');
        } catch (error) {
            setMensajeImpresora(mensajeErrorImpresora(error));
        } finally {
            setImprimiendoPrueba(false);
        }
    };

    const handleImprimirDirecto = async () => {
        if (!impresora) {
            setMensajeImpresora('Busca y selecciona una impresora primero.');
            return;
        }
        setImprimiendoDirecto(true);
        setMensajeImpresora(null);
        try {
            await imprimirTicketTermico(venta, { nombreNegocio, direccionNegocio, telefonoNegocio }, impresora);
            setMensajeImpresora('Ticket enviado a la impresora. Si no sale, comprueba el papel y la conexión.');
        } catch (error) {
            setMensajeImpresora(mensajeErrorImpresora(error));
        } finally {
            setImprimiendoDirecto(false);
        }
    };

    const handleRawBT = () => {
        try {
            imprimirConRawBT(datos);
        } catch (e) {
            console.error(e);
            alert('No se pudo abrir RawBT. ¿Lo tienes instalado?');
        }
    };

    const handleCopiar = async () => {
        try {
            const texto = html
                .replace(/<style[\s\S]*?<\/style>/gi, '')
                .replace(/<[^>]*>/g, '')
                .replace(/\n\s*\n/g, '\n')
                .trim();
            await navigator.clipboard.writeText(texto);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1800);
        } catch {
            alert('No se pudo copiar');
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto overflow-x-hidden bg-black/60 p-0 sm:items-center sm:p-4"
            style={{
                paddingTop: 'env(safe-area-inset-top)',
                paddingBottom: 'env(safe-area-inset-bottom)',
            }}
        >
            <div className="relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-slate-900 shadow-xl sm:max-h-[min(90dvh,48rem)] sm:rounded-xl">
                {/* Header fijo */}
                <div className="flex shrink-0 items-center justify-between bg-gradient-to-r from-slate-700 to-slate-900 px-4 py-3 md:px-6 md:py-4">
                    <h2 className="text-base font-semibold text-white md:text-lg">🧾 Ticket de venta</h2>
                    <button
                        onClick={onCerrar}
                        aria-label="Cerrar ventana"
                        className="flex h-10 w-10 items-center justify-center rounded-md text-2xl leading-none text-slate-300 transition-colors hover:text-white"
                    >
                        &times;
                    </button>
                </div>

                {/* Contenido con scroll interno */}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6">
                    {/* Preview del ticket: iframe con ancho controlado y altura automática */}
                    <div className="mb-4 rounded-xl border border-white/10 bg-white p-2">
                        <div className="mx-auto w-full max-w-[340px]">
                            {/* max-w-[340px] = un poco más holgado que 80mm (302px) para que el
                  padding interno del ticket respire. En móvil cabe desde 320px;
                  en tablet vertical se centra con mx-auto, no se estira. */}
                            <iframe
                                srcDoc={html}
                                title="Preview del ticket"
                                className="block w-full border-0 bg-white"
                                style={{ minHeight: '200px' }}
                                sandbox="allow-same-origin"
                                onLoad={(e) => {
                                    const iframe = e.currentTarget;
                                    try {
                                        const doc = iframe.contentDocument;
                                        if (doc && doc.body) {
                                            // Ajustar la altura del iframe al contenido real del ticket
                                            const altura = Math.max(
                                                doc.documentElement.scrollHeight,
                                                doc.body.scrollHeight
                                            );
                                            iframe.style.height = `${altura}px`;
                                        }
                                    } catch {
                                        // Si el sandbox bloquea el acceso, dejamos minHeight: 200px
                                    }
                                }}
                            />
                        </div>
                    </div>

                    {/* Botones de impresión */}
                    <div className="space-y-2">
                        <button
                            onClick={handleImprimir}
                            className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3 text-base font-bold text-white shadow-md shadow-blue-500/25 transition-transform hover:-translate-y-0.5"
                        >
                            🖨️ Imprimir ticket
                        </button>

                        {esAndroid && (
                            <div className="rounded-xl border border-white/10 bg-slate-800/60 p-3">
                                <h3 className="mb-2 text-sm font-semibold text-white">Impresora térmica directa</h3>
                                <p className="mb-3 text-xs text-slate-400">
                                    Conecta una ESC/POS Bluetooth emparejada o USB mediante OTG. La app manda el ticket directamente.
                                </p>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        onClick={() => handleBuscarImpresoras('bluetooth')}
                                        disabled={buscandoImpresoras}
                                        className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 disabled:opacity-50"
                                    >
                                        Buscar Bluetooth
                                    </button>
                                    <button
                                        onClick={() => handleBuscarImpresoras('usb')}
                                        disabled={buscandoImpresoras}
                                        className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 disabled:opacity-50"
                                    >
                                        Buscar USB / OTG
                                    </button>
                                </div>
                                {impresora && (
                                    <p className="mt-2 text-xs text-emerald-300">
                                        Seleccionada: {impresora.name} ({impresora.transport.toUpperCase()})
                                    </p>
                                )}
                                {impresoras.length > 0 && (
                                    <div className="mt-3 space-y-2">
                                        {impresoras.map((dispositivo) => {
                                            const id = dispositivo.transport === 'bluetooth'
                                                ? dispositivo.address
                                                : `${dispositivo.vendorId}:${dispositivo.productId}:${dispositivo.deviceId}`;
                                            const actual = impresora?.transport === dispositivo.transport &&
                                                (dispositivo.transport === 'bluetooth'
                                                    ? impresora.transport === 'bluetooth' && impresora.address === dispositivo.address
                                                    : impresora.transport === 'usb' && impresora.vendorId === dispositivo.vendorId && impresora.productId === dispositivo.productId);
                                            return (
                                                <button
                                                    key={id}
                                                    onClick={() => handleSeleccionarImpresora(dispositivo)}
                                                    className={`w-full rounded-lg border px-3 py-2 text-left text-xs ${actual ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200' : 'border-white/10 bg-slate-900 text-slate-200'}`}
                                                >
                                                    {dispositivo.name} {actual ? '✓' : ''}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                                {impresora && (
                                    <button
                                        onClick={handleOlvidarImpresora}
                                        disabled={imprimiendoDirecto || imprimiendoPrueba}
                                        className="mt-2 w-full rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 disabled:opacity-50"
                                    >
                                        Olvidar impresora seleccionada
                                    </button>
                                )}
                                <button
                                    onClick={handleImprimirPrueba}
                                    disabled={imprimiendoPrueba || imprimiendoDirecto || !impresora}
                                    className="mt-3 w-full rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-sm font-semibold text-sky-200 disabled:opacity-50"
                                >
                                    {imprimiendoPrueba ? 'Enviando prueba…' : 'Probar conexión e imprimir prueba'}
                                </button>
                                <button
                                    onClick={handleImprimirDirecto}
                                    disabled={imprimiendoDirecto || imprimiendoPrueba || !impresora}
                                    className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-3 text-sm font-bold text-white disabled:opacity-50"
                                >
                                    {imprimiendoDirecto ? 'Enviando ticket…' : 'Imprimir directamente'}
                                </button>
                                {mensajeImpresora && (
                                    <p className="mt-2 text-xs text-slate-300" role="status">{mensajeImpresora}</p>
                                )}
                            </div>
                        )}
                        {esAndroid && (
                            <button
                                onClick={handleRawBT}
                                className="w-full rounded-xl border border-emerald-400/30 bg-emerald-500/10 py-3 text-sm font-bold text-emerald-300 transition-colors hover:bg-emerald-500/20"
                            >
                                📱 Imprimir con RawBT (Bluetooth, alternativa)
                            </button>
                        )}

                        <button
                            onClick={handleCopiar}
                            className="w-full rounded-xl border border-white/10 bg-slate-800/60 py-3 text-sm font-bold text-gray-300 transition-colors hover:bg-slate-800"
                        >
                            {copiado ? '✅ ¡Copiado!' : '📋 Copiar ticket como texto'}
                        </button>
                    </div>

                    {esAndroid && (
                        <p className="mt-3 text-center text-[11px] leading-relaxed text-gray-500">
                            💡 Para impresora térmica Bluetooth, instala{' '}
                            <strong className="text-gray-300">RawBT</strong> desde Play Store y configura
                            tu impresora ahí.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}