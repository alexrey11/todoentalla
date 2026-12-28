import { useState, useEffect, useMemo } from 'react';
import {
    UtensilsCrossed, Plus, Users, X, Trash2, Search, Check,
    ArrowRightLeft, Receipt, Merge, ChefHat, DollarSign,
} from 'lucide-react';
import { Card, Button, Input, Select, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import {
    db,
    type Mesa,
    type PedidoMesa,
    type Producto,
    type Zona,
    type Usuario,
    type Cliente,
} from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { formatCurrency } from '@/utils/format';
import {
    abrirMesa,
    añadirItem,
    actualizarItem,
    quitarItem,
    fusionarMesas,
    transferirMesa,
    enviarCursoACocina,
} from '@/utils/restaurante';

interface MesasProps {
    usuarioActual: Usuario;
}

export function Mesas({ usuarioActual }: MesasProps) {
    const { pdvActivo } = usePDV();

    // ===== ESTADOS =====
    const [mesas, setMesas] = useState<Mesa[]>([]);
    const [pedidos, setPedidos] = useState<PedidoMesa[]>([]);
    const [productos, setProductos] = useState<Producto[]>([]);
    const [zonas, setZonas] = useState<Zona[]>([]);
    const [clientes, setClientes] = useState<Cliente[]>([]);
    const [cargando, setCargando] = useState(true);

    const [pedidoActivo, setPedidoActivo] = useState<PedidoMesa | null>(null);
    const [mesaAbrir, setMesaAbrir] = useState<Mesa | null>(null);
    const [comensales, setComensales] = useState('2');
    const [modalProd, setModalProd] = useState(false);
    const [buscarProd, setBuscarProd] = useState('');
    const [asientoSeleccionado, setAsientoSeleccionado] = useState(1);
    const [cursoSeleccionado, setCursoSeleccionado] = useState('principal');
    const [modalFusion, setModalFusion] = useState(false);
    const [modalTransferir, setModalTransferir] = useState(false);

    // Cobro
    const [modalCobrar, setModalCobrar] = useState(false);
    const [metodoCobro, setMetodoCobro] = useState<'efectivo' | 'tarjeta' | 'transferencia' | 'fiado'>('efectivo');
    const [efectivoRecibido, setEfectivoRecibido] = useState('');
    const [descuento, setDescuento] = useState('');
    const [clienteFiado, setClienteFiado] = useState<number | ''>('');
    const [procesando, setProcesando] = useState(false);

    // ===== CARGA =====
    const recargar = async () => {
        if (!pdvActivo?.id) return;
        const [ms, ps, prods, zs, cls] = await Promise.all([
            db.mesas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.pedidosMesa.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.productos.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.zonas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.clientes.toArray(),
        ]);
        setMesas(ms.filter((m) => m.activa).sort((a, b) => a.numero.localeCompare(b.numero)));
        setPedidos(ps);
        setProductos(prods);
        setZonas(zs);
        setClientes(cls);
        setCargando(false);
    };

    useEffect(() => {
        recargar();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pdvActivo?.id]);

    useEffect(() => {
        if (!pedidoActivo) return;
        const p = pedidos.find((p) => p.id === pedidoActivo.id);
        if (p) setPedidoActivo(p);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pedidos]);

    // Se mantiene un objeto estable para los handlers. El guard de render
    // situado después de todos los hooks impide operar si falta el ID.
    const usuarioConId: { id: number; nombre: string } = {
        id: usuarioActual.id ?? 0,
        nombre: usuarioActual.nombre,
    };

    // ===== HANDLERS MESAS =====
    const handleClickMesa = (mesa: Mesa) => {
        if (mesa.estado === 'libre') {
            setMesaAbrir(mesa);
            setComensales('2');
        } else {
            const pedido = pedidos.find(
                (p) => p.mesaId === mesa.id && (p.estado === 'abierto' || p.estado === 'por_cobrar')
            );
            if (pedido) {
                setPedidoActivo(pedido);
                setAsientoSeleccionado(pedido.asientos[0] || 1);
            }
        }
    };

    const handleAbrirMesa = async () => {
        if (!mesaAbrir) return;
        try {
            const id = await abrirMesa(mesaAbrir.id!, usuarioConId, parseInt(comensales) || 2);
            await recargar();
            const pedido = await db.pedidosMesa.get(id);
            if (pedido) {
                setPedidoActivo(pedido);
                setAsientoSeleccionado(1);
            }
            setMesaAbrir(null);
            toast.ok('Mesa abierta', `Mesa ${mesaAbrir.numero}`);
        } catch (e: unknown) {
            toast.error('Error', (e instanceof Error ? e.message : String(e)));
        }
    };

    const handleAñadirProducto = async (prod: Producto) => {
        if (!pedidoActivo) return;
        try {
            const item = {
                productoId: prod.id!,
                productoNombre: prod.nombre,
                codigoBarras: prod.codigoBarras,
                cantidad: 1,
                precioUnitario: prod.precioVenta,
                precioCompra: prod.precioCompra,
                subtotal: prod.precioVenta,
                unidadMedida: prod.unidadMedida,
                permiteFracciones: false,
            };
            await añadirItem(pedidoActivo.id!, item, asientoSeleccionado, cursoSeleccionado, 'cocina');
            await recargar();
            toast.ok('Añadido', prod.nombre);
            setModalProd(false);
            setBuscarProd('');
        } catch (e: unknown) {
            toast.error('Error', (e instanceof Error ? e.message : String(e)));
        }
    };

    const handleActualizarCantidad = async (idx: number, cant: number) => {
        if (!pedidoActivo) return;
        if (cant <= 0) {
            await quitarItem(pedidoActivo.id!, idx);
        } else {
            const item = pedidoActivo.items[idx];
            await actualizarItem(pedidoActivo.id!, idx, {
                cantidad: cant,
                subtotal: cant * item.precioUnitario,
            });
        }
        await recargar();
    };

    const handleFusionar = async (destinoId: number) => {
        if (!pedidoActivo) return;
        try {
            await fusionarMesas(pedidoActivo.id!, destinoId);
            await recargar();
            setPedidoActivo(null);
            setModalFusion(false);
            toast.ok('Mesas fusionadas');
        } catch (e: unknown) {
            toast.error('Error', (e instanceof Error ? e.message : String(e)));
        }
    };

    const handleTransferir = async (nuevaMesaId: number) => {
        if (!pedidoActivo) return;
        try {
            await transferirMesa(pedidoActivo.id!, nuevaMesaId);
            await recargar();
            setModalTransferir(false);
            toast.ok('Mesa transferida');
        } catch (e: unknown) {
            toast.error('Error', (e instanceof Error ? e.message : String(e)));
        }
    };

    const handleEnviarCurso = async (curso: string) => {
        if (!pedidoActivo) return;
        await enviarCursoACocina(pedidoActivo.id!, curso);
        await recargar();
        toast.ok('Curso enviado a cocina', curso);
    };

    // ===== COBRO =====
    const totalConDescuento = useMemo(() => {
        if (!pedidoActivo) return 0;
        return pedidoActivo.subtotal - (parseFloat(descuento) || 0);
    }, [pedidoActivo, descuento]);

    const vuelto = useMemo(() => {
        if (metodoCobro !== 'efectivo') return 0;
        const recibido = parseFloat(efectivoRecibido) || 0;
        return Math.max(0, recibido - totalConDescuento);
    }, [efectivoRecibido, totalConDescuento, metodoCobro]);

    const abrirModalCobro = () => {
        setDescuento('');
        setEfectivoRecibido('');
        setClienteFiado('');
        setMetodoCobro('efectivo');
        setModalCobrar(true);
    };

    const handleCobrar = async () => {
        if (!pedidoActivo) return;
        if (metodoCobro === 'fiado' && !clienteFiado) {
            toast.error('Falta cliente', 'El fiado requiere un cliente');
            return;
        }
        setProcesando(true);
        try {
            const total = totalConDescuento;
            const metodosPago = [{
                tipo: metodoCobro as 'efectivo' | 'tarjeta' | 'transferencia' | 'fiado',
                monto: total,
                moneda: 'CUP' as const,
                montoEnCUP: total,
            }];

            const cli = clienteFiado
                ? clientes.find((c) => c.id === clienteFiado)
                : undefined;

            const { cobrarPedido } = await import('@/utils/restaurante');
            await cobrarPedido(pedidoActivo.id!, metodosPago, usuarioConId, {
                clienteId: cli?.id,
                clienteNombre: cli?.nombre,
                esFiado: metodoCobro === 'fiado',
                descuentoGlobalMonto: parseFloat(descuento) || 0,
            });

            await recargar();
            setPedidoActivo(null);
            setModalCobrar(false);
            toast.ok('Cobrado', `Mesa ${pedidoActivo.mesaNumero} liberada`);
        } catch (e: unknown) {
            toast.error('Error al cobrar', (e instanceof Error ? e.message : String(e)));
        } finally {
            setProcesando(false);
        }
    };

    // ===== FILTROS =====
    const productosFiltrados = useMemo(() => {
        if (!buscarProd.trim()) return productos;
        const q = buscarProd.toLowerCase();
        return productos.filter(
            (p) =>
                p.nombre.toLowerCase().includes(q) ||
                (p.codigoBarras && p.codigoBarras.includes(q))
        );
    }, [productos, buscarProd]);

    const mesasPorZona = useMemo(() => {
        const grupos: Record<string, Mesa[]> = {};
        mesas.forEach((m) => {
            const zona = zonas.find((z) => z.id === m.zonaId)?.nombre || 'Sin zona';
            if (!grupos[zona]) grupos[zona] = [];
            grupos[zona].push(m);
        });
        return grupos;
    }, [mesas, zonas]);

    // ===== GUARD: usuario necesita id para operaciones =====
    // Debe estar después de todos los hooks para respetar el orden de React.
    if (!usuarioActual.id) {
        return (
            <div className="p-6">
                <Card>
                    <EmptyState
                        icon={<UtensilsCrossed className="w-6 h-6" />}
                        title="Usuario sin ID"
                        description="Cierra sesión y vuelve a entrar para recargar el usuario."
                    />
                </Card>
            </div>
        );
    }

    // ===== RENDER =====
    if (!pdvActivo) {
        return (
            <div className="p-6">
                <Card>
                    <EmptyState
                        icon={<UtensilsCrossed className="w-6 h-6" />}
                        title="Selecciona un PDV"
                        description="Necesitas un punto de venta activo"
                    />
                </Card>
            </div>
        );
    }

    if (cargando) {
        return <div className="p-6 text-sm text-slate-400">Cargando mesas…</div>;
    }

    return (
        <div className="animate-fade-in">
            <PageHeader
                title="Mesas"
                subtitle={`${mesas.length} mesas · ${mesas.filter((m) => m.estado !== 'libre').length} ocupadas`}
                icon={<UtensilsCrossed className="w-5 h-5" />}
            />

            {Object.entries(mesasPorZona).map(([zonaNombre, mesasZona]) => (
                <div key={zonaNombre} className="mt-6">
                    <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">
                        {zonaNombre}
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {mesasZona.map((mesa) => {
                            const pedido = pedidos.find(
                                (p) => p.mesaId === mesa.id && (p.estado === 'abierto' || p.estado === 'por_cobrar')
                            );
                            const tiempo = pedido
                                ? Math.floor((Date.now() - new Date(pedido.abiertoEn).getTime()) / 60000)
                                : 0;
                            const clases =
                                mesa.estado === 'libre'
                                    ? 'border-slate-700 bg-slate-800/30'
                                    : mesa.estado === 'ocupada'
                                        ? 'border-blue-500/40 bg-blue-500/10'
                                        : 'border-amber-500/40 bg-amber-500/10';
                            return (
                                <button
                                    key={mesa.id}
                                    onClick={() => handleClickMesa(mesa)}
                                    className={`relative flex flex-col items-start p-4 rounded-lg border-2 transition-colors text-left min-h-[120px] ${clases}`}
                                >
                                    <div className="flex items-center justify-between w-full mb-2">
                                        <span className="text-base font-semibold text-white">Mesa {mesa.numero}</span>
                                        <span
                                            className={`w-2 h-2 rounded-full ${mesa.estado === 'libre'
                                                    ? 'bg-slate-500'
                                                    : mesa.estado === 'ocupada'
                                                        ? 'bg-blue-500'
                                                        : 'bg-amber-500'
                                                }`}
                                        />
                                    </div>
                                    {pedido ? (
                                        <>
                                            <p className="text-xs text-slate-400">
                                                {pedido.comensales} pers. · {tiempo} min
                                            </p>
                                            <p className="text-xs text-slate-500 mt-0.5">{pedido.meseroNombre}</p>
                                            <p className="text-sm font-semibold text-white mt-auto tabular-nums">
                                                {formatCurrency(pedido.subtotal)}
                                            </p>
                                        </>
                                    ) : (
                                        <p className="text-xs text-slate-500 mt-auto">Clic para abrir</p>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}

            {/* ===== PANEL DE PEDIDO ===== */}
            {pedidoActivo && (
                <div className="fixed inset-0 z-40 flex items-stretch justify-end bg-black/50">
                    <div className="w-full max-w-lg bg-slate-900 border-l border-white/10 flex flex-col h-full">
                        <div className="p-4 border-b border-white/10 flex items-center justify-between shrink-0">
                            <div>
                                <p className="text-xs text-slate-500 uppercase">Mesa</p>
                                <h2 className="text-lg font-semibold text-white">{pedidoActivo.mesaNumero}</h2>
                                <p className="text-xs text-slate-500">
                                    {pedidoActivo.meseroNombre} · {pedidoActivo.comensales} pers.
                                </p>
                            </div>
                            <button
                                onClick={() => setPedidoActivo(null)}
                                className="text-slate-500 hover:text-slate-100 p-2"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Tabs de asientos */}
                        <div className="flex gap-1 px-4 pt-3 border-b border-white/10 overflow-x-auto">
                            {pedidoActivo.asientos.map((num) => (
                                <button
                                    key={num}
                                    onClick={() => setAsientoSeleccionado(num)}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-t-lg ${asientoSeleccionado === num
                                            ? 'bg-slate-800 text-white'
                                            : 'text-slate-500 hover:text-slate-300'
                                        }`}
                                >
                                    Asiento {num}
                                </button>
                            ))}
                        </div>

                        <div className="flex-1 overflow-y-auto p-4">
                            {pedidoActivo.items.filter((i) => i.asiento === asientoSeleccionado).length === 0 ? (
                                <p className="text-sm text-slate-500 text-center py-8">Sin items en este asiento</p>
                            ) : (
                                <div className="space-y-2">
                                    {pedidoActivo.items.map((item, idx) => {
                                        if (item.asiento !== asientoSeleccionado) return null;
                                        return (
                                            <div
                                                key={idx}
                                                className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/50"
                                            >
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-sm text-slate-100 truncate">{item.productoNombre}</p>
                                                    <p className="text-xs text-slate-500">
                                                        {item.curso} · {formatCurrency(item.precioUnitario)}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        onClick={() => handleActualizarCantidad(idx, item.cantidad - 1)}
                                                        className="w-7 h-7 rounded bg-slate-700 text-slate-100"
                                                    >
                                                        −
                                                    </button>
                                                    <span className="w-8 text-center text-sm text-slate-100">
                                                        {item.cantidad}
                                                    </span>
                                                    <button
                                                        onClick={() => handleActualizarCantidad(idx, item.cantidad + 1)}
                                                        className="w-7 h-7 rounded bg-slate-700 text-slate-100"
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                                <p className="text-sm font-semibold text-white tabular-nums w-20 text-right">
                                                    {formatCurrency(item.subtotal)}
                                                </p>
                                                <button
                                                    onClick={() => quitarItem(pedidoActivo.id!, idx).then(recargar)}
                                                    className="text-slate-500 hover:text-red-400 p-1"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="p-4 border-t border-white/10 space-y-2 shrink-0">
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-slate-400">Total mesa</span>
                                <span className="text-base font-semibold text-white tabular-nums">
                                    {formatCurrency(pedidoActivo.subtotal)}
                                </span>
                            </div>
                            <Button
                                fullWidth
                                variant="secondary"
                                leftIcon={<Plus className="w-4 h-4" />}
                                onClick={() => setModalProd(true)}
                            >
                                Añadir producto al asiento {asientoSeleccionado}
                            </Button>
                            <div className="grid grid-cols-3 gap-2">
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => handleEnviarCurso(cursoSeleccionado)}
                                    leftIcon={<ChefHat className="w-3.5 h-3.5" />}
                                >
                                    Enviar curso
                                </Button>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setModalFusion(true)}
                                    leftIcon={<Merge className="w-3.5 h-3.5" />}
                                >
                                    Fusionar
                                </Button>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setModalTransferir(true)}
                                    leftIcon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                                >
                                    Transferir
                                </Button>
                            </div>
                            <Button
                                fullWidth
                                onClick={abrirModalCobro}
                                disabled={pedidoActivo.items.length === 0}
                                leftIcon={<Receipt className="w-4 h-4" />}
                            >
                                Cobrar mesa
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* ===== MODAL ABRIR MESA ===== */}
            <Modal
                open={!!mesaAbrir}
                onClose={() => setMesaAbrir(null)}
                title={`Abrir mesa ${mesaAbrir?.numero}`}
                size="sm"
                footer={
                    <>
                        <Button variant="ghost" onClick={() => setMesaAbrir(null)}>
                            Cancelar
                        </Button>
                        <Button onClick={handleAbrirMesa}>Abrir</Button>
                    </>
                }
            >
                <label className="text-xs text-slate-400 mb-1 block">Comensales</label>
                <Input
                    type="number"
                    value={comensales}
                    onChange={(e) => setComensales(e.target.value)}
                    leftIcon={<Users className="w-4 h-4" />}
                    autoFocus
                />
            </Modal>

            {/* ===== MODAL AÑADIR PRODUCTO ===== */}
            <Modal
                open={modalProd}
                onClose={() => {
                    setModalProd(false);
                    setBuscarProd('');
                }}
                title="Añadir producto"
                size="lg"
            >
                <div className="space-y-3">
                    <Select
                        value={cursoSeleccionado}
                        onChange={(e) => setCursoSeleccionado(e.target.value)}
                    >
                        <option value="entrada">Entrada</option>
                        <option value="principal">Principal</option>
                        <option value="postre">Postre</option>
                        <option value="bebida">Bebida</option>
                    </Select>
                    <Input
                        value={buscarProd}
                        onChange={(e) => setBuscarProd(e.target.value)}
                        placeholder="Buscar producto…"
                        leftIcon={<Search className="w-4 h-4" />}
                        autoFocus
                    />
                    <div className="max-h-96 overflow-y-auto space-y-1">
                        {productosFiltrados.slice(0, 50).map((p) => (
                            <button
                                key={p.id}
                                onClick={() => handleAñadirProducto(p)}
                                className="w-full flex items-center justify-between p-2.5 rounded-lg bg-slate-800/50 hover:bg-slate-800 text-left"
                            >
                                <div>
                                    <p className="text-sm text-slate-100">{p.nombre}</p>
                                    <p className="text-xs text-slate-500">Stock: {p.stockActual}</p>
                                </div>
                                <p className="text-sm font-semibold text-white">
                                    {formatCurrency(p.precioVenta)}
                                </p>
                            </button>
                        ))}
                    </div>
                </div>
            </Modal>

            {/* ===== MODAL FUSIONAR ===== */}
            <Modal
                open={modalFusion}
                onClose={() => setModalFusion(false)}
                title="Fusionar con otra mesa"
                size="sm"
            >
                <div className="space-y-1">
                    {pedidos
                        .filter((p) => p.id !== pedidoActivo?.id && p.estado === 'abierto')
                        .map((p) => (
                            <button
                                key={p.id}
                                onClick={() => handleFusionar(p.id!)}
                                className="w-full flex items-center justify-between p-2.5 rounded-lg bg-slate-800/50 hover:bg-slate-800 text-left"
                            >
                                <span className="text-sm text-slate-100">
                                    Mesa {p.mesaNumero} ({formatCurrency(p.subtotal)})
                                </span>
                                <Merge className="w-4 h-4 text-slate-500" />
                            </button>
                        ))}
                </div>
            </Modal>

            {/* ===== MODAL TRANSFERIR ===== */}
            <Modal
                open={modalTransferir}
                onClose={() => setModalTransferir(false)}
                title="Transferir a otra mesa"
                size="sm"
            >
                <div className="space-y-1">
                    {mesas
                        .filter((m) => m.estado === 'libre' && m.id !== pedidoActivo?.mesaId)
                        .map((m) => (
                            <button
                                key={m.id}
                                onClick={() => handleTransferir(m.id!)}
                                className="w-full flex items-center justify-between p-2.5 rounded-lg bg-slate-800/50 hover:bg-slate-800 text-left"
                            >
                                <span className="text-sm text-slate-100">Mesa {m.numero}</span>
                                <ArrowRightLeft className="w-4 h-4 text-slate-500" />
                            </button>
                        ))}
                </div>
            </Modal>

            {/* ===== MODAL COBRAR ===== */}
            <Modal
                open={modalCobrar}
                onClose={() => !procesando && setModalCobrar(false)}
                title={`Cobrar mesa ${pedidoActivo?.mesaNumero ?? ''}`}
                footer={
                    <>
                        <Button
                            variant="ghost"
                            onClick={() => setModalCobrar(false)}
                            disabled={procesando}
                        >
                            Cancelar
                        </Button>
                        <Button
                            onClick={handleCobrar}
                            loading={procesando}
                            leftIcon={!procesando ? <Check className="w-4 h-4" /> : undefined}
                        >
                            Cobrar {formatCurrency(totalConDescuento)}
                        </Button>
                    </>
                }
            >
                <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                        {(['efectivo', 'tarjeta', 'transferencia', 'fiado'] as const).map((m) => (
                            <button
                                key={m}
                                onClick={() => setMetodoCobro(m)}
                                className={`p-2.5 rounded-lg border text-sm font-medium capitalize transition-colors ${metodoCobro === m
                                        ? 'border-blue-500 bg-blue-500/10 text-blue-300'
                                        : 'border-slate-700 bg-slate-800/50 text-slate-300 hover:bg-slate-800'
                                    }`}
                            >
                                {m}
                            </button>
                        ))}
                    </div>

                    {metodoCobro === 'fiado' && (
                        <div>
                            <label className="text-xs text-slate-400 mb-1 block">Cliente</label>
                            <Select
                                value={clienteFiado}
                                onChange={(e) => setClienteFiado(Number(e.target.value) || '')}
                            >
                                <option value="">Seleccionar cliente…</option>
                                {clientes.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.nombre} (debe {formatCurrency(c.saldoPendiente)})
                                    </option>
                                ))}
                            </Select>
                        </div>
                    )}

                    <div>
                        <label className="text-xs text-slate-400 mb-1 block">Descuento (CUP)</label>
                        <Input
                            type="number"
                            value={descuento}
                            onChange={(e) => setDescuento(e.target.value)}
                            placeholder="0"
                        />
                    </div>

                    <div className="flex justify-between py-2 border-t border-white/10">
                        <span className="text-sm text-slate-400">Total a cobrar</span>
                        <span className="text-lg font-semibold text-emerald-400 tabular-nums">
                            {formatCurrency(totalConDescuento)}
                        </span>
                    </div>

                    {metodoCobro === 'efectivo' && (
                        <>
                            <div>
                                <label className="text-xs text-slate-400 mb-1 block">Efectivo recibido</label>
                                <Input
                                    type="number"
                                    value={efectivoRecibido}
                                    onChange={(e) => setEfectivoRecibido(e.target.value)}
                                    placeholder={String(Math.ceil(totalConDescuento))}
                                    leftIcon={<DollarSign className="w-4 h-4" />}
                                />
                            </div>
                            {vuelto > 0 && (
                                <div className="flex justify-between py-2 px-3 bg-emerald-500/10 rounded-lg">
                                    <span className="text-sm text-emerald-300">Vuelto</span>
                                    <span className="text-lg font-semibold text-emerald-400 tabular-nums">
                                        {formatCurrency(vuelto)}
                                    </span>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </Modal>
        </div>
    );
}