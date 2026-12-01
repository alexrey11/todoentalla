import {
    db,
    type Mesa,
    type PedidoMesa,
    type ItemPedido,
    type PagoParcial,
    type EstacionKDS,
    type Zona,
    type ItemCarrito,
    type MetodoPago,
    calcularComision,
} from '@/db';

// ===== ZONAS Y MESAS =====

export async function crearZona(pdvId: number, nombre: string): Promise<number> {
    return db.zonas.add({ puntoDeVentaId: pdvId, nombre, activa: true });
}

export async function crearMesa(
    pdvId: number,
    numero: string,
    zonaId?: number,
    capacidad?: number
): Promise<number> {
    return db.mesas.add({
        puntoDeVentaId: pdvId,
        numero,
        zonaId,
        capacidad,
        estado: 'libre',
        activa: true,
        creadoEn: new Date(),
    });
}

// ===== PEDIDOS Y ASIENTOS =====

export async function abrirMesa(
    mesaId: number,
    usuario: { id: number; nombre: string },
    comensales: number
): Promise<number> {
    const mesa = await db.mesas.get(mesaId);
    if (!mesa || mesa.estado !== 'libre') throw new Error('Mesa no disponible');
    const pdv = await db.puntosDeVenta.get(mesa.puntoDeVentaId);
    if (!pdv) throw new Error('PDV no encontrado');

    const asientos = Array.from({ length: comensales }, (_, i) => i + 1);

    const pedidoId = await db.pedidosMesa.add({
        mesaId,
        mesaNumero: mesa.numero,
        puntoDeVentaId: mesa.puntoDeVentaId,
        puntoDeVentaNombre: pdv.nombre,
        meseroId: usuario.id,
        meseroNombre: usuario.nombre,
        items: [],
        asientos,
        estado: 'abierto',
        abiertoEn: new Date(),
        comensales,
        subtotal: 0,
        total: 0,
        pagos: [],
        cursosActivos: [],
    });

    await db.mesas.update(mesaId, {
        estado: 'ocupada',
        meseroAsignadoId: usuario.id,
        meseroAsignadoNombre: usuario.nombre,
    });

    return pedidoId;
}

export async function añadirItem(
    pedidoId: number,
    item: ItemCarrito,
    asiento?: number,
    curso?: string,
    estacion?: string
): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido || pedido.estado !== 'abierto') throw new Error('Pedido no abierto');

    const nuevoItem: ItemPedido = {
        ...item,
        asiento,
        curso,
        estacion,
        estado: 'pendiente',
    };

    const items = [...pedido.items, nuevoItem];
    const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
    await db.pedidosMesa.update(pedidoId, { items, subtotal, total: subtotal });
}

export async function actualizarItem(
    pedidoId: number,
    index: number,
    cambios: Partial<ItemPedido>
): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    const items = [...pedido.items];
    if (!items[index]) return;
    items[index] = { ...items[index], ...cambios };
    const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
    await db.pedidosMesa.update(pedidoId, { items, subtotal, total: subtotal });
}

export async function quitarItem(pedidoId: number, index: number): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    const items = pedido.items.filter((_, i) => i !== index);
    const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
    await db.pedidosMesa.update(pedidoId, { items, subtotal, total: subtotal });
}

// ===== FUSIÓN Y TRANSFERENCIA =====

export async function fusionarMesas(
    pedidoOrigenId: number,
    pedidoDestinoId: number
): Promise<void> {
    const origen = await db.pedidosMesa.get(pedidoOrigenId);
    const destino = await db.pedidosMesa.get(pedidoDestinoId);
    if (!origen || !destino) throw new Error('Pedido no encontrado');

    const items = [...destino.items, ...origen.items];
    const subtotal = items.reduce((s, i) => s + i.subtotal, 0);

    const maxAsientoDestino = Math.max(...destino.asientos, 0);
    const asientosOrigenRenumerados = origen.items
        .map((i) => i.asiento)
        .filter((a): a is number => a !== undefined)
        .map((a) => a + maxAsientoDestino);
    const asientos = [...new Set([...destino.asientos, ...asientosOrigenRenumerados])];

    await db.pedidosMesa.update(pedidoDestinoId, {
        items,
        asientos,
        subtotal,
        total: subtotal,
    });

    await db.pedidosMesa.update(pedidoOrigenId, {
        estado: 'cancelado',
        cerradoEn: new Date(),
        notas: `Fusionado con mesa ${destino.mesaNumero}`,
    });

    await db.mesas.update(origen.mesaId, {
        estado: 'libre',
        meseroAsignadoId: undefined,
        meseroAsignadoNombre: undefined,
    });
}

export async function transferirMesa(
    pedidoId: number,
    nuevaMesaId: number
): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) throw new Error('Pedido no encontrado');
    const nuevaMesa = await db.mesas.get(nuevaMesaId);
    if (!nuevaMesa || nuevaMesa.estado !== 'libre') throw new Error('Mesa destino no disponible');

    await db.mesas.update(pedido.mesaId, {
        estado: 'libre',
        meseroAsignadoId: undefined,
        meseroAsignadoNombre: undefined,
    });
    await db.mesas.update(nuevaMesaId, {
        estado: pedido.estado === 'por_cobrar' ? 'por_cobrar' : 'ocupada',
        meseroAsignadoId: pedido.meseroId,
        meseroAsignadoNombre: pedido.meseroNombre,
    });
    await db.pedidosMesa.update(pedidoId, {
        mesaId: nuevaMesaId,
        mesaNumero: nuevaMesa.numero,
    });
}

// ===== DIVISIÓN DE CUENTAS =====

export interface DivisionCuenta {
    tipo: 'por_asiento' | 'por_item' | 'partes_iguales' | 'monto_personalizado';
    asiento?: number;
    indices?: number[];
    monto?: number;
}

export async function dividirCuenta(
    pedidoId: number,
    division: DivisionCuenta
): Promise<{ items: ItemPedido[]; total: number }> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) throw new Error('Pedido no encontrado');

    let itemsSeleccionados: ItemPedido[] = [];
    let total = 0;

    switch (division.tipo) {
        case 'por_asiento':
            itemsSeleccionados = pedido.items.filter((i) => i.asiento === division.asiento);
            total = itemsSeleccionados.reduce((s, i) => s + i.subtotal, 0);
            break;
        case 'por_item':
            itemsSeleccionados =
                division.indices?.map((i) => pedido.items[i]).filter(Boolean) || [];
            total = itemsSeleccionados.reduce((s, i) => s + i.subtotal, 0);
            break;
        case 'partes_iguales':
            total = pedido.subtotal / (division.monto || 2);
            itemsSeleccionados = pedido.items;
            break;
        case 'monto_personalizado':
            total = division.monto || 0;
            itemsSeleccionados = pedido.items;
            break;
    }

    return { items: itemsSeleccionados, total };
}

// ===== COBRO =====

/**
 * Cobra un pedido de mesa.
 * - Crea la Venta
 * - Descuenta stock (simple, variantes, compuestos)
 * - Registra movimientos de inventario
 * - Suma saldo al cliente si es fiado
 * - Calcula comisión del mesero
 * - Cierra el pedido y libera la mesa
 * Todo en una transacción atómica.
 */
export async function cobrarPedido(
    pedidoId: number,
    metodosPago: MetodoPago[],
    usuario: { id: number; nombre: string },
    opciones?: {
        clienteId?: number;
        clienteNombre?: string;
        esFiado?: boolean;
        notas?: string;
        descuentoGlobalMonto?: number;
    }
): Promise<number> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) throw new Error('Pedido no encontrado');
    if (pedido.estado === 'cobrado') throw new Error('Este pedido ya fue cobrado');
    if (pedido.estado === 'cancelado') throw new Error('Este pedido está cancelado');
    if (pedido.items.length === 0) throw new Error('El pedido está vacío');

    const descuento = opciones?.descuentoGlobalMonto || 0;
    const subtotal = pedido.items.reduce((s, i) => s + i.subtotal, 0);
    const total = Math.max(0, subtotal - descuento);

    const pagado = metodosPago.reduce((s, m) => s + m.montoEnCUP, 0);
    if (pagado < total - 0.01) {
        throw new Error(
            `Faltan ${(total - pagado).toFixed(2)} CUP. Total: ${total.toFixed(2)}, pagado: ${pagado.toFixed(2)}`
        );
    }

    // Comisión del mesero
    let comision = 0;
    try {
        const vendedor = await db.usuarios.get(pedido.meseroId);
        if (vendedor?.comisionPorcentaje) {
            comision = total * (vendedor.comisionPorcentaje / 100);
        }
    } catch {
        /* comisión opcional, no falla si no se puede calcular */
    }

    let ventaId: number | null = null;

    await db.transaction(
        'rw',
        [
            db.ventas,
            db.productos,
            db.movimientosInventario,
            db.pedidosMesa,
            db.mesas,
            db.clientes,
        ],
        async () => {
            // 1) Crear Venta
            ventaId = await db.ventas.add({
                items: pedido.items,
                total,
                fecha: new Date(),
                vendedorId: pedido.meseroId,
                vendedorNombre: pedido.meseroNombre,
                estado: 'completada',
                clienteId: opciones?.clienteId,
                clienteNombre: opciones?.clienteNombre,
                metodosPago,
                notas:
                    opciones?.notas ||
                    `Mesa ${pedido.mesaNumero}${pedido.comensales ? ` (${pedido.comensales} pers.)` : ''
                    }`,
                comisionVendedor: comision > 0 ? comision : undefined,
                esFiado: opciones?.esFiado,
                puntoDeVentaId: pedido.puntoDeVentaId,
                puntoDeVentaNombre: pedido.puntoDeVentaNombre,
                descuentoGlobalMonto: descuento > 0 ? descuento : undefined,
                subtotalSinDescuento: descuento > 0 ? subtotal : undefined,
            });

            // 2) Descontar stock por cada item
            for (const item of pedido.items) {
                const producto = await db.productos.get(item.productoId);
                if (!producto || !producto.id) continue;

                // 2.a) Variante
                if (item.varianteId && producto.variantes && producto.variantes.length > 0) {
                    const variantes = producto.variantes.map((v) =>
                        v.id === item.varianteId
                            ? { ...v, stockActual: Math.max(0, v.stockActual - item.cantidad) }
                            : v
                    );
                    await db.productos.update(producto.id, { variantes });
                    continue;
                }

                // 2.b) Compuesto
                if (
                    item.esCompuesto &&
                    item.componentes &&
                    item.componentes.length > 0
                ) {
                    for (const comp of item.componentes) {
                        const prodComp = await db.productos.get(comp.productoId);
                        if (!prodComp || !prodComp.id) continue;
                        const cantDesc = comp.cantidad * item.cantidad;
                        const stockAnterior = prodComp.stockActual;
                        const stockNuevo = Math.max(0, stockAnterior - cantDesc);
                        await db.productos.update(prodComp.id, { stockActual: stockNuevo });
                        await db.movimientosInventario.add({
                            productoId: prodComp.id,
                            productoNombre: prodComp.nombre,
                            tipo: 'salida',
                            cantidad: cantDesc,
                            motivo: `Mesa ${pedido.mesaNumero} (compuesto: ${producto.nombre})`,
                            fecha: new Date(),
                            realizadoPor: usuario.nombre,
                            stockAnterior,
                            stockNuevo,
                            puntoDeVentaId: pedido.puntoDeVentaId,
                        });
                    }
                    continue;
                }

                // 2.c) Simple
                const stockAnterior = producto.stockActual;
                const stockNuevo = Math.max(0, stockAnterior - item.cantidad);
                await db.productos.update(producto.id, { stockActual: stockNuevo });
                await db.movimientosInventario.add({
                    productoId: producto.id,
                    productoNombre: producto.nombre,
                    tipo: 'salida',
                    cantidad: item.cantidad,
                    motivo: `Mesa ${pedido.mesaNumero}`,
                    fecha: new Date(),
                    realizadoPor: usuario.nombre,
                    stockAnterior,
                    stockNuevo,
                    puntoDeVentaId: pedido.puntoDeVentaId,
                });
            }

            // 3) Fiado → sumar saldo al cliente
            if (opciones?.esFiado && opciones.clienteId) {
                const cliente = await db.clientes.get(opciones.clienteId);
                if (cliente) {
                    await db.clientes.update(opciones.clienteId, {
                        saldoPendiente: (cliente.saldoPendiente || 0) + total,
                    });
                }
            }

            // 4) Cerrar pedido
            await db.pedidosMesa.update(pedidoId, {
                estado: 'cobrado',
                cerradoEn: new Date(),
                ventaId,
                pagos: [
                    ...pedido.pagos,
                    ...metodosPago.map((m) => ({
                        monto: m.monto,
                        metodo: m.tipo,
                        moneda: m.moneda,
                        montoEnCUP: m.montoEnCUP,
                        fecha: new Date(),
                        clienteId: opciones?.clienteId,
                    })),
                ],
            });

            // 5) Liberar mesa
            await db.mesas.update(pedido.mesaId, {
                estado: 'libre',
                meseroAsignadoId: undefined,
                meseroAsignadoNombre: undefined,
            });
        }
    );

    if (!ventaId) throw new Error('Error al crear la venta');
    return ventaId;
}

// ===== PAGOS PARCIALES =====

export async function registrarPagoParcial(
    pedidoId: number,
    pago: Omit<PagoParcial, 'id' | 'fecha'>
): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) throw new Error('Pedido no encontrado');
    const nuevoPago: PagoParcial = { ...pago, fecha: new Date() };
    const pagos = [...pedido.pagos, nuevoPago];
    const totalPagado = pagos.reduce((s, p) => s + p.montoEnCUP, 0);

    await db.pedidosMesa.update(pedidoId, { pagos });

    // Si el total pagado cubre el subtotal, cerrar con cobro
    if (totalPagado >= pedido.subtotal - 0.01) {
        await cerrarPedido(pedidoId);
    }
}

/**
 * Cierra un pedido usando los pagos parciales ya acumulados.
 * Wrapper sobre `cobrarPedido` para no duplicar lógica.
 */
export async function cerrarPedido(pedidoId: number): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    if (pedido.estado === 'cobrado') return;

    const metodosPago: MetodoPago[] = pedido.pagos.map((p) => ({
        tipo: p.metodo,
        monto: p.monto,
        moneda: p.moneda,
        montoEnCUP: p.montoEnCUP,
    }));

    // Si el último pago fue fiado, propagar cliente
    const ultimoFiado = [...pedido.pagos].reverse().find((p) => p.metodo === 'fiado');

    await cobrarPedido(
        pedidoId,
        metodosPago,
        { id: pedido.meseroId, nombre: pedido.meseroNombre },
        {
            clienteId: ultimoFiado?.clienteId,
            esFiado: !!ultimoFiado,
        }
    );
}

// ===== CANCELAR / CAMBIO DE ESTADO =====

export async function cancelarPedido(pedidoId: number): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    if (pedido.estado === 'cobrado') {
        throw new Error('No se puede cancelar un pedido ya cobrado');
    }
    await db.pedidosMesa.update(pedidoId, {
        estado: 'cancelado',
        cerradoEn: new Date(),
    });
    await db.mesas.update(pedido.mesaId, {
        estado: 'libre',
        meseroAsignadoId: undefined,
        meseroAsignadoNombre: undefined,
    });
}

export async function pedirCuenta(pedidoId: number): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    await db.pedidosMesa.update(pedidoId, { estado: 'por_cobrar' });
    await db.mesas.update(pedido.mesaId, { estado: 'por_cobrar' });
}

export async function reabrirPedido(pedidoId: number): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    await db.pedidosMesa.update(pedidoId, { estado: 'abierto' });
    await db.mesas.update(pedido.mesaId, { estado: 'ocupada' });
}

// ===== KDS / CURSOS =====

export async function enviarCursoACocina(
    pedidoId: number,
    curso: string
): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) throw new Error('Pedido no encontrado');

    const itemsActualizados = pedido.items.map((item) => {
        if (item.curso === curso && item.estado === 'pendiente') {
            return { ...item, estado: 'en_preparacion' as const };
        }
        return item;
    });

    await db.pedidosMesa.update(pedidoId, {
        items: itemsActualizados,
        cursosActivos: [...new Set([...pedido.cursosActivos, curso])],
    });
}

export async function marcarItemListo(
    pedidoId: number,
    itemIndex: number
): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    const items = [...pedido.items];
    if (items[itemIndex]) {
        items[itemIndex] = { ...items[itemIndex], estado: 'listo' };
        await db.pedidosMesa.update(pedidoId, { items });
    }
}

export async function marcarItemServido(
    pedidoId: number,
    itemIndex: number
): Promise<void> {
    const pedido = await db.pedidosMesa.get(pedidoId);
    if (!pedido) return;
    const items = [...pedido.items];
    if (items[itemIndex]) {
        items[itemIndex] = { ...items[itemIndex], estado: 'servido' };
        await db.pedidosMesa.update(pedidoId, { items });
    }
}