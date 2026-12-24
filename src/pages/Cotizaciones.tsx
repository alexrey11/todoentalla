import { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Plus,
  Search,
  Trash2,
  Check,
  Download,
  ShoppingCart,
  Calendar,
  User,
  X,
  Package,
  Store,
} from 'lucide-react';

import { Card, Button, Badge, Input, Select, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency, formatCurrencyWithSymbol } from '@/utils/format';
import { db, permiteFracciones } from '@/db';
import type { Cotizacion, Producto, Usuario, ItemCarrito } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';
import { generarPDFCotizacion } from '@/utils/cotizacionPDF';
import { guardarPDF } from '@/utils/guardarPDF';

type EstadoCotizacion = 'pendiente' | 'aceptada' | 'rechazada' | 'vencida' | 'convertida';

const estadoConfig: Record<EstadoCotizacion, { label: string; variant: 'default' | 'success' | 'danger' | 'warning' | 'info' }> = {
  pendiente: { label: 'Pendiente', variant: 'warning' },
  aceptada: { label: 'Aceptada', variant: 'success' },
  rechazada: { label: 'Rechazada', variant: 'danger' },
  vencida: { label: 'Vencida', variant: 'default' },
  convertida: { label: 'Convertida', variant: 'info' },
};

interface CotizacionesProps {
  usuarioActual: Usuario;
  onIrAVista?: (vista: string) => void;
}

export function Cotizaciones({ usuarioActual, onIrAVista }: CotizacionesProps) {
  const { pdvActivo } = usePDV();

  const [cotizaciones, setCotizaciones] = useState<Cotizacion[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cargando, setCargando] = useState(true);

  const [search, setSearch] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');

  const [modalOpen, setModalOpen] = useState(false);
  const [convertId, setConvertId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [generandoPDFId, setGenerandoPDFId] = useState<number | null>(null);

  const [clienteNombre, setClienteNombre] = useState('');
  const [items, setItems] = useState<ItemCarrito[]>([]);
  const [productoSeleccionado, setProductoSeleccionado] = useState<string>('');

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const [cots, prods] = await Promise.all([
        db.cotizaciones.toArray(),
        pdvActivo ? db.productos.where('puntoDeVentaId').equals(pdvActivo.id!).toArray() : db.productos.toArray()
      ]);
      setCotizaciones(cots.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()));
      setProductos(prods);
    } catch (e) {
      console.error('[cotizaciones] Error:', e);
      toast.error('Error al cargar datos');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, [pdvActivo?.id]);

  // ===== DERIVADOS =====
  const cotizacionesFiltradas = useMemo(() => {
    let lista = cotizaciones;
    if (filtroEstado !== 'todos') lista = lista.filter((c) => c.estado === filtroEstado);
    if (search.trim()) {
      const q = search.toLowerCase();
      lista = lista.filter((c) => c.numero.toLowerCase().includes(q) || c.clienteNombre.toLowerCase().includes(q));
    }
    return lista;
  }, [cotizaciones, search, filtroEstado]);

  const totalNuevo = items.reduce((s, it) => s + it.subtotal, 0);
  const totalConImpuesto = Math.round(totalNuevo * 1.1);

  // ===== ACCIONES =====
  const abrirNuevo = () => {
    setClienteNombre('');
    setItems([]);
    setProductoSeleccionado('');
    setModalOpen(true);
  };

  const agregarProducto = () => {
    if (!productoSeleccionado) return;
    const prod = productos.find((p) => p.id === Number(productoSeleccionado));
    if (!prod) return;
    if (items.some((it) => it.productoId === prod.id)) return;

    setItems((prev) => [
      ...prev,
      {
        productoId: prod.id!,
        productoNombre: prod.nombre,
        cantidad: 1,
        unidadMedida: prod.unidadMedida || 'u',
        permiteFracciones: permiteFracciones(prod.unidadMedida),
        precioUnitario: prod.precioVenta,
        precioCompra: prod.precioCompra || 0,
        subtotal: prod.precioVenta,
      },
    ]);
    setProductoSeleccionado('');
  };

  const actualizarCantidad = (productoId: number, cantidad: number) => {
    if (!Number.isFinite(cantidad) || cantidad < 0) return;
    setItems((prev) =>
      prev.map((it) =>
        it.productoId === productoId
          ? { ...it, cantidad, subtotal: cantidad * it.precioUnitario }
          : it
      )
    );
  };

  const eliminarItem = (productoId: number) => {
    setItems((prev) => prev.filter((it) => it.productoId !== productoId));
  };

  const guardar = async () => {
    if (!clienteNombre.trim() || items.length === 0 || !pdvActivo) return;
    if (items.some((item) => item.cantidad <= 0 || (!item.permiteFracciones && !Number.isInteger(item.cantidad)))) {
      toast.warn('Revisa las cantidades', 'Cada producto debe tener una cantidad válida según su unidad de medida.');
      return;
    }

    setGuardando(true);
    try {
      const year = new Date().getFullYear();
      const count = await db.cotizaciones.count();
      const numero = `COT-${year}-${String(count + 1).padStart(4, '0')}`;

      await db.cotizaciones.add({
        numero,
        fecha: new Date(),
        validaHasta: new Date(Date.now() + 15 * 86400000),
        clienteNombre: clienteNombre.trim(),
        items,
        subtotal: totalNuevo,
        total: totalConImpuesto,
        estado: 'pendiente',
        puntoDeVentaId: pdvActivo.id!,
        puntoDeVentaNombre: pdvActivo.nombre,
        creadaPor: usuarioActual.nombre,
        creadaPorId: usuarioActual.id!,
      });

      await registrarLog('cotizacion_creada', `Cotización ${numero}`, {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
      });

      toast.ok('Cotización creada', numero);
      await recargar();
      setModalOpen(false);
    } catch (e: unknown) {
      console.error('[cotizaciones] Error:', e);
      toast.error('Error al crear', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGuardando(false);
    }
  };

  // 👇 Ahora usa guardarPDF (funciona en cel y web)
  const descargarPDF = async (cot: Cotizacion) => {
    if (generandoPDFId !== null) return;
    setGenerandoPDFId(cot.id!);
    try {
      const pdfBytes = await generarPDFCotizacion(cot, {
        nombreNegocio: cot.puntoDeVentaNombre,
        telefonoNegocio: pdvActivo?.telefono,
        direccionNegocio: pdvActivo?.direccion,
      });

      const nombreArchivo = `${cot.numero.replace(/[^\w-]+/g, '_')}_${cot.clienteNombre.replace(/[^\w-]+/g, '_')}.pdf`;

      const res = await guardarPDF({
        nombreArchivo,
        contenido: pdfBytes as unknown as Uint8Array,
        titulo: `Cotización ${cot.numero}`,
      });

      if (res.ok) {
        toast.ok('PDF guardado', res.mensaje);
      } else {
        toast.error('Error al guardar PDF', res.error || res.mensaje);
      }
    } catch (e: unknown) {
      console.error(e);
      toast.error('Error al generar PDF', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGenerandoPDFId(null);
    }
  };

  const convertirVenta = async () => {
    if (!convertId) return;
    try {
      const cot = await db.cotizaciones.get(convertId);
      if (!cot) return;

      localStorage.setItem('cc.cotizacion-pendiente', JSON.stringify({
        numero: cot.numero,
        items: cot.items,
        clienteId: cot.clienteId,
        notas: cot.notas,
      }));

      await db.cotizaciones.update(convertId, { estado: 'convertida' });
      toast.ok('Cotización lista', 'Abriendo Nueva Venta...');
      setConvertId(null);

      if (onIrAVista) {
        setTimeout(() => onIrAVista('nueva-venta'), 800);
      }
    } catch (e: unknown) {
      toast.error('Error al convertir', (e instanceof Error ? e.message : String(e)));
    }
  };

  const eliminar = async () => {
    if (!deleteId) return;
    try {
      await db.cotizaciones.delete(deleteId);
      toast.ok('Cotización eliminada');
      await recargar();
      setDeleteId(null);
    } catch (e: unknown) {
      toast.error('Error al eliminar', (e instanceof Error ? e.message : String(e)));
    }
  };

  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Cotizaciones" subtitle="Cargando…" icon={<FileText className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Cotizaciones" subtitle="Selecciona un PDV" icon={<FileText className="w-5 h-5" />} />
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
        title="Cotizaciones"
        subtitle={`${cotizaciones.length} registradas`}
        icon={<FileText className="w-5 h-5" />}
        actions={
          <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
            Nueva cotización
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-4">
        <div className="sm:col-span-2">
          <Input placeholder="Buscar por número o cliente..." value={search} onChange={(e) => setSearch(e.target.value)} leftIcon={<Search className="w-4 h-4" />} />
        </div>
        <Select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
          <option value="todos">Todos los estados</option>
          <option value="pendiente">Pendientes</option>
          <option value="aceptada">Aceptadas</option>
          <option value="rechazada">Rechazadas</option>
          <option value="vencida">Vencidas</option>
          <option value="convertida">Convertidas</option>
        </Select>
      </div>

      <Card className="mt-4" padding="sm">
        {cotizacionesFiltradas.length > 0 ? (
          <div className="divide-y divide-white/5">
            {cotizacionesFiltradas.map((cot) => {
              const estCfg = estadoConfig[cot.estado as EstadoCotizacion];
              const generando = generandoPDFId === cot.id;
              return (
                <div key={cot.id} className="flex flex-col sm:flex-row sm:items-center gap-3 py-3 px-3 hover:bg-white/5 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-medium text-slate-100 truncate">{cot.numero}</span>
                      <Badge variant={estCfg.variant} dot>{estCfg.label}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><User className="w-3 h-3" /> {cot.clienteNombre}</span>
                      <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {new Date(cot.fecha).toLocaleDateString('es')}</span>
                      <span>{cot.items.length} items</span>
                    </div>
                  </div>
                  <span className="text-sm font-semibold text-white tabular-nums shrink-0">{formatCurrency(cot.total)}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Download className="w-3.5 h-3.5" />}
                      onClick={() => descargarPDF(cot)}
                      loading={generando}
                      disabled={generandoPDFId !== null}
                    >
                      {generando ? 'Generando…' : 'PDF'}
                    </Button>
                    {cot.estado !== 'convertida' && (
                      <Button variant="ghost" size="sm" leftIcon={<ShoppingCart className="w-3.5 h-3.5" />} onClick={() => setConvertId(cot.id!)} className="text-blue-400 hover:text-blue-300">
                        Convertir
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => setDeleteId(cot.id!)} className="text-slate-500 hover:text-red-400">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={<FileText className="w-6 h-6" />} title="No hay cotizaciones" description="Crea una nueva cotización" />
        )}
      </Card>

      {/* Modal nueva cotización */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title="Nueva cotización"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando}>Cancelar</Button>
            <Button onClick={guardar} disabled={!clienteNombre.trim() || items.length === 0 || guardando} loading={guardando} leftIcon={!guardando && <Check className="w-4 h-4" />}>
              Crear
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Cliente</label>
            <Input value={clienteNombre} onChange={(e) => setClienteNombre(e.target.value)} placeholder="Nombre del cliente" leftIcon={<User className="w-4 h-4" />} autoFocus />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Agregar producto</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Select value={productoSeleccionado} onChange={(e) => setProductoSeleccionado(e.target.value)} className="min-w-0 flex-1">
                <option value="">Selecciona un producto...</option>
                {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre} — {formatCurrency(p.precioVenta)}</option>)}
              </Select>
              <Button variant="secondary" fullWidth onClick={agregarProducto} disabled={!productoSeleccionado} leftIcon={<Plus className="w-4 h-4" />} className="sm:w-auto">Agregar</Button>
            </div>
          </div>
          {items.length > 0 ? (
            <div className="space-y-2">
              {items.map((it) => (
                <div key={it.productoId} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5">
                  <div className="flex min-w-0 items-center gap-2 flex-1">
                    <Package className="w-4 h-4 text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-sm text-slate-200 break-words">{it.productoNombre}</span>
                      <span className="text-xs text-slate-500">Precio: {formatCurrency(it.precioUnitario)} / {it.unidadMedida || 'u'}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <label className="sr-only" htmlFor={`cotizacion-cantidad-${it.productoId}`}>Cantidad de {it.productoNombre}</label>
                    <Input id={`cotizacion-cantidad-${it.productoId}`} type="number" min="0" step={it.permiteFracciones ? 'any' : '1'} value={it.cantidad} onChange={(e) => actualizarCantidad(it.productoId, e.target.value === '' ? 0 : Number(e.target.value))} className="w-24 text-center" />
                    <span className="text-xs text-slate-500 shrink-0">{it.unidadMedida || 'u'}</span>
                    <span className="text-sm text-slate-300 tabular-nums min-w-20 text-right">{formatCurrency(it.subtotal)}</span>
                    <button type="button" aria-label={`Eliminar ${it.productoNombre}`} onClick={() => eliminarItem(it.productoId)} className="min-h-11 min-w-11 flex items-center justify-center text-slate-500 hover:text-red-400"><X className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
              <div className="pt-3 border-t border-white/5 space-y-1">
                <div className="flex justify-between text-xs"><span className="text-slate-500">Subtotal</span><span className="text-slate-300 tabular-nums">{formatCurrency(totalNuevo)}</span></div>
                <div className="flex justify-between text-xs"><span className="text-slate-500">Impuesto (10%)</span><span className="text-slate-300 tabular-nums">{formatCurrency(totalConImpuesto - totalNuevo)}</span></div>
                <div className="flex justify-between pt-1 border-t border-white/5"><span className="text-sm font-semibold text-white">Total</span><span className="text-sm font-semibold text-white tabular-nums">{formatCurrencyWithSymbol(totalConImpuesto)}</span></div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-slate-500 text-sm">Agrega productos</div>
          )}
        </div>
      </Modal>

      {/* Modal convertir */}
      <Modal open={convertId !== null} onClose={() => setConvertId(null)} title="Convertir a Venta" size="sm" footer={
        <><Button variant="ghost" onClick={() => setConvertId(null)}>Cancelar</Button><Button onClick={convertirVenta} leftIcon={<ShoppingCart className="w-4 h-4" />}>Convertir</Button></>
      }>
        <p className="text-sm text-slate-400">¿Deseas convertir esta cotización en una venta? Se cargará en Nueva Venta.</p>
      </Modal>

      {/* Modal eliminar */}
      <Modal open={deleteId !== null} onClose={() => setDeleteId(null)} title="Eliminar cotización" size="sm" footer={
        <><Button variant="ghost" onClick={() => setDeleteId(null)}>Cancelar</Button><Button variant="danger" onClick={eliminar}>Eliminar</Button></>
      }>
        <p className="text-sm text-slate-400">¿Eliminar esta cotización permanentemente?</p>
      </Modal>
    </div>
  );
}