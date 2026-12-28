import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Users,
  Plus,
  Pencil,
  Trash2,
  Search,
  ArrowLeft,
  Phone,
  Mail,
  MapPin,
  FileText,
  DollarSign,
  Check,
  AlertCircle,
  Banknote,
  CreditCard,
  ArrowLeftRight,
  Wallet,
  TrendingUp,
  Clock,
  ShoppingBag,
  History,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency } from '@/utils/format';
import { db } from '@/db';
import type { Cliente, Venta, PagoFiado, Usuario } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

type MetodoPagoFiado = 'efectivo' | 'transferencia' | 'tarjeta';

export function Clientes({ usuarioActual }: { usuarioActual: Usuario }) {
  const { pdvActivo } = usePDV();

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [pagosFiados, setPagosFiados] = useState<PagoFiado[]>([]);
  const [cargando, setCargando] = useState(true);

  const [search, setSearch] = useState('');
  const [clienteSeleccionado, setClienteSeleccionado] = useState<Cliente | null>(null);

  // Modal crear/editar
  const [modalCliente, setModalCliente] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({
    nombre: '',
    telefono: '',
    email: '',
    direccion: '',
    notas: '',
  });
  const [guardando, setGuardando] = useState(false);

  // Modal pago fiado
  const [modalPago, setModalPago] = useState(false);
  const [pagoForm, setPagoForm] = useState({
    monto: '',
    metodoPago: 'efectivo' as MetodoPagoFiado,
    notas: '',
  });
  const [registrandoPago, setRegistrandoPago] = useState(false);
  const registrandoPagoRef = useRef(false);

  // Modal eliminar
  const [deleteId, setDeleteId] = useState<number | null>(null);

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const [cls, vts, pgs] = await Promise.all([
        db.clientes.toArray(),
        db.ventas.toArray(),
        db.pagosFiados.toArray(),
      ]);
      setClientes(cls.sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setVentas(vts);
      setPagosFiados(pgs);
    } catch (error: unknown) {
      console.error('[clientes] Error recargando:', error);
      toast.error('Error al cargar clientes');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, []);

  // Refrescar cliente seleccionado si cambia
  useEffect(() => {
    if (clienteSeleccionado) {
      const actualizado = clientes.find((c) => c.id === clienteSeleccionado.id);
      if (actualizado && actualizado !== clienteSeleccionado) {
        setClienteSeleccionado(actualizado);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientes]);

  // ===== DERIVADOS =====
  const clientesFiltrados = useMemo(() => {
    if (!search.trim()) return clientes;
    const q = search.toLowerCase();
    return clientes.filter(
      (c) =>
        c.nombre.toLowerCase().includes(q) ||
        (c.telefono && c.telefono.includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q))
    );
  }, [clientes, search]);

  const resumen = useMemo(() => {
    const conDeuda = clientes.filter((c) => c.saldoPendiente > 0);
    const totalFiado = conDeuda.reduce((s, c) => s + c.saldoPendiente, 0);
    return {
      total: clientes.length,
      conDeuda: conDeuda.length,
      totalFiado,
    };
  }, [clientes]);

  // Ventas del cliente seleccionado
  const ventasCliente = useMemo(() => {
    if (!clienteSeleccionado) return [];
    return ventas
      .filter((v) => v.clienteId === clienteSeleccionado.id)
      .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  }, [ventas, clienteSeleccionado]);

  const pagosCliente = useMemo(() => {
    if (!clienteSeleccionado) return [];
    return pagosFiados
      .filter((p) => p.clienteId === clienteSeleccionado.id)
      .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  }, [pagosFiados, clienteSeleccionado]);

  // ===== CRUD CLIENTE =====
  const abrirNuevo = () => {
    setEditId(null);
    setForm({ nombre: '', telefono: '', email: '', direccion: '', notas: '' });
    setModalCliente(true);
  };

  const abrirEditar = (c: Cliente) => {
    setEditId(c.id!);
    setForm({
      nombre: c.nombre,
      telefono: c.telefono ?? '',
      email: c.email ?? '',
      direccion: c.direccion ?? '',
      notas: c.notas ?? '',
    });
    setModalCliente(true);
  };

  const guardarCliente = async () => {
    if (!form.nombre.trim()) {
      toast.warn('Nombre requerido');
      return;
    }
    setGuardando(true);
    try {
      // Verificar teléfono duplicado
      if (form.telefono.trim()) {
        const existente = clientes.find(
          (c) =>
            c.telefono === form.telefono.trim() && c.id !== editId
        );
        if (existente) {
          toast.error('Teléfono duplicado', `Ya existe: ${existente.nombre}`);
          setGuardando(false);
          return;
        }
      }

      if (editId) {
        await db.clientes.update(editId, {
          nombre: form.nombre.trim(),
          telefono: form.telefono.trim() || undefined,
          email: form.email.trim() || undefined,
          direccion: form.direccion.trim() || undefined,
          notas: form.notas.trim() || undefined,
        });
        await registrarLog('cliente_precio_especial', `Cliente editado: ${form.nombre}`, {
          detalles: `ID: ${editId}`,
        });
        toast.ok('Cliente actualizado', form.nombre);
      } else {
        await db.clientes.add({
          nombre: form.nombre.trim(),
          telefono: form.telefono.trim() || undefined,
          email: form.email.trim() || undefined,
          direccion: form.direccion.trim() || undefined,
          notas: form.notas.trim() || undefined,
          creadoEn: new Date(),
          saldoPendiente: 0,
          preciosEspeciales: [],
        });
        await registrarLog('cliente_precio_especial', `Cliente creado: ${form.nombre}`, {
          detalles: `Sin deuda inicial`,
        });
        toast.ok('Cliente creado', form.nombre);
      }
      await recargar();
      setModalCliente(false);
    } catch (error: unknown) {
      console.error('[clientes] Error guardando:', error);
      toast.error('Error al guardar', error instanceof Error ? error.message : undefined);
    } finally {
      setGuardando(false);
    }
  };

  const eliminarCliente = async () => {
    if (!deleteId) return;
    try {
      const cli = clientes.find((c) => c.id === deleteId);
      if (!cli) return;

      // Bloquear si tiene deuda
      if (cli.saldoPendiente > 0) {
        toast.error(
          'Cliente con deuda',
          `Debe ${formatCurrency(cli.saldoPendiente)}. Salda la deuda primero.`
        );
        setDeleteId(null);
        return;
      }

      // Bloquear si tiene ventas
      const ventasCli = ventas.filter((v) => v.clienteId === deleteId);
      if (ventasCli.length > 0) {
        toast.error(
          'Cliente con historial',
          `Tiene ${ventasCli.length} venta${ventasCli.length !== 1 ? 's' : ''}. No se puede eliminar.`
        );
        setDeleteId(null);
        return;
      }

      await db.clientes.delete(deleteId);
      await registrarLog('usuario_eliminado', `Cliente eliminado: ${cli.nombre}`, {
        detalles: `ID: ${deleteId}`,
      });
      toast.ok('Cliente eliminado', cli.nombre);
      await recargar();
      setDeleteId(null);
    } catch (error: unknown) {
      console.error('[clientes] Error eliminando:', error);
      toast.error('Error al eliminar', error instanceof Error ? error.message : undefined);
    }
  };

  // ===== PAGO FIADO =====
  const abrirPago = () => {
    if (!clienteSeleccionado) return;
    setPagoForm({
      monto: String(clienteSeleccionado.saldoPendiente),
      metodoPago: 'efectivo',
      notas: '',
    });
    setModalPago(true);
  };

  const registrarPago = async () => {
    if (registrandoPagoRef.current || !clienteSeleccionado?.id) return;
    if (!pdvActivo?.id) {
      toast.error('Selecciona un punto de venta para registrar el cobro');
      return;
    }
    const pdvId = pdvActivo.id;

    const monto = Number(pagoForm.monto);
    if (!Number.isFinite(monto) || monto <= 0) {
      toast.error('Monto inválido');
      return;
    }

    registrandoPagoRef.current = true;
    setRegistrandoPago(true);
    try {
      let nuevoSaldo = 0;
      let nombreCliente = clienteSeleccionado.nombre;

      // Releer el saldo dentro de la transacción evita aceptar pagos
      // calculados con una ficha antigua o duplicados desde otra pantalla.
      await db.transaction('rw', db.clientes, db.pagosFiados, async () => {
        const clienteActual = await db.clientes.get(clienteSeleccionado.id!);
        if (!clienteActual) throw new Error('El cliente ya no existe');

        const saldoActual = Number(clienteActual.saldoPendiente) || 0;
        if (monto > saldoActual + 0.000001) {
          throw new Error(`El saldo actual es ${formatCurrency(saldoActual)}. Actualiza la ficha e inténtalo de nuevo.`);
        }

        nuevoSaldo = Math.max(0, saldoActual - monto);
        nombreCliente = clienteActual.nombre;

        await db.clientes.update(clienteSeleccionado.id!, {
          saldoPendiente: nuevoSaldo,
        });

        await db.pagosFiados.add({
          clienteId: clienteSeleccionado.id!,
          clienteNombre: nombreCliente,
          monto,
          moneda: 'CUP',
          montoEnCUP: monto,
          metodoPago: pagoForm.metodoPago,
          fecha: new Date(),
          realizadoPor: usuarioActual.nombre,
          realizadoPorId: usuarioActual.id ?? 0,
          puntoDeVentaId: pdvId,
          notas: pagoForm.notas.trim() || undefined,
        });
      });

      await registrarLog('pago_fiado', `Pago de fiado: ${nombreCliente}`, {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
        puntoDeVentaId: pdvId,
        detalles: `$${monto.toFixed(2)} · ${pagoForm.metodoPago}`,
      });

      toast.ok(
        nuevoSaldo === 0 ? 'Cliente al día ✅' : 'Pago registrado',
        nuevoSaldo === 0
          ? `Saldo saldado: ${formatCurrency(monto)}`
          : `Pagó ${formatCurrency(monto)} · Debe ${formatCurrency(nuevoSaldo)}`
      );

      await recargar();
      setClienteSeleccionado((actual) =>
        actual ? { ...actual, saldoPendiente: nuevoSaldo } : actual
      );
      setModalPago(false);
    } catch (error: unknown) {
      console.error('[clientes] Error en pago:', error);
      toast.error('Error al registrar pago', error instanceof Error ? error.message : undefined);
      await recargar();
    } finally {
      registrandoPagoRef.current = false;
      setRegistrandoPago(false);
    }
  };

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="app-business-page animate-fade-in">
        <PageHeader
          title="Clientes"
          subtitle="Cargando…"
          icon={<Users className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== VISTA DETALLE CLIENTE =====
  if (clienteSeleccionado) {
    const totalComprado = ventasCliente
      .filter((v) => v.estado === 'completada')
      .reduce((s, v) => s + v.total, 0);
    const totalPagado = pagosCliente.reduce((s, p) => s + p.montoEnCUP, 0);

    return (
      <div className="app-business-page animate-fade-in">
        <PageHeader
          title={clienteSeleccionado.nombre}
          subtitle={`Cliente desde ${new Date(clienteSeleccionado.creadoEn).toLocaleDateString('es', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}`}
          icon={<Users className="w-5 h-5" />}
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ArrowLeft className="w-4 h-4" />}
                onClick={() => setClienteSeleccionado(null)}
              >
                Volver
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Pencil className="w-4 h-4" />}
                onClick={() => abrirEditar(clienteSeleccionado)}
              >
                Editar
              </Button>
              {clienteSeleccionado.saldoPendiente > 0 && (
                <Button
                  size="sm"
                  leftIcon={<Wallet className="w-4 h-4" />}
                  onClick={abrirPago}
                >
                  Registrar pago
                </Button>
              )}
            </>
          }
        />

        {/* KPIs del cliente */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <Wallet className="w-5 h-5 text-amber-400" />
              </div>
              <span className="text-xs text-slate-400">Saldo pendiente</span>
            </div>
            <p
              className={cn(
                'text-xl font-semibold tabular-nums',
                clienteSeleccionado.saldoPendiente > 0
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              )}
            >
              {formatCurrency(clienteSeleccionado.saldoPendiente)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {clienteSeleccionado.saldoPendiente === 0 ? 'Al día' : 'Por cobrar'}
            </p>
          </Card>
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5 text-slate-400" />
              </div>
              <span className="text-xs text-slate-400">Total comprado</span>
            </div>
            <p className="text-xl font-semibold text-white tabular-nums">
              {formatCurrency(totalComprado)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {ventasCliente.length} venta{ventasCliente.length !== 1 ? 's' : ''}
            </p>
          </Card>
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
              </div>
              <span className="text-xs text-slate-400">Total pagado</span>
            </div>
            <p className="text-xl font-semibold text-emerald-400 tabular-nums">
              {formatCurrency(totalPagado)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {pagosCliente.length} pago{pagosCliente.length !== 1 ? 's' : ''}
            </p>
          </Card>
          <Card>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                <Clock className="w-5 h-5 text-slate-400" />
              </div>
              <span className="text-xs text-slate-400">Última compra</span>
            </div>
            <p className="text-sm font-semibold text-white">
              {ventasCliente[0]
                ? new Date(ventasCliente[0].fecha).toLocaleDateString('es', {
                  day: 'numeric',
                  month: 'short',
                })
                : 'Sin compras'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {ventasCliente[0]
                ? formatCurrency(ventasCliente[0].total)
                : '—'}
            </p>
          </Card>
        </div>

        {/* Info de contacto */}
        {(clienteSeleccionado.telefono ||
          clienteSeleccionado.email ||
          clienteSeleccionado.direccion ||
          clienteSeleccionado.notas) && (
            <Card className="mt-4">
              <h3 className="text-sm font-semibold text-white mb-3">Información de contacto</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {clienteSeleccionado.telefono && (
                  <div className="flex items-center gap-2 text-sm">
                    <Phone className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="text-slate-200">{clienteSeleccionado.telefono}</span>
                  </div>
                )}
                {clienteSeleccionado.email && (
                  <div className="flex items-center gap-2 text-sm">
                    <Mail className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="text-slate-200 truncate">
                      {clienteSeleccionado.email}
                    </span>
                  </div>
                )}
                {clienteSeleccionado.direccion && (
                  <div className="flex items-center gap-2 text-sm md:col-span-2">
                    <MapPin className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="text-slate-200">{clienteSeleccionado.direccion}</span>
                  </div>
                )}
                {clienteSeleccionado.notas && (
                  <div className="flex items-start gap-2 text-sm md:col-span-2">
                    <FileText className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <span className="text-slate-300">{clienteSeleccionado.notas}</span>
                  </div>
                )}
              </div>
            </Card>
          )}

        {/* Tabs: ventas / pagos */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
          {/* Historial de ventas */}
          <Card>
            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-400" />
              Historial de ventas ({ventasCliente.length})
            </h3>
            {ventasCliente.length > 0 ? (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {ventasCliente.slice(0, 20).map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-100">
                        {new Date(v.fecha).toLocaleDateString('es', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {v.vendedorNombre}
                        {v.esFiado && (
                          <span className="text-amber-400"> · Fiado</span>
                        )}
                      </p>
                    </div>
                    <div className="text-right ml-2 shrink-0">
                      <p
                        className={cn(
                          'text-sm font-semibold tabular-nums',
                          v.estado === 'completada'
                            ? 'text-white'
                            : v.estado === 'cancelada' || v.estado === 'error'
                              ? 'text-slate-500 line-through'
                              : 'text-slate-400'
                        )}
                      >
                        {formatCurrency(v.total)}
                      </p>
                      {v.estado !== 'completada' && (
                        <p className="text-xs text-slate-500 capitalize">{v.estado}</p>
                      )}
                    </div>
                  </div>
                ))}
                {ventasCliente.length > 20 && (
                  <p className="text-xs text-slate-500 text-center pt-2">
                    Mostrando las últimas 20
                  </p>
                )}
              </div>
            ) : (
              <div className="text-center py-8">
                <ShoppingBag className="w-6 h-6 text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-400">Sin compras aún</p>
              </div>
            )}
          </Card>

          {/* Historial de pagos */}
          <Card>
            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              Pagos de fiado ({pagosCliente.length})
            </h3>
            {pagosCliente.length > 0 ? (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {pagosCliente.slice(0, 20).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-100">
                        {new Date(p.fecha).toLocaleDateString('es', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                      <p className="text-xs text-slate-500 capitalize">
                        {p.metodoPago}
                        {p.notas && ` · ${p.notas}`}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-emerald-400 tabular-nums ml-2">
                      +{formatCurrency(p.montoEnCUP)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Wallet className="w-6 h-6 text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-400">Sin pagos registrados</p>
              </div>
            )}
          </Card>
        </div>

        {/* Modal pago */}
        <Modal
          open={modalPago}
          onClose={() => !registrandoPago && setModalPago(false)}
          title="Registrar pago de fiado"
          description={clienteSeleccionado.nombre}
          size="sm"
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => setModalPago(false)}
                disabled={registrandoPago}
              >
                Cancelar
              </Button>
              <Button
                onClick={registrarPago}
                disabled={
                  !pagoForm.monto ||
                  parseFloat(pagoForm.monto) <= 0 ||
                  registrandoPago
                }
                loading={registrandoPago}
                leftIcon={!registrandoPago && <Check className="w-4 h-4" />}
              >
                Confirmar pago
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3">
              <p className="text-xs text-amber-300/80">Deuda actual</p>
              <p className="text-2xl font-semibold text-amber-300 tabular-nums">
                {formatCurrency(clienteSeleccionado.saldoPendiente)}
              </p>
            </div>

            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Monto a pagar
              </label>
              <Input
                type="number"
                value={pagoForm.monto}
                onChange={(e) =>
                  setPagoForm({ ...pagoForm, monto: e.target.value })
                }
                placeholder="0"
                className="tabular-nums text-lg"
                leftIcon={<DollarSign className="w-4 h-4" />}
              />
              {parseFloat(pagoForm.monto) > 0 && (
                <p className="text-xs text-slate-500 mt-1">
                  Saldo restante:{' '}
                  <strong className="text-slate-300 tabular-nums">
                    {formatCurrency(
                      Math.max(
                        0,
                        clienteSeleccionado.saldoPendiente -
                        parseFloat(pagoForm.monto)
                      )
                    )}
                  </strong>
                </p>
              )}
            </div>

            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Método de pago
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'efectivo' as const, label: 'Efectivo', icon: Banknote },
                  { id: 'tarjeta' as const, label: 'Tarjeta', icon: CreditCard },
                  { id: 'transferencia' as const, label: 'Transf.', icon: ArrowLeftRight },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = pagoForm.metodoPago === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setPagoForm({ ...pagoForm, metodoPago: m.id })
                      }
                      className={cn(
                        'flex flex-col items-center gap-1 h-16 rounded-lg border transition-colors duration-150',
                        active
                          ? 'bg-blue-600/10 border-blue-500 text-white'
                          : 'bg-slate-900 border-white/10 text-slate-400 hover:text-slate-100'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-xs font-medium">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                value={pagoForm.notas}
                onChange={(e) =>
                  setPagoForm({ ...pagoForm, notas: e.target.value })
                }
                placeholder="Ej: Pago parcial, prometió resto el viernes"
              />
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  // ===== VISTA LISTA =====
  return (
    <div className="app-business-page animate-fade-in">
      <PageHeader
        title="Clientes"
        subtitle={`${resumen.total} cliente${resumen.total !== 1 ? 's' : ''} registrado${resumen.total !== 1 ? 's' : ''}`}
        icon={<Users className="w-5 h-5" />}
        actions={
          <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
            Nuevo cliente
          </Button>
        }
      />

      {/* KPIs */}
      <div className="mobile-kpi-grid clientes-kpis grid grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <Users className="w-5 h-5 text-slate-400" />
            </div>
            <span className="text-xs text-slate-400">Total clientes</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">
            {resumen.total}
          </p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <AlertCircle className="w-5 h-5 text-amber-400" />
            </div>
            <span className="text-xs text-slate-400">Con deuda</span>
          </div>
          <p className="text-xl font-semibold text-amber-400 tabular-nums">
            {resumen.conDeuda}
          </p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <Wallet className="w-5 h-5 text-emerald-400" />
            </div>
            <span className="text-xs text-slate-400">Total fiado</span>
          </div>
          <p className="text-xl font-semibold text-emerald-400 tabular-nums">
            {formatCurrency(resumen.totalFiado)}
          </p>
        </Card>
      </div>

      {/* Buscador */}
      <div className="mt-4">
        <Input
          type="text"
          placeholder="Buscar por nombre, teléfono o email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
      </div>

      {/* Lista */}
      {clientesFiltrados.length > 0 ? (
        <div className="mt-4 space-y-2">
          {clientesFiltrados.map((c) => (
            <Card
              key={c.id}
              hoverable
              padding="sm"
              onClick={() => setClienteSeleccionado(c)}
              className="transition-colors duration-150"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-sm font-semibold text-slate-300 shrink-0">
                  {c.nombre.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-100 truncate">
                    {c.nombre}
                  </p>
                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    {c.telefono && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {c.telefono}
                      </span>
                    )}
                    {c.email && (
                      <span className="flex items-center gap-1 truncate">
                        <Mail className="w-3 h-3" />
                        {c.email}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {c.saldoPendiente > 0 ? (
                    <div className="text-right">
                      <p className="text-xs text-slate-500">Debe</p>
                      <p className="text-sm font-semibold text-amber-400 tabular-nums">
                        {formatCurrency(c.saldoPendiente)}
                      </p>
                    </div>
                  ) : (
                    <Badge variant="success" dot>
                      Al día
                    </Badge>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      abrirEditar(c);
                    }}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-100 hover:bg-white/5 transition-colors duration-150"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteId(c.id!);
                    }}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-red-400 hover:bg-white/5 transition-colors duration-150"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="mt-4">
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title={search ? 'Sin resultados' : 'No hay clientes'}
            description={
              search
                ? `No se encontraron clientes con "${search}"`
                : 'Crea tu primer cliente para empezar a llevar fiados'
            }
            action={
              !search && (
                <Button leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
                  Nuevo cliente
                </Button>
              )
            }
          />
        </Card>
      )}

      {/* Modal crear/editar cliente */}
      <Modal
        open={modalCliente}
        onClose={() => !guardando && setModalCliente(false)}
        title={editId ? 'Editar cliente' : 'Nuevo cliente'}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalCliente(false)}
              disabled={guardando}
            >
              Cancelar
            </Button>
            <Button
              onClick={guardarCliente}
              disabled={!form.nombre.trim() || guardando}
              loading={guardando}
              leftIcon={!guardando && <Check className="w-4 h-4" />}
            >
              {editId ? 'Guardar' : 'Crear'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Nombre *</label>
            <Input
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              placeholder="Ej: Juan Pérez"
              leftIcon={<Users className="w-4 h-4" />}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Teléfono</label>
              <Input
                value={form.telefono}
                onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                placeholder="+53 5 555 1234"
                leftIcon={<Phone className="w-4 h-4" />}
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Email</label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="cliente@example.com"
                leftIcon={<Mail className="w-4 h-4" />}
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">Dirección</label>
            <Input
              value={form.direccion}
              onChange={(e) => setForm({ ...form, direccion: e.target.value })}
              placeholder="Calle, número, municipio…"
              leftIcon={<MapPin className="w-4 h-4" />}
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              Notas (opcional)
            </label>
            <Input
              value={form.notas}
              onChange={(e) => setForm({ ...form, notas: e.target.value })}
              placeholder="Preferencias, referencias, etc."
            />
          </div>
        </div>
      </Modal>

      {/* Modal eliminar */}
      <Modal
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        title="Eliminar cliente"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={eliminarCliente}
              leftIcon={<Trash2 className="w-4 h-4" />}
            >
              Eliminar
            </Button>
          </>
        }
      >
        {(() => {
          const cli = clientes.find((c) => c.id === deleteId);
          if (!cli) return null;
          const ventasCli = ventas.filter((v) => v.clienteId === deleteId);
          const bloqueado = cli.saldoPendiente > 0 || ventasCli.length > 0;
          return (
            <div className="space-y-3">
              <p className="text-sm text-slate-400">
                ¿Eliminar a <strong className="text-slate-200">{cli.nombre}</strong>?
              </p>
              {bloqueado && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/10 p-3">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-red-300 space-y-1">
                    {cli.saldoPendiente > 0 && (
                      <p>
                        Tiene una deuda de{' '}
                        <strong>{formatCurrency(cli.saldoPendiente)}</strong>.
                      </p>
                    )}
                    {ventasCli.length > 0 && (
                      <p>
                        Tiene <strong>{ventasCli.length}</strong> venta
                        {ventasCli.length !== 1 ? 's' : ''} registrada
                        {ventasCli.length !== 1 ? 's' : ''}.
                      </p>
                    )}
                    <p className="font-semibold">No se puede eliminar.</p>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}