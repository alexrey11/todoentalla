import { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  Plus,
  Pencil,
  Trash2,
  Search,
  Check,
  Zap,
  Droplets,
  Home,
  Users,
  Truck,
  Car,
  Landmark,
  Wrench,
  MoreHorizontal,
  Calendar,
  TrendingDown,
  Filter,
  Banknote,
  CreditCard,
  ArrowLeftRight,
  Store,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Input, Select, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency } from '@/utils/format';
import { db } from '@/db';
import type { Gasto, CategoriaGasto, Usuario } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

// Métodos de pago válidos para gastos (no incluye fiado)
type MetodoPagoGasto = 'efectivo' | 'transferencia' | 'tarjeta';

const categoriaConfig: Record<
  CategoriaGasto,
  { label: string; icon: typeof Receipt; color: string }
> = {
  luz: { label: 'Luz', icon: Zap, color: 'text-amber-400' },
  agua: { label: 'Agua', icon: Droplets, color: 'text-blue-400' },
  alquiler: { label: 'Alquiler', icon: Home, color: 'text-slate-300' },
  salario: { label: 'Salario', icon: Users, color: 'text-emerald-400' },
  proveedor: { label: 'Proveedor', icon: Truck, color: 'text-blue-400' },
  transporte: { label: 'Transporte', icon: Car, color: 'text-slate-300' },
  impuestos: { label: 'Impuestos', icon: Landmark, color: 'text-red-400' },
  mantenimiento: { label: 'Mantenimiento', icon: Wrench, color: 'text-amber-400' },
  otros: { label: 'Otros', icon: MoreHorizontal, color: 'text-slate-400' },
};

const metodoPagoConfig: Record<
  MetodoPagoGasto,
  { label: string; icon: typeof Banknote }
> = {
  efectivo: { label: 'Efectivo', icon: Banknote },
  transferencia: { label: 'Transferencia', icon: ArrowLeftRight },
  tarjeta: { label: 'Tarjeta', icon: CreditCard },
};

interface GastosProps {
  usuarioActual: Usuario;
}

export function Gastos({ usuarioActual }: GastosProps) {
  const { pdvActivo, modoTodos } = usePDV();

  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [cargando, setCargando] = useState(true);

  const [search, setSearch] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('todas');
  const [filtroMes, setFiltroMes] = useState<string>('todos');

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [form, setForm] = useState({
    fecha: new Date().toISOString().slice(0, 10),
    categoria: 'luz' as CategoriaGasto,
    monto: '',
    descripcion: '',
    metodoPago: 'efectivo' as MetodoPagoGasto,
    notas: '',
  });

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const todos = await db.gastos.toArray();
      setGastos(
        todos.sort(
          (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
        )
      );
    } catch (e: unknown) {
      console.error('[gastos] Error:', e);
      toast.error('Error al cargar gastos');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, []);

  // ===== FILTRAR POR PDV =====
  const gastosPDV = useMemo(() => {
    if (modoTodos || !pdvActivo?.id) return gastos;
    return gastos.filter((g) => g.puntoDeVentaId === pdvActivo.id);
  }, [gastos, pdvActivo, modoTodos]);

  // ===== HANDLERS =====
  const abrirNuevo = () => {
    setEditId(null);
    setForm({
      fecha: new Date().toISOString().slice(0, 10),
      categoria: 'luz',
      monto: '',
      descripcion: '',
      metodoPago: 'efectivo',
      notas: '',
    });
    setModalOpen(true);
  };

  const abrirEditar = (g: Gasto) => {
    setEditId(g.id!);
    setForm({
      fecha: new Date(g.fecha).toISOString().slice(0, 10),
      categoria: g.categoria,
      monto: String(g.monto),
      descripcion: g.descripcion ?? '',
      metodoPago: ((g.metodoPago ?? 'efectivo') as MetodoPagoGasto),
      notas: g.notas ?? '',
    });
    setModalOpen(true);
  };

  const guardar = async () => {
    if (!form.monto || parseFloat(form.monto) <= 0) {
      toast.warn('Monto inválido');
      return;
    }
    if (!pdvActivo?.id && !editId) {
      toast.error('Sin punto de venta');
      return;
    }

    setGuardando(true);
    try {
      const monto = parseFloat(form.monto);

      if (editId) {
        const original = gastos.find((g) => g.id === editId);
        if (!original) {
          toast.error('Gasto no encontrado');
          return;
        }

        await db.gastos.update(editId, {
          fecha: new Date(form.fecha),
          categoria: form.categoria,
          monto,
          descripcion: form.descripcion.trim(),
          metodoPago: form.metodoPago,
          notas: form.notas.trim() || undefined,
        });
        await registrarLog(
          'gasto_editado',
          `Gasto editado: ${categoriaConfig[form.categoria].label}`,
          {
            usuarioId: usuarioActual.id,
            usuarioNombre: usuarioActual.nombre,
            detalles: `$${monto.toFixed(2)}`,
          }
        );
        toast.ok('Gasto actualizado', formatCurrency(monto));
      } else {
        await db.gastos.add({
          fecha: new Date(form.fecha),
          categoria: form.categoria,
          monto,
          descripcion: form.descripcion.trim(),
          puntoDeVentaId: pdvActivo!.id!,
          puntoDeVentaNombre: pdvActivo!.nombre,
          registradoPor: usuarioActual.nombre,
          registradoPorId: usuarioActual.id!,
          metodoPago: form.metodoPago,
          notas: form.notas.trim() || undefined,
        });
        await registrarLog(
          'gasto_creado',
          `Gasto: ${categoriaConfig[form.categoria].label}`,
          {
            usuarioId: usuarioActual.id,
            usuarioNombre: usuarioActual.nombre,
            detalles: `$${monto.toFixed(2)} · ${form.descripcion || 'Sin descripción'
              }`,
          }
        );
        toast.ok('Gasto registrado', formatCurrency(monto));
      }

      await recargar();
      setModalOpen(false);
    } catch (e: unknown) {
      console.error('[gastos] Error guardando:', e);
      toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!deleteId) return;
    try {
      const g = gastos.find((x) => x.id === deleteId);
      await db.gastos.delete(deleteId);
      await registrarLog(
        'gasto_eliminado',
        `Gasto eliminado: ${g ? categoriaConfig[g.categoria].label : ''}`,
        {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
          detalles: g ? `$${g.monto.toFixed(2)}` : undefined,
        }
      );
      toast.ok('Gasto eliminado');
      await recargar();
      setDeleteId(null);
    } catch (e: unknown) {
      console.error('[gastos] Error eliminando:', e);
      toast.error('Error al eliminar', (e instanceof Error ? e.message : String(e)));
    }
  };

  // ===== CÁLCULOS =====
  const gastosFiltrados = useMemo(() => {
    let lista = gastosPDV;
    if (filtroCategoria !== 'todas') {
      lista = lista.filter((g) => g.categoria === filtroCategoria);
    }
    if (filtroMes !== 'todos') {
      lista = lista.filter((g) => {
        const fecha = new Date(g.fecha);
        const ym = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(
          2,
          '0'
        )}`;
        return ym === filtroMes;
      });
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      lista = lista.filter(
        (g) =>
          g.descripcion.toLowerCase().includes(q) ||
          categoriaConfig[g.categoria].label.toLowerCase().includes(q)
      );
    }
    return lista;
  }, [gastosPDV, filtroCategoria, filtroMes, search]);

  const totalMes = useMemo(() => {
    const ahora = new Date();
    const ym = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(
      2,
      '0'
    )}`;
    return gastosPDV
      .filter((g) => {
        const fecha = new Date(g.fecha);
        const gym = `${fecha.getFullYear()}-${String(
          fecha.getMonth() + 1
        ).padStart(2, '0')}`;
        return gym === ym;
      })
      .reduce((s, g) => s + g.monto, 0);
  }, [gastosPDV]);

  const totalFiltrado = gastosFiltrados.reduce((s, g) => s + g.monto, 0);

  const desgloseCategoria = useMemo(() => {
    const grupos: Record<string, number> = {};
    gastosFiltrados.forEach((g) => {
      grupos[g.categoria] = (grupos[g.categoria] || 0) + g.monto;
    });
    return Object.entries(grupos)
      .sort(([, a], [, b]) => b - a)
      .map(([cat, monto]) => ({
        categoria: cat as CategoriaGasto,
        monto,
        pct: totalFiltrado > 0 ? (monto / totalFiltrado) * 100 : 0,
      }));
  }, [gastosFiltrados, totalFiltrado]);

  const meses = useMemo(() => {
    const set = new Set(
      gastosPDV.map((g) => {
        const fecha = new Date(g.fecha);
        return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(
          2,
          '0'
        )}`;
      })
    );
    return Array.from(set).sort().reverse();
  }, [gastosPDV]);

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Gastos"
          subtitle="Cargando…"
          icon={<Receipt className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo && !modoTodos) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Gastos"
          subtitle="Selecciona un punto de venta"
          icon={<Receipt className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              Sin punto de venta
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              Selecciona un punto de venta en el sidebar para gestionar sus gastos.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Gastos"
        subtitle={
          modoTodos
            ? 'Todos los puntos de venta'
            : pdvActivo?.nombre.replace(/^[^\s]+\s/, '') ?? 'Gastos del negocio'
        }
        icon={<Receipt className="w-5 h-5" />}
        actions={
          <Button
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={abrirNuevo}
            disabled={!pdvActivo}
          >
            Nuevo gasto
          </Button>
        }
      />

      {/* KPIs */}
      <div className="mobile-kpi-grid gastos-kpis grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <Receipt className="w-5 h-5 text-slate-400" />
            </div>
            <span className="text-xs text-slate-400">Total del mes</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">
            {formatCurrency(totalMes)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {new Date().toLocaleDateString('es', {
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <TrendingDown className="w-5 h-5 text-red-400" />
            </div>
            <span className="text-xs text-slate-400">Total filtrado</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">
            {formatCurrency(totalFiltrado)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {gastosFiltrados.length} gasto{gastosFiltrados.length !== 1 ? 's' : ''}
          </p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <Calendar className="w-5 h-5 text-slate-400" />
            </div>
            <span className="text-xs text-slate-400">Categoría mayor</span>
          </div>
          {desgloseCategoria.length > 0 ? (
            <>
              <p className="text-xl font-semibold text-white">
                {categoriaConfig[desgloseCategoria[0].categoria].label}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {formatCurrency(desgloseCategoria[0].monto)}
              </p>
            </>
          ) : (
            <p className="text-xl font-semibold text-slate-600">—</p>
          )}
        </Card>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-4">
        <div className="sm:col-span-2 lg:col-span-2">
          <Input
            type="text"
            placeholder="Buscar gasto..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
        <div>
          <Select
            value={filtroCategoria}
            onChange={(e) => setFiltroCategoria(e.target.value)}
          >
            <option value="todas">Todas las categorías</option>
            {Object.entries(categoriaConfig).map(([key, cfg]) => (
              <option key={key} value={key}>
                {cfg.label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Select
            value={filtroMes}
            onChange={(e) => setFiltroMes(e.target.value)}
          >
            <option value="todos">Todos los meses</option>
            {meses.map((m) => (
              <option key={m} value={m}>
                {new Date(m + '-01').toLocaleDateString('es', {
                  month: 'long',
                  year: 'numeric',
                })}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        {/* Lista de gastos */}
        <div className="lg:col-span-2">
          <Card padding="sm">
            {gastosFiltrados.length > 0 ? (
              <div className="mobile-card-table mobile-card-table--expenses overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">
                        Fecha
                      </th>
                      <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">
                        Categoría
                      </th>
                      <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3 hidden md:table-cell">
                        Descripción
                      </th>
                      <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">
                        Monto
                      </th>
                      <th className="text-center text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {gastosFiltrados.map((g) => {
                      const cfg = categoriaConfig[g.categoria];
                      const Icon = cfg.icon;
                      const metodoCfg =
                        metodoPagoConfig[
                        (g.metodoPago as MetodoPagoGasto) ?? 'efectivo'
                        ] ?? metodoPagoConfig.efectivo;
                      const MetodoIcon = metodoCfg.icon;
                      return (
                        <tr
                          key={g.id}
                          className="hover:bg-white/5 transition-colors duration-100"
                        >
                          <td className="py-3 px-3 text-xs text-slate-400 whitespace-nowrap">
                            {new Date(g.fecha).toLocaleDateString('es', {
                              day: '2-digit',
                              month: 'short',
                            })}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <Icon className={cn('w-4 h-4', cfg.color)} />
                              <span className="text-sm text-slate-200">
                                {cfg.label}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-sm text-slate-400 max-w-xs truncate hidden md:table-cell">
                            <div className="flex items-center gap-1">
                              <MetodoIcon className="w-3 h-3 text-slate-600 shrink-0" />
                              <span className="truncate">
                                {g.descripcion || '—'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right text-sm font-medium text-white tabular-nums whitespace-nowrap">
                            {formatCurrency(g.monto)}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => abrirEditar(g)}
                                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-100 hover:bg-white/5 transition-colors duration-150"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeleteId(g.id!)}
                                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-red-400 hover:bg-white/5 transition-colors duration-150"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={<Receipt className="w-6 h-6" />}
                title="No hay gastos"
                description="Registra tu primer gasto para llevar el control"
                action={
                  !search &&
                  filtroCategoria === 'todas' &&
                  filtroMes === 'todos' && (
                    <Button
                      leftIcon={<Plus className="w-4 h-4" />}
                      onClick={abrirNuevo}
                    >
                      Nuevo gasto
                    </Button>
                  )
                }
              />
            )}
          </Card>
        </div>

        {/* Desglose por categoría */}
        <div>
          <Card>
            <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400" />
              Desglose por categoría
            </h3>
            {desgloseCategoria.length > 0 ? (
              <div className="space-y-3">
                {desgloseCategoria.map(({ categoria, monto, pct }) => {
                  const cfg = categoriaConfig[categoria];
                  const Icon = cfg.icon;
                  return (
                    <div key={categoria}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <Icon className={cn('w-4 h-4', cfg.color)} />
                          <span className="text-sm text-slate-200">
                            {cfg.label}
                          </span>
                        </div>
                        <span className="text-sm font-medium text-white tabular-nums">
                          {formatCurrency(monto)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs text-slate-500 mt-0.5 block text-right tabular-nums">
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-slate-500 text-center py-4">
                Sin datos para mostrar
              </p>
            )}
          </Card>
        </div>
      </div>

      {/* Modal crear/editar */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title={editId ? 'Editar gasto' : 'Nuevo gasto'}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalOpen(false)}
              disabled={guardando}
            >
              Cancelar
            </Button>
            <Button
              onClick={guardar}
              disabled={!form.monto || parseFloat(form.monto) <= 0 || guardando}
              loading={guardando}
              leftIcon={!guardando && <Check className="w-4 h-4" />}
            >
              {editId ? 'Guardar' : 'Crear'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Fecha</label>
              <Input
                type="date"
                value={form.fecha}
                onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                leftIcon={<Calendar className="w-4 h-4" />}
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Monto (CUP)
              </label>
              <Input
                type="number"
                value={form.monto}
                onChange={(e) => setForm({ ...form, monto: e.target.value })}
                placeholder="0"
                className="tabular-nums"
                leftIcon={<Receipt className="w-4 h-4" />}
                autoFocus
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Categoría</label>
            <Select
              value={form.categoria}
              onChange={(e) =>
                setForm({ ...form, categoria: e.target.value as CategoriaGasto })
              }
            >
              {Object.entries(categoriaConfig).map(([key, cfg]) => (
                <option key={key} value={key}>
                  {cfg.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              Método de pago
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['efectivo', 'transferencia', 'tarjeta'] as const).map((m) => {
                const cfg = metodoPagoConfig[m];
                const Icon = cfg.icon;
                const active = form.metodoPago === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setForm({ ...form, metodoPago: m })}
                    className={cn(
                      'flex flex-col items-center gap-1 h-16 rounded-lg border transition-colors duration-150',
                      active
                        ? 'bg-blue-600/10 border-blue-500 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-400 hover:text-slate-100'
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-xs font-medium">{cfg.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              Descripción
            </label>
            <Input
              value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
              placeholder="Ej: Recibo eléctrico de octubre"
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              Notas (opcional)
            </label>
            <Input
              value={form.notas}
              onChange={(e) => setForm({ ...form, notas: e.target.value })}
              placeholder="Referencia, número de factura, etc."
            />
          </div>
        </div>
      </Modal>

      {/* Modal eliminar */}
      <Modal
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        title="Eliminar gasto"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={eliminar}
              leftIcon={<Trash2 className="w-4 h-4" />}
            >
              Eliminar
            </Button>
          </>
        }
      >
        {(() => {
          const g = gastos.find((x) => x.id === deleteId);
          return (
            <div className="space-y-2">
              <p className="text-sm text-slate-400">
                ¿Eliminar este gasto de{' '}
                <strong className="text-slate-200">
                  {g ? formatCurrency(g.monto) : ''}
                </strong>
                ?
              </p>
              {g && (
                <p className="text-xs text-slate-500">
                  {categoriaConfig[g.categoria].label}
                  {g.descripcion && ` · ${g.descripcion}`}
                </p>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}