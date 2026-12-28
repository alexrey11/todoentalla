import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeftRight,
  Search,
  ArrowDownToLine,
  ArrowUpFromLine,
  SlidersHorizontal,
  AlertTriangle,
  ClipboardCheck,
  Calendar,
  PackagePlus,
  RotateCcw,
  Store,
  Plus,
  Check,
} from 'lucide-react';
import { PageHeader } from '@/layout/PageHeader';
import { Card, Badge, Input, Select, EmptyState, Button, Modal } from '@/components/ui';
import { cn } from '@/utils/cn';
import { db, stockTotalProducto, permiteFracciones } from '@/db';
import type { MovimientoInventario, Producto } from '@/db';
type TipoMovimiento = MovimientoInventario['tipo'];
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';

type BadgeVariant = 'default' | 'success' | 'danger' | 'warning' | 'info';

const tipoConfig: Record<
  TipoMovimiento,
  { label: string; variant: BadgeVariant; icon: typeof ArrowDownToLine }
> = {
  entrada: { label: 'Entrada', variant: 'success', icon: ArrowDownToLine },
  salida: { label: 'Salida', variant: 'danger', icon: ArrowUpFromLine },
  ajuste: { label: 'Ajuste', variant: 'info', icon: SlidersHorizontal },
  perdida: { label: 'Pérdida', variant: 'danger', icon: AlertTriangle },
  devolucion: { label: 'Devolución', variant: 'warning', icon: RotateCcw },
  transferencia_salida: { label: 'Transf. Salida', variant: 'info', icon: ArrowLeftRight },
  transferencia_entrada: { label: 'Transf. Entrada', variant: 'info', icon: ArrowLeftRight },
  compra: { label: 'Compra', variant: 'success', icon: PackagePlus },
  conteo: { label: 'Conteo', variant: 'warning', icon: ClipboardCheck },
};

const filtroOpciones: { value: string; label: string }[] = [
  { value: 'todos', label: 'Todos los tipos' },
  { value: 'entrada', label: 'Entradas' },
  { value: 'salida', label: 'Salidas' },
  { value: 'ajuste', label: 'Ajustes' },
  { value: 'perdida', label: 'Pérdidas' },
  { value: 'devolucion', label: 'Devoluciones' },
  { value: 'compra', label: 'Compras' },
  { value: 'conteo', label: 'Conteos' },
];

// Tipos donde la cantidad ingresada SUMA stock
const TIPOS_ENTRADA: TipoMovimiento[] = ['entrada', 'compra', 'devolucion', 'transferencia_entrada'];
// Tipos donde la cantidad ingresada FIJA el stock final (ajuste / conteo físico)
const TIPOS_AJUSTE: TipoMovimiento[] = ['ajuste', 'conteo'];

interface MovimientosInventarioProps {
  /** Nombre del usuario que registra. Si no se pasa, se usa "Sistema". */
  usuarioNombre?: string;
}

export function MovimientosInventario({ usuarioNombre = 'Sistema' }: MovimientosInventarioProps) {
  const { pdvActivo, modoTodos } = usePDV();

  const [movimientos, setMovimientos] = useState<MovimientoInventario[]>([]);
  const [cargando, setCargando] = useState(true);
  const [search, setSearch] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState('todos');

  // Modal nuevo movimiento
  const [modalOpen, setModalOpen] = useState(false);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const [form, setForm] = useState<{
    productoId: string;
    varianteId: string;
    tipo: TipoMovimiento;
    cantidad: string;
    motivo: string;
  }>({
    productoId: '',
    varianteId: '',
    tipo: 'entrada',
    cantidad: '',
    motivo: '',
  });

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const todos = await db.movimientosInventario.toArray();
      setMovimientos(
        todos.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
      );
    } catch (e) {
      console.error('[movimientos] Error:', e);
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, []);

  // ===== FILTROS =====
  const movimientosPDV = useMemo(() => {
    if (modoTodos || !pdvActivo?.id) return movimientos;
    return movimientos.filter((m) => m.puntoDeVentaId === pdvActivo.id);
  }, [movimientos, pdvActivo, modoTodos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movimientosPDV.filter((m) => {
      const matchTipo = tipoFiltro === 'todos' || m.tipo === tipoFiltro;
      const matchSearch =
        !q ||
        m.productoNombre.toLowerCase().includes(q) ||
        (m.varianteNombre ?? '').toLowerCase().includes(q) ||
        m.motivo.toLowerCase().includes(q);
      return matchTipo && matchSearch;
    });
  }, [movimientosPDV, search, tipoFiltro]);

  const totalPorTipo = useMemo(() => {
    const counts: Record<string, number> = {};
    movimientosPDV.forEach((m) => {
      counts[m.tipo] = (counts[m.tipo] || 0) + 1;
    });
    return counts;
  }, [movimientosPDV]);

  // ===== MODAL NUEVO MOVIMIENTO =====
  const abrirModal = async () => {
    if (!pdvActivo?.id) {
      toast.warn('Selecciona un punto de venta primero');
      return;
    }
    try {
      const prods = await db.productos
        .where('puntoDeVentaId')
        .equals(pdvActivo.id)
        .toArray();
      setProductos(prods.sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setForm({ productoId: '', varianteId: '', tipo: 'entrada', cantidad: '', motivo: '' });
      setModalOpen(true);
    } catch (e: unknown) {
      toast.error('Error al cargar productos', (e instanceof Error ? e.message : String(e)));
    }
  };

  const productoSeleccionado = productos.find((p) => p.id === Number(form.productoId));
  const varianteSeleccionada = productoSeleccionado?.variantes?.find(v => v.id === form.varianteId);
  const esTipoAjuste = TIPOS_AJUSTE.includes(form.tipo);
  const esTipoEntrada = TIPOS_ENTRADA.includes(form.tipo);
  const stockActualSel = productoSeleccionado
    ? (productoSeleccionado.tieneVariantes ? (varianteSeleccionada?.stockActual ?? stockTotalProducto(productoSeleccionado)) : productoSeleccionado.stockActual)
    : 0;
  const cantInputNum = parseFloat(form.cantidad || '0') || 0;

  // Preview del stock resultante
  const stockResultante = !productoSeleccionado
    ? null
    : esTipoAjuste
      ? cantInputNum
      : esTipoEntrada
        ? stockActualSel + cantInputNum
        : Math.max(0, stockActualSel - cantInputNum);

  const guardarMovimiento = async () => {
    if (!pdvActivo?.id) return;
    if (!form.productoId || !form.cantidad.trim() || !form.motivo.trim()) {
      toast.warn('Completa todos los campos');
      return;
    }
    if (!Number.isFinite(cantInputNum) || cantInputNum < 0 || (!esTipoAjuste && cantInputNum <= 0)) {
      toast.error('Cantidad inválida', 'Introduce una cantidad válida y mayor que cero');
      return;
    }
    if (guardandoRef.current) return;

    setGuardando(true);
    guardandoRef.current = true;
    try {
      const prod = productoSeleccionado;
      if (!prod) throw new Error('Producto no encontrado');
      if (prod.tieneVariantes && !varianteSeleccionada) throw new Error('Selecciona una variante del producto');
      if (!permiteFracciones(prod.unidadMedida) && !Number.isInteger(cantInputNum)) throw new Error('Esta unidad de medida solo admite cantidades enteras');

      await db.transaction('rw', db.productos, db.movimientosInventario, async () => {
        const actualizado = await db.productos.get(prod.id!);
        if (!actualizado || actualizado.puntoDeVentaId !== pdvActivo.id) throw new Error('El producto ya no está disponible en este punto de venta');
        const variante = form.varianteId ? actualizado.variantes?.find(v => v.id === form.varianteId) : undefined;
        if (actualizado.tieneVariantes && !variante) throw new Error('La variante seleccionada ya no existe');

        const stockAnterior = actualizado.tieneVariantes
          ? (variante?.stockActual ?? 0)
          : actualizado.stockActual;
        let cantidadFirmada: number;
        let stockNuevo: number;
        if (esTipoAjuste) {
          stockNuevo = cantInputNum;
          cantidadFirmada = stockNuevo - stockAnterior;
          if (cantidadFirmada === 0) throw new Error('Sin cambios: el stock ya tiene ese valor');
        } else if (esTipoEntrada) {
          cantidadFirmada = cantInputNum;
          stockNuevo = stockAnterior + cantInputNum;
        } else {
          if (cantInputNum > stockAnterior) throw new Error(`Stock insuficiente. Disponible: ${stockAnterior}`);
          cantidadFirmada = -cantInputNum;
          stockNuevo = stockAnterior - cantInputNum;
        }

        if (actualizado.tieneVariantes && variante) {
          const variantesActualizadas = (actualizado.variantes ?? []).map(v =>
            v.id === variante.id ? { ...v, stockActual: stockNuevo } : v
          );
          await db.productos.update(actualizado.id!, {
            variantes: variantesActualizadas,
            stockActual: variantesActualizadas.reduce((suma, v) => suma + v.stockActual, 0),
          });
        } else {
          await db.productos.update(actualizado.id!, { stockActual: stockNuevo });
        }
        await db.movimientosInventario.add({
          productoId: actualizado.id!,
          productoNombre: actualizado.nombre,
          tipo: form.tipo,
          cantidad: cantidadFirmada,
          motivo: form.motivo.trim(),
          fecha: new Date(),
          realizadoPor: usuarioNombre,
          stockAnterior,
          stockNuevo,
          puntoDeVentaId: pdvActivo.id,
          ...(variante ? { varianteId: variante.id, varianteNombre: variante.nombre } : {}),
        });
      });

      // 3. Avisar al resto de la app
      window.dispatchEvent(new Event('productos-cambiados'));

      toast.ok('Movimiento registrado', `${prod.nombre}: ${tipoConfig[form.tipo].label}`);
      setModalOpen(false);
      await recargar();
    } catch (e: unknown) {
      toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  if (cargando) {
    return (
      <div className="app-inventory animate-fade-in">
        <PageHeader title="Movimientos" subtitle="Cargando…" icon={<ArrowLeftRight className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  if (!pdvActivo && !modoTodos) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Movimientos" subtitle="Selecciona un PDV" icon={<ArrowLeftRight className="w-5 h-5" />} />
        <Card className="mt-4 flex flex-col items-center justify-center py-16 text-center">
          <Store className="w-8 h-8 text-slate-500 mb-4" />
          <h3 className="text-base font-semibold text-slate-100">Sin punto de venta</h3>
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Movimientos de inventario"
        subtitle={pdvActivo?.nombre.replace(/^[^\s]+\s/, '') ?? 'Todos los puntos de venta'}
        icon={<ArrowLeftRight className="w-5 h-5" />}
        actions={
          <Button
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={abrirModal}
            disabled={modoTodos || !pdvActivo?.id}
            title={modoTodos ? 'Selecciona un PDV para registrar movimientos' : undefined}
          >
            Nuevo movimiento
          </Button>
        }
      />

      {/* KPIs por tipo */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6">
        {(['entrada', 'salida', 'ajuste', 'perdida', 'compra', 'conteo'] as TipoMovimiento[]).map((tipo) => {
          const cfg = tipoConfig[tipo];
          const Icon = cfg.icon;
          return (
            <Card key={tipo} padding="sm">
              <div className="flex flex-col gap-2">
                <div
                  className={cn(
                    'w-8 h-8 rounded-lg border flex items-center justify-center',
                    cfg.variant === 'success' && 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
                    cfg.variant === 'danger' && 'bg-red-500/10 border-red-500/20 text-red-400',
                    cfg.variant === 'warning' && 'bg-amber-500/10 border-amber-500/20 text-amber-400',
                    cfg.variant === 'info' && 'bg-blue-500/10 border-blue-500/20 text-blue-400',
                    cfg.variant === 'default' && 'bg-slate-800 border-white/10 text-slate-300'
                  )}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-lg font-semibold text-white">{totalPorTipo[tipo] || 0}</p>
                  <p className="text-xs text-slate-500 font-medium">{cfg.label}</p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6">
        <div className="sm:col-span-2">
          <Input
            placeholder="Buscar por producto o motivo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
        <div>
          <Select value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value)}>
            {filtroOpciones.map((op) => (
              <option key={op.value} value={op.value}>{op.label}</option>
            ))}
          </Select>
        </div>
      </div>

      {/* Table */}
      <Card padding="sm" className="mt-4 overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight className="w-6 h-6" />}
            title="Sin movimientos"
            description="No se encontraron movimientos con los filtros aplicados."
          />
        ) : (
          <div className="mobile-card-table mobile-card-table--inventory overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 text-left">
                  <th className="py-3 px-3 text-xs font-semibold text-slate-400">Tipo</th>
                  <th className="py-3 px-3 text-xs font-semibold text-slate-400">Producto</th>
                  <th className="py-3 px-3 text-xs font-semibold text-slate-400 text-right">Stock</th>
                  <th className="py-3 px-3 text-xs font-semibold text-slate-400">Motivo</th>
                  <th className="py-3 px-3 text-xs font-semibold text-slate-400 text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {filtered.map((mov) => {
                  const cfg = tipoConfig[mov.tipo] ?? tipoConfig.ajuste;
                  const Icon = cfg.icon;
                  return (
                    <tr key={mov.id} className="hover:bg-white/5 transition-colors duration-150">
                      <td className="py-3 px-3">
                        <Badge variant={cfg.variant}>
                          <Icon className="w-3 h-3 mr-1" />
                          {cfg.label}
                        </Badge>
                      </td>
                      <td className="py-3 px-3">
                        <span className="text-sm font-medium text-slate-100">{mov.productoNombre}{mov.varianteNombre ? ` · ${mov.varianteNombre}` : ''}</span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span
                          className={cn(
                            'text-sm font-semibold',
                            mov.cantidad > 0 && 'text-emerald-400',
                            mov.cantidad < 0 && 'text-red-400',
                            mov.cantidad === 0 && 'text-slate-400'
                          )}
                        >
                          {mov.cantidad > 0 ? '+' : ''}
                          {mov.cantidad}
                        </span>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {mov.stockAnterior} → {mov.stockNuevo}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span className="text-xs text-slate-400 truncate max-w-[200px] block">{mov.motivo}</span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center gap-1.5 justify-end text-xs text-slate-400">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          <span>{new Date(mov.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal nuevo movimiento */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title="Nuevo movimiento"
        description={pdvActivo?.nombre}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button
              onClick={guardarMovimiento}
              loading={guardando}
              leftIcon={!guardando ? <Check className="w-4 h-4" /> : undefined}
              disabled={!form.productoId || !form.cantidad || !form.motivo.trim() || (!!productoSeleccionado?.tieneVariantes && !form.varianteId)}
            >
              {guardando ? 'Guardando…' : 'Registrar'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Producto</label>
            <Select
              value={form.productoId}
              onChange={(e) => setForm({ ...form, productoId: e.target.value, varianteId: '' })}
            >
              <option value="">Seleccionar producto…</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} (stock: {stockTotalProducto(p)})
                </option>
              ))}
            </Select>
          </div>

          {productoSeleccionado?.tieneVariantes && (
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Variante</label>
              <Select value={form.varianteId} onChange={(e) => setForm({ ...form, varianteId: e.target.value })}>
                <option value="">Seleccionar variante…</option>
                {(productoSeleccionado.variantes ?? []).map(v => <option key={v.id} value={v.id}>{v.nombre} (stock: {v.stockActual})</option>)}
              </Select>
            </div>
          )}

          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Tipo de movimiento</label>
            <Select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoMovimiento })}
            >
              <option value="entrada">Entrada (suma al stock)</option>
              <option value="compra">Compra (suma al stock)</option>
              <option value="devolucion">Devolución (suma al stock)</option>
              <option value="salida">Salida (resta del stock)</option>
              <option value="perdida">Pérdida (resta del stock)</option>
              <option value="ajuste">Ajuste (fija stock final)</option>
              <option value="conteo">Conteo físico (fija stock final)</option>
            </Select>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              {esTipoAjuste ? 'Stock final (nuevo valor)' : 'Cantidad'}
            </label>
            <Input
              type="number"
              step={productoSeleccionado && permiteFracciones(productoSeleccionado.unidadMedida) ? 'any' : 1}
              value={form.cantidad}
              onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
              placeholder="0"
              className="tabular-nums"
              autoFocus
            />
            {productoSeleccionado && form.cantidad && stockResultante !== null && (
              <p
                className={cn(
                  'text-xs mt-1.5',
                  esTipoAjuste ? 'text-blue-400' : esTipoEntrada ? 'text-emerald-400' : 'text-red-400'
                )}
              >
                Stock: <strong>{stockActualSel}</strong> → <strong>{stockResultante}</strong>
              </p>
            )}
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Motivo</label>
            <Input
              value={form.motivo}
              onChange={(e) => setForm({ ...form, motivo: e.target.value })}
              placeholder="Ej: Reposición de stock, conteo físico, merma…"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}