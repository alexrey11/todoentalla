import { useState, useEffect } from 'react';
import {
    UtensilsCrossed,
    Plus,
    Trash2,
    Check,
    MapPin,
    Pencil,
    AlertTriangle,
} from 'lucide-react';
import { Card, Button, Input, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, type Mesa, type Zona } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { crearMesa, crearZona } from '@/utils/restaurante';

export function GestionMesas() {
    const { pdvActivo } = usePDV();
    const [mesas, setMesas] = useState<Mesa[]>([]);
    const [zonas, setZonas] = useState<Zona[]>([]);
    const [cargando, setCargando] = useState(true);

    // ===== Modales mesa =====
    const [modalMesa, setModalMesa] = useState(false);
    const [formMesa, setFormMesa] = useState({ numero: '', zonaId: '', capacidad: '' });

    // ===== Modales zona =====
    const [modalZona, setModalZona] = useState(false);
    const [formZona, setFormZona] = useState({ nombre: '' });
    const [editZonaId, setEditZonaId] = useState<number | null>(null);
    const [deleteZonaId, setDeleteZonaId] = useState<number | null>(null);
    const [guardandoZona, setGuardandoZona] = useState(false);

    const recargar = async () => {
        if (!pdvActivo?.id) return;
        const [ms, zs] = await Promise.all([
            db.mesas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.zonas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        ]);
        setMesas(ms.sort((a, b) => a.numero.localeCompare(b.numero)));
        setZonas(zs);
        setCargando(false);
    };

    useEffect(() => {
        recargar();
        // eslint-disable-next-line
    }, [pdvActivo?.id]);

    // ===== MESAS =====
    const abrirNuevaMesa = () => {
        setFormMesa({ numero: '', zonaId: '', capacidad: '' });
        setModalMesa(true);
    };

    const guardarMesa = async () => {
        if (!formMesa.numero.trim() || !pdvActivo?.id) return;
        await crearMesa(
            pdvActivo.id,
            formMesa.numero.trim(),
            formMesa.zonaId ? Number(formMesa.zonaId) : undefined,
            formMesa.capacidad ? parseInt(formMesa.capacidad) : undefined
        );
        await recargar();
        setModalMesa(false);
        setFormMesa({ numero: '', zonaId: '', capacidad: '' });
        toast.ok('Mesa creada');
    };

    const eliminarMesa = async (mesa: Mesa) => {
        if (!confirm(`¿Eliminar la mesa ${mesa.numero}? Esta acción no se puede deshacer.`)) return;
        await db.mesas.delete(mesa.id!);
        await recargar();
        toast.ok('Mesa eliminada');
    };

    // ===== ZONAS =====
    const abrirNuevaZona = () => {
        setEditZonaId(null);
        setFormZona({ nombre: '' });
        setModalZona(true);
    };

    const abrirEditarZona = (zona: Zona) => {
        setEditZonaId(zona.id!);
        setFormZona({ nombre: zona.nombre });
        setModalZona(true);
    };

    const guardarZona = async () => {
        if (!formZona.nombre.trim() || !pdvActivo?.id) return;
        setGuardandoZona(true);
        try {
            const nombreLimpio = formZona.nombre.trim();

            // Evitar duplicados (mismo nombre en otra zona del mismo PDV)
            const duplicada = zonas.find(
                (z) =>
                    z.id !== editZonaId &&
                    z.nombre.toLowerCase() === nombreLimpio.toLowerCase()
            );
            if (duplicada) {
                toast.error('Ya existe una zona con ese nombre');
                setGuardandoZona(false);
                return;
            }

            if (editZonaId) {
                await db.zonas.update(editZonaId, { nombre: nombreLimpio });
                toast.ok('Zona actualizada', nombreLimpio);
            } else {
                await crearZona(pdvActivo.id, nombreLimpio);
                toast.ok('Zona creada', nombreLimpio);
            }

            await recargar();
            setModalZona(false);
            setFormZona({ nombre: '' });
            setEditZonaId(null);
        } catch (e: unknown) {
            toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
        } finally {
            setGuardandoZona(false);
        }
    };

    const eliminarZona = async () => {
        if (!deleteZonaId) return;
        try {
            const afectadas = mesas.filter((m) => m.zonaId === deleteZonaId);

            // Limpiar zonaId de las mesas afectadas
            if (afectadas.length > 0) {
                await db.mesas
                    .where('zonaId')
                    .equals(deleteZonaId)
                    .modify((m: Mesa) => {
                        delete m.zonaId;
                    });
            }

            await db.zonas.delete(deleteZonaId);
            await recargar();
            setDeleteZonaId(null);
            toast.ok(
                'Zona eliminada',
                afectadas.length > 0
                    ? `${afectadas.length} mesa${afectadas.length !== 1 ? 's' : ''} quedaron sin zona`
                    : undefined
            );
        } catch (e: unknown) {
            toast.error('Error al eliminar', (e instanceof Error ? e.message : String(e)));
        }
    };

    if (!pdvActivo) {
        return (
            <div className="p-6">
                <EmptyState
                    icon={<UtensilsCrossed className="w-6 h-6" />}
                    title="Selecciona un PDV"
                />
            </div>
        );
    }

    if (cargando) {
        return <div className="p-6 text-sm text-slate-400">Cargando…</div>;
    }

    return (
        <div className="animate-fade-in">
            <PageHeader
                title="Gestión de mesas"
                subtitle={`${mesas.length} mesa${mesas.length !== 1 ? 's' : ''} · ${zonas.length} zona${zonas.length !== 1 ? 's' : ''}`}
                icon={<UtensilsCrossed className="w-5 h-5" />}
                actions={
                    <>
                        <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<MapPin className="w-4 h-4" />}
                            onClick={abrirNuevaZona}
                        >
                            Nueva zona
                        </Button>
                        <Button
                            size="sm"
                            leftIcon={<Plus className="w-4 h-4" />}
                            onClick={abrirNuevaMesa}
                        >
                            Nueva mesa
                        </Button>
                    </>
                }
            />

            {/* ============== ZONAS ============== */}
            <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-semibold text-white">Zonas del local</h2>
                    <span className="text-xs text-slate-500">
                        {zonas.length === 0
                            ? 'Sin zonas todavía'
                            : `${zonas.length} zona${zonas.length !== 1 ? 's' : ''}`}
                    </span>
                </div>

                {zonas.length === 0 ? (
                    <Card>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 py-2">
                            <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                                <MapPin className="w-5 h-5 text-slate-500" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-100">
                                    Sin zonas todavía
                                </p>
                                <p className="text-xs text-slate-500">
                                    Las zonas agrupan mesas por área (Salón, Terraza, VIP…). Son opcionales.
                                </p>
                            </div>
                            <Button
                                size="sm"
                                variant="secondary"
                                leftIcon={<Plus className="w-4 h-4" />}
                                onClick={abrirNuevaZona}
                                className="w-full sm:w-auto"
                            >
                                Crear primera zona
                            </Button>
                        </div>
                    </Card>
                ) : (
                    <Card padding="sm">
                        <div className="space-y-1">
                            {zonas.map((z) => {
                                const mesasEnZona = mesas.filter((m) => m.zonaId === z.id).length;
                                return (
                                    <div
                                        key={z.id}
                                        className="flex items-center gap-3 py-2.5 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:bg-slate-800/50 transition-colors"
                                    >
                                        <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                                            <MapPin className="w-4 h-4 text-slate-400" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-slate-100 truncate">
                                                {z.nombre}
                                            </p>
                                            <p className="text-xs text-slate-500">
                                                {mesasEnZona} mesa{mesasEnZona !== 1 ? 's' : ''} asignada{mesasEnZona !== 1 ? 's' : ''}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => abrirEditarZona(z)}
                                                className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                                                title="Editar nombre"
                                                aria-label={`Editar ${z.nombre}`}
                                            >
                                                <Pencil className="w-4 h-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeleteZonaId(z.id!)}
                                                className="p-2 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                                title="Eliminar zona"
                                                aria-label={`Eliminar ${z.nombre}`}
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </Card>
                )}
            </div>

            {/* ============== MESAS ============== */}
            <div className="mt-6">
                <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-semibold text-white">Mesas</h2>
                    <span className="text-xs text-slate-500">
                        {mesas.length === 0
                            ? 'Sin mesas todavía'
                            : `${mesas.length} mesa${mesas.length !== 1 ? 's' : ''}`}
                    </span>
                </div>

                {mesas.length === 0 ? (
                    <Card>
                        <EmptyState
                            icon={<UtensilsCrossed className="w-6 h-6" />}
                            title="Aún no hay mesas"
                            description="Crea tu primera mesa para comenzar a gestionar pedidos"
                            action={
                                <Button
                                    size="sm"
                                    leftIcon={<Plus className="w-4 h-4" />}
                                    onClick={abrirNuevaMesa}
                                >
                                    Nueva mesa
                                </Button>
                            }
                        />
                    </Card>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {mesas.map((m) => {
                            const zona = zonas.find((z) => z.id === m.zonaId);
                            return (
                                <Card key={m.id} hoverable>
                                    <div className="flex items-start justify-between mb-2 gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                                                <UtensilsCrossed className="w-4 h-4 text-slate-400" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-base font-semibold text-white truncate">
                                                    Mesa {m.numero}
                                                </p>
                                                <p className="text-xs text-slate-500 truncate">
                                                    {zona ? zona.nombre : 'Sin zona'}
                                                    {m.capacidad ? ` · Cap. ${m.capacidad}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => eliminarMesa(m)}
                                            className="p-2 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                                            title="Eliminar mesa"
                                            aria-label={`Eliminar mesa ${m.numero}`}
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ============== MODAL: NUEVA MESA ============== */}
            <Modal
                open={modalMesa}
                onClose={() => setModalMesa(false)}
                title="Nueva mesa"
                footer={
                    <>
                        <Button variant="ghost" onClick={() => setModalMesa(false)}>
                            Cancelar
                        </Button>
                        <Button onClick={guardarMesa} disabled={!formMesa.numero.trim()}>
                            Crear
                        </Button>
                    </>
                }
            >
                <div className="space-y-3">
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">
                            Número / identificador *
                        </label>
                        <Input
                            value={formMesa.numero}
                            onChange={(e) => setFormMesa({ ...formMesa, numero: e.target.value })}
                            placeholder="Ej: 1, Terraza-3, VIP-2"
                            autoFocus
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">Zona</label>
                        <select
                            value={formMesa.zonaId}
                            onChange={(e) => setFormMesa({ ...formMesa, zonaId: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                        >
                            <option value="">Sin zona</option>
                            {zonas.map((z) => (
                                <option key={z.id} value={z.id}>
                                    {z.nombre}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">
                            Capacidad (opcional)
                        </label>
                        <Input
                            type="number"
                            value={formMesa.capacidad}
                            onChange={(e) => setFormMesa({ ...formMesa, capacidad: e.target.value })}
                            placeholder="Ej: 4"
                            min="1"
                        />
                    </div>
                </div>
            </Modal>

            {/* ============== MODAL: ZONA (crear o editar) ============== */}
            <Modal
                open={modalZona}
                onClose={() => !guardandoZona && setModalZona(false)}
                title={editZonaId ? 'Editar zona' : 'Nueva zona'}
                description={
                    editZonaId
                        ? 'Cambia el nombre de la zona'
                        : 'Agrupa mesas por área (Salón, Terraza, VIP…)'
                }
                size="sm"
                footer={
                    <>
                        <Button
                            variant="ghost"
                            onClick={() => setModalZona(false)}
                            disabled={guardandoZona}
                        >
                            Cancelar
                        </Button>
                        <Button
                            onClick={guardarZona}
                            disabled={!formZona.nombre.trim() || guardandoZona}
                            loading={guardandoZona}
                            leftIcon={!guardandoZona && <Check className="w-4 h-4" />}
                        >
                            {editZonaId ? 'Guardar cambios' : 'Crear zona'}
                        </Button>
                    </>
                }
            >
                <div>
                    <label className="text-xs text-slate-400 mb-1.5 block">Nombre *</label>
                    <Input
                        value={formZona.nombre}
                        onChange={(e) => setFormZona({ nombre: e.target.value })}
                        placeholder="Ej: Salón, Terraza, VIP"
                        autoFocus
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && formZona.nombre.trim()) {
                                guardarZona();
                            }
                        }}
                    />
                </div>
            </Modal>

            {/* ============== MODAL: ELIMINAR ZONA ============== */}
            <Modal
                open={deleteZonaId !== null}
                onClose={() => setDeleteZonaId(null)}
                title="Eliminar zona"
                size="sm"
                footer={
                    <>
                        <Button variant="ghost" onClick={() => setDeleteZonaId(null)}>
                            Cancelar
                        </Button>
                        <Button
                            variant="danger"
                            onClick={eliminarZona}
                            leftIcon={<Trash2 className="w-4 h-4" />}
                        >
                            Eliminar
                        </Button>
                    </>
                }
            >
                {(() => {
                    const zona = zonas.find((z) => z.id === deleteZonaId);
                    const mesasEnZona = mesas.filter((m) => m.zonaId === deleteZonaId).length;
                    return (
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                            <div className="space-y-2">
                                <p className="text-sm text-slate-300">
                                    ¿Eliminar la zona{' '}
                                    <strong className="text-white">
                                        "{zona?.nombre ?? ''}"
                                    </strong>
                                    ?
                                </p>
                                {mesasEnZona > 0 ? (
                                    <p className="text-xs text-amber-400">
                                        Esta zona tiene {mesasEnZona} mesa
                                        {mesasEnZona !== 1 ? 's' : ''}. Al eliminarla, esas mesas
                                        quedarán <strong>sin zona</strong> (no se borran).
                                    </p>
                                ) : (
                                    <p className="text-xs text-slate-500">
                                        La zona no tiene mesas asignadas. Se puede eliminar sin
                                        problemas.
                                    </p>
                                )}
                            </div>
                        </div>
                    );
                })()}
            </Modal>
        </div>
    );
}