import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowRightLeft,
  ArrowRight,
  Plus,
  Package,
  Search,
} from 'lucide-react';
import { Card, Button, Badge, Input, Select, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, stockTotalProducto, permiteFracciones } from '@/db';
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
  const procesandoRef = useRef(false);

  const [form, setForm] = useState({
    productoId: '',
    varianteId: '',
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

  const varianteSeleccionada = useMemo(
    () => productoSeleccionado?.variantes?.find((v) => v.id === form.varianteId),
    [productoSeleccionado, form.varianteId]
  );

  const stockDisponible = productoSeleccionado
    ? productoSeleccionado.tieneVariantes
      ? varianteSeleccionada?.stockActual ?? 0
      : productoSeleccionado.stockActual
    : 0;

  const cantidadTransferencia = Number(form.cantidad);
  const aceptaFracciones = permiteFracciones(productoSeleccionado?.unidadMedida);
  const formValido = Boolean(
    form.productoId &&
    form.cantidad.trim() &&
    Number.isFinite(cantidadTransferencia) &&
    (aceptaFracciones || Number.isInteger(cantidadTransferencia)) &&
    cantidadTransferencia > 0 &&
    form.pdvOrigenId &&
    form.pdvDestinoId &&
    form.pdvOrigenId !== form.pdvDestinoId &&
    productoSeleccionado &&
    (!productoSeleccionado.tieneVariantes || Boolean(varianteSeleccionada)) &&
    cantidadTransferencia <= stockDisponible
  );

  // ===== TRANSFERIR =====
  const crearTransferencia = async () => {
    if (!formValido || !productoSeleccionado || procesandoRef.current) return;

    const cantidad = cantidadTransferencia;
    const origenId = Number(form.pdvOrigenId);
    const destinoId = Number(form.pdvDestinoId);
    const origenNombre = pdvList.find((p) => p.id === origenId)?.nombre || 'Origen';
    const destinoNombre = pdvList.find((p) => p.id === destinoId)?.nombre || 'Destino';
    const fechaTransferencia = new Date();

    procesandoRef.current = true;
    setProcesando(true);
    try {
      await db.transaction(
        'rw',
        db.productos,
        db.movimientosInventario,
        db.categorias,
        async () => {
          const origen = await db.productos.get(productoSeleccionado.id!);
          if (!origen || origen.puntoDeVentaId !== origenId || origen.esCompuesto) {
            throw new Error('El producto ya no está disponible en el punto de venta de origen');
          }

          const varianteOrigen = origen.tieneVariantes
            ? origen.variantes?.find((v) => v.id === form.varianteId)
            : undefined;
          if (origen.tieneVariantes && !varianteOrigen) {
            throw new Error('La variante seleccionada ya no existe en el origen');
          }
          if (!origen.tieneVariantes && form.varianteId) {
            throw new Error('El producto ya no tiene variantes; vuelve a seleccionarlo');
          }

          const stockAnteriorOrigen = varianteOrigen?.stockActual ?? origen.stockActual;
          if (cantidad > stockAnteriorOrigen) {
            throw new Error(`Stock insuficiente en origen. Disponible: ${stockAnteriorOrigen}`);
          }
          const stockNuevoOrigen = stockAnteriorOrigen - cantidad;

          if (varianteOrigen) {
            const variantesActualizadas = (origen.variantes ?? []).map((v) =>
              v.id === varianteOrigen.id ? { ...v, stockActual: stockNuevoOrigen } : v
            );
            await db.productos.update(origen.id!, {
              variantes: variantesActualizadas,
              stockActual: variantesActualizadas.reduce((s, v) => s + v.stockActual, 0),
            });
          } else {
            await db.productos.update(origen.id!, { stockActual: stockNuevoOrigen });
          }

          await db.movimientosInventario.add({
            productoId: origen.id!,
            productoNombre: origen.nombre,
            tipo: 'transferencia_salida',
            cantidad: -cantidad,
            motivo: `Transferencia a ${destinoNombre}`,
            fecha: fechaTransferencia,
            realizadoPor: usuarioActual.nombre,
            stockAnterior: stockAnteriorOrigen,
            stockNuevo: stockNuevoOrigen,
            puntoDeVentaId: origenId,
            pdvRelacionadoId: destinoId,
            pdvRelacionadoNombre: destinoNombre,
            ...(varianteOrigen ? { varianteId: varianteOrigen.id, varianteNombre: varianteOrigen.nombre } : {}),
          });

          // La categoría de destino debe pertenecer al PDV destino.
          let categoriaIdDestino: number;
          const categoriaOrigen = origen.categoriaId
            ? await db.categorias.get(origen.categoriaId)
            : undefined;
          if (categoriaOrigen) {
            const categoriaExistente = await db.categorias
              .where('puntoDeVentaId')
              .equals(destinoId)
              .filter((categoria) => categoria.nombre.toLocaleLowerCase() === categoriaOrigen.nombre.toLocaleLowerCase())
              .first();
            categoriaIdDestino = categoriaExistente?.id ?? await db.categorias.add({
              puntoDeVentaId: destinoId,
              nombre: categoriaOrigen.nombre,
              descripcion: categoriaOrigen.descripcion,
              creadoEn: new Date(),
            });
            if (!categoriaExistente) await limpiarGeneralSiVacia(destinoId);
          } else {
            const categoriaGeneral = await db.categorias
              .where('puntoDeVentaId')
              .equals(destinoId)
              .filter((categoria) => categoria.nombre.toLocaleLowerCase() === 'general')
              .first();
            categoriaIdDestino = categoriaGeneral?.id ?? await db.categorias.add({
              puntoDeVentaId: destinoId,
              nombre: 'General',
              descripcion: 'Categoría por defecto',
              creadoEn: new Date(),
            });
          }

          const productosMismoNombre = await db.productos
            .where('puntoDeVentaId')
            .equals(destinoId)
            .filter((producto) => producto.nombre.trim().toLocaleLowerCase() === origen.nombre.trim().toLocaleLowerCase())
            .toArray();

          let destino: Producto | undefined;
          const codigoOrigen = origen.codigoBarras?.trim();
          if (codigoOrigen) {
            destino = productosMismoNombre.find(
              (producto) => producto.codigoBarras?.trim() === codigoOrigen
            );
            if (!destino && productosMismoNombre.length > 0) {
              throw new Error('Hay productos con el mismo nombre pero distinto código de barras en destino. Revisa el catálogo antes de transferir.');
            }
          } else {
            const candidatos = productosMismoNombre.filter(
              (producto) =>
                !producto.codigoBarras?.trim() &&
                producto.categoriaId === categoriaIdDestino &&
                Boolean(producto.tieneVariantes) === Boolean(varianteOrigen)
            );
            if (candidatos.length > 1) {
              throw new Error('Hay varios productos sin código con ese nombre en destino. Añade códigos de barras para identificarlo antes de transferir.');
            }
            destino = candidatos[0];
          }

          let stockAnteriorDestino = 0;
          let stockNuevoDestino = cantidad;
          if (!destino) {
            const { id, ...datosOrigen } = origen;
            void id;
            const variantesDestino = varianteOrigen
              ? (origen.variantes ?? []).map((v) => ({
                  ...v,
                  stockActual: v.id === varianteOrigen.id ? cantidad : 0,
                }))
              : undefined;
            const nuevoId = await db.productos.add({
              ...datosOrigen,
              puntoDeVentaId: destinoId,
              categoriaId: categoriaIdDestino,
              stockActual: variantesDestino
                ? variantesDestino.reduce((s, v) => s + v.stockActual, 0)
                : cantidad,
              fechaCreacion: new Date(),
              ...(variantesDestino ? { variantes: variantesDestino } : {}),
            });
            destino = {
              ...origen,
              id: nuevoId,
              puntoDeVentaId: destinoId,
              categoriaId: categoriaIdDestino,
              stockActual: variantesDestino
                ? variantesDestino.reduce((s, v) => s + v.stockActual, 0)
                : cantidad,
              ...(variantesDestino ? { variantes: variantesDestino } : {}),
            };
          } else {
            if (Boolean(destino.tieneVariantes) !== Boolean(varianteOrigen)) {
              throw new Error('El producto de destino tiene una configuración de variantes incompatible');
            }
            if (varianteOrigen) {
              const variantesDestino = [...(destino.variantes ?? [])];
              const indiceVariante = variantesDestino.findIndex((v) => v.id === varianteOrigen.id);
              stockAnteriorDestino = indiceVariante >= 0
                ? variantesDestino[indiceVariante].stockActual
                : 0;
              stockNuevoDestino = stockAnteriorDestino + cantidad;
              if (indiceVariante >= 0) {
                variantesDestino[indiceVariante] = {
                  ...variantesDestino[indiceVariante],
                  stockActual: stockNuevoDestino,
                };
              } else {
                variantesDestino.push({ ...varianteOrigen, stockActual: cantidad });
              }
              await db.productos.update(destino.id!, {
                variantes: variantesDestino,
                stockActual: variantesDestino.reduce((s, v) => s + v.stockActual, 0),
              });
            } else {
              stockAnteriorDestino = destino.stockActual;
              stockNuevoDestino = stockAnteriorDestino + cantidad;
              await db.productos.update(destino.id!, { stockActual: stockNuevoDestino });
            }
          }

          await db.movimientosInventario.add({
            productoId: destino.id!,
            productoNombre: destino.nombre,
            tipo: 'transferencia_entrada',
            cantidad,
            motivo: `Transferencia desde ${origenNombre}`,
            fecha: fechaTransferencia,
            realizadoPor: usuarioActual.nombre,
            stockAnterior: stockAnteriorDestino,
            stockNuevo: stockNuevoDestino,
            puntoDeVentaId: destinoId,
            pdvRelacionadoId: origenId,
            pdvRelacionadoNombre: origenNombre,
            ...(varianteOrigen ? { varianteId: varianteOrigen.id, varianteNombre: varianteOrigen.nombre } : {}),
          });
        }
      );

      try {
        await registrarLog('transferencia_creada', `Transf: ${productoSeleccionado.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
          puntoDeVentaId: origenId,
          detalles: `${cantidad} u. de ${origenNombre} a ${destinoNombre}`,
        });
      } catch (errorLog) {
        console.warn('[transferencias] Transferencia guardada, pero falló la auditoría:', errorLog);
      }

      window.dispatchEvent(new Event('productos-cambiados'));
      window.dispatchEvent(new Event('pdvs-cambiados'));
      toast.ok('Transferencia realizada', 'Stock y categoría actualizados correctamente');
      setForm({ productoId: '', varianteId: '', cantidad: '', pdvOrigenId: '', pdvDestinoId: '' });
      await recargar();
    } catch (e: unknown) {
      console.error('[transferencias] Error:', e);
      toast.error('Error al transferir', e instanceof Error ? e.message : undefined);
    } finally {
      procesandoRef.current = false;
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
          m.varianteId === salida.varianteId &&
          m.puntoDeVentaId === salida.pdvRelacionadoId &&
          m.pdvRelacionadoId === salida.puntoDeVentaId &&
          Math.abs(m.cantidad) === Math.abs(salida.cantidad) &&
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
                    setForm({ ...form, pdvOrigenId: e.target.value, productoId: '', varianteId: '' })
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
                  onChange={(e) => setForm({ ...form, productoId: e.target.value, varianteId: '' })}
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
              {productoSeleccionado?.tieneVariantes && (
                <div>
                  <label className="text-xs text-slate-400 mb-1.5 block">Variante *</label>
                  <Select
                    value={form.varianteId}
                    onChange={(e) => setForm({ ...form, varianteId: e.target.value })}
                  >
                    <option value="">Seleccionar variante</option>
                    {(productoSeleccionado.variantes ?? []).map((variante) => (
                      <option key={variante.id} value={variante.id}>
                        {variante.nombre} (Stock: {variante.stockActual})
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">Cantidad *{productoSeleccionado?.unidadMedida ? ` (${productoSeleccionado.unidadMedida})` : ''}</label>
                <Input
                  type="number"
                  value={form.cantidad}
                  onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
                  placeholder="0"
                  className="tabular-nums"
                  min={aceptaFracciones ? '0.01' : '1'}
                  step={aceptaFracciones ? 'any' : '1'}
                  max={productoSeleccionado ? stockDisponible : undefined}
                />
                {productoSeleccionado && (
                  <p className="text-xs text-slate-500 mt-1">
                    Disponible: {stockDisponible} {productoSeleccionado.unidadMedida || 'u'}
                    {aceptaFracciones && ' · Se permiten decimales'}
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