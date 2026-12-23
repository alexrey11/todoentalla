import { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Database, Plus, FileSpreadsheet, ClipboardPaste,
    Tags, Eye, Download, Copy, Share2, Check, AlertCircle,
    AlertTriangle, Search, Package, FileText, GitMerge,
} from 'lucide-react';
import type { Usuario, ProyectoMigracion, ProductoMigracion } from '@/db';
import { PageHeader } from '@/layout/PageHeader';
import { Card, Button, Modal, Badge } from '@/components/ui';
import ModalProducto from './components/ModalProducto';
import PegadoMasivo from './components/PegadoMasivo';
import ImportadorExcel from './components/ImportadorExcel';
import VistaPreviaJSON from './components/VistaPreviaJSON';
import PanelCategorias from './components/PanelCategorias';
import { ESTADOS_PROYECTO } from './types';
import {
    guardarProyecto, descargarProyectoJSON, copiarProyectoJSON,
    sincronizarCategorias, compartirProyectoJSON,
    fusionarDuplicados, validarProyecto,
} from '@/utils/migracionUtils';

interface Props {
    proyecto: ProyectoMigracion;
    usuarioActual: Usuario;
    onVolver: () => void;
    onActualizar: (p: ProyectoMigracion) => void;
}

type Panel = null | 'pegado' | 'excel' | 'categorias';

const COLORES_ESTADO: Record<string, string> = {
    amber: 'border-amber-400/30 bg-amber-500/10 text-amber-300',
    blue: 'border-blue-400/30 bg-blue-500/10 text-blue-300',
    emerald: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
};

function ToolCard({
    icon, label, subtitle, active, onClick,
}: {
    icon: React.ReactNode;
    label: string;
    subtitle: string;
    active?: boolean;
    onClick: () => void;
}) {
    return (
        <button
            onClick={onClick}
            className={`group flex flex-col items-center gap-2 rounded-xl border p-4 text-center transition-colors ${active
                    ? 'border-violet-400/60 bg-violet-500/15'
                    : 'border-white/10 bg-slate-800/40 hover:border-violet-400/40 hover:bg-slate-800/70'
                }`}
        >
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg transition-transform group-hover:scale-110 ${active ? 'bg-violet-500/25 text-violet-200' : 'bg-slate-700/60 text-slate-300'
                }`}>
                {icon}
            </div>
            <div>
                <span className="block text-sm font-bold text-slate-100">{label}</span>
                <span className="mt-0.5 block text-[10px] text-slate-500">{subtitle}</span>
            </div>
        </button>
    );
}

export default function ProyectoMigracionVista({ proyecto, onVolver, onActualizar }: Props) {
    const [busqueda, setBusqueda] = useState('');
    const [filtroCat, setFiltroCat] = useState<string>('');
    const [modalProducto, setModalProducto] = useState<{ abierto: boolean; edicion: ProductoMigracion | null; indice: number }>({
        abierto: false, edicion: null, indice: -1,
    });
    const [panel, setPanel] = useState<Panel>(null);
    const [copiado, setCopiado] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [msgCompartir, setMsgCompartir] = useState<{ tipo: 'ok' | 'info' | 'error'; texto: string } | null>(null);
    const [previewAbierto, setPreviewAbierto] = useState(false);
    const [estadoModalOpen, setEstadoModalOpen] = useState(false);
    const [duplicadosOpen, setDuplicadosOpen] = useState(false);

    // Panel por defecto según el origen
    useEffect(() => {
        const abrir = sessionStorage.getItem('cc.migracion.abrirPanel');
        if (abrir === 'pegado') setPanel('pegado');
        else if (abrir === 'excel') setPanel('excel');
        sessionStorage.removeItem('cc.migracion.abrirPanel');
    }, []);

    // Autoguardado (con try/catch para no dejar "Guardando…" pegado si falla)
    useEffect(() => {
        setGuardando(true);
        const t = setTimeout(async () => {
            try {
                await guardarProyecto(proyecto);
            } catch {
                // El usuario puede reintentar tocando un campo
            } finally {
                setGuardando(false);
            }
        }, 600);
        return () => clearTimeout(t);
    }, [proyecto.productos, proyecto.categorias, proyecto.notas, proyecto.estado, proyecto.mapeoColumnas]);

    const validacion = useMemo(() => validarProyecto(proyecto), [proyecto]);

    const productosFiltrados = useMemo(() => {
        const q = busqueda.toLowerCase().trim();
        return proyecto.productos.map((p, i) => ({ p, i })).filter(({ p }) => {
            if (filtroCat && p.categoria !== filtroCat) return false;
            if (!q) return true;
            return (p.nombre?.toLowerCase().includes(q) ?? false)
                || (p.categoria?.toLowerCase().includes(q) ?? false)
                || (p.codigoBarras?.includes(q) ?? false);
        });
    }, [proyecto.productos, busqueda, filtroCat]);

    const categoriasUsadas = useMemo(() => {
        const set = new Set<string>();
        proyecto.productos.forEach(p => { if (p.categoria) set.add(p.categoria); });
        return Array.from(set).sort();
    }, [proyecto.productos]);

    const estadoActual = ESTADOS_PROYECTO.find(e => e.id === proyecto.estado) ?? ESTADOS_PROYECTO[0];
    const colorEstado = COLORES_ESTADO[estadoActual.color] ?? COLORES_ESTADO.amber;

    // ===== CRUD =====
    const guardarProducto = (p: ProductoMigracion) => {
        const idx = modalProducto.indice;
        let nuevos;
        if (idx >= 0 && idx < proyecto.productos.length) {
            nuevos = [...proyecto.productos];
            nuevos[idx] = p;
        } else {
            nuevos = [...proyecto.productos, p];
        }
        const actualizado = sincronizarCategorias({ ...proyecto, productos: nuevos });
        onActualizar(actualizado);

        if (idx < 0) {
            setModalProducto({ abierto: true, edicion: null, indice: -1 });
        } else {
            setModalProducto({ abierto: false, edicion: null, indice: -1 });
        }
    };

    const eliminarProducto = (idx: number) => {
        const nuevos = proyecto.productos.filter((_, i) => i !== idx);
        const actualizado = sincronizarCategorias({ ...proyecto, productos: nuevos });
        onActualizar(actualizado);
        setModalProducto({ abierto: false, edicion: null, indice: -1 });
    };

    const agregarMasivo = (productos: ProductoMigracion[]) => {
        const nuevos = [...proyecto.productos, ...productos];
        const actualizado = sincronizarCategorias({ ...proyecto, productos: nuevos });
        onActualizar(actualizado);
        setPanel(null);
    };

    // ===== EXPORTAR =====
    const exportarJSON = () => descargarProyectoJSON(proyecto);

    const copiarJSON = async () => {
        const ok = await copiarProyectoJSON(proyecto);
        if (ok) {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2000);
        } else {
            alert('No se pudo copiar. Usa "Descargar" mejor.');
        }
    };

    const manejarCompartir = async () => {
        setMsgCompartir(null);
        const res = await compartirProyectoJSON(proyecto);
        if (res.ok) {
            setMsgCompartir({
                tipo: res.viaWebShare ? 'ok' : 'info',
                texto: res.viaWebShare ? 'Compartido correctamente' : res.mensaje,
            });
        } else if (res.mensaje === 'cancelado') {
            setMsgCompartir({ tipo: 'info', texto: 'Compartir cancelado' });
        } else {
            setMsgCompartir({ tipo: 'error', texto: res.mensaje });
        }
        setTimeout(() => setMsgCompartir(null), 4000);
    };

    const cambiarEstado = async (nuevo: ProyectoMigracion['estado']) => {
        const actualizado = { ...proyecto, estado: nuevo };
        onActualizar(actualizado);
        await guardarProyecto(actualizado);
        setEstadoModalOpen(false);
    };

    const subtitulo =
        `${proyecto.productos.length} producto${proyecto.productos.length !== 1 ? 's' : ''} · ` +
        `${proyecto.categorias.length} categoría${proyecto.categorias.length !== 1 ? 's' : ''}` +
        (guardando ? ' · Guardando…' : '');

    return (
        <div className="animate-fade-in mx-auto max-w-5xl space-y-6 pb-24">
            {/* ===== HEADER ===== */}
            <PageHeader
                title={proyecto.nombreCliente}
                subtitle={subtitulo}
                icon={<Database className="w-5 h-5" />}
                actions={
                    <>
                        <Button variant="ghost" size="sm" onClick={onVolver}>
                            <ArrowLeft className="w-4 h-4" /> Volver
                        </Button>
                        <button
                            onClick={() => setEstadoModalOpen(true)}
                            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold transition-opacity hover:opacity-80 ${colorEstado}`}
                        >
                            <span className="text-sm leading-none">{estadoActual.icon}</span>
                            {estadoActual.label}
                        </button>
                    </>
                }
            />

            {/* ===== MENSAJE COMPARTIR ===== */}
            {msgCompartir && (
                <div className={`rounded-xl border p-3 text-sm font-bold ${msgCompartir.tipo === 'ok'
                        ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                        : msgCompartir.tipo === 'info'
                            ? 'border-blue-400/25 bg-blue-500/10 text-blue-300'
                            : 'border-rose-400/25 bg-rose-500/10 text-rose-300'
                    }`}>
                    {msgCompartir.texto}
                </div>
            )}

            {/* ===== VALIDACIÓN CRÍTICA ===== */}
            {proyecto.productos.length > 0 && !validacion.valido && (
                <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3">
                    <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                        <div>
                            <p className="text-sm font-bold text-rose-300">
                                {validacion.errores.length} error{validacion.errores.length !== 1 ? 'es' : ''} crítico{validacion.errores.length !== 1 ? 's' : ''}
                            </p>
                            <ul className="mt-1 list-disc pl-5 text-xs text-rose-200">
                                {validacion.errores.map((e, i) => <li key={i}>{e}</li>)}
                            </ul>
                        </div>
                    </div>
                </div>
            )}

            {/* ===== ADVERTENCIAS ===== */}
            {proyecto.productos.length > 0 && validacion.valido && validacion.advertencias.length > 0 && (
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                            <div className="min-w-0">
                                <p className="text-sm font-bold text-amber-300">
                                    {validacion.advertencias.length} advertencia{validacion.advertencias.length !== 1 ? 's' : ''}
                                </p>
                                <p className="mt-0.5 text-[11px] text-amber-200/80">
                                    {validacion.advertencias.join(' · ')}
                                </p>
                            </div>
                        </div>
                        {(validacion.duplicadosCodigo.length > 0 || validacion.duplicadosNombre.length > 0) && (
                            <Button variant="secondary" size="sm" onClick={() => setDuplicadosOpen(true)}>
                                <GitMerge className="w-3.5 h-3.5" /> Gestionar
                            </Button>
                        )}
                    </div>
                </div>
            )}

            {/* ===== ACCIONES ===== */}
            <Card className="p-6">
                <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
                    <Eye className="h-4 w-4 text-blue-400" /> Acciones
                </h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <Button onClick={() => setPreviewAbierto(true)} disabled={proyecto.productos.length === 0}>
                        <Eye className="h-4 w-4" /> Vista previa
                    </Button>
                    <Button onClick={exportarJSON} disabled={proyecto.productos.length === 0}>
                        <Download className="h-4 w-4" /> Descargar
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={copiarJSON}
                        disabled={proyecto.productos.length === 0}
                    >
                        {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        {copiado ? 'Copiado' : 'Copiar'}
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={manejarCompartir}
                        disabled={proyecto.productos.length === 0 || !validacion.valido}
                    >
                        <Share2 className="h-4 w-4" /> Compartir
                    </Button>
                </div>
            </Card>

            {/* ===== HERRAMIENTAS ===== */}
            <Card className="p-6">
                <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
                    <Package className="h-4 w-4 text-violet-400" /> Herramientas
                </h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <ToolCard
                        icon={<FileSpreadsheet className="h-5 w-5" />}
                        label="Excel"
                        subtitle=".xlsx .csv .ods"
                        active={panel === 'excel'}
                        onClick={() => setPanel(panel === 'excel' ? null : 'excel')}
                    />
                    <ToolCard
                        icon={<ClipboardPaste className="h-5 w-5" />}
                        label="Pegado"
                        subtitle="Desde Excel"
                        active={panel === 'pegado'}
                        onClick={() => setPanel(panel === 'pegado' ? null : 'pegado')}
                    />
                    <ToolCard
                        icon={<Tags className="h-5 w-5" />}
                        label="Categorías"
                        subtitle="Renombrar"
                        active={panel === 'categorias'}
                        onClick={() => setPanel(panel === 'categorias' ? null : 'categorias')}
                    />
                    <ToolCard
                        icon={<Plus className="h-5 w-5" />}
                        label="Manual"
                        subtitle="Uno por uno"
                        onClick={() => setModalProducto({ abierto: true, edicion: null, indice: -1 })}
                    />
                </div>

                {panel === 'excel' && (
                    <div className="mt-4 border-t border-white/10 pt-4">
                        <ImportadorExcel
                            onAgregar={agregarMasivo}
                            mapeoGuardado={proyecto.mapeoColumnas}
                            onGuardarMapeo={(m) => onActualizar({ ...proyecto, mapeoColumnas: m })}
                        />
                    </div>
                )}
                {panel === 'pegado' && (
                    <div className="mt-4 border-t border-white/10 pt-4">
                        <PegadoMasivo onAgregar={agregarMasivo} />
                    </div>
                )}
                {panel === 'categorias' && (
                    <div className="mt-4 border-t border-white/10 pt-4">
                        <PanelCategorias proyecto={proyecto} onActualizar={onActualizar} />
                    </div>
                )}
            </Card>

            {/* ===== PRODUCTOS ===== */}
            <Card className="p-6">
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Package className="h-4 w-4 text-cyan-400" /> Productos
                    </h2>
                    <div className="flex items-center gap-2">
                        <Badge variant="default">{proyecto.productos.length}</Badge>
                        <Button onClick={() => setModalProducto({ abierto: true, edicion: null, indice: -1 })}>
                            <Plus className="h-4 w-4" /> Agregar
                        </Button>
                    </div>
                </div>

                {proyecto.productos.length > 0 && (
                    <div className="mb-3 flex flex-col gap-2 md:flex-row">
                        <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                            <input
                                type="text"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                placeholder="Buscar por nombre, categoría o código…"
                                className="w-full rounded-xl border border-white/10 bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                            />
                        </div>
                        <select
                            value={filtroCat}
                            onChange={(e) => setFiltroCat(e.target.value)}
                            className="rounded-xl border border-white/10 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-blue-500 md:w-56"
                        >
                            <option value="">Todas las categorías</option>
                            {categoriasUsadas.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </div>
                )}

                {proyecto.productos.length === 0 ? (
                    <div className="py-12 text-center">
                        <Package className="mx-auto mb-3 h-10 w-10 text-slate-600" />
                        <p className="text-sm font-bold text-slate-300">Sin productos todavía</p>
                        <p className="mt-1 text-xs text-slate-500">
                            Usa Excel, Pegado o Manual para agregar productos
                        </p>
                    </div>
                ) : productosFiltrados.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">Sin resultados</p>
                ) : (
                    <div className="space-y-2">
                        {productosFiltrados.map(({ p, i }) => (
                            <button
                                key={i}
                                onClick={() => setModalProducto({ abierto: true, edicion: p, indice: i })}
                                className="w-full rounded-xl border border-white/10 bg-slate-800/40 p-3 text-left transition-colors hover:border-violet-400/40 hover:bg-slate-800/70"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-bold text-slate-100">{p.nombre}</p>
                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                                            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-bold text-cyan-300">
                                                {p.categoria || 'Sin categoría'}
                                            </span>
                                            {p.codigoBarras && <span className="font-mono">{p.codigoBarras}</span>}
                                            {p.stockActual !== undefined && <span>Stock: {p.stockActual}</span>}
                                        </div>
                                    </div>
                                    <span className="shrink-0 font-mono text-sm font-black text-blue-300">
                                        ${p.precioVenta.toFixed(2)}
                                    </span>
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </Card>

            {/* ===== NOTAS ===== */}
            <Card className="p-6">
                <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
                    <FileText className="h-4 w-4 text-slate-400" /> Notas del proyecto
                </h2>
                <textarea
                    value={proyecto.notas ?? ''}
                    onChange={(e) => onActualizar({ ...proyecto, notas: e.target.value })}
                    rows={3}
                    placeholder="Ej: El cliente pidió revisar precios el jueves…"
                    className="w-full resize-none rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
            </Card>

            {/* ===== FAB ===== */}
            <button
                onClick={() => setModalProducto({ abierto: true, edicion: null, indice: -1 })}
                aria-label="Agregar producto"
                className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-purple-700 text-white shadow-2xl transition-transform hover:scale-105 md:bottom-6 md:right-6"
            >
                <Plus className="h-6 w-6" />
            </button>

            {/* ===== MODAL PRODUCTO ===== */}
            {modalProducto.abierto && (
                <ModalProducto
                    producto={modalProducto.edicion}
                    categoriasExistentes={categoriasUsadas}
                    onGuardar={guardarProducto}
                    onCancelar={() => setModalProducto({ abierto: false, edicion: null, indice: -1 })}
                    onEliminar={modalProducto.indice >= 0 ? () => eliminarProducto(modalProducto.indice) : undefined}
                />
            )}

            {/* ===== MODAL ESTADO ===== */}
            <Modal
                open={estadoModalOpen}
                onClose={() => setEstadoModalOpen(false)}
                title="Estado del proyecto"
                size="md"
            >
                <div className="grid grid-cols-3 gap-3">
                    {ESTADOS_PROYECTO.map(e => (
                        <button
                            key={e.id}
                            onClick={() => cambiarEstado(e.id)}
                            className={`rounded-xl border p-4 text-center transition-colors ${proyecto.estado === e.id
                                    ? 'border-violet-400/60 bg-violet-500/15 text-violet-200'
                                    : 'border-white/10 bg-slate-800/40 text-slate-300 hover:border-violet-400/40'
                                }`}
                        >
                            <span className="block text-2xl">{e.icon}</span>
                            <span className="mt-1 block text-xs font-bold">{e.label}</span>
                        </button>
                    ))}
                </div>
            </Modal>

            {/* ===== MODAL DUPLICADOS ===== */}
            <Modal
                open={duplicadosOpen}
                onClose={() => setDuplicadosOpen(false)}
                title="Duplicados detectados"
                size="lg"
            >
                <div className="space-y-4">
                    {validacion.duplicadosCodigo.length > 0 && (
                        <div>
                            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                                Por código de barras ({validacion.duplicadosCodigo.length})
                            </p>
                            <div className="max-h-48 space-y-1.5 overflow-y-auto">
                                {validacion.duplicadosCodigo.map((d, i) => (
                                    <div key={i} className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-2.5">
                                        <p className="font-mono text-xs font-bold text-amber-200">{d.codigo}</p>
                                        <p className="mt-0.5 text-[10px] text-slate-400">
                                            {d.productos.join(' · ')}
                                        </p>
                                    </div>
                                ))}
                            </div>
                            <button
                                onClick={() => {
                                    if (!confirm('Se mantendrá solo el primer producto de cada código duplicado.\n\n¿Continuar?')) return;
                                    onActualizar(fusionarDuplicados(proyecto, 'codigo'));
                                    setDuplicadosOpen(false);
                                }}
                                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 py-2.5 text-xs font-bold text-white shadow-md transition-transform hover:-translate-y-0.5"
                            >
                                <GitMerge className="h-4 w-4" /> Fusionar por código
                            </button>
                        </div>
                    )}

                    {validacion.duplicadosNombre.length > 0 && (
                        <div>
                            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                                Por nombre ({validacion.duplicadosNombre.length})
                            </p>
                            <div className="max-h-48 space-y-1.5 overflow-y-auto">
                                {validacion.duplicadosNombre.slice(0, 10).map((d, i) => (
                                    <div key={i} className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-2.5">
                                        <p className="text-xs font-bold text-amber-200">{d.nombre}</p>
                                        <p className="mt-0.5 text-[10px] text-slate-400">
                                            Filas: {d.filas.join(', ')}
                                        </p>
                                    </div>
                                ))}
                                {validacion.duplicadosNombre.length > 10 && (
                                    <p className="text-center text-[10px] text-slate-500">
                                        +{validacion.duplicadosNombre.length - 10} más…
                                    </p>
                                )}
                            </div>
                            <button
                                onClick={() => {
                                    if (!confirm('Se mantendrá solo el primer producto de cada nombre duplicado.\n\n¿Continuar?')) return;
                                    onActualizar(fusionarDuplicados(proyecto, 'nombre'));
                                    setDuplicadosOpen(false);
                                }}
                                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 py-2.5 text-xs font-bold text-white shadow-md transition-transform hover:-translate-y-0.5"
                            >
                                <GitMerge className="h-4 w-4" /> Fusionar por nombre
                            </button>
                        </div>
                    )}
                </div>
            </Modal>

            {/* ===== PREVIEW JSON ===== */}
            {previewAbierto && (
                <VistaPreviaJSON
                    proyecto={proyecto}
                    onCerrar={() => setPreviewAbierto(false)}
                    onCompartir={() => {
                        setPreviewAbierto(false);
                        manejarCompartir();
                    }}
                />
            )}
        </div>
    );
}