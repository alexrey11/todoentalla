import { useState, useEffect, useMemo, useRef } from 'react';
import {
  RotateCcw,
  Plus,
  Search,
  Calendar,
  Package,
  DollarSign,
  Check,
  Filter,
  Store,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Select, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency } from '@/utils/format';
import { db, permiteFracciones } from '@/db';
import type { Venta, Producto, Devolucion, Usuario } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

const motivosDevolucion = [
  'Producto defectuoso',
  'Producto vencido',
  'Error de venta',
  'Cliente insatisfecho',
  'Producto incorrecto',
  'Otro',
];

interface DevolucionesProps {
  usuarioActual: Usuario;
}

/** Genera un resumen legible de los productos de una venta */
function resumenVenta(v: Venta): string {
  if (!v.items || v.items.length === 0) return 'Sin productos';
  const visibles = v.items.slice(0, 2).map((it) => `${it.cantidad}x ${it.productoNombre}${it.varianteNombre ? ` · ${it.varianteNombre}` : ''}`);
  const resto = v.items.length - visibles.length;
  return visibles.join(', ') + (resto > 0 ? ` +${resto} más` : '');
}

export function Devoluciones({ usuarioActual }: DevolucionesProps) {
  const { pdvActivo, modoTodos } = usePDV();

  const [devoluciones, setDevoluciones] = useState<Devolucion[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [cargando, setCargando] = useState(true);

  const [search, setSearch] = useState('');
  const [filtroMotivo, setFiltroMotivo] = useState<string>('todos');
  const [filtroFecha, setFiltroFecha] = useState<string>('todos');

  const [modalOpen, setModalOpen] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);

  const [form, setForm] = useState({
    ventaId: '',
    itemIndex: '',
    cantidad: '',
    motivo: '',
  });

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const [devs, vts] = await Promise.all([
        db.devoluciones.toArray(),
        db.ventas.toArray(),
      ]);
      setDevoluciones(devs.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()));
      setVentas(vts.filter(v => v.estado === 'completada'));
    } catch (e) {
      console.error('[devoluciones] Error:', e);
      toast.error('Error al cargar datos');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, [pdvActivo?.id]);

  // ===== DERIVADOS =====
  const devolucionesPDV = useMemo(() => {
    if (modoTodos || !pdvActivo?.id) return devoluciones;
    return devoluciones.filter(d => d.puntoDeVentaId === pdvActivo.id);
  }, [devoluciones, pdvActivo, modoTodos]);

  const cantidadDevuelta = (ventaId: number, item: NonNullable<Venta['items']>[number], itemIndex: number) =>
    devoluciones.filter(d => d.ventaId === ventaId && (
      d.itemIndex !== undefined
        ? d.itemIndex === itemIndex
        : d.productoId === item.productoId && d.varianteId === item.varianteId
    )).reduce((total, d) => total + d.cantidad, 0);

  const cantidadDisponible = (venta: Venta, item: NonNullable<Venta['items']>[number], itemIndex: number) =>
    Math.max(0, item.cantidad - cantidadDevuelta(venta.id!, item, itemIndex));

  const ventasDisponibles = useMemo(() => ventas
    .filter(v => (!pdvActivo || v.puntoDeVentaId === pdvActivo.id) && !!v.items?.some((item, idx) => cantidadDisponible(v, item, idx) > 0))
    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()), [ventas, devoluciones, pdvActivo]);

  const ventaSeleccionada = useMemo(
    () => ventas.find((v) => v.id === Number(form.ventaId)),
    [form.ventaId, ventas]
  );

  const itemSeleccionado = useMemo(() => {
    if (!ventaSeleccionada || !form.itemIndex || !ventaSeleccionada.items) return null;
    return ventaSeleccionada.items[parseInt(form.itemIndex, 10)] ?? null;
  }, [ventaSeleccionada, form.itemIndex]);

  const itemIndexSeleccionado = form.itemIndex === '' ? -1 : Number(form.itemIndex);
  const cantidadDisponibleSeleccionada = ventaSeleccionada && itemSeleccionado && itemIndexSeleccionado >= 0
    ? cantidadDisponible(ventaSeleccionada, itemSeleccionado, itemIndexSeleccionado)
    : 0;
  const cantidadSolicitada = Number(form.cantidad);
  const formValido = !!form.ventaId && form.itemIndex !== '' && !!itemSeleccionado &&
    Number.isFinite(cantidadSolicitada) && cantidadSolicitada > 0 &&
    cantidadSolicitada <= cantidadDisponibleSeleccionada &&
    ((itemSeleccionado.permiteFracciones ?? permiteFracciones(itemSeleccionado.unidadMedida)) || Number.isInteger(cantidadSolicitada)) &&
    !!form.motivo;

  const devolucionesFiltradas = useMemo(() => {
    let lista = devolucionesPDV;
    if (filtroMotivo !== 'todos') lista = lista.filter((d) => d.motivo === filtroMotivo);
    if (filtroFecha !== 'todos') lista = lista.filter((d) => { const fecha = new Date(d.fecha); const clave = `${fecha.getFullYear()}-${String(fecha.getMonth()+1).padStart(2,'0')}-${String(fecha.getDate()).padStart(2,'0')}`; return clave === filtroFecha; });
    if (search.trim()) {
      const q = search.toLowerCase();
      lista = lista.filter(
        (d) =>
          d.productoNombre.toLowerCase().includes(q) ||
          (d.varianteNombre ?? '').toLowerCase().includes(q) ||
          d.motivo.toLowerCase().includes(q) ||
          String(d.ventaId).includes(q)
      );
    }
    return lista;
  }, [devolucionesPDV, filtroMotivo, filtroFecha, search]);

  const totalReembolsado = devolucionesPDV.reduce((s, d) => s + d.montoReembolsado, 0);
  const totalReembolsadoFiltrado = devolucionesFiltradas.reduce((s, d) => s + d.montoReembolsado, 0);

  const fechas = useMemo(() => {
    const set = new Set(devolucionesPDV.map((d) => { const fecha = new Date(d.fecha); return `${fecha.getFullYear()}-${String(fecha.getMonth()+1).padStart(2,'0')}-${String(fecha.getDate()).padStart(2,'0')}`; }));
    return Array.from(set).sort().reverse();
  }, [devolucionesPDV]);

  // ===== ACCIONES =====
  const abrirModal = () => {
    setForm({ ventaId: '', itemIndex: '', cantidad: '', motivo: '' });
    setModalOpen(true);
  };

  const registrarDevolucion = async () => {
    if (!formValido || !ventaSeleccionada || !itemSeleccionado || !pdvActivo?.id || guardandoRef.current) return;

    const cantidad = cantidadSolicitada;
    const montoReembolsado = itemSeleccionado.precioUnitario * cantidad;
    if (!Number.isFinite(montoReembolsado) || montoReembolsado < 0) {
      toast.error('Importe inválido', 'No se pudo calcular el reembolso');
      return;
    }

    guardandoRef.current = true;
    setGuardando(true);
    try {
      await db.transaction('rw', db.devoluciones, db.productos, db.clientes, db.ventas, db.movimientosInventario, async () => {
        const ventaActual = await db.ventas.get(ventaSeleccionada.id!);
        if (!ventaActual || ventaActual.estado !== 'completada' || ventaActual.puntoDeVentaId !== pdvActivo.id) {
          throw new Error('La venta ya no está disponible para devolver');
        }
        const itemActual = ventaActual.items?.[itemIndexSeleccionado];
        if (!itemActual || itemActual.productoId !== itemSeleccionado.productoId || itemActual.varianteId !== itemSeleccionado.varianteId) {
          throw new Error('El artículo de la venta ha cambiado; vuelve a seleccionarlo');
        }

        const devolucionesVenta = await db.devoluciones.where('ventaId').equals(ventaActual.id!).toArray();
        const yaDevuelto = devolucionesVenta.filter(d => d.itemIndex !== undefined
          ? d.itemIndex === itemIndexSeleccionado
          : d.productoId === itemActual.productoId && d.varianteId === itemActual.varianteId
        ).reduce((sum, d) => sum + d.cantidad, 0);
        const pendiente = Math.max(0, itemActual.cantidad - yaDevuelto);
        if (cantidad > pendiente + 1e-9) throw new Error(`Cantidad superior a la pendiente de devolución (${pendiente})`);

        const prod = await db.productos.get(itemActual.productoId);
        if (!prod || prod.puntoDeVentaId !== pdvActivo.id) {
          throw new Error('El producto no existe en este punto de venta; no se registró la devolución');
        }
        const variante = itemActual.varianteId ? prod.variantes?.find(v => v.id === itemActual.varianteId) : undefined;
        const recetaDeVenta = itemActual.componentes ?? prod.componentes;
        const eraCompuesto = itemActual.esCompuesto ?? prod.esCompuesto;
        if (itemActual.varianteId && (!prod.tieneVariantes || !variante)) {
          throw new Error('La variante original ya no existe; no se puede actualizar el inventario');
        }

        if (variante) {
          const stockAnterior = variante.stockActual;
          const stockNuevo = stockAnterior + cantidad;
          await db.productos.update(prod.id!, {
            variantes: (prod.variantes ?? []).map(v => v.id === variante.id ? { ...v, stockActual: stockNuevo } : v),
          });
          await db.movimientosInventario.add({
            productoId: prod.id!, productoNombre: prod.nombre, tipo: 'devolucion', cantidad,
            motivo: `Devolución: ${form.motivo}`, fecha: new Date(), realizadoPor: usuarioActual.nombre,
            stockAnterior, stockNuevo, puntoDeVentaId: pdvActivo.id,
            varianteId: variante.id, varianteNombre: variante.nombre,
          });
        } else if (eraCompuesto) {
          // Reponer la receta guardada en la venta, no una receta que pudo cambiar después.
          if (!recetaDeVenta?.length) throw new Error('La venta no conserva la receta original; no se modificó el inventario');
          for (const componente of recetaDeVenta) {
            const productoComponente = await db.productos.get(componente.productoId);
            if (!productoComponente || productoComponente.puntoDeVentaId !== pdvActivo.id ||
                productoComponente.tieneVariantes || productoComponente.esCompuesto) {
              throw new Error(`No se puede reponer el componente ${componente.productoNombre}; revisa la receta y el inventario`);
            }
            const cantidadRepuesta = componente.cantidad * cantidad;
            const stockAnterior = productoComponente.stockActual;
            const stockNuevo = stockAnterior + cantidadRepuesta;
            await db.productos.update(productoComponente.id!, { stockActual: stockNuevo });
            await db.movimientosInventario.add({
              productoId: productoComponente.id!, productoNombre: productoComponente.nombre,
              tipo: 'devolucion', cantidad: cantidadRepuesta,
              motivo: `Devolución de ${prod.nombre}: ${form.motivo}`,
              fecha: new Date(), realizadoPor: usuarioActual.nombre,
              stockAnterior, stockNuevo, puntoDeVentaId: pdvActivo.id,
            });
          }
        } else {
          if (prod.tieneVariantes) throw new Error('La venta no identifica la variante; no se puede sumar al stock general');
          const stockAnterior = prod.stockActual;
          const stockNuevo = stockAnterior + cantidad;
          await db.productos.update(prod.id!, { stockActual: stockNuevo });
          await db.movimientosInventario.add({
            productoId: prod.id!, productoNombre: prod.nombre, tipo: 'devolucion', cantidad,
            motivo: `Devolución: ${form.motivo}`, fecha: new Date(), realizadoPor: usuarioActual.nombre,
            stockAnterior, stockNuevo, puntoDeVentaId: pdvActivo.id,
          });
        }

        await db.devoluciones.add({
          ventaId: ventaActual.id!,
          itemIndex: itemIndexSeleccionado,
          productoId: itemActual.productoId,
          productoNombre: itemActual.productoNombre,
          ...(itemActual.varianteId ? { varianteId: itemActual.varianteId, varianteNombre: itemActual.varianteNombre } : {}),
          cantidad,
          motivo: form.motivo,
          fecha: new Date(),
          realizadoPor: usuarioActual.nombre,
          montoReembolsado,
          puntoDeVentaId: pdvActivo.id,
        });

        if (ventaActual.esFiado && ventaActual.clienteId) {
          const cli = await db.clientes.get(ventaActual.clienteId);
          if (cli) await db.clientes.update(cli.id!, {
            saldoPendiente: Math.max(0, cli.saldoPendiente - montoReembolsado),
          });
        }

        const todosLosItemsDevueltos = (ventaActual.items ?? []).every((item, idx) => {
          const devuelto = devolucionesVenta.filter(d => d.itemIndex !== undefined
            ? d.itemIndex === idx
            : d.productoId === item.productoId && d.varianteId === item.varianteId
          ).reduce((sum, d) => sum + d.cantidad, 0) + (idx === itemIndexSeleccionado ? cantidad : 0);
          return devuelto >= item.cantidad - 1e-9;
        });
        if (todosLosItemsDevueltos) await db.ventas.update(ventaActual.id!, { estado: 'devuelta' });
      });

      // La devolución, el inventario y el saldo ya están confirmados en Dexie.
      // Si falla el log, no debemos presentar un falso fallo ni invitar a repetirla.
      try {
        await registrarLog('devolucion_registrada', `Devolución registrada: ${itemSeleccionado.productoNombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
          puntoDeVentaId: pdvActivo.id,
          detalles: `${cantidad} u. - ${form.motivo}`,
        });
      } catch (errorLog) {
        console.warn('[devoluciones] Devolución guardada, pero no se pudo registrar la auditoría:', errorLog);
      }

      window.dispatchEvent(new Event('productos-cambiados'));
      toast.ok('Devolución registrada', 'Stock y saldo actualizados');
      await recargar();
      setModalOpen(false);
    } catch (e: any) {
      console.error('[devoluciones] Error:', e);
      toast.error('Error al procesar devolución', e?.message);
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Devoluciones" subtitle="Cargando…" icon={<RotateCcw className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  if (!pdvActivo && !modoTodos) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Devoluciones" subtitle="Selecciona un PDV" icon={<RotateCcw className="w-5 h-5" />} />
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
        title="Devoluciones"
        subtitle={`${pdvActivo?.nombre.replace(/^[^\s]+\s/, '') ?? 'Todos los PDV'} — Control de reembolsos`}
        icon={<RotateCcw className="w-5 h-5" />}
        actions={
          <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={abrirModal} disabled={!pdvActivo}>
            Registrar devolución
          </Button>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <RotateCcw className="w-5 h-5 text-slate-400" />
            </div>
            <span className="text-xs text-slate-400">Total devoluciones</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{devolucionesPDV.length}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-red-400" />
            </div>
            <span className="text-xs text-slate-400">Total reembolsado</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{formatCurrency(totalReembolsado)} CUP</p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <Filter className="w-5 h-5 text-blue-400" />
            </div>
            <span className="text-xs text-slate-400">Reembolso filtrado</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{formatCurrency(totalReembolsadoFiltrado)} CUP</p>
        </Card>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mt-4">
        <div className="sm:col-span-2">
          <Input
            placeholder="Buscar devolución..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
        <Select value={filtroMotivo} onChange={(e) => setFiltroMotivo(e.target.value)}>
          <option value="todos">Todos los motivos</option>
          {motivosDevolucion.map((m) => <option key={m} value={m}>{m}</option>)}
        </Select>
        <Select value={filtroFecha} onChange={(e) => setFiltroFecha(e.target.value)}>
          <option value="todos">Todas las fechas</option>
          {fechas.map((f) => <option key={f} value={f}>{new Date(f + 'T00:00:00').toLocaleDateString('es')}</option>)}
        </Select>
      </div>

      {/* Tabla */}
      <Card padding="sm" className="mt-4">
        {devolucionesFiltradas.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Fecha</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Producto</th>
                  <th className="text-center text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Cant.</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3 hidden md:table-cell">Motivo</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Reembolso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {devolucionesFiltradas.map((d) => (
                  <tr key={d.id} className="hover:bg-white/5 transition-colors">
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-slate-500" />
                        <span className="text-xs text-slate-400">{new Date(d.fecha).toLocaleDateString('es')}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <Package className="w-4 h-4 text-slate-500" />
                        <span className="text-sm font-medium text-slate-100">{d.productoNombre}{d.varianteNombre ? ` · ${d.varianteNombre}` : ''}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center text-sm font-medium text-slate-200 tabular-nums">{d.cantidad}</td>
                    <td className="py-3 px-3 hidden md:table-cell"><Badge variant="warning">{d.motivo}</Badge></td>
                    <td className="py-3 px-3 text-right text-sm font-semibold text-red-400 tabular-nums">
                      -{formatCurrency(d.montoReembolsado)} CUP
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={<RotateCcw className="w-6 h-6" />} title="No hay devoluciones" description="Registra una devolución para verla aquí" />
        )}
      </Card>

      {/* Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title="Registrar devolución"
        description="Selecciona la venta y el producto a devolver"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando}>Cancelar</Button>
            <Button onClick={registrarDevolucion} disabled={!formValido || guardando} loading={guardando} leftIcon={!guardando && <Check className="w-4 h-4" />}>
              Registrar
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Venta</label>
            <Select
              value={form.ventaId}
              onChange={(e) => setForm({ ...form, ventaId: e.target.value, itemIndex: '', cantidad: '' })}
            >
              <option value="">Seleccionar venta…</option>
              {ventasDisponibles.map((v) => (
                <option key={v.id} value={v.id}>
                  #{v.id} · {resumenVenta(v)} · {formatCurrency(v.total)} — {new Date(v.fecha).toLocaleDateString('es')}
                </option>
              ))}
            </Select>
            {ventasDisponibles.length === 0 && (
              <p className="text-xs text-slate-500 mt-1.5">
                No hay ventas disponibles para devolver (todas ya fueron devueltas o no hay ventas en este PDV).
              </p>
            )}
          </div>

          {ventaSeleccionada && ventaSeleccionada.items && (
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Producto</label>
              <Select
                value={form.itemIndex}
                onChange={(e) => setForm({ ...form, itemIndex: e.target.value, cantidad: '' })}
              >
                <option value="">Seleccionar producto…</option>
                {ventaSeleccionada.items.map((item, idx) => (
                  <option key={idx} value={String(idx)}>
                    {item.productoNombre}{item.varianteNombre ? ` · ${item.varianteNombre}` : ''} — Pendiente: {cantidadDisponible(ventaSeleccionada, item, idx)} de {item.cantidad} u — {formatCurrency(item.precioUnitario)} CUP/u
                  </option>
                ))}
              </Select>
            </div>
          )}

          {itemSeleccionado && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 mb-1.5 block">Cantidad a devolver</label>
                  <Input
                    type="number"
                    value={form.cantidad}
                    onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
                    placeholder="0"
                    min="1"
                    max={cantidadDisponibleSeleccionada}
                    step={(itemSeleccionado.permiteFracciones ?? permiteFracciones(itemSeleccionado.unidadMedida)) ? 'any' : 1}
                    className="tabular-nums"
                    autoFocus
                  />
                  <p className="text-xs text-slate-500 mt-1.5">Pendiente: {cantidadDisponibleSeleccionada} u.</p>
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1.5 block">Motivo</label>
                  <Select
                    value={form.motivo}
                    onChange={(e) => setForm({ ...form, motivo: e.target.value })}
                  >
                    <option value="">Seleccionar motivo…</option>
                    {motivosDevolucion.map((m) => <option key={m} value={m}>{m}</option>)}
                  </Select>
                </div>
              </div>

              <div className="rounded-lg bg-slate-800/50 border border-white/5 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-400">Monto a reembolsar</span>
                  <span className="text-lg font-semibold text-red-400 tabular-nums">
                    -{formatCurrency((parseInt(form.cantidad, 10) || 0) * itemSeleccionado.precioUnitario)} CUP
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}