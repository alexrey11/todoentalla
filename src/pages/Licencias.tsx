import { useState, useEffect } from 'react';
import {
    KeyRound, Copy, Check, Plus, Trash2,
    ShieldAlert, User as UserIcon, Crown,
} from 'lucide-react';
import { Card, Button, Input, Badge, EmptyState, Select } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, type Licencia, type Usuario } from '@/db';
import { generarCodigoLicencia } from '@/utils/licenciaUtils';
import { obtenerInfoLicencia } from '@/utils/trialUtils';
import { registrarLog } from '@/utils/logger';
import { toast } from '@/utils/toast';

interface LicenciasProps {
    usuarioActual: Usuario;
}

const PLANES = [
    { id: 'mensual' as const, label: 'Mensual', precio: '500 CUP' },
    { id: 'anual' as const, label: 'Anual', precio: '5.000 CUP' },
];

export default function Licencias({ usuarioActual }: LicenciasProps) {
    const [licencias, setLicencias] = useState<Licencia[]>([]);
    const [cliente, setCliente] = useState('');
    const [plan, setPlan] = useState<'mensual' | 'anual'>('anual');
    const [filtro, setFiltro] = useState<'todas' | 'disponible' | 'vendida' | 'activada'>('todas');
    const [esMaster, setEsMaster] = useState<boolean | null>(null);
    const [codigoRecienCreado, setCodigoRecienCreado] = useState<string | null>(null);
    const [copiado, setCopiado] = useState<string | null>(null);

    // ===== CARGA =====
    const recargar = async () => {
        const todas = await db.licencias.toArray();
        todas.sort(
            (a, b) => new Date(b.fechaCreacion).getTime() - new Date(a.fechaCreacion).getTime()
        );
        setLicencias(todas);
    };

    useEffect(() => {
        (async () => {
            const info = await obtenerInfoLicencia();
            setEsMaster(info.esMaster);
            if (!info.esMaster) {
                registrarLog('acceso_denegado', 'Acceso a Licencias sin ser master', {
                    usuarioId: usuarioActual.id,
                    usuarioNombre: usuarioActual.nombre,
                });
            }
            await recargar();
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ===== GENERAR CÓDIGO =====
    const crearLicencia = async () => {
        if (!cliente.trim()) {
            toast.warn('Falta el cliente', 'Escribe el nombre del negocio o persona');
            return;
        }
        try {
            const codigo = generarCodigoLicencia(plan);
            await db.licencias.add({
                codigo,
                cliente: cliente.trim(),
                fechaCreacion: new Date(),
                fechaActivacion: null,
                estado: 'vendida',
                plan,
            });
            await registrarLog(
                'licencia_activada',
                `Licencia generada para ${cliente.trim()}`,
                {
                    usuarioId: usuarioActual.id,
                    usuarioNombre: usuarioActual.nombre,
                    detalles: 'Código emitido; el valor del código no se guarda en el registro de auditoría.',
                }
            );
            setCodigoRecienCreado(codigo);
            setCliente('');
            await recargar();
            toast.ok('Código generado', 'Cópialo y envíalo al cliente');
        } catch (e: unknown) {
            toast.error('Error', (e instanceof Error ? e.message : String(e)));
        }
    };

    const copiar = async (codigo: string) => {
        try {
            await navigator.clipboard.writeText(codigo);
            setCopiado(codigo);
            setTimeout(() => setCopiado(null), 1800);
        } catch {
            alert(`Código: ${codigo}`);
        }
    };

    const eliminar = async (id: number) => {
        if (!confirm('¿Eliminar solo el registro local? Esto NO revoca un código que ya hayas enviado o que esté guardado en otro dispositivo.')) return;
        await db.licencias.delete(id);
        await recargar();
        toast.ok('Licencia eliminada');
    };

    // ===== GATES =====
    if (esMaster === null) {
        return (
            <div className="flex h-64 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
            </div>
        );
    }

    if (!esMaster) {
        return (
            <div className="animate-fade-in max-w-md mx-auto mt-12">
                <Card>
                    <div className="flex flex-col items-center text-center py-6">
                        <div className="w-16 h-16 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-4">
                            <ShieldAlert className="w-8 h-8 text-red-400" />
                        </div>
                        <h2 className="text-lg font-semibold text-white mb-2">Acceso restringido</h2>
                        <p className="text-sm text-slate-400">
                            Este panel solo está disponible en instalaciones master. Contacta al
                            desarrollador si necesitas asistencia.
                        </p>
                    </div>
                </Card>
            </div>
        );
    }

    // ===== FILTROS =====
    const filtradas =
        filtro === 'todas' ? licencias : licencias.filter((l) => l.estado === filtro);
    const counts = {
        disponible: licencias.filter((l) => l.estado === 'disponible').length,
        vendida: licencias.filter((l) => l.estado === 'vendida').length,
        activada: licencias.filter((l) => l.estado === 'activada').length,
    };

    // ===== UI =====
    return (
        <div className="animate-fade-in max-w-5xl mx-auto">
            <PageHeader
                title="Licencias"
                subtitle="Genera y administra códigos de activación"
                icon={<KeyRound className="w-5 h-5" />}
            />

            {/* Alcance real del registro offline */}
            <Card className="mt-4 border-blue-500/20 bg-blue-500/5">
                <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                        <ShieldAlert className="w-4 h-4 text-blue-300" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-blue-200">Control local de códigos</p>
                        <p className="text-xs text-blue-200/70 mt-0.5">
                            Los códigos se validan sin conexión. Esta instalación no recibe confirmaciones
                            automáticas de activación de los dispositivos de tus clientes; eliminar un registro
                            tampoco revoca un código ya emitido.
                        </p>
                    </div>
                </div>
            </Card>

            {/* Recordatorio master */}
            <Card className="mt-3 border-amber-500/20 bg-amber-500/5">
                <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
                        <Crown className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-amber-200">Estás en modo master</p>
                        <p className="text-xs text-amber-300/70 mt-0.5">
                            Tu dispositivo no expira. Los códigos que generes aquí son para
                            vender a tus clientes.
                        </p>
                    </div>
                </div>
            </Card>

            {/* KPIs */}
            <div className="grid grid-cols-3 gap-3 mt-4">
                <Card>
                    <div className="flex items-center gap-2 mb-1">
                        <div className="w-2 h-2 rounded-full bg-slate-500" />
                        <span className="text-xs text-slate-400">Disponibles</span>
                    </div>
                    <p className="text-xl font-semibold text-white tabular-nums">{counts.disponible}</p>
                </Card>
                <Card>
                    <div className="flex items-center gap-2 mb-1">
                        <div className="w-2 h-2 rounded-full bg-blue-500" />
                        <span className="text-xs text-slate-400">Vendidas</span>
                    </div>
                    <p className="text-xl font-semibold text-white tabular-nums">{counts.vendida}</p>
                </Card>
                <Card>
                    <div className="flex items-center gap-2 mb-1">
                        <div className="w-2 h-2 rounded-full bg-emerald-500" />
                        <span className="text-xs text-slate-400">Activadas</span>
                    </div>
                    <p className="text-xl font-semibold text-white tabular-nums">{counts.activada}</p>
                </Card>
            </div>

            {/* Generador */}
            <Card className="mt-4">
                <h3 className="text-sm font-semibold text-white mb-3">Generar licencia para cliente</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">Cliente o negocio</label>
                        <Input
                            value={cliente}
                            onChange={(e) => setCliente(e.target.value)}
                            placeholder="Ej: Bodega La Esquina"
                            leftIcon={<UserIcon className="w-4 h-4" />}
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">Plan</label>
                        <Select
                            value={plan}
                            onChange={(e) => setPlan(e.target.value as 'mensual' | 'anual')}
                        >
                            {PLANES.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.label} — {p.precio}
                                </option>
                            ))}
                        </Select>
                    </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                    El plazo empieza cuando el cliente activa el código: 30 días (mensual) o 365 días (anual).
                    Los códigos antiguos mantienen su validez anterior.
                </p>
                <Button
                    onClick={crearLicencia}
                    disabled={!cliente.trim()}
                    leftIcon={<Plus className="w-4 h-4" />}
                    className="mt-3 w-full"
                >
                    Generar código
                </Button>
            </Card>

            {/* Código recién creado */}
            {codigoRecienCreado && (
                <Card className="mt-3 border-emerald-500/30 bg-emerald-500/5">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
                                Licencia generada
                            </p>
                            <p className="font-mono text-base font-bold text-emerald-200 break-all">
                                {codigoRecienCreado}
                            </p>
                            <p className="text-xs text-emerald-300/70 mt-1">
                                Cópialo y envíalo al cliente por WhatsApp
                            </p>
                        </div>
                        <button
                            onClick={() => setCodigoRecienCreado(null)}
                            className="text-slate-500 hover:text-slate-200 p-1"
                        >
                            ✕
                        </button>
                    </div>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copiar(codigoRecienCreado)}
                        className="mt-2 w-full"
                        leftIcon={
                            copiado === codigoRecienCreado ? (
                                <Check className="w-4 h-4" />
                            ) : (
                                <Copy className="w-4 h-4" />
                            )
                        }
                    >
                        {copiado === codigoRecienCreado ? 'Copiado' : 'Copiar código'}
                    </Button>
                </Card>
            )}

            {/* Filtros */}
            <div className="flex gap-2 mt-4 flex-wrap">
                {(['todas', 'disponible', 'vendida', 'activada'] as const).map((f) => (
                    <button
                        key={f}
                        onClick={() => setFiltro(f)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${filtro === f
                                ? 'bg-slate-800 text-white border-slate-700'
                                : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800/50'
                            }`}
                    >
                        {f.charAt(0).toUpperCase() + f.slice(1)} (
                        {f === 'todas' ? licencias.length : counts[f]})
                    </button>
                ))}
            </div>

            {/* Lista */}
            <Card className="mt-3">
                {filtradas.length === 0 ? (
                    <EmptyState
                        icon={<KeyRound className="w-6 h-6" />}
                        title="No hay licencias"
                        description="Genera tu primer código arriba"
                    />
                ) : (
                    <div className="space-y-2">
                        {filtradas.map((l) => (
                            <div
                                key={l.id}
                                className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-800/40 border border-white/5"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className="font-mono text-sm font-semibold text-slate-100">
                                            {l.codigo}
                                        </p>
                                        <Badge
                                            variant={
                                                l.estado === 'activada'
                                                    ? 'success'
                                                    : l.estado === 'vendida'
                                                        ? 'info'
                                                        : 'warning'
                                            }
                                        >
                                            {l.estado}
                                        </Badge>
                                        <Badge variant="default">{l.plan}</Badge>
                                    </div>
                                    <p className="text-xs text-slate-400 mt-1 truncate">
                                        {l.cliente} · {new Date(l.fechaCreacion).toLocaleDateString('es-ES')}
                                        {l.fechaActivacion &&
                                            ` · activada ${new Date(l.fechaActivacion).toLocaleDateString('es-ES')}`}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    <button
                                        onClick={() => copiar(l.codigo)}
                                        className="p-2 text-slate-400 hover:text-blue-400 transition-colors"
                                        title="Copiar"
                                    >
                                        {copiado === l.codigo ? (
                                            <Check className="w-4 h-4 text-emerald-400" />
                                        ) : (
                                            <Copy className="w-4 h-4" />
                                        )}
                                    </button>
                                    <button
                                        onClick={() => eliminar(l.id!)}
                                        className="p-2 text-slate-400 hover:text-red-400 transition-colors"
                                        title="Eliminar"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}