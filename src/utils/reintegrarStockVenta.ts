import { db } from '@/db';
import type { DesgloseReembolso, ItemCarrito, MovimientoInventario, Venta } from '@/db';

const TIPOS_REEMBOLSO = ['efectivo', 'tarjeta', 'transferencia', 'fiado'] as const;

/** Distribuye el importe devuelto proporcionalmente a los métodos de pago originales. */
export function calcularDesgloseReembolso(venta: Venta, importe: number): DesgloseReembolso {
  const resultado: DesgloseReembolso = {
    efectivo: 0,
    tarjeta: 0,
    transferencia: 0,
    fiado: 0,
  };
  const totales = {
    efectivo: 0,
    tarjeta: 0,
    transferencia: 0,
    fiado: 0,
  };

  for (const pago of venta.metodosPago ?? []) {
    if (pago.tipo in totales) {
      totales[pago.tipo as keyof typeof totales] += Math.max(0, pago.montoEnCUP);
    }
  }

  const totalPagado = Object.values(totales).reduce((suma, valor) => suma + valor, 0);
  const centimosObjetivo = Math.max(0, Math.round(importe * 100));
  if (totalPagado <= 0 || centimosObjetivo === 0) return resultado;

  const asignaciones = TIPOS_REEMBOLSO.map((tipo) => {
    const exacto = centimosObjetivo * (totales[tipo] / totalPagado);
    const base = Math.floor(exacto);
    return { tipo, centimos: base, resto: exacto - base };
  });
  let pendientes = centimosObjetivo - asignaciones.reduce((suma, item) => suma + item.centimos, 0);
  asignaciones
    .sort((a, b) => b.resto - a.resto)
    .forEach((item) => {
      if (pendientes <= 0) return;
      item.centimos += 1;
      pendientes -= 1;
    });
  for (const item of asignaciones) {
    resultado[item.tipo] = item.centimos / 100;
  }

  return resultado;
}

/** Recupera también ventas antiguas que solo guardaban un producto simple. */
export async function obtenerItemsVenta(venta: Venta): Promise<ItemCarrito[]> {
  if (venta.items?.length) return venta.items;
  if (!venta.productoId || !venta.cantidad || venta.cantidad <= 0) {
    throw new Error('La venta no conserva el detalle de artículos necesario para devolver el stock');
  }
  const producto = await db.productos.get(venta.productoId);
  if (!producto || producto.esCompuesto || producto.tieneVariantes) {
    throw new Error('Esta venta antigua no conserva la receta o variante original; requiere revisión manual antes de devolverla');
  }
  return [{
    productoId: producto.id!,
    productoNombre: venta.productoNombre || producto.nombre,
    codigoBarras: producto.codigoBarras,
    cantidad: venta.cantidad,
    precioUnitario: venta.precioUnitario ?? (venta.total / venta.cantidad),
    precioCompra: producto.precioCompra,
    subtotal: venta.total,
    unidadMedida: producto.unidadMedida,
  }];
}

/**
 * Reintegra exactamente el stock consumido por una línea de venta.
 * Para productos compuestos usa la receta guardada en el carrito de aquella venta,
 * no la receta actual que pudo haber cambiado.
 * Debe ejecutarse dentro de una transacción que incluya productos y movimientosInventario.
 */
export async function reintegrarStockItemVenta(
  item: ItemCarrito,
  venta: Venta,
  tipo: Extract<MovimientoInventario['tipo'], 'entrada' | 'devolucion'>,
  motivo: string,
  realizadoPor: string
): Promise<void> {
  if (!Number.isFinite(item.cantidad) || item.cantidad <= 0) {
    throw new Error(`Cantidad inválida para ${item.productoNombre}`);
  }

  if (item.esCompuesto) {
    if (!item.componentes?.length) {
      throw new Error(`La venta no conserva la receta de ${item.productoNombre}; no se modificó el inventario`);
    }

    for (const componente of item.componentes) {
      if (!Number.isFinite(componente.cantidad) || componente.cantidad <= 0) {
        throw new Error(`Cantidad de receta inválida para ${componente.productoNombre}`);
      }
      const producto = await db.productos.get(componente.productoId);
      if (
        !producto ||
        producto.puntoDeVentaId !== venta.puntoDeVentaId ||
        producto.tieneVariantes ||
        producto.esCompuesto
      ) {
        throw new Error(`No se puede reponer el componente ${componente.productoNombre}; revisa el inventario`);
      }

      const cantidad = componente.cantidad * item.cantidad;
      const stockAnterior = producto.stockActual;
      const stockNuevo = stockAnterior + cantidad;
      await db.productos.update(producto.id!, { stockActual: stockNuevo });
      await db.movimientosInventario.add({
        productoId: producto.id!,
        productoNombre: producto.nombre,
        tipo,
        cantidad,
        motivo,
        fecha: new Date(),
        realizadoPor,
        stockAnterior,
        stockNuevo,
        puntoDeVentaId: venta.puntoDeVentaId,
      });
    }
    return;
  }

  const producto = await db.productos.get(item.productoId);
  if (!producto || producto.puntoDeVentaId !== venta.puntoDeVentaId || producto.esCompuesto) {
    throw new Error(`No se puede reponer ${item.productoNombre}; el producto no está disponible en este PDV`);
  }

  if (item.varianteId) {
    if (!producto.tieneVariantes) {
      throw new Error(`La configuración de variantes de ${producto.nombre} ha cambiado`);
    }
    const variante = producto.variantes?.find((v) => v.id === item.varianteId);
    if (!variante) {
      throw new Error(`No se encuentra la variante original de ${producto.nombre}`);
    }
    const stockAnterior = variante.stockActual;
    const stockNuevo = stockAnterior + item.cantidad;
    const variantesActualizadas = (producto.variantes ?? []).map((v) =>
      v.id === variante.id ? { ...v, stockActual: stockNuevo } : v
    );
    await db.productos.update(producto.id!, {
      variantes: variantesActualizadas,
      stockActual: variantesActualizadas.reduce((suma, v) => suma + v.stockActual, 0),
    });
    await db.movimientosInventario.add({
      productoId: producto.id!,
      productoNombre: producto.nombre,
      tipo,
      cantidad: item.cantidad,
      motivo,
      fecha: new Date(),
      realizadoPor,
      stockAnterior,
      stockNuevo,
      puntoDeVentaId: venta.puntoDeVentaId,
      varianteId: variante.id,
      varianteNombre: variante.nombre,
    });
    return;
  }

  if (producto.tieneVariantes) {
    throw new Error(`Falta la variante original de ${producto.nombre}; no se modificó el inventario`);
  }
  const stockAnterior = producto.stockActual;
  const stockNuevo = stockAnterior + item.cantidad;
  await db.productos.update(producto.id!, { stockActual: stockNuevo });
  await db.movimientosInventario.add({
    productoId: producto.id!,
    productoNombre: producto.nombre,
    tipo,
    cantidad: item.cantidad,
    motivo,
    fecha: new Date(),
    realizadoPor,
    stockAnterior,
    stockNuevo,
    puntoDeVentaId: venta.puntoDeVentaId,
  });
}
