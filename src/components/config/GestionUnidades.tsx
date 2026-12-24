import { useState, useEffect } from 'react';
import {
    Plus,
    Pencil,
    Trash2,
    Check,
    AlertTriangle,
    Ruler
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Select, Modal, EmptyState } from '@/components/ui';
import { db, type UnidadMedida, recargarUnidadesCache } from '@/db';
import { toast } from '@/utils/toast';
import {
    crearUnidad, actualizarUnidad, eliminarUnidad, toggleActivaUnidad, contarProductosPorUnidad,
} from '@/utils/unidades';

const TIPOS: { id: UnidadMedida['tipo']; label: string }[] = [
    { id: 'unidad', label: 'Unidad (pieza, caja, docena…)' },
    { id: 'peso', label: 'Peso (kg, g, lb…)' },
    { id: 'volumen', label: 'Volumen (L, ml…)' },
    { id: 'longitud', label: 'Longitud (m, cm…)' },
    { id: 'otro', label: 'Otro (manojo, mazo, rollo…)' },
];

export function GestionUnidades() {
    const [unidades, setUnidades] = useState<UnidadMedida[]>([]);
    const [cargando, setCargando] = useState(true);
    const [conteoUso, setConteoUso] = useState<Record<number, number>>({});

    const [modalOpen, setModalOpen] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [deleteId, setDeleteId] = useState<number | null>(null);
    const [guardando, setGuardando] = useState(false);

    const [form, setForm] = useState({
        nombre: '',
        abreviatura: '',
        tipo: 'unidad' as UnidadMedida['tipo'],
        permiteFracciones: false,
    });

    const recargar = async () => {
        const lista = await db.unidadesMedida.orderBy('orden').toArray();
        setUnidades(lista);
        // Contar uso de cada una
        const conteos: Record<number, number> = {};
        for (const u of lista) {
            conteos[u.id!] = await contarProductosPorUnidad(u.abreviatura);
        }
        setConteoUso(conteos);
        await recargarUnidadesCache();
        setCargando(false);
    };

    useEffect(() => {
        recargar();
        const reload = () => recargar();
        window.addEventListener('unidades-cambiadas', reload);
        return () => window.removeEventListener('unidades-cambiadas', reload);
    }, []);

    const abrirNueva = () => {
        setEditId(null);
        setForm({ nombre: '', abreviatura: '', tipo: 'unidad', permiteFracciones: false });
        setModalOpen(true);
    };

    const abrirEditar = (u: UnidadMedida) => {
        setEditId(u.id!);
        setForm({
            nombre: u.nombre,
            abreviatura: u.abreviatura,
            tipo: u.tipo,
            permiteFracciones: u.permiteFracciones,
        });
        setModalOpen(true);
    };

    const guardar = async () => {
        if (!form.nombre.trim() || !form.abreviatura.trim()) {
            toast.warn('Completa nombre y abreviatura');
            return;
        }

        // Validar duplicados por abreviatura (case-insensitive)
        const dupAbbrev = unidades.find(
            u => u.id !== editId && u.abreviatura.toLowerCase() === form.abreviatura.trim().toLowerCase()
        );
        if (dupAbbrev) {
            toast.error('Abreviatura repetida', `Ya existe "${dupAbbrev.nombre}" con "${dupAbbrev.abreviatura}"`);
            return;
        }

        setGuardando(true);
        try {
            if (editId) {
                // Si está en uso, no permitir cambiar la abreviatura (rompería referencias)
                const enUso = conteoUso[editId] ?? 0;
                const original = unidades.find(u => u.id === editId);
                if (enUso > 0 && original &&
                    original.abreviatura.toLowerCase() !== form.abreviatura.trim().toLowerCase()) {
                    toast.error(
                        'No se puede cambiar la abreviatura',
                        `Está en uso por ${enUso} producto(s). Crea una unidad nueva si quieres otra abreviatura.`
                    );
                    setGuardando(false);
                    return;
                }
                await actualizarUnidad(editId, {
                    nombre: form.nombre.trim(),
                    abreviatura: form.abreviatura.trim(),
                    tipo: form.tipo,
                    permiteFracciones: form.permiteFracciones,
                });
                toast.ok('Unidad actualizada', form.nombre);
            } else {
                // Calcular orden (al final)
                const maxOrden = unidades.reduce((m, u) => Math.max(m, u.orden || 0), 0);
                await crearUnidad({
                    nombre: form.nombre.trim(),
                    abreviatura: form.abreviatura.trim(),
                    tipo: form.tipo,
                    permiteFracciones: form.permiteFracciones,
                    activa: true,
                    esSistema: false,
                    orden: maxOrden + 1,
                });
                toast.ok('Unidad creada', form.nombre);
            }
            await recargar();
            setModalOpen(false);
        } catch (e: unknown) {
            toast.error('Error al guardar', e instanceof Error ? e.message : String(e));
        } finally {
            setGuardando(false);
        }
    };

    const toggleActiva = async (u: UnidadMedida) => {
        try {
            await toggleActivaUnidad(u.id!, !u.activa);
            toast.ok(u.activa ? 'Unidad desactivada' : 'Unidad activada', u.nombre);
            await recargar();
        } catch (e: unknown) {
            toast.error('Error', e instanceof Error ? e.message : String(e));
        }
    };

    const eliminar = async () => {
        if (!deleteId) return;
        try {
            const res = await eliminarUnidad(deleteId);
            if (!res.ok) {
                toast.error('No se puede eliminar', res.error);
                setDeleteId(null);
                return;
            }
            toast.ok('Unidad eliminada');
            await recargar();
            setDeleteId(null);
        } catch (e: unknown) {
            toast.error('Error al eliminar', e instanceof Error ? e.message : String(e));
        }
    };

    if (cargando) {
        return (
            <Card>
                <div className="flex items-center justify-center py-12">
                    <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
                </div>
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            <Card>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                            <Ruler className="w-4 h-4 text-slate-400" />
                            Unidades de medida
                        </h3>
                        <p className="text-xs text-slate-500 mt-1">
                            Catálogo que aparece al crear productos y recetas. Puedes agregar las que necesites (mazo, manojo, rollo…).
                        </p>
                    </div>
                    <Button
                        size="sm"
                        leftIcon={<Plus className="w-4 h-4" />}
                        onClick={abrirNueva}
                        className="shrink-0 w-full sm:w-auto"
                    >
                        Nueva unidad
                    </Button>
                </div>

                {unidades.length === 0 ? (
                    <EmptyState
                        icon={<Ruler className="w-6 h-6" />}
                        title="Sin unidades"
                        description="Crea tu primera unidad de medida"
                        action={
                            <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNueva}>
                                Nueva unidad
                            </Button>
                        }
                    />
                ) : (
                    <div className="space-y-1">
                        {unidades.map(u => {
                            const enUso = conteoUso[u.id!] ?? 0;
                            return (
                                <div
                                    key={u.id}
                                    className={cn(
                                        'flex items-center gap-3 py-2.5 px-3 rounded-lg border transition-colors',
                                        u.activa
                                            ? 'bg-slate-800/30 border-white/5'
                                            : 'bg-slate-800/10 border-white/5 opacity-60'
                                    )}
                                >
                                    <div className={cn(
                                        'w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border text-xs font-bold tabular-nums',
                                        u.activa
                                            ? 'bg-slate-800 border-white/10 text-slate-300'
                                            : 'bg-slate-800/50 border-white/5 text-slate-500'
                                    )}>
                                        {u.abreviatura}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <p className={cn('text-sm font-medium truncate', u.activa ? 'text-slate-100' : 'text-slate-400 line-through')}>
                                                {u.nombre}
                                            </p>
                                            <Badge variant={u.tipo === 'peso' ? 'info' : u.tipo === 'volumen' ? 'info' : u.tipo === 'longitud' ? 'info' : 'default'}>
                                                {u.tipo}
                                            </Badge>
                                            {u.permiteFracciones && (
                                                <Badge variant="warning">Fracciones</Badge>
                                            )}
                                            {u.esSistema && (
                                                <Badge variant="default">Sistema</Badge>
                                            )}
                                            {!u.activa && (
                                                <Badge variant="danger">Inactiva</Badge>
                                            )}
                                        </div>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            {enUso === 0 ? 'Sin uso' : `${enUso} producto${enUso !== 1 ? 's' : ''}`}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => toggleActiva(u)}
                                            className={u.activa ? 'text-slate-400' : 'text-emerald-400'}
                                            title={u.activa ? 'Desactivar' : 'Activar'}
                                        >
                                            {u.activa ? 'Desactivar' : 'Activar'}
                                        </Button>
                                        <button
                                            onClick={() => abrirEditar(u)}
                                            className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                                            title="Editar"
                                        >
                                            <Pencil className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={() => setDeleteId(u.id!)}
                                            disabled={u.esSistema}
                                            className={cn(
                                                'p-2 rounded-md transition-colors',
                                                u.esSistema
                                                    ? 'text-slate-600 cursor-not-allowed'
                                                    : 'text-slate-400 hover:text-red-400 hover:bg-red-500/10'
                                            )}
                                            title={u.esSistema ? 'Las unidades del sistema no se pueden eliminar' : 'Eliminar'}
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                <div className="mt-3 rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5">
                    <p className="text-xs text-amber-300">
                        💡 <strong>Tip:</strong> Las unidades del <strong>sistema</strong> no se pueden eliminar (solo desactivar).
                        Si necesitas una unidad nueva, créala con <strong>"Nueva unidad"</strong>.
                    </p>
                </div>
            </Card>

            {/* Modal crear/editar */}
            <Modal
                open={modalOpen}
                onClose={() => !guardando && setModalOpen(false)}
                title={editId ? 'Editar unidad' : 'Nueva unidad'}
                description={editId ? 'Modifica los datos de la unidad' : 'Agrega una unidad de medida al catálogo'}
                size="sm"
                footer={
                    <>
                        <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando}>
                            Cancelar
                        </Button>
                        <Button
                            onClick={guardar}
                            disabled={!form.nombre.trim() || !form.abreviatura.trim() || guardando}
                            loading={guardando}
                            leftIcon={!guardando && <Check className="w-4 h-4" />}
                        >
                            {editId ? 'Guardar cambios' : 'Crear unidad'}
                        </Button>
                    </>
                }
            >
                <div className="space-y-3">
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">Nombre *</label>
                        <Input
                            value={form.nombre}
                            onChange={e => setForm({ ...form, nombre: e.target.value })}
                            placeholder="Ej: Mazo, Manojo, Saco 50kg"
                            autoFocus
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">Abreviatura *</label>
                        <Input
                            value={form.abreviatura}
                            onChange={e => setForm({ ...form, abreviatura: e.target.value })}
                            placeholder="Ej: mz, mj, s50"
                            maxLength={8}
                            className="font-mono uppercase"
                        />
                        <p className="text-xs text-slate-500 mt-1">
                            Se muestra en productos y tickets (ej: "2 mz").
                        </p>
                    </div>
                    <div>
                        <label className="text-xs text-slate-400 mb-1.5 block">Tipo</label>
                        <Select
                            value={form.tipo}
                            onChange={e => setForm({ ...form, tipo: e.target.value as UnidadMedida['tipo'] })}
                        >
                            {TIPOS.map(t => (
                                <option key={t.id} value={t.id}>{t.label}</option>
                            ))}
                        </Select>
                    </div>
                    <div className="flex items-center justify-between pt-2">
                        <div>
                            <p className="text-sm text-slate-200">Permite fracciones</p>
                            <p className="text-xs text-slate-500">Acepta decimales en stock (ej: 1.5 kg)</p>
                        </div>
                        <button
                            onClick={() => setForm({ ...form, permiteFracciones: !form.permiteFracciones })}
                            className={cn(
                                'relative w-10 h-6 rounded-full transition-colors duration-150',
                                form.permiteFracciones ? 'bg-blue-600' : 'bg-slate-700'
                            )}
                        >
                            <span
                                className={cn(
                                    'absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all duration-150',
                                    form.permiteFracciones ? 'left-[18px]' : 'left-0.5'
                                )}
                            />
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Modal eliminar */}
            <Modal
                open={deleteId !== null}
                onClose={() => setDeleteId(null)}
                title="Eliminar unidad"
                size="sm"
                footer={
                    <>
                        <Button variant="ghost" onClick={() => setDeleteId(null)}>Cancelar</Button>
                        <Button variant="danger" onClick={eliminar} leftIcon={<Trash2 className="w-4 h-4" />}>
                            Eliminar
                        </Button>
                    </>
                }
            >
                {(() => {
                    const u = unidades.find(x => x.id === deleteId);
                    const enUso = deleteId ? (conteoUso[deleteId] ?? 0) : 0;
                    return (
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                            <div className="space-y-2">
                                <p className="text-sm text-slate-300">
                                    ¿Eliminar la unidad <strong className="text-white">"{u?.nombre ?? ''}"</strong>?
                                </p>
                                {enUso > 0 ? (
                                    <p className="text-xs text-red-400">
                                        ⚠️ Está en uso por {enUso} producto(s). No se puede eliminar; puedes desactivarla.
                                    </p>
                                ) : (
                                    <p className="text-xs text-slate-500">
                                        Esta acción no se puede deshacer.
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