import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Wallet,
  TrendingUp,
  Receipt,
  Users,
  Download,
  Share2,
  Check,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Banknote,
  Save,
  Clock,
  Store,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, EmptyState, Modal } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency } from '@/utils/format';
import { db, stockTotalProducto } from '@/db';
import type { Venta, Gasto, CierreCaja as Cierre, PagoFiado, MovimientoCaja, LogSeguridad, Usuario } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { cargarPreferencias, type Preferencias, PREFERENCIAS_DEFAULT } from '@/utils/preferencias';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';
import { sonidos } from '@/utils/sonidos';
import { estaCajaCerrada, reabrirCaja, obtenerEstadoCaja, cerrarCaja } from '@/utils/estadoCaja';
import { guardarArchivo, compartirArchivo } from '@/utils/descargas';
import { reporteCierreCaja } from '@/utils/reportePDF';

const BILLETES = [
  { valor: 20000, label: '$20,000', nuevo: true },
  { valor: 10000, label: '$10,000', nuevo: true },
  { valor: 5000, label: '$5,000', nuevo: true },
  { valor: 2000, label: '$2,000', nuevo: true },
  { valor: 1000, label: '$1,000', nuevo: false },
  { valor: 500, label: '$500', nuevo: false },
  { valor: 200, label: '$200', nuevo: false },
  { valor: 100, label: '$100', nuevo: false },
  { valor: 50, label: '$50', nuevo: false },
  { valor: 20, label: '$20', nuevo: false },
  { valor: 10, label: '$10', nuevo: false },
  { valor: 5, label: '$5', nuevo: false },
];

const MONEDAS = [
  { valor: 5, label: '$5' },
  { valor: 3, label: '$3' },
  { valor: 2, label: '$2' },
  { valor: 1, label: '$1' },
];

export function CierreCaja({ usuarioActual }: { usuarioActual: Usuario }) {
  const { pdvActivo, modoTodos } = usePDV();

  const [ventas, setVentas] = useState<Venta[]>([]);
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [pagosFiadosHoy, setPagosFiadosHoy] = useState<PagoFiado[]>([]);
  const [movimientosCaja, setMovimientosCaja] = useState<MovimientoCaja[]>([]);
  const [reaperturas, setReaperturas] = useState<LogSeguridad[]>([]);
  const [cierresAnteriores, setCierresAnteriores] = useState<Cierre[]>([]);
  const [cargando, setCargando] = useState(true);

  const [denominaciones, setDenominaciones] = useState<Record<number, string>>({});
  const [fondoInicial, setFondoInicial] = useState('');
  const [notas, setNotas] = useState('');
  const [tipoMovimiento, setTipoMovimiento] = useState<'ingreso' | 'retiro'>('retiro');
  const [montoMovimiento, setMontoMovimiento] = useState('');
  const [conceptoMovimiento, setConceptoMovimiento] = useState('');
  const [guardandoMovimiento, setGuardandoMovimiento] = useState(false);
  const guardandoMovimientoRef = useRef(false);

  const [mostrarMonedas, setMostrarMonedas] = useState(false);
  const [mostrarBilletesBajos, setMostrarBilletesBajos] = useState(false);

  const [cajaCerrada, setCajaCerrada] = useState(false);
  const [modalReapertura, setModalReapertura] = useState(false);
  const [motivoReapertura, setMotivoReapertura] = useState('');
  const [mostrarModalCierre, setMostrarModalCierre] = useState(false);

  const [generando, setGenerando] = useState<'pdf' | 'compartir' | null>(null);
  const [guardandoCierre, setGuardandoCierre] = useState(false);
  const guardandoCierreRef = useRef(false);
  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_DEFAULT);
  const [cierreGuardadoId, setCierreGuardadoId] = useState<number | null>(null);

  // ===== CARGA DE DATOS =====
  const cargarDatos = async () => {
    if (!pdvActivo?.id) {
      setCargando(false);
      return;
    }
    setCargando(true);
    try {
      const inicioHoy = new Date();
      inicioHoy.setHours(0, 0, 0, 0);
      const finHoy = new Date(inicioHoy);
      finHoy.setDate(finHoy.getDate() + 1);

      const [todasVentas, todosGastos, todosPagos, todosCierres, todosMovimientosCaja, todosLogs] = await Promise.all([
        db.ventas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        db.gastos.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        db.pagosFiados.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        db.cierres.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        db.movimientosCaja.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        db.logsSeguridad.toArray(),
      ]);

      const ventasHoy = todasVentas.filter((v) => {
        const f = new Date(v.fecha);
        return v.estado === 'completada' && f >= inicioHoy && f < finHoy;
      });

      const gastosHoy = todosGastos.filter((g) => {
        const f = new Date(g.fecha);
        return f >= inicioHoy && f < finHoy;
      });

      const pagosHoy = todosPagos.filter((p) => {
        const f = new Date(p.fecha);
        return f >= inicioHoy && f < finHoy;
      });

      setVentas(ventasHoy);
      setGastos(gastosHoy);
      setPagosFiadosHoy(pagosHoy);
      const movimientosHoy = todosMovimientosCaja.filter((m) => {
        const f = new Date(m.fecha);
        return f >= inicioHoy && f < finHoy;
      }).sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setMovimientosCaja(movimientosHoy);
      const reaperturasPdv = todosLogs.filter((l) => l.tipo === 'caja_reabierta' && l.puntoDeVentaId === pdvActivo.id)
        .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setReaperturas(reaperturasPdv.slice(0, 5));

      todosCierres.sort(
        (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
      );
      setCierresAnteriores(todosCierres.slice(0, 5));
    } catch (e: any) {
      console.error('[cierre] Error cargando:', e);
      toast.error('Error al cargar datos');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarDatos();
    cargarPreferencias().then(setPrefs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdvActivo?.id]);

  // ===== VERIFICAR ESTADO CAJA =====
  useEffect(() => {
    setCajaCerrada(pdvActivo?.id ? estaCajaCerrada(pdvActivo.id) : false);
  }, [pdvActivo?.id]);

  // ===== CÁLCULOS =====
  const resumen = useMemo(() => {
    const totalVentas = ventas.reduce((s, v) => s + v.total, 0);
    const cantidadVentas = ventas.length;

    const ganancia = ventas.reduce((s, v) => {
      const items = v.items ?? [];
      return (
        s +
        items.reduce((si, it) => {
          return si + (it.precioUnitario - (it.precioCompra ?? 0)) * it.cantidad;
        }, 0)
      );
    }, 0);

    const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);
    const totalFiadosOtorgados = ventas
      .filter((v) => v.esFiado)
      .reduce((s, v) => s + v.total, 0);

    const metodos = { efectivo: 0, tarjeta: 0, transferencia: 0, fiado: 0 };
    ventas.forEach((v) => {
      (v.metodosPago ?? []).forEach((p) => {
        if (p.tipo in metodos) {
          metodos[p.tipo as keyof typeof metodos] += p.montoEnCUP;
        }
      });
    });

    const porVendedor = new Map<
      string,
      { nombre: string; ventas: number; cantidad: number; comision: number }
    >();
    ventas.forEach((v) => {
      const key = v.vendedorNombre;
      if (!porVendedor.has(key)) {
        porVendedor.set(key, { nombre: key, ventas: 0, cantidad: 0, comision: 0 });
      }
      const entry = porVendedor.get(key)!;
      entry.ventas += v.total;
      entry.cantidad += 1;
      entry.comision += v.comisionVendedor ?? 0;
    });

    return {
      totalVentas,
      cantidadVentas,
      ganancia,
      totalGastos,
      totalFiadosOtorgados,
      metodos,
      vendedores: Array.from(porVendedor.values()).sort((a, b) => b.ventas - a.ventas),
    };
  }, [ventas, gastos]);

  const pagosFiadosEfectivo = useMemo(
    () =>
      pagosFiadosHoy
        .filter((p) => p.metodoPago === 'efectivo')
        .reduce((s, p) => s + p.montoEnCUP, 0),
    [pagosFiadosHoy]
  );

  const gastosEfectivo = useMemo(
    () =>
      gastos
        .filter((g) => g.metodoPago === 'efectivo')
        .reduce((s, g) => s + g.monto, 0),
    [gastos]
  );

  const ingresosCaja = useMemo(
    () => movimientosCaja.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + m.monto, 0),
    [movimientosCaja]
  );

  const retirosCaja = useMemo(
    () => movimientosCaja.filter((m) => m.tipo === 'retiro').reduce((s, m) => s + m.monto, 0),
    [movimientosCaja]
  );

  const totalContado = useMemo(() => {
    const deBilletes = BILLETES.reduce((s, b) => {
      const cant = parseInt(denominaciones[b.valor] || '0');
      return s + (isNaN(cant) ? 0 : b.valor * cant);
    }, 0);
    const deMonedas = MONEDAS.reduce((s, m) => {
      const cant = parseInt(denominaciones[m.valor] || '0');
      return s + (isNaN(cant) ? 0 : m.valor * cant);
    }, 0);
    return deBilletes + deMonedas;
  }, [denominaciones]);

  const totalPiezas = useMemo(() => {
    return [...BILLETES, ...MONEDAS].reduce((s, d) => {
      const cant = parseInt(denominaciones[d.valor] || '0');
      return s + (isNaN(cant) ? 0 : cant);
    }, 0);
  }, [denominaciones]);

  const arqueo = useMemo(() => {
    const fondo = parseFloat(fondoInicial) || 0;
    const ret = retirosCaja;

    const efectivoEsperado =
      fondo +
      resumen.metodos.efectivo +
      pagosFiadosEfectivo +
      ingresosCaja -
      gastosEfectivo -
      ret;

    const diferencia = totalContado - efectivoEsperado;

    return { fondo, retiros: ret, efectivoEsperado, totalContado, diferencia };
  }, [fondoInicial, retirosCaja, ingresosCaja, totalContado, resumen.metodos.efectivo, pagosFiadosEfectivo, gastosEfectivo]);

  // ===== HANDLERS =====
  const handleDenominacionChange = (valor: number, cantidad: string) => {
    if (cajaCerrada) return;
    const limpio = cantidad.replace(/\D/g, '').slice(0, 4);
    setDenominaciones((prev) => ({ ...prev, [valor]: limpio }));
  };

  const limpiarArqueo = () => {
    setDenominaciones({});
    setFondoInicial('');
    setNotas('');
    sonidos.quitar();
  };

  const agregarMovimientoCaja = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoMovimientoRef.current) return;
    const monto = Number(montoMovimiento);
    const concepto = conceptoMovimiento.trim();
    if (!Number.isFinite(monto) || monto <= 0) {
      toast.warn('Introduce un importe mayor que cero.');
      return;
    }
    if (!concepto) {
      toast.warn('Describe el motivo del movimiento.');
      return;
    }

    guardandoMovimientoRef.current = true;
    setGuardandoMovimiento(true);
    try {
      const movimiento: MovimientoCaja = {
        fecha: new Date(),
        tipo: tipoMovimiento,
        monto,
        concepto,
        registradoPor: usuarioActual.nombre,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
      };
      const id = await db.movimientosCaja.add(movimiento);
      setMovimientosCaja((prev) => [{ ...movimiento, id }, ...prev]);
      // El movimiento ya está persistido; la auditoría no debe provocar reintentos duplicados.
      try {
        await registrarLog('caja_movimiento', tipoMovimiento === 'ingreso' ? 'Ingreso manual de efectivo' : 'Retiro manual de efectivo', {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
          puntoDeVentaId: pdvActivo.id,
          detalles: 'PDV: ' + pdvActivo.nombre + ' · Importe: 
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      guardandoMovimientoRef.current = false;
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierreRef.current) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    guardandoCierreRef.current = true;
    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      // Cierra primero el estado operativo: la auditoría es secundaria y no debe
      // convertir un cierre ya persistido en un falso error que invite a repetirlo.
      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      try {
        await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
          usuarioId: usuarioActual.id,
          usuarioNombre: realizadoPor,
          puntoDeVentaId: pdvActivo.id,
          detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      guardandoCierreRef.current = false;
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + fondo.toFixed(2) + ' · Ventas efectivo: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + gastosEfectivo.toFixed(2) + ' · Retiros: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + retirosValidados.toFixed(2) + ' · Esperado: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + totalContado.toFixed(2) + ' · Diferencia: 

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + arqueo.diferencia.toFixed(2),
        });
      } catch (errorLog) {
        console.warn('[cierre] Cierre guardado, pero no se pudo registrar la auditoría:', errorLog);
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
} + monto.toFixed(2) + ' · Concepto: ' + concepto,
        });
      } catch (errorLog) {
        console.warn('[caja] Movimiento guardado, pero no se pudo registrar la auditoría:', errorLog);
      }
      setMontoMovimiento('');
      setConceptoMovimiento('');
      toast.ok(tipoMovimiento === 'ingreso' ? 'Ingreso registrado' : 'Retiro registrado', formatCurrency(monto));
    } catch (e: any) {
      console.error('[caja] Error registrando movimiento:', e);
      toast.error('No se pudo registrar el movimiento', e?.message);
    } finally {
      setGuardandoMovimiento(false);
    }
  };

  const confirmarCierre = async () => {
    if (!pdvActivo?.id || cajaCerrada || guardandoCierre) return;

    const fondo = Number(fondoInicial || 0);
    const realizadoPor = usuarioActual.nombre;
    const retirosValidados = retirosCaja;
    if (!Number.isFinite(fondo) || fondo < 0 || !Number.isFinite(retirosValidados) || retirosValidados < 0) {
      toast.warn('Revisa el fondo inicial y los movimientos de efectivo: deben ser importes válidos y no negativos.');
      return;
    }
    if (!Number.isFinite(totalContado) || totalContado < 0 || !Number.isFinite(arqueo.efectivoEsperado)) {
      toast.error('No se puede guardar un arqueo con importes inválidos.');
      return;
    }

    setGuardandoCierre(true);
    try {
      const cierreId = await db.cierres.add({
        fecha: new Date(),
        totalVentas: resumen.totalVentas,
        cantidadVentas: resumen.cantidadVentas,
        montoReal: totalContado,
        diferencia: arqueo.diferencia,
        notas: notas.trim(),
        realizadoPor,
        ventasPorVendedor: resumen.vendedores.map((v) => ({
          vendedor: v.nombre,
          total: v.ventas,
        })),
        desgloseMetodosPago: resumen.metodos,
        puntoDeVentaId: pdvActivo.id,
        puntoDeVentaNombre: pdvActivo.nombre,
        fondoInicial: fondo,
        retiros: retirosValidados,
        ingresosCaja,
        efectivoEsperado: arqueo.efectivoEsperado,
        ventasEfectivo: resumen.metodos.efectivo,
        pagosFiadosEfectivo,
        gastosEfectivo,
        totalPiezas,
        denominaciones: Object.fromEntries(
          Object.entries(denominaciones).map(([valor, cantidad]) => [valor, Number(cantidad) || 0])
        ),
        movimientosCajaIds: movimientosCaja.flatMap((movimiento) => movimiento.id ? [movimiento.id] : []),
      });

      await registrarLog('caja_cerrada', 'Cierre de caja guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: realizadoPor,
        puntoDeVentaId: pdvActivo.id,
        detalles: 'PDV: ' + pdvActivo.nombre + ' · Fondo: $' + fondo.toFixed(2) + ' · Ventas efectivo: $' + resumen.metodos.efectivo.toFixed(2) + ' · Pagos fiados: $' + pagosFiadosEfectivo.toFixed(2) + ' · Gastos efectivo: $' + gastosEfectivo.toFixed(2) + ' · Retiros: $' + retirosValidados.toFixed(2) + ' · Esperado: $' + arqueo.efectivoEsperado.toFixed(2) + ' · Contado: $' + totalContado.toFixed(2) + ' · Diferencia: $' + arqueo.diferencia.toFixed(2),
      });

      if (!cerrarCaja(pdvActivo.id, realizadoPor, notas.trim() || undefined)) {
        console.warn('[cierre] El registro se guardó, pero no se pudo persistir el estado local de caja.');
      }

      sonidos.exito();
      toast.ok(
        'Cierre guardado',
        `Diferencia: $${arqueo.diferencia.toFixed(2)} CUP`
      );

      setCierreGuardadoId(cierreId);
      setMostrarModalCierre(false);
      setCajaCerrada(true);

      await cargarDatos();
      limpiarArqueo();
    } catch (e: any) {
      console.error('[cierre] Error guardando:', e);
      toast.error('Error al guardar', e?.message);
    } finally {
      setGuardandoCierre(false);
    }
  };

  // ===== PDF Y COMPARTIR =====
  const generarPDF = async (compartir: boolean) => {
    if (!pdvActivo) return;
    setGenerando(compartir ? 'compartir' : 'pdf');
    try {
      const desglosePorMetodo = [
        { metodo: 'Efectivo', monto: resumen.metodos.efectivo },
        { metodo: 'Transferencia', monto: resumen.metodos.transferencia },
        { metodo: 'Tarjeta', monto: resumen.metodos.tarjeta },
        { metodo: 'Fiado', monto: resumen.metodos.fiado },
      ].filter((d) => d.monto > 0);

      const blob = await reporteCierreCaja(
        {
          nombre: pdvActivo.nombre.replace(/^[^\s]+\s/, ''),
          direccion: pdvActivo.direccion,
          telefono: pdvActivo.telefono,
          logoUrl: prefs.kiosco.logoUrl,
          usuarioNombre: 'Administrador',
        },
        {
          fecha: new Date().toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }),
          totalVentas: resumen.totalVentas,
          cantidadVentas: resumen.cantidadVentas,
          desglosePorMetodo,
          gastos: resumen.totalGastos,
          efectivoEsperado: arqueo.efectivoEsperado,
          efectivoReal: totalContado > 0 ? totalContado : undefined,
        }
      );

      const nombre = `Cierre_${pdvActivo.nombre.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;

      const res = compartir
        ? await compartirArchivo(blob, nombre, 'application/pdf')
        : await guardarArchivo(blob, nombre, 'application/pdf');

      if (res.ok) {
        toast.ok(compartir ? 'PDF compartido' : 'PDF descargado', nombre);
      } else if (!res.mensaje.includes('cancelado')) {
        toast.error('Error al guardar PDF', res.mensaje);
      }
    } catch (e: any) {
      console.error('[cierre] Error PDF:', e);
      toast.error('Error al generar PDF', e?.message);
    } finally {
      setGenerando(null);
    }
  };

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle="Selecciona un punto de venta"
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Store className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta específico' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para hacer el cierre.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Cierre de Caja"
          subtitle={pdvActivo.nombre.replace(/^[^\s]+\s/, '')}
          icon={<Wallet className="w-5 h-5" />}
        />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER PRINCIPAL =====
  const resumenItems = [
    {
      label: 'Total ventas',
      value: resumen.totalVentas,
      icon: TrendingUp,
      color: 'text-white',
      sub: `${resumen.cantidadVentas} ventas`,
    },
    {
      label: 'Ganancia',
      value: resumen.ganancia,
      icon: Wallet,
      color: 'text-emerald-400',
      sub: 'Real (venta - costo)',
    },
    {
      label: 'Gastos',
      value: resumen.totalGastos,
      icon: Receipt,
      color: 'text-red-400',
      sub: `${gastos.length} registros`,
    },
    {
      label: 'Fiados',
      value: resumen.totalFiadosOtorgados,
      icon: Users,
      color: 'text-amber-400',
      sub: 'Otorgados hoy',
    },
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Cierre de Caja"
        subtitle={`${pdvActivo.nombre.replace(/^[^\s]+\s/, '')} — ${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        icon={<Wallet className="w-5 h-5" />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={() => generarPDF(false)}
              disabled={generando !== null}
              loading={generando === 'pdf'}
            >
              PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={() => generarPDF(true)}
              disabled={generando !== null}
              loading={generando === 'compartir'}
            >
              Compartir
            </Button>
          </>
        }
      />

      {/* Alerta de caja cerrada */}
      {cajaCerrada && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-200">
                Caja cerrada
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                La caja ya fue cerrada. No puedes registrar ventas hasta reabrirla.
              </p>
              {usuarioActual.rol === 'admin' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setModalReapertura(true)}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Reabrir caja
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KPIs del día */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {resumenItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-slate-400" />
                </div>
                <span className="text-xs text-slate-400">{item.label}</span>
              </div>
              <p
                className={cn(
                  'text-xl font-semibold tabular-nums tracking-tight',
                  item.color
                )}
              >
                {formatCurrency(item.value)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Desglose por vendedor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            Desglose por vendedor
          </h3>
          <div className="space-y-3">
            {resumen.vendedores.map((v, i) => (
              <div
                key={i}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-300 shrink-0">
                    {v.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {v.nombre}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cantidad} venta{v.cantidad !== 1 ? 's' : ''}
                      {v.comision > 0 && ` · $${v.comision.toFixed(0)} com.`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-white tabular-nums shrink-0 ml-2">
                  {formatCurrency(v.ventas)}
                </span>
              </div>
            ))}
            {resumen.vendedores.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">
                No hay ventas hoy
              </p>
            )}
          </div>
        </Card>

        {/* Desglose por método de pago */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-slate-400" />
            Métodos de pago
          </h3>
          <div className="space-y-3">
            {[
              { label: 'Efectivo', valor: resumen.metodos.efectivo, variant: 'info' as const },
              { label: 'Tarjeta', valor: resumen.metodos.tarjeta, variant: 'success' as const },
              { label: 'Transferencia', valor: resumen.metodos.transferencia, variant: 'warning' as const },
              { label: 'Fiado', valor: resumen.metodos.fiado, variant: 'danger' as const },
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
              >
                <Badge variant={m.variant} dot>
                  {m.label}
                </Badge>
                <span className="text-sm font-semibold text-white tabular-nums">
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" />
                  <span className="text-sm text-slate-300">
                    Pagos de fiados recibidos
                  </span>
                </div>
                <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +{formatCurrency(pagosFiadosEfectivo)}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Arqueo físico */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-1">Arqueo de efectivo</h3>
        <p className="text-xs text-slate-500 mb-4">
          Cuenta los billetes y monedas físicos para verificar la caja
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Denominaciones */}
          <div className="lg:col-span-2 space-y-4">
            {/* Billetes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Billetes
                </p>
                <span className="text-xs text-slate-500">
                  {BILLETES.reduce(
                    (s, b) => s + (parseInt(denominaciones[b.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BILLETES.slice(0, 4).map((d) => {
                  const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                  const subtotal = cantidad * d.valor;
                  return (
                    <div
                      key={d.valor}
                      className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-300 tabular-nums">
                          {d.label}
                        </p>
                        {cantidad > 0 && (
                          <p className="text-xs text-slate-500 tabular-nums">
                            = {formatCurrency(subtotal)}
                          </p>
                        )}
                      </div>
                      <input
                        type="number"
                        disabled={cajaCerrada}
                        value={denominaciones[d.valor] || ''}
                        onChange={(e) =>
                          handleDenominacionChange(d.valor, e.target.value)
                        }
                        placeholder="0"
                        className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {mostrarBilletesBajos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {BILLETES.slice(4).map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                onClick={() => setMostrarBilletesBajos(!mostrarBilletesBajos)}
                className="mt-2 w-full rounded-lg border border-dashed border-white/10 bg-slate-800/30 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 hover:border-white/20 transition-colors"
              >
                {mostrarBilletesBajos
                  ? '▲ Ocultar billetes bajos'
                  : `▼ Mostrar billetes de $1 a $50 (${BILLETES.length - 4})`}
              </button>
            </div>

            {/* Monedas */}
            <div>
              <button
                onClick={() => setMostrarMonedas(!mostrarMonedas)}
                className="flex items-center justify-between w-full mb-2"
              >
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Monedas
                </p>
                <span className="text-xs text-slate-500">
                  {MONEDAS.reduce(
                    (s, m) => s + (parseInt(denominaciones[m.valor] || '0') || 0),
                    0
                  )}{' '}
                  pzs {mostrarMonedas ? '▲' : '▼'}
                </span>
              </button>
              {mostrarMonedas && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MONEDAS.map((d) => {
                    const cantidad = parseInt(denominaciones[d.valor] || '0') || 0;
                    const subtotal = cantidad * d.valor;
                    return (
                      <div
                        key={d.valor}
                        className="flex items-center gap-2 bg-slate-800/50 border border-white/5 rounded-lg p-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-300 tabular-nums">
                            {d.label}
                          </p>
                          {cantidad > 0 && (
                            <p className="text-xs text-slate-500 tabular-nums">
                              = {formatCurrency(subtotal)}
                            </p>
                          )}
                        </div>
                        <input
                          type="number"
                          disabled={cajaCerrada}
                          value={denominaciones[d.valor] || ''}
                          onChange={(e) =>
                            handleDenominacionChange(d.valor, e.target.value)
                          }
                          placeholder="0"
                          className="w-14 h-8 rounded-md bg-slate-900 border border-white/10 text-sm text-slate-100 text-center tabular-nums focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors duration-150 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Resumen arqueo */}
          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Fondo inicial
              </label>
              <Input
                type="number"
                disabled={cajaCerrada}
                min={0}
                step="0.01"
                value={fondoInicial}
                onChange={(e) => setFondoInicial(e.target.value)}
                className="tabular-nums disabled:opacity-50"
                placeholder="0"
                leftIcon={<Wallet className="w-4 h-4" />}
              />
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-800/30 p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-100">Movimientos de efectivo</p>
                <p className="text-xs text-slate-500 mt-0.5">Registra cada ingreso o retiro por separado. Los gastos y cobros de ventas se toman de sus propios registros.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  Tipo
                  <select
                    value={tipoMovimiento}
                    disabled={cajaCerrada || guardandoMovimiento}
                    onChange={(e) => setTipoMovimiento(e.target.value as 'ingreso' | 'retiro')}
                    className="mt-1 w-full h-10 rounded-lg bg-slate-900 border border-white/10 px-3 text-sm text-slate-100 disabled:opacity-50"
                  >
                    <option value="retiro">Retiro</option>
                    <option value="ingreso">Ingreso</option>
                  </select>
                </label>
                <label className="text-xs text-slate-400">
                  Importe
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={cajaCerrada || guardandoMovimiento}
                    value={montoMovimiento}
                    onChange={(e) => setMontoMovimiento(e.target.value)}
                    placeholder="0.00"
                  />
                </label>
              </div>
              <Input
                disabled={cajaCerrada || guardandoMovimiento}
                value={conceptoMovimiento}
                onChange={(e) => setConceptoMovimiento(e.target.value)}
                placeholder="Concepto obligatorio (ej. retiro para depósito)"
              />
              <Button
                size="sm"
                fullWidth
                variant="secondary"
                onClick={agregarMovimientoCaja}
                disabled={cajaCerrada || guardandoMovimiento || !montoMovimiento || !conceptoMovimiento.trim()}
                loading={guardandoMovimiento}
              >
                Registrar {tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'}
              </Button>
              {movimientosCaja.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-white/5">
                  {movimientosCaja.slice(0, 5).map((movimiento) => (
                    <div key={movimiento.id} className="flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 truncate">{movimiento.concepto}</p>
                        <p className="text-slate-500">{new Date(movimiento.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {movimiento.registradoPor}</p>
                      </div>
                      <span className={movimiento.tipo === 'ingreso' ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                        {movimiento.tipo === 'ingreso' ? '+' : '−'}{formatCurrency(movimiento.monto)}
                      </span>
                    </div>
                  ))}
                  {movimientosCaja.length > 5 && <p className="text-[11px] text-slate-500">Y {movimientosCaja.length - 5} movimiento(s) más en el día.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Todavía no hay movimientos manuales hoy.</p>
              )}
              <div className="flex justify-between text-xs pt-2 border-t border-white/5">
                <span className="text-emerald-400">Ingresos: {formatCurrency(ingresosCaja)}</span>
                <span className="text-red-400">Retiros: {formatCurrency(retirosCaja)}</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Notas (opcional)
              </label>
              <Input
                disabled={cajaCerrada}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej: Faltó $50, revisar…"
                className="disabled:opacity-50"
              />
            </div>

            {/* 🛠️ FIX: Si la caja está cerrada, ocultamos el cálculo en vivo y mostramos un mensaje */}
            {cajaCerrada ? (
              <div className="pt-4 mt-2 border-t border-white/10 animate-fade-in">
                <div className="rounded-lg p-4 bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <Check className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-emerald-300">
                    Caja cerrada correctamente
                  </p>
                  <p className="text-xs text-emerald-400/80 mt-1">
                    El cuadre de caja ya fue guardado y validado. Si necesitas hacer otro arqueo, debes reabrir la caja.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-white/10 animate-fade-in">
                <Row label="Ventas en efectivo" value={resumen.metodos.efectivo} />
                <Row label="Pagos de fiados" value={pagosFiadosEfectivo} positive />
                <Row label="Ingresos manuales" value={ingresosCaja} positive />
                <Row label="Fondo inicial" value={arqueo.fondo} positive />
                <Row label="Gastos en efectivo" value={-gastosEfectivo} negative />
                <Row label="Retiros manuales" value={-arqueo.retiros} negative />
                <div className="pt-2 border-t border-white/10">
                  <Row label="Esperado en caja" value={arqueo.efectivoEsperado} bold />
                </div>
                <Row
                  label={`Contado (${totalPiezas} pzs)`}
                  value={arqueo.totalContado}
                  bold
                />

                <div
                  className={cn(
                    'rounded-lg p-3 mt-2 border',
                    arqueo.diferencia === 0
                      ? 'bg-slate-800/50 border-white/10'
                      : arqueo.diferencia > 0
                        ? 'bg-emerald-500/10 border-emerald-500/20'
                        : 'bg-red-500/10 border-red-500/20'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {arqueo.diferencia === 0 ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : arqueo.diferencia > 0 ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-red-400" />
                      )}
                      <span className="text-sm font-medium text-slate-200">
                        {arqueo.diferencia === 0
                          ? 'Cuadrado'
                          : arqueo.diferencia > 0
                            ? 'Sobran'
                            : 'Faltan'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-lg font-semibold tabular-nums',
                        arqueo.diferencia === 0
                          ? 'text-emerald-400'
                          : arqueo.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {arqueo.diferencia > 0 ? '+' : ''}
                      {formatCurrency(arqueo.diferencia)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!cajaCerrada && totalPiezas > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limpiarArqueo}
                  className="flex-shrink-0"
                >
                  Limpiar
                </Button>
              )}
              <Button
                fullWidth
                size="lg"
                onClick={() => setMostrarModalCierre(true)}
                leftIcon={<Save className="w-5 h-5" />}
                disabled={cajaCerrada || guardandoCierre}
              >
                {guardandoCierre ? 'Guardando…' : cajaCerrada ? 'Caja ya cerrada' : 'Guardar cierre'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Cierres anteriores */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          Cierres anteriores
        </h3>
        {cierresAnteriores.length > 0 ? (
          <div className="space-y-2">
            {cierresAnteriores.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5 hover:border-white/10 transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100">
                      {new Date(c.fecha).toLocaleDateString('es', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.realizadoPor}
                    </p>
                    {c.efectivoEsperado !== undefined && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Esperado {formatCurrency(c.efectivoEsperado)}
                        {' · Fondo '}{formatCurrency(c.fondoInicial ?? 0)}
                        {' · Ingresos '}{formatCurrency(c.ingresosCaja ?? 0)}
                        {' · Retiros '}{formatCurrency(c.retiros ?? 0)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs text-slate-500">Ventas</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.totalVentas)}
                    </p>
                  </div>
                  <div className="text-right hidden md:block">
                    <p className="text-xs text-slate-500">Contado</p>
                    <p className="text-sm font-medium text-slate-100 tabular-nums">
                      {formatCurrency(c.montoReal)}
                    </p>
                  </div>
                  <div className="text-right min-w-[70px]">
                    <p className="text-xs text-slate-500">Dif.</p>
                    <p
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        c.diferencia === 0
                          ? 'text-slate-300'
                          : c.diferencia > 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      )}
                    >
                      {c.diferencia > 0 ? '+' : ''}
                      {formatCurrency(c.diferencia)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No hay cierres anteriores"
            description="Los cierres que guardes aparecerán aquí"
          />
        )}
      </Card>

      {/* Historial de reaperturas */}
      {reaperturas.length > 0 && (
        <Card className="mt-4">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-400" />
            Reaperturas recientes
          </h3>
          <div className="space-y-3">
            {reaperturas.map((evento) => (
              <div key={evento.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">{evento.descripcion}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(evento.fecha).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{evento.usuarioNombre || 'Usuario'}
                  </p>
                  {evento.detalles && <p className="text-xs text-slate-400 mt-1 break-words">{evento.detalles}</p>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal confirmar cierre */}
      <Modal
        open={mostrarModalCierre}
        onClose={() => setMostrarModalCierre(false)}
        title="Confirmar cierre de caja"
        description="Una vez guardado, la caja se marcará como cerrada"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setMostrarModalCierre(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmarCierre}
              leftIcon={<Save className="w-4 h-4" />}
              disabled={guardandoCierre || cajaCerrada}
              loading={guardandoCierre}
            >
              Guardar y cerrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Total ventas</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(resumen.totalVentas)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Esperado en caja</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.efectivoEsperado)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Contado</span>
              <span className="text-slate-100 tabular-nums">
                {formatCurrency(arqueo.totalContado)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'rounded-lg p-3 border text-center',
              arqueo.diferencia === 0
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : arqueo.diferencia > 0
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-red-500/10 border-red-500/20'
            )}
          >
            <p className="text-xs text-slate-400 mb-1">Diferencia</p>
            <p
              className={cn(
                'text-2xl font-semibold tabular-nums',
                arqueo.diferencia === 0
                  ? 'text-emerald-400'
                  : arqueo.diferencia > 0
                    ? 'text-amber-400'
                    : 'text-red-400'
              )}
            >
              {arqueo.diferencia > 0 ? '+' : ''}
              {formatCurrency(arqueo.diferencia)}
            </p>
            {arqueo.diferencia !== 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {arqueo.diferencia > 0
                  ? 'Sobran en caja'
                  : 'Faltan en caja'}
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center">
            ¿Deseas guardar este cierre? La caja quedará cerrada hasta que la
            reabras manualmente.
          </p>
        </div>
      </Modal>

      {/* Modal reabrir caja */}
      <Modal
        open={modalReapertura}
        onClose={() => setModalReapertura(false)}
        title="Reabrir caja"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalReapertura(false)}
            >
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (usuarioActual.rol !== 'admin') {
                  toast.error('Solo el administrador propietario puede reabrir la caja.');
                  return;
                }
                if (!motivoReapertura.trim()) {
                  toast.warn('Motivo requerido');
                  return;
                }
                if (!pdvActivo?.id) return;
                if (!reabrirCaja(pdvActivo.id, usuarioActual.nombre, motivoReapertura.trim())) {
                  toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                  return;
                }
                await registrarLog('caja_reabierta', 'Caja reabierta', {
                  usuarioId: usuarioActual.id,
                  usuarioNombre: usuarioActual.nombre,
                  puntoDeVentaId: pdvActivo.id,
                  detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                });
                setCajaCerrada(false);
                setModalReapertura(false);
                setMotivoReapertura('');
                toast.ok('Caja reabierta');
              }}
              disabled={!motivoReapertura.trim()}
            >
              Reabrir
            </Button>
          </>
        }
      >
        <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
        <textarea
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
          rows={3}
          placeholder="Ej: Faltó cobrar una venta…"
        />
      </Modal>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  negative,
  positive,
}: {
  label: string;
  value: number;
  bold?: boolean;
  negative?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          'tabular-nums',
          bold ? 'text-sm font-semibold text-white' : 'text-sm text-slate-200',
          negative && value !== 0 && 'text-red-400',
          positive && value > 0 && 'text-emerald-400'
        )}
      >
        {value < 0 ? '-' : value > 0 && positive ? '+' : ''}
        {formatCurrency(Math.abs(value))}
      </span>
    </div>
  );
}