import { useState, useEffect } from 'react';
import { ShieldCheck, KeyRound, CheckCircle2, Crown, Clock, ShieldAlert } from 'lucide-react';
import { Card, Button, Input, Badge } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { toast } from '@/utils/toast';
import { obtenerInfoLicencia, activarLicencia } from '@/utils/trialUtils';

interface SistemaLicenciaProps {
    onActivar: () => void;
}

export default function SistemaLicencia({ onActivar }: SistemaLicenciaProps) {
    const [codigo, setCodigo] = useState('');
    const [mostrarInfo, setMostrarInfo] = useState(false);
    const [cargando, setCargando] = useState(true);
    const [activando, setActivando] = useState(false);
    const [estadoLic, setEstadoLic] = useState<{
        esMaster: boolean;
        activa: boolean;
        diasRestantes: number;
        trialIniciado: boolean;
        plan: 'mensual' | 'anual' | 'legacy' | 'master' | null;
        fechaExpiracion: string | null;
        diasLicenciaRestantes: number | null;
        licenciaVencida: boolean;
    } | null>(null);

    // Cargar estado real de la licencia
    useEffect(() => {
        obtenerInfoLicencia()
            .then(info => setEstadoLic(info))
            .catch(error => {
                console.error('[licencia] No se pudo consultar el estado:', error);
                toast.error('No se pudo consultar la licencia', 'Cierra y vuelve a abrir esta sección.');
            })
            .finally(() => setCargando(false));
    }, []);

    const formatearCodigo = (raw: string) => {
        const limpio = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const empiezaConPrefijo = limpio.startsWith('CC');
        const cuerpo = (empiezaConPrefijo ? limpio.slice(2) : limpio).slice(0, 16);
        const bloques = cuerpo.match(/.{1,4}/g) ?? [];
        const base = bloques.join('-');
        return empiezaConPrefijo ? (base ? `CC-${base}` : 'CC') : base;
    };

    const manejarActivacion = async () => {
        if (activando) return;
        if (codigo.replace(/[^A-Z0-9]/gi, '').length !== 18) {
            toast.error('Código incompleto', 'Introduce el código completo con sus 16 caracteres y el prefijo CC.');
            return;
        }

        setActivando(true);
        try {
            const res = await activarLicencia(codigo);
            if (!res.ok) {
                toast.error('Código inválido', res.error || 'No se pudo activar la licencia.');
                return;
            }

            toast.ok('Licencia activada', 'Tu licencia quedó guardada en este dispositivo.');
            const info = await obtenerInfoLicencia();
            setEstadoLic(info);
            onActivar();
        } catch (error) {
            console.error('[licencia] Error al activar desde el panel:', error);
            toast.error('No se pudo guardar', error instanceof Error ? error.message : 'Inténtalo de nuevo.');
        } finally {
            setActivando(false);
        }
    };

    if (cargando) {
        return (
            <div className="flex h-64 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
            </div>
        );
    }

    // ===== VISTA SI YA ES MASTER O ESTÁ ACTIVA =====
    const yaActiva = estadoLic?.esMaster || estadoLic?.activa;

    return (
        <div className="animate-fade-in max-w-4xl mx-auto">
            <PageHeader
                title="Licencias"
                subtitle="Gestiona tu plan y activa tu código"
                icon={<KeyRound className="w-5 h-5" />}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
                {/* Panel Izquierdo: Estado o Activación */}
                <Card className="p-6">
                    {yaActiva ? (
                        <div className="text-center py-8">
                            <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-emerald-500/20 to-teal-600/20 border border-emerald-500/30 flex items-center justify-center mx-auto mb-6 shadow-lg shadow-emerald-500/20">
                                {estadoLic?.esMaster ? (
                                    <Crown className="w-10 h-10 text-amber-400" />
                                ) : (
                                    <ShieldCheck className="w-10 h-10 text-emerald-400" />
                                )}
                            </div>
                            <h2 className="text-2xl font-black text-white mb-2">
                                {estadoLic?.esMaster ? 'Instalación Master' : '¡Licencia Activa!'}
                            </h2>
                            <p className="text-sm text-slate-400 mb-6">
                                {estadoLic?.esMaster
                                    ? 'Instalación de desarrollador con acceso completo.'
                                    : estadoLic?.plan === 'legacy'
                                        ? 'Código anterior reconocido. Se conserva su validez y no tiene vencimiento registrado.'
                                        : `Tu plan ${estadoLic?.plan === 'mensual' ? 'mensual' : 'anual'} está activo en este dispositivo.`}
                            </p>

                            <div className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${estadoLic?.esMaster ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30' : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30'}`}>
                                <CheckCircle2 className="w-4 h-4" />
                                {estadoLic?.esMaster ? 'Modo Desarrollador' : estadoLic?.plan === 'legacy' ? 'Licencia heredada' : `Plan ${estadoLic?.plan === 'mensual' ? 'mensual' : 'anual'} activo`}
                            </div>
                            {estadoLic?.fechaExpiracion && (
                                <div className="mt-5 rounded-xl border border-white/10 bg-slate-800/50 p-4">
                                    <p className="text-xs text-slate-400">Válida hasta</p>
                                    <p className="mt-1 text-lg font-bold text-white">
                                        {new Date(estadoLic.fechaExpiracion).toLocaleDateString('es-ES')}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-400">
                                        {estadoLic.diasLicenciaRestantes === 0
                                            ? 'El plazo termina hoy.'
                                            : `Quedan ${estadoLic.diasLicenciaRestantes} días de licencia.`}
                                    </p>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            <div className="text-center mb-6">
                                <div className="w-16 h-16 rounded-2xl bg-slate-800 border border-white/10 flex items-center justify-center mx-auto mb-4">
                                    <ShieldAlert className="w-8 h-8 text-amber-400" />
                                </div>
                                <h2 className="text-xl font-bold text-white mb-2">Activar Licencia</h2>
                                <p className="text-sm text-slate-400">
                                    {estadoLic?.licenciaVencida
                                        ? 'Tu licencia anterior ha vencido. Activa un nuevo código para continuar.'
                                        : estadoLic?.trialIniciado
                                            ? <>Te quedan <strong className="text-amber-300">{estadoLic.diasRestantes} días</strong> de prueba. Introduce tu código para desbloquear el plan.</>
                                            : 'Introduce el código de activación que recibiste para desbloquear tu plan.'}
                                </p>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="text-xs text-slate-400 mb-1.5 block">Código de Activación</label>
                                    <Input
                                        type="text"
                                        value={codigo}
                                        onChange={(e) => setCodigo(formatearCodigo(e.target.value))}
                                        className="text-center font-mono tracking-widest text-lg"
                                        placeholder="CC-XXXX-XXXX-XXXX-XXXX"
                                        maxLength={22}
                                        leftIcon={<KeyRound className="w-4 h-4" />}
                                    />
                                </div>
                                <Button
                                    fullWidth
                                    size="lg"
                                    onClick={manejarActivacion}
                                    loading={activando}
                                >
                                    Activar Licencia
                                </Button>
                                <button
                                    onClick={() => setMostrarInfo(!mostrarInfo)}
                                    className="w-full text-center text-xs text-blue-400 hover:text-blue-300 transition-colors"
                                >
                                    ¿Cómo obtengo un código?
                                </button>
                            </div>
                        </>
                    )}
                </Card>

                {/* Panel Derecho: Información del Plan */}
                <Card className={`p-6 transition-opacity duration-300 ${mostrarInfo || !yaActiva ? 'opacity-100' : 'opacity-50'}`}>
                    <div className="mb-4">
                        <h3 className="font-bold text-white text-lg flex items-center gap-2">
                            <Crown className="w-5 h-5 text-amber-400" />
                            Plan Premium
                        </h3>
                        <p className="text-sm text-slate-400 mt-1">Desbloquea todo el potencial de TodoenTalla.</p>
                    </div>

                    <ul className="space-y-2 mb-6">
                        {[
                            'Productos y ventas ilimitadas',
                            'Usuarios y sucursales ilimitadas',
                            'Historial completo sin límites',
                            'Reportes avanzados y PDFs con logo',
                            'Soporte prioritario por WhatsApp'
                        ].map((item, i) => (
                            <li key={i} className="flex items-center gap-2 text-sm text-slate-300">
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                {item}
                            </li>
                        ))}
                    </ul>

                    <div className="bg-slate-800/50 rounded-xl p-4 text-center mb-6 border border-white/5 relative overflow-hidden">
                        <div className="absolute inset-0 bg-gradient-to-r from-amber-500/10 to-orange-500/10" />
                        <p className="relative text-xl font-black text-amber-300">Planes mensual y anual</p>
                        <p className="relative text-xs text-slate-400 mt-1">El plazo comienza al activar el código: 30 o 365 días.</p>
                    </div>

                    <div className="space-y-3">
                        <p className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                            <Clock className="w-4 h-4" /> Cómo pagar:
                        </p>
                        <div className="bg-slate-900 rounded-lg p-3 border border-white/5 font-mono text-xs text-slate-300">
                            <span className="text-slate-500 block mb-1">Transfermóvil:</span>
                            9224-1299-7081-8579
                        </div>
                        <div className="bg-slate-900 rounded-lg p-3 border border-white/5 font-mono text-xs text-slate-300">
                            <span className="text-slate-500 block mb-1">WhatsApp Soporte:</span>
                            +53 55501545
                        </div>
                        <p className="text-xs text-slate-500 text-center pt-2">
                            Envía el comprobante y recibirás tu código en minutos.
                        </p>
                    </div>
                </Card>
            </div>
        </div>
    );
}