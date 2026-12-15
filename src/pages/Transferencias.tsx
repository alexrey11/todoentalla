import { useState, useEffect, useMemo } from 'react';
import {
  ArrowRightLeft,
  ArrowRight,
  Plus,
  Package,
  Check,
  Clock,
  Search,
  Store,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Select, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, stockTotalProducto } from '@/db';
import type { Producto, PuntoDeVenta, MovimientoInventario, Usuario } from '@/db';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';
import { limpiarGeneralSiVacia } from '@/utils/limpiarGeneral';

interface TransferenciasProps {
  usuarioActual: Usuario;
}

export function Transferencias({ usuarioActual }: TransferenciasProps) {
  // ✅ PDVs locales (frescos de la DB) en vez del contexto
  const [pdvList, setPdvList] = useState<PuntoDeVenta[]>([]);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoInventario[]>([]);
  const [cargando, setCargando] = useState(true);

  const [search, setSearch] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [procesando, setProcesando] = useState(false);

  const [form, setForm] = useState({
    productoId: '',
    cantidad: '',
    pdvOrigenId: '',
    pdvDestinoId: '',
  });

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const [prods, movs, pdvs] = await Promise.all([
        db.productos.toArray(),
        db.movimientosInventario.where('tipo').startsWith('transferencia').toArray(),
        db.puntosDeVenta.toArray(), // 👈 PDVs frescos
      ]);
      setProductos(prods);
      setMovimientos(
        movs.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
      );
      setPdvList(pdvs);
    } catch (e) {
      console.error('[transferencias] Error:', e);
      toast.error('Error al cargar datos');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));

    // 👇 Refrescar cuando otro componente crea/edita/borra un PDV
    const reload = () => recargar();
    window.addEventListener('pdvs-cambiados', reload);
    return () => window.removeEventListener('pdvs-cambiados', reload);
  }, []);

  // ===== PRODUCTOS DEL ORIGEN =====
  const productosOrigen = useMemo(() => {
    if (!form.pdvOrigenId) return [];
    return productos.filter(
      (p) => p.puntoDeVentaId === Number(form.pdvOrigenId) && !p.esCompuesto
    );
  }, [productos, form.pdvOrigenId]);

  const productoSeleccionado = useMemo(
    () => productosOrigen.find((p) => p.id === Number(form.productoId)),
    [productosOrigen, form.productoId]
  );

  const formValido =
    form.productoId &&
    form.cantidad &&
    parseInt(form.cantidad, 10) > 0 &&
    form.pdvOrigenId &&
    form.pdvDestinoId &&
    form.pdvOrigenId !== form.pdvDestinoId &&
    (!productoSeleccionado ||
      parseInt(form.cantidad, 10) <= stockTotalProducto(productoSeleccionado));

  // ===== TRANSFERIR =====
  const crearTransferencia = async () => {
    if (!formValido || !productoSeleccionado) return;

    const cantidad = parseInt(form.cantidad, 10);
    const origenId = Number(form.pdvOrigenId);
    const destinoId = Number(form.pdvDestinoId);
    const origenNombre = pdvList.find((p) => p.id === origenId)?.nombre || 'Origen';
    const destinoNombre = pdvList.find((p) => p.id === destinoId)?.nombre || 'Destino';

    setProcesando(true);
    try {
      await db.transaction(
        'rw',
        db.productos,
        db.movimientosInventario,
        db.categorias, // 👈 incluir categorías en la transacción
        async () => {
          // 1. Restar stock en origen
          const stockAnteriorOrigen = productoSeleccionado.stockActual;
          const stockNuevoOrigen = stockAnteriorOrigen - cantidad;
          await db.productos.update(productoSeleccionado.id!, {
            stockActual: stockNuevoOrigen,
          });

          // Registrar movimiento de salida
          await db.movimientosInventario.add({
            productoId: productoSeleccionado.id!,
            productoNombre: productoSeleccionado.nombre,
            tipo: 'transferencia_salida',
            cantidad: -cantidad,
            motivo: `Transferencia a ${destinoNombre}`,
            fecha: new Date(),
            realizadoPor: usuarioActual.nombre,
            stockAnterior: stockAnteriorOrigen,
            stockNuevo: stockNuevoOrigen,
            puntoDeVentaId: origenId,
            pdvRelacionadoId: destinoId,
            pdvRelacionadoNombre: destinoNombre,
          });

          // 2. Buscar o crear la categoría equivalente en el DESTINO
          let categoriaIdDestino: number | undefined = productoSeleccionado.categoriaId;
          try {
            const categoriaOrigen = productoSeleccionado.categoriaId
              ? await db.categorias.get(productoSeleccionado.categoriaId)
              : null;

            if (categoriaOrigen) {
              // Buscar categoría con el mismo nombre en el destino
              const catDestino = await db.categorias
                .where('puntoDeVentaId')
                .equals(destinoId)
                .filter((c) => c.nombre.toLowerCase() === categoriaOrigen.nombre.toLowerCase())
                .first();

              if (catDestino) {
                categoriaIdDestino = catDestino.id;
              } else {
                // Crear la categoría en el destino con los mismos datos
                categoriaIdDestino = await db.categorias.add({
                  puntoDeVentaId: destinoId,
                  nombre: categoriaOrigen.nombre,
                  descripcion: categoriaOrigen.descripcion,
                  creadoEn: new Date(),
                });
                await limpiarGeneralSiVacia(destinoId);
              }
            } else {
              // Sin categoría origen → usar/crear "General" en el destino
              // (ya no creamos "General"; si no hay categorías reales, usamos la primera que exista)
              const generalDestino = await db.categorias
                .where('puntoDeVentaId')
                .equals(destinoId)
                .filter((c) => c.nombre.toLowerCase() === 'general')
                .first();

              if (generalDestino) {
                categoriaIdDestino = generalDestino.id;
              } else {
                categoriaIdDestino = await db.categorias.add({
                  puntoDeVentaId: destinoId,
                  nombre: 'General',
                  descripcion: 'Categoría por defecto',
                  creadoEn: new Date(),
                });
              }
            }
          } catch (err) {
            console.warn('[transferencias] No se pudo mapear categoría:', err);
          }

          // 3. Buscar o crear producto en destino
          let prodDestino = await db.productos
            .where({ puntoDeVentaId: destinoId, nombre: productoSeleccionado.nombre })
            .first();

          if (!prodDestino) {
            // Clonar producto con la categoría del destino
            const { id, ...rest } = productoSeleccionado;
            const nuevoId = await db.productos.add({
              ...rest,
              puntoDeVentaId: destinoId,
              categoriaId: categoriaIdDestino ?? productoSeleccionado.categoriaId,
              stockActual: cantidad,
              fechaCreacion: new Date(),
            });
            prodDestino = {
              ...productoSeleccionado,
              id: nuevoId,
              puntoDeVentaId: destinoId,
              categoriaId: categoriaIdDestino ?? productoSeleccionado.categoriaId,
              stockActual: cantidad,
            };
          } else {
            // Ya existe → sumar stock (categoría la dejamos como está en destino)
            const stockAnteriorDestino = prodDestino.stockActual;
            const stockNuevoDestino = stockAnteriorDestino + cantidad;
            await db.productos.update(prodDestino.id!, {
              stockActual: stockNuevoDestino,
            });
            prodDestino = { ...prodDestino, stockActual: stockNuevoDestino };
          }

          // Registrar movimiento de entrada
          await db.movimientosInventario.add({
            productoId: prodDestino.id!,
            productoNombre: prodDestino.nombre,
            tipo: 'transferencia_entrada',
            cantidad: cantidad,
            motivo: `Transferencia desde ${origenNombre}`,
            fecha: new Date(),
            realizadoPor: usuarioActual.nombre,
            stockAnterior: prodDestino.stockActual - cantidad,
            stockNuevo: prodDestino.stockActual,
            puntoDeVentaId: destinoId,
            pdvRelacionadoId: origenId,
            pdvRelacionadoNombre: origenNombre,
          });
        }
      );

      await registrarLog('transferencia_creada', `Transf: ${productoSeleccionado.nombre}`, {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
        detalles: `${cantidad} u. de ${origenNombre} a ${destinoNombre}`,
      });

      // Avisar al resto de la app que productos Y categorías cambiaron
      window.dispatchEvent(new Event('productos-cambiados'));
      window.dispatchEvent(new Event('pdvs-cambiados'));

      toast.ok('Transferencia realizada', 'Stock y categoría actualizados correctamente');
      setForm({ productoId: '', cantidad: '', pdvOrigenId: '', pdvDestinoId: '' });
      await recargar();
    } catch (e: any) {
      console.error('[transferencias] Error:', e);
      toast.error('Error al transferir', e?.message);
    } finally {
      setProcesando(false);
    }
  };

  // ===== FILTROS Y AGRUPACIÓN =====
  const transferenciasAgrupadas = useMemo(() => {
    const salidas = movimientos.filter((m) => m.tipo === 'transferencia_salida');

    return salidas.map((salida) => {
      const entrada = movimientos.find(
        (m) =>
          m.tipo === 'transferencia_entrada' &&
          m.productoNombre === salida.productoNombre &&
          Math.abs(new Date(m.fecha).getTime() - new Date(salida.fecha).getTime()) < 5000
      );

      return {
        id: salida.id,
        productoNombre: salida.productoNombre,
        cantidad: Math.abs(salida.cantidad),
        pdvOrigenNombre:
          pdvList.find((p) => p.id === salida.puntoDeVentaId)?.nombre || 'Origen',
        pdvDestinoNombre: salida.pdvRelacionadoNombre || 'Destino',
        fecha: salida.fecha,
        estado: entrada ? 'completada' : 'pendiente',
      };
    });
  }, [movimientos, pdvList]);

  const transferenciasFiltradas = useMemo(() => {
    let lista = transferenciasAgrupadas;
    if (filtroEstado !== 'todos') {
      lista = lista.filter((t) => t.estado === filtroEstado);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      lista = lista.filter(
        (t) =>
          t.productoNombre.toLowerCase().includes(q) ||
          t.pdvOrigenNombre.toLowerCase().includes(q) ||
          t.pdvDestinoNombre.toLowerCase().includes(q)
      );
    }
    return lista;
  }, [transferenciasAgrupadas, filtroEstado, search]);

  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Transferencias"
          subtitle="Cargando…"
          icon={<ArrowRightLeft className="w-5 h-5" />}
        />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Transferencias"
        subtitle="Mueve productos entre puntos de venta"
        icon={<ArrowRightLeft className="w-5 h-5" />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        {/* Formulario */}
        <div>
          <Card>
            <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-400" />
              Nueva transferencia
            </h3>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">Origen *</label>
                <Select
                  value={form.pdvOrigenId}
                  onChange={(e) =>
                    setForm({ ...form, pdvOrigenId: e.target.value, productoId: '' })
                  }
                >
                  <option value="">Seleccionar origen</option>
                  {pdvList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.icono || '🏪'} {p.nombre}
                      {!p.activo ? ' (inactivo)' : ''}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">Producto *</label>
                <Select
                  value={form.productoId}
                  onChange={(e) => setForm({ ...form, productoId: e.target.value })}
                  disabled={!form.pdvOrigenId}
                >
                  <option value="">Seleccionar producto</option>
                  {productosOrigen.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} (Stock: {stockTotalProducto(p)})
                    </option>
                  ))}
                </Select>
                {form.pdvOrigenId && productosOrigen.length === 0 && (
                  <p className="text-xs text-amber-400 mt-1.5">
                    Este PDV no tiene productos disponibles para transferir
                  </p>
                )}
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">Cantidad *</label>
                <Input
                  type="number"
                  value={form.cantidad}
                  onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
                  placeholder="0"
                  className="tabular-nums"
                  min="1"
                  max={
                    productoSeleccionado
                      ? stockTotalProducto(productoSeleccionado)
                      : undefined
                  }
                />
                {productoSeleccionado && (
                  <p className="text-xs text-slate-500 mt-1">
                    Disponible: {stockTotalProducto(productoSeleccionado)}
                  </p>
                )}
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">Destino *</label>
                <Select
                  value={form.pdvDestinoId}
                  onChange={(e) => setForm({ ...form, pdvDestinoId: e.target.value })}
                  error={!!form.pdvDestinoId && form.pdvDestinoId === form.pdvOrigenId}
                >
                  <option value="">Seleccionar destino</option>
                  {pdvList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.icono || '🏪'} {p.nombre}
                      {!p.activo ? ' (inactivo)' : ''}
                    </option>
                  ))}
                </Select>
                {form.pdvDestinoId && form.pdvDestinoId === form.pdvOrigenId && (
                  <p className="text-xs text-red-400 mt-1.5">
                    El destino debe ser distinto al origen
                  </p>
                )}
              </div>
              <Button
                fullWidth
                onClick={crearTransferencia}
                disabled={!formValido || procesando}
                loading={procesando}
                leftIcon={!procesando && <ArrowRightLeft className="w-4 h-4" />}
              >
                Transferir stock
              </Button>
            </div>
          </Card>
        </div>

        {/* Historial */}
        <div className="lg:col-span-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
            <Input
              placeholder="Buscar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
            />
            <Select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
              <option value="todos">Todos los estados</option>
              <option value="completada">Completadas</option>
              <option value="pendiente">Pendientes</option>
            </Select>
          </div>

          <Card padding="sm">
            {transferenciasFiltradas.length > 0 ? (
              <div className="space-y-2">
                {transferenciasFiltradas.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 p-3 rounded-lg border border-white/5 hover:border-white/10 hover:bg-white/5 transition-colors duration-150"
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-100 truncate">
                        {t.productoNombre}
                      </p>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                        <span className="truncate">{t.pdvOrigenNombre}</span>
                        <ArrowRight className="w-3 h-3 shrink-0" />
                        <span className="truncate">{t.pdvDestinoNombre}</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-sm font-semibold text-white tabular-nums">
                        {t.cantidad} u
                      </span>
                      <Badge variant={t.estado === 'completada' ? 'success' : 'warning'} dot>
                        {t.estado}
                      </Badge>
                    </div>
                    <span className="text-xs text-slate-500 whitespace-nowrap shrink-0 hidden sm:block">
                      {new Date(t.fecha).toLocaleDateString('es', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<ArrowRightLeft className="w-6 h-6" />}
                title="No hay transferencias"
                description="Crea una nueva transferencia para mover stock entre PDVs"
              />
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}