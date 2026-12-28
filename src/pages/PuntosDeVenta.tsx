import { useState, useEffect } from 'react';
import {
  Store,
  Plus,
  Pencil,
  Trash2,
  MapPin,
  Phone,
  Percent,
  Package,
  Check,
  Layers,
  AlertTriangle,
  Star,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Modal, EmptyState, Select } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db } from '@/db';
import type { PuntoDeVenta, Usuario, Categoria, Producto } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

interface PuntosDeVentaProps {
  usuarioActual: Usuario;
}

export function PuntosDeVenta({ usuarioActual }: PuntosDeVentaProps) {
  // ✅ Nombres reales de tu contexto
  const { pdvActivo, modoTodos, cambiarPDV, activarModoTodos, recargarPDV } = usePDV();

  const [puntos, setPuntos] = useState<PuntoDeVenta[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cargando, setCargando] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [vistaConsolidada, setVistaConsolidada] = useState(false);

  const [form, setForm] = useState({
    nombre: '',
    direccion: '',
    telefono: '',
    impuestoPorcentaje: '10',
    activo: true,
  });

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const [pdvs, cats, prods] = await Promise.all([
        db.puntosDeVenta.toArray(),
        db.categorias.toArray(),
        db.productos.toArray(),
      ]);
      setPuntos(pdvs);
      setCategorias(cats);
      setProductos(prods);
      // 👇 Avisar a Transferencias, Sidebar, etc.
      window.dispatchEvent(new Event('pdvs-cambiados'));
    } catch (e) {
      console.error('[pdv] Error:', e);
      toast.error('Error al cargar datos');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, []);

  // Refrescar si otro componente crea/edita/borra un PDV
  useEffect(() => {
    const reload = () => { recargar(); };
    window.addEventListener('pdvs-cambiados', reload);
    return () => window.removeEventListener('pdvs-cambiados', reload);
  }, []);

  // ===== HANDLERS =====
  const abrirNuevo = () => {
    setEditId(null);
    setForm({ nombre: '', direccion: '', telefono: '', impuestoPorcentaje: '10', activo: true });
    setModalOpen(true);
  };

  const abrirEditar = (pdv: PuntoDeVenta) => {
    setEditId(pdv.id!);
    setForm({
      nombre: pdv.nombre,
      direccion: pdv.direccion ?? '',
      telefono: pdv.telefono ?? '',
      impuestoPorcentaje: String(pdv.impuestoPorcentaje ?? 0),
      activo: pdv.activo,
    });
    setModalOpen(true);
  };

  const guardar = async () => {
    if (!form.nombre.trim()) {
      toast.warn('Nombre requerido');
      return;
    }
    setGuardando(true);
    try {
      const data = {
        nombre: form.nombre.trim(),
        direccion: form.direccion.trim(),
        telefono: form.telefono.trim(),
        impuestoPorcentaje: parseFloat(form.impuestoPorcentaje) || 0,
        activo: form.activo,
      };

      if (editId) {
        await db.puntosDeVenta.update(editId, data);
        await registrarLog('pdv_editado', `PDV editado: ${data.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
        });
        toast.ok('PDV actualizado', data.nombre);
      } else {
        await db.puntosDeVenta.add({
          ...data,
          icono: '🏪',
          creadoEn: new Date(),
        });
        await registrarLog('pdv_creado', `PDV creado: ${data.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
        });
        toast.ok('PDV creado', data.nombre);
      }

      await recargar();
      // 👇 Refrescar el contexto global (Sidebar, Transferencias, etc.)
      await recargarPDV();
      setModalOpen(false);
    } catch (e: unknown) {
      toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!deleteId) return;
    try {
      const pdv = puntos.find(p => p.id === deleteId);
      if (!pdv) return;

      const ventas = await db.ventas.where('puntoDeVentaId').equals(deleteId).count();
      if (ventas > 0) {
        toast.error('No se puede eliminar', `Este PDV tiene ${ventas} ventas registradas.`);
        setDeleteId(null);
        return;
      }

      await db.puntosDeVenta.delete(deleteId);
      await registrarLog('pdv_eliminado', `PDV eliminado: ${pdv.nombre}`, {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
      });
      toast.ok('PDV eliminado');
      await recargar();
      await recargarPDV();
      setDeleteId(null);
    } catch (e: unknown) {
      toast.error('Error al eliminar', (e instanceof Error ? e.message : String(e)));
    }
  };

  const toggleActivo = async (pdv: PuntoDeVenta) => {
    try {
      await db.puntosDeVenta.update(pdv.id!, { activo: !pdv.activo });
      toast.ok(!pdv.activo ? 'PDV activado' : 'PDV desactivado', pdv.nombre);
      await recargar();
      await recargarPDV();
    } catch (e: unknown) {
      toast.error('Error al cambiar estado', (e instanceof Error ? e.message : String(e)));
    }
  };

  // ✅ Activar como PDV actual usando el contexto real
  const activarComoActual = (pdv: PuntoDeVenta) => {
    if (!pdv.activo) {
      toast.warn('PDV inactivo', 'Actívalo antes de usarlo como actual');
      return;
    }
    if (!modoTodos && pdvActivo?.id === pdv.id) {
      toast.info('Ya es el PDV actual');
      return;
    }
    cambiarPDV(pdv);
    toast.ok('PDV activo', `Ahora operas en: ${pdv.nombre}`);
  };

  const getProductosCount = (pdvId: number) =>
    productos.filter((p) => p.puntoDeVentaId === pdvId).length;

  const getCategoriasCount = (pdvId: number) =>
    categorias.filter((c) => c.puntoDeVentaId === pdvId).length;

  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Puntos de Venta" subtitle="Cargando…" icon={<Store className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  // ===== VISTA CONSOLIDADA =====
  if (vistaConsolidada) {
    const totalProductos = puntos.reduce((s, p) => s + getProductosCount(p.id!), 0);
    const totalCategorias = puntos.reduce((s, p) => s + getCategoriasCount(p.id!), 0);

    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Puntos de Venta"
          subtitle="Vista consolidada de todos los puntos de venta"
          icon={<Store className="w-5 h-5" />}
          actions={
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Layers className="w-4 h-4" />}
              onClick={() => setVistaConsolidada(false)}
            >
              Vista individual
            </Button>
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <Store className="w-5 h-5 text-slate-400" />
              </div>
              <span className="text-xs text-slate-400">Puntos de venta</span>
            </div>
            <p className="text-xl font-semibold text-white tabular-nums">{puntos.length}</p>
          </Card>
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <Check className="w-5 h-5 text-emerald-400" />
              </div>
              <span className="text-xs text-slate-400">Activos</span>
            </div>
            <p className="text-xl font-semibold text-white tabular-nums">
              {puntos.filter((p) => p.activo).length}
            </p>
          </Card>
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <Package className="w-5 h-5 text-slate-400" />
              </div>
              <span className="text-xs text-slate-400">Total productos</span>
            </div>
            <p className="text-xl font-semibold text-white tabular-nums">{totalProductos}</p>
          </Card>
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <Layers className="w-5 h-5 text-slate-400" />
              </div>
              <span className="text-xs text-slate-400">Total categorías</span>
            </div>
            <p className="text-xl font-semibold text-white tabular-nums">{totalCategorias}</p>
          </Card>
        </div>

        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-4">Inventario consolidado</h3>
          <div className="space-y-2">
            {puntos.map((pdv) => (
              <div
                key={pdv.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                    <Store className="w-4 h-4 text-slate-400" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-100">{pdv.nombre}</p>
                    <p className="text-xs text-slate-500">
                      {getProductosCount(pdv.id!)} productos · {getCategoriasCount(pdv.id!)} categorías
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={pdv.activo ? 'success' : 'danger'} dot>
                    {pdv.activo ? 'Activo' : 'Inactivo'}
                  </Badge>
                  <span className="text-xs text-slate-500">{pdv.impuestoPorcentaje}% imp.</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  // ===== VISTA INDIVIDUAL =====
  const puedeVerTodos = usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe';
  const mostrarSelector = puntos.length > 1;
  const valorSelector = modoTodos ? '__todos__' : String(pdvActivo?.id ?? '');

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Puntos de Venta"
        subtitle="Gestiona las sucursales de tu negocio"
        icon={<Store className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Layers className="w-4 h-4" />}
              onClick={() => setVistaConsolidada(true)}
              className="pdv-consolidated-button"
            >
              Vista consolidada
            </Button>
            <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
              Nuevo PDV
            </Button>
          </>
        }
      />

      {/* Selector rápido de PDV activo */}
      {mostrarSelector && (
        <Card className="mt-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Star className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-medium text-slate-200">PDV actual:</span>
            </div>
            <Select
              value={valorSelector}
              onChange={(e) => {
                const v = e.target.value;
                if (v === '__todos__') {
                  activarModoTodos();
                  toast.ok('Modo "Todos"', 'Verás datos de todos los PDVs');
                  return;
                }
                const pdv = puntos.find((p) => p.id === Number(v));
                if (pdv) activarComoActual(pdv);
              }}
              className="flex-1"
            >
              {!puntos.some((p) => p.id === pdvActivo?.id) && !modoTodos && (
                <option value="">Seleccionar PDV…</option>
              )}
              {puntos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.icono || '🏪'} {p.nombre}
                  {!p.activo ? ' (inactivo)' : ''}
                </option>
              ))}
              {puedeVerTodos && (
                <option value="__todos__">📊 Todos los PDVs</option>
              )}
            </Select>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
        {puntos.map((pdv) => {
          const esActual = !modoTodos && pdvActivo?.id === pdv.id;
          return (
            <Card
              key={pdv.id}
              hoverable
              className={cn('flex flex-col', esActual && 'ring-2 ring-blue-500/50')}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center text-2xl">
                  {pdv.icono || '🏪'}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant={pdv.activo ? 'success' : 'danger'} dot>
                    {pdv.activo ? 'Activo' : 'Inactivo'}
                  </Badge>
                  {esActual && (
                    <Badge variant="info">
                      <Star className="w-3 h-3 mr-1" />
                      Actual
                    </Badge>
                  )}
                </div>
              </div>

              <h3 className="text-base font-semibold text-white mb-1">{pdv.nombre}</h3>

              <div className="space-y-1.5 text-sm text-slate-400 flex-1">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">{pdv.direccion || 'Sin dirección'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>{pdv.telefono || 'Sin teléfono'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Percent className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Impuesto: {pdv.impuestoPorcentaje || 0}%</span>
                </div>
              </div>

              <div className="flex items-center gap-4 mt-4 pt-4 border-t border-white/10">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Package className="w-3.5 h-3.5" />
                  <span>{getProductosCount(pdv.id!)} productos</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Layers className="w-3.5 h-3.5" />
                  <span>{getCategoriasCount(pdv.id!)} categorías</span>
                </div>
              </div>

              {/* Activar como PDV actual */}
              {!esActual && pdv.activo && (
                <Button
                  size="sm"
                  fullWidth
                  className="mt-3"
                  leftIcon={<Star className="w-3.5 h-3.5" />}
                  onClick={() => activarComoActual(pdv)}
                >
                  Activar como PDV actual
                </Button>
              )}
              {esActual && (
                <div className="mt-3 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs font-medium text-blue-300">
                  <Check className="w-3.5 h-3.5" />
                  Estás operando en este PDV
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 mt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  leftIcon={<Pencil className="w-3.5 h-3.5" />}
                  onClick={() => abrirEditar(pdv)}
                >
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleActivo(pdv)}
                  className={cn(pdv.activo ? 'text-emerald-400' : 'text-slate-400')}
                >
                  {pdv.activo ? 'Desactivar' : 'Activar'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteId(pdv.id!)}
                  className="text-slate-500 hover:text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {puntos.length === 0 && (
        <Card className="mt-4">
          <EmptyState
            icon={<Store className="w-6 h-6" />}
            title="No hay puntos de venta"
            description="Crea tu primer punto de venta para empezar a gestionar inventario y ventas"
            action={
              <Button leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
                Nuevo PDV
              </Button>
            }
          />
        </Card>
      )}

      {/* Modal crear/editar */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title={editId ? 'Editar punto de venta' : 'Nuevo punto de venta'}
        description="Configura los datos básicos de la sucursal"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button onClick={guardar} disabled={!form.nombre.trim() || guardando} loading={guardando} leftIcon={!guardando && <Check className="w-4 h-4" />}>
              {editId ? 'Guardar cambios' : 'Crear PDV'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Nombre</label>
            <Input
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              placeholder="Ej: Tienda Principal"
              leftIcon={<Store className="w-4 h-4" />}
              autoFocus
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Dirección</label>
            <Input
              value={form.direccion}
              onChange={(e) => setForm({ ...form, direccion: e.target.value })}
              placeholder="Ej: Calle 23 #456, Habana"
              leftIcon={<MapPin className="w-4 h-4" />}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Teléfono</label>
              <Input
                value={form.telefono}
                onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                placeholder="+53 5555-0000"
                leftIcon={<Phone className="w-4 h-4" />}
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Impuesto (%)</label>
              <Input
                type="number"
                value={form.impuestoPorcentaje}
                onChange={(e) => setForm({ ...form, impuestoPorcentaje: e.target.value })}
                placeholder="10"
                leftIcon={<Percent className="w-4 h-4" />}
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-2">
            <span className="text-sm text-slate-300">Punto de venta activo</span>
            <button
              onClick={() => setForm({ ...form, activo: !form.activo })}
              className={cn(
                'relative w-10 h-6 rounded-full transition-colors duration-150',
                form.activo ? 'bg-blue-600' : 'bg-slate-700'
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all duration-150',
                  form.activo ? 'left-[18px]' : 'left-0.5'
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
        title="Eliminar punto de venta"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteId(null)}>Cancelar</Button>
            <Button variant="danger" onClick={eliminar} leftIcon={<Trash2 className="w-4 h-4" />}>Eliminar</Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <p className="text-sm text-slate-400">
            ¿Seguro que deseas eliminar este punto de venta? Esta acción no se puede deshacer.
            <strong className="text-slate-200"> Si tiene ventas asociadas, no se podrá eliminar.</strong>
          </p>
        </div>
      </Modal>
    </div>
  );
}