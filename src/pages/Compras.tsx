import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingCart,
  Search,
  Plus,
  Calendar,
  Package,
  DollarSign,
  X,
  Store,
} from 'lucide-react';
import { PageHeader } from '@/layout/PageHeader';
import { Card, Button, Badge, Input, Select, Modal, EmptyState } from '@/components/ui';
import { formatCurrency } from '@/utils/format';
import { db, stockTotalProducto, permiteFracciones } from '@/db';
import type { Compra, Proveedor, Producto, Usuario } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

// Tipo local para el carrito de compras
interface CarritoCompra {
  productoId: number;
  nombre: string;
  cantidad: number;
  costo: number;
  subtotal: number;
  varianteId?: string;
  varianteNombre?: string;
}

type MetodoPagoCompra = 'efectivo' | 'transferencia' | 'tarjeta';

interface ComprasProps {
  usuarioActual: Usuario;
}

export function Compras({ usuarioActual }: ComprasProps) {
  const { pdvActivo, modoTodos } = usePDV();

  const [compras, setCompras] = useState<Compra[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cargando, setCargando] = useState(true);

  const [search, setSearch] = useState('');
  const [detalleCompra, setDetalleCompra] = useState<Compra | null>(null);

  // Modal Nueva Compra
  const [modalOpen, setModalOpen] = useState(false);
  const [proveedorId, setProveedorId] = useState('');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [metodoPago, setMetodoPago] = useState<MetodoPagoCompra>('efectivo');
  const [items, setItems] = useState<CarritoCompra[]>([]);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const [formError, setFormError] = useState('');

  // Sub-form agregar item
  const [selProducto, setSelProducto] = useState('');
  const [selCantidad, setSelCantidad] = useState('1');
  const [selCosto, setSelCosto] = useState('');
  const [selVariante, setSelVariante] = useState('');

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const [c, p, prods] = await Promise.all([
        db.compras.toArray(),
        db.proveedores.toArray(),
        pdvActivo ? db.productos.where('puntoDeVentaId').equals(pdvActivo.id!).toArray() : db.productos.toArray(),
      ]);
      setCompras(c.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()));
      setProveedores(p.sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setProductos(prods.filter(prod => !prod.esCompuesto));
    } catch (e: unknown) {
      console.error('[compras] Error:', e);
      toast.error('Error al cargar datos');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, [pdvActivo?.id]);

  // ===== FILTROS =====
  const comprasPDV = useMemo(() => {
    if (modoTodos || !pdvActivo?.id) return compras;
    return compras.filter((c) => c.puntoDeVentaId === pdvActivo.id);
  }, [compras, pdvActivo, modoTodos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return comprasPDV;
    return comprasPDV.filter(
      (c) =>
        c.proveedorNombre.toLowerCase().includes(q) ||
        c.items.some((i) => i.productoNombre.toLowerCase().includes(q))
    );
  }, [comprasPDV, search]);

  const totalCompras = comprasPDV.reduce((acc, c) => acc + c.total, 0);
  const totalItems = comprasPDV.reduce((acc, c) => acc + c.items.length, 0);

  // ===== HANDLERS MODAL =====
  function openAdd() {
    setProveedorId('');
    setFecha(new Date().toISOString().slice(0, 10));
    setMetodoPago('efectivo');
    setItems([]);
    setSelProducto('');
    setSelCantidad('1');
    setSelCosto('');
    setSelVariante('');
    setFormError('');
    setModalOpen(true);
  }

  function addItem() {
    if (!selProducto) {
      setFormError('Selecciona un producto');
      return;
    }
    const prod = productos.find((p) => p.id === Number(selProducto));
    if (!prod) return;

    const cantidad = Number(selCantidad);
    const costo = selCosto.trim() === '' ? prod.precioCompra : Number(selCosto);
    const variante = prod.tieneVariantes ? prod.variantes?.find(v => v.id === selVariante) : undefined;

    if (prod.tieneVariantes && !variante) {
      setFormError('Selecciona una variante del producto');
      return;
    }
    if (!Number.isFinite(cantidad) || cantidad <= 0 || (!permiteFracciones(prod.unidadMedida) && !Number.isInteger(cantidad))) {
      setFormError(permiteFracciones(prod.unidadMedida) ? 'La cantidad debe ser mayor a 0' : 'La cantidad debe ser un número entero para esta unidad');
      return;
    }
    if (!Number.isFinite(costo) || costo < 0) {
      setFormError('El costo debe ser un número válido igual o mayor que 0');
      return;
    }

    const subtotal = cantidad * costo;
    if (!Number.isFinite(subtotal)) {
      setFormError('El subtotal de la línea no es válido');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        productoId: prod.id!,
        nombre: variante ? `${prod.nombre} · ${variante.nombre}` : prod.nombre,
        cantidad,
        costo,
        subtotal,
        ...(variante ? { varianteId: variante.id, varianteNombre: variante.nombre } : {}),
      },
    ]);
    setSelProducto('');
    setSelCantidad('1');
    setSelCosto('');
    setSelVariante('');
    setFormError('');
  }

  const modalTotal = items.reduce((acc, i) => acc + i.subtotal, 0);

  async function saveCompra() {
    if (!proveedorId) {
      setFormError('Selecciona un proveedor');
      return;
    }
    if (items.length === 0) {
      setFormError('Agrega al menos un producto');
      return;
    }
    if (!pdvActivo?.id) {
      setFormError('Debes seleccionar un Punto de Venta específico en el sidebar');
      return;
    }
    if (guardandoRef.current) return;
    if (!Number.isFinite(modalTotal) || modalTotal < 0 || items.some(i => !Number.isFinite(i.cantidad) || i.cantidad <= 0 || !Number.isFinite(i.costo) || i.costo < 0)) {
      setFormError('Revisa las cantidades y costos de la compra');
      return;
    }
    if (!fecha || Number.isNaN(new Date(`${fecha}T12:00:00`).getTime())) {
      setFormError('Selecciona una fecha válida');
      return;
    }

    const pdvId = pdvActivo.id;
    guardandoRef.current = true;
    setGuardando(true);
    setFormError('');

    try {
      const prov = proveedores.find((p) => p.id === Number(proveedorId));
      if (!prov) throw new Error('Proveedor no encontrado');

      await db.transaction('rw', db.compras, db.productos, db.movimientosInventario, async () => {
        const compraData: Omit<Compra, 'id'> = {
          fecha: new Date(`${fecha}T12:00:00`),
          proveedorId: prov.id!,
          proveedorNombre: prov.nombre,
          items: items.map(i => ({
            productoId: i.productoId,
            productoNombre: i.nombre,
            cantidad: i.cantidad,
            precioUnitario: i.costo,
            subtotal: i.subtotal,
            ...(i.varianteId ? { varianteId: i.varianteId, varianteNombre: i.varianteNombre } : {}),
          })), 
          total: modalTotal,
          metodoPago: metodoPago,
          puntoDeVentaId: pdvId,
          puntoDeVentaNombre: pdvActivo.nombre,
          registradoPor: usuarioActual.nombre,
          registradoPorId: usuarioActual.id!,
        };

        const compraId = await db.compras.add(compraData);

        for (const item of items) {
          const prod = await db.productos.get(item.productoId);
          if (!prod) throw new Error(`El producto ${item.nombre} ya no existe`);
          if (prod.puntoDeVentaId !== pdvActivo.id) throw new Error(`El producto ${item.nombre} no pertenece al punto de venta seleccionado`);

          let stockAnterior: number;
          let stockNuevo: number;
          if (item.varianteId) {
            const variantes = prod.variantes ?? [];
            const variante = variantes.find(v => v.id === item.varianteId);
            if (!prod.tieneVariantes || !variante) throw new Error(`La variante de ${prod.nombre} ya no está disponible`);
            stockAnterior = variante.stockActual;
            stockNuevo = stockAnterior + item.cantidad;
            const variantesActualizadas = variantes.map(v =>
              v.id === item.varianteId ? { ...v, stockActual: stockNuevo } : v
            );
            await db.productos.update(prod.id!, {
              variantes: variantesActualizadas,
              stockActual: variantesActualizadas.reduce((suma, variante) => suma + variante.stockActual, 0),
              precioCompra: item.costo,
            });
          } else {
            if (prod.tieneVariantes) throw new Error(`Selecciona una variante para ${prod.nombre}`);
            stockAnterior = prod.stockActual;
            stockNuevo = stockAnterior + item.cantidad;
            await db.productos.update(prod.id!, { stockActual: stockNuevo, precioCompra: item.costo });
          }

          await db.movimientosInventario.add({
            productoId: prod.id!,
            productoNombre: prod.nombre,
            tipo: 'compra',
            cantidad: item.cantidad,
            motivo: `Compra a ${prov.nombre} (#${compraId})`,
            fecha: new Date(`${fecha}T12:00:00`),
            realizadoPor: usuarioActual.nombre,
            stockAnterior,
            stockNuevo,
            puntoDeVentaId: pdvId,
            ...(item.varianteId ? { varianteId: item.varianteId, varianteNombre: item.varianteNombre } : {}),
          });
        }
      });

      // La compra y el inventario ya están confirmados en una transacción.
      // Un fallo de auditoría no debe dejar el modal abierto ni permitir duplicar la compra.
      try {
        await registrarLog('compra_registrada', `Compra registrada: ${prov.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
          puntoDeVentaId: pdvActivo.id,
          detalles: `Total: ${modalTotal.toFixed(2)}`,
        });
      } catch (errorLog) {
        console.warn('[compras] Compra guardada, pero no se pudo registrar la auditoría:', errorLog);
      }

      window.dispatchEvent(new Event('productos-cambiados'));
      toast.ok('Compra registrada', 'Stock actualizado correctamente');
      await recargar();
      setModalOpen(false);

    } catch (e: unknown) {
      console.error('[compras] Error guardando:', e);
      setFormError((e instanceof Error ? e.message : String(e)) || 'Error al registrar la compra');
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }

  if (cargando) {
    return (
      <div className="app-business-page animate-fade-in">
        <PageHeader title="Compras" subtitle="Cargando…" icon={<ShoppingCart className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  if (!pdvActivo && !modoTodos) {
    return (
      <div className="app-business-page animate-fade-in">
        <PageHeader title="Compras" subtitle="Selecciona un punto de venta" icon={<ShoppingCart className="w-5 h-5" />} />
        <Card className="mt-4 flex flex-col items-center justify-center py-16 text-center">
          <Store className="w-8 h-8 text-slate-500 mb-4" />
          <h3 className="text-base font-semibold text-slate-100">Sin punto de venta</h3>
          <p className="text-sm text-slate-400 mt-1 max-w-sm">
            Selecciona un PDV en el sidebar para registrar compras en su inventario.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="app-business-page animate-fade-in">
      <PageHeader
        className="compras-page-header"
        title="Compras"
        subtitle={pdvActivo?.nombre.replace(/^[^\s]+\s/, '') ?? 'Todos los puntos de venta'}
        icon={<ShoppingCart className="w-5 h-5" />}
        actions={
          <Button leftIcon={<Plus className="w-4 h-4" />} onClick={openAdd} disabled={!pdvActivo} className="w-auto min-w-0 flex-1 sm:flex-none">
            Nueva compra
          </Button>
        }
      />

      {/* KPIs */}
      <div className="compras-kpis grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mt-4 sm:mt-6">
        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Total compras</p>
              <p className="text-xl font-semibold text-white mt-0.5">{comprasPDV.length}</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Artículos</p>
              <p className="text-xl font-semibold text-white mt-0.5">{totalItems}</p>
            </div>
          </div>
        </Card>
        <Card className="compras-kpi-invested col-span-2 sm:col-span-1" padding="md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Invertido</p>
              <p className="text-xl font-semibold text-white mt-0.5">{formatCurrency(totalCompras)} CUP</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Search */}
      <div className="compras-search mt-6 w-full max-w-md">
        <Input
          placeholder="Buscar por proveedor o producto..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
      </div>

      {/* List / Table */}
      <Card padding="sm" className="compras-list mt-4 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="compras-empty flex flex-col items-center justify-center gap-2 px-4 py-8 text-center sm:py-10">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-slate-400">
              <ShoppingCart className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Sin compras</h3>
              <p className="mt-1 max-w-sm text-xs leading-5 text-slate-400">No se encontraron compras con los criterios de búsqueda.</p>
            </div>
          </div>
        ) : (
          <>
            {/* VISTA MÓVIL (Tarjetas) */}
            <div className="block md:hidden space-y-3 p-1">
              {filtered.map((compra) => (
                <div key={compra.id} className="bg-slate-800/40 border border-white/5 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-400 flex items-center gap-1.5 font-medium">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      {new Date(compra.fecha).toLocaleDateString('es')}
                    </span>
                    <Badge variant="default">{compra.items.length} art.</Badge>
                  </div>
                  <div className="text-sm font-semibold text-slate-100">
                    {compra.proveedorNombre}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/5">
                    <span className="text-sm font-bold text-white">{formatCurrency(compra.total)} CUP</span>
                    <Button size="sm" variant="ghost" onClick={() => setDetalleCompra(compra)}>
                      Ver detalle
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* VISTA TABLET / ESCRITORIO (Tabla) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left">
                    <th className="py-3 px-3 text-xs font-semibold text-slate-400">Fecha</th>
                    <th className="py-3 px-3 text-xs font-semibold text-slate-400">Proveedor</th>
                    <th className="py-3 px-3 text-xs font-semibold text-slate-400 text-center">Artículos</th>
                    <th className="py-3 px-3 text-xs font-semibold text-slate-400 text-right">Total</th>
                    <th className="py-3 px-3 text-xs font-semibold text-slate-400 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filtered.map((compra) => (
                    <tr key={compra.id} className="hover:bg-white/5 transition-colors duration-150">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 text-slate-300">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-xs">{new Date(compra.fecha).toLocaleDateString('es')}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="text-sm font-medium text-slate-100">{compra.proveedorNombre}</span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <Badge variant="default">{compra.items.length}</Badge>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className="text-sm font-semibold text-white">{formatCurrency(compra.total)} CUP</span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Button size="sm" variant="ghost" onClick={() => setDetalleCompra(compra)}>
                          Ver detalle
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Nueva compra modal */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title="Nueva compra"
        description={`Registrando en: ${pdvActivo?.nombre}`}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando} className="w-full sm:w-auto">
              Cancelar
            </Button>
            <Button onClick={saveCompra} loading={guardando} className="w-full sm:w-auto mt-2 sm:mt-0">Registrar compra</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Proveedor *</label>
              <Select value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
                <option value="">Selecciona...</option>
                {proveedores.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Fecha</label>
              <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Método de pago</label>
              <Select value={metodoPago} onChange={(e) => setMetodoPago(e.target.value as MetodoPagoCompra)}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="tarjeta">Tarjeta</option>
              </Select>
            </div>
          </div>

          {/* Add product */}
          <div className="rounded-lg border border-white/10 p-4 bg-slate-950/50">
            <p className="text-xs font-semibold text-slate-300 mb-3">Agregar producto al lote</p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-6">
                <Select
                  value={selProducto}
                  onChange={(e) => {
                    setSelProducto(e.target.value);
                    const prod = productos.find((p) => p.id === Number(e.target.value));
                    setSelVariante('');
                    if (prod) setSelCosto(String(prod.precioCompra));
                  }}
                >
                  <option value="">Selecciona producto</option>
                  {productos.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre} (Stock: {stockTotalProducto(p)})</option>
                  ))}
                </Select>
              </div>
              {productos.find(p => p.id === Number(selProducto))?.tieneVariantes && (
                <div className="sm:col-span-12">
                  <Select value={selVariante} onChange={(e) => setSelVariante(e.target.value)}>
                    <option value="">Selecciona variante</option>
                    {(productos.find(p => p.id === Number(selProducto))?.variantes ?? []).map(v => (
                      <option key={v.id} value={v.id}>{v.nombre} (Stock: {v.stockActual})</option>
                    ))}
                  </Select>
                </div>
              )}
              <div className="sm:col-span-2">
                <Input
                  type="number"
                  min={0}
                  step={productos.find(p => p.id === Number(selProducto)) && permiteFracciones(productos.find(p => p.id === Number(selProducto))?.unidadMedida) ? 'any' : 1}
                  value={selCantidad}
                  onChange={(e) => setSelCantidad(e.target.value)}
                  placeholder="Cant."
                />
              </div>
              <div className="sm:col-span-3">
                <Input
                  type="number"
                  min={0}
                  value={selCosto}
                  onChange={(e) => setSelCosto(e.target.value)}
                  placeholder="Costo"
                  leftIcon={<DollarSign className="w-4 h-4" />}
                />
              </div>
              <div className="sm:col-span-1">
                <Button variant="secondary" fullWidth onClick={addItem} aria-label="Agregar">
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>

          {formError && <p className="text-xs text-red-400 font-medium">{formError}</p>}

          {/* Items list */}
          {items.length > 0 ? (
            <div className="rounded-lg border border-white/10 divide-y divide-white/10 overflow-hidden">
              {items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between py-2.5 px-3 gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-100 truncate">{item.nombre}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.cantidad} x {formatCurrency(item.costo)} CUP</p>
                  </div>
                  <span className="text-sm font-semibold text-white shrink-0">{formatCurrency(item.subtotal)} CUP</span>
                  <button
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-500 hover:text-red-400 transition-colors duration-150 p-1 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 text-center py-4">No hay productos agregados</p>
          )}

          {/* Total */}
          <div className="flex items-center justify-between rounded-lg bg-slate-800 border border-white/10 px-4 py-3">
            <span className="text-sm font-medium text-slate-300">Total de compra</span>
            <span className="text-lg font-semibold text-white">{formatCurrency(modalTotal)} CUP</span>
          </div>
        </div>
      </Modal>

      {/* Detail modal */}
      <Modal
        open={!!detalleCompra}
        onClose={() => setDetalleCompra(null)}
        title="Detalle de compra"
        size="md"
        footer={<Button variant="ghost" onClick={() => setDetalleCompra(null)} className="w-full sm:w-auto">Cerrar</Button>}
      >
        {detalleCompra && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-500 font-medium">Proveedor</p>
                <p className="text-sm font-semibold text-white mt-0.5">{detalleCompra.proveedorNombre}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">Fecha / Pago</p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {new Date(detalleCompra.fecha).toLocaleDateString('es')} · {detalleCompra.metodoPago}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 divide-y divide-white/10 overflow-hidden">
              {detalleCompra.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between py-2.5 px-3 gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-100 truncate">{item.productoNombre}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.cantidad} x {formatCurrency(item.precioUnitario)} CUP</p>
                  </div>
                  <span className="text-sm font-semibold text-white shrink-0">{formatCurrency(item.subtotal)} CUP</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-lg bg-slate-800 border border-white/10 px-4 py-3">
              <span className="text-sm font-medium text-slate-300">Total</span>
              <span className="text-lg font-semibold text-white">{formatCurrency(detalleCompra.total)} CUP</span>
            </div>

            <p className="text-xs text-center text-slate-500">
              Registrado por: {detalleCompra.registradoPor}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}