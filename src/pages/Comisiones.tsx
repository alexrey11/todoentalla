import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Percent,
  TrendingUp,
  Users,
  DollarSign,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { Card, Badge, Select, Button } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency } from '@/utils/format';
import { db } from '@/db';
import type { Usuario, Venta } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';

type Periodo = 'hoy' | 'semana' | 'mes' | 'todo';

interface ComisionRow {
  id: number;
  nombre: string;
  rol: string;
  ventasCount: number;
  totalVendido: number;
  comisionPorcentaje: number;
  comisionMonto: number;
}

export function Comisiones() {
  const { pdvActivo, modoTodos } = usePDV();
  const [periodo, setPeriodo] = useState<Periodo>('mes');

  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ===== CARGA (reutilizable) =====
  const cargar = useCallback(async () => {
    try {
      setError(null);
      const [usrs, vts] = await Promise.all([
        db.usuarios.toArray(),
        db.ventas.toArray(),
      ]);
      setUsuarios(usrs);
      setVentas(vts);
    } catch (e: unknown) {
      console.error('[comisiones] Error cargando datos:', e);
      setError((e instanceof Error ? e.message : String(e)) ?? 'No se pudieron cargar los datos');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // Refresco automático al volver a la pestaña/ventana
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') cargar();
    };
    window.addEventListener('focus', cargar);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', cargar);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [cargar]);

  // Refresco al cambiar de PDV activo (por si se vendió en otro)
  useEffect(() => { cargar(); }, [pdvActivo?.id, cargar]);

  // ===== FILTROS =====
  const ventasFiltradas = useMemo(() => {
    let lista = ventas.filter((v) => v.estado === 'completada');

    if (!modoTodos && pdvActivo?.id) {
      lista = lista.filter((v) => v.puntoDeVentaId === pdvActivo.id);
    }

    if (periodo === 'todo') return lista;

    const ahora = new Date();
    const inicio = new Date(ahora);
    if (periodo === 'hoy') {
      inicio.setHours(0, 0, 0, 0);
    } else if (periodo === 'semana') {
      inicio.setDate(ahora.getDate() - 7);
      inicio.setHours(0, 0, 0, 0);
    } else if (periodo === 'mes') {
      inicio.setDate(1);
      inicio.setHours(0, 0, 0, 0);
    }

    const inicioMs = inicio.getTime();
    return lista.filter((v) => {
      const fecha = v.fecha instanceof Date ? v.fecha : new Date(v.fecha);
      return fecha.getTime() >= inicioMs;
    });
  }, [ventas, periodo, pdvActivo, modoTodos]);

  // ===== CÁLCULO DE COMISIONES (O(N+M)) =====
  const comisiones: ComisionRow[] = useMemo(() => {
    // 1) Agrupar ventas por vendedor en una sola pasada
    const statsPorVendedor = new Map<number, { count: number; total: number }>();
    for (const v of ventasFiltradas) {
      const prev = statsPorVendedor.get(v.vendedorId) ?? { count: 0, total: 0 };
      prev.count += 1;
      prev.total += v.total;
      statsPorVendedor.set(v.vendedorId, prev);
    }

    // 2) Construir filas para cada usuario no-admin
    return usuarios
      .filter((u) => u.rol !== 'admin' && u.id !== undefined)
      .map((u) => {
        const stats = statsPorVendedor.get(u.id!) ?? { count: 0, total: 0 };
        const pct = u.comisionPorcentaje ?? 0;
        // Comisión con redondeo a 2 decimales (centavos)
        const comisionMonto = Math.round(stats.total * pct) / 100;
        return {
          id: u.id!,
          nombre: u.nombre,
          rol: u.rol,
          ventasCount: stats.count,
          totalVendido: stats.total,
          comisionPorcentaje: pct,
          comisionMonto,
        };
      })
      .sort((a, b) => b.totalVendido - a.totalVendido);
  }, [ventasFiltradas, usuarios]);

  const totalComisiones = comisiones.reduce((s, c) => s + c.comisionMonto, 0);
  const totalVendido = comisiones.reduce((s, c) => s + c.totalVendido, 0);
  const totalVentas = comisiones.reduce((s, c) => s + c.ventasCount, 0);

  const rolLabel: Record<string, string> = {
    admin: 'Administrador', jefe: 'Jefe', vendedor: 'Vendedor',
  };

  // ===== RENDER =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Comisiones" subtitle="Cargando…" icon={<Percent className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Comisiones"
        subtitle={`${pdvActivo?.nombre.replace(/^[^\s]+\s/, '') ?? 'Todos los PDV'} — Reporte por vendedor`}
        icon={<Percent className="w-5 h-5" />}
        actions={
          <div className="comisiones-header-actions">
            <Button className="comisiones-refresh" variant="ghost" size="sm" onClick={cargar} leftIcon={<RefreshCw className="w-4 h-4" />}>
              Refrescar
            </Button>
            <div className="comisiones-period-filter">
              <Select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
                <option value="hoy">Hoy</option>
                <option value="semana">Últimos 7 días</option>
                <option value="mes">Este mes</option>
                <option value="todo">Todo el tiempo</option>
              </Select>
            </div>
          </div>
        }
      />

      {error && (
        <Card className="mt-4">
          <div className="flex items-center gap-2 text-sm text-red-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <Button size="sm" variant="ghost" onClick={cargar}>Reintentar</Button>
          </div>
        </Card>
      )}

      <div className="comisiones-kpis grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mt-4">
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center"><TrendingUp className="w-5 h-5 text-slate-400" /></div>
            <span className="text-xs text-slate-400">Total vendido</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{formatCurrency(totalVendido)}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center"><Users className="w-5 h-5 text-slate-400" /></div>
            <span className="text-xs text-slate-400">Ventas realizadas</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{totalVentas}</p>
        </Card>
        <Card className="comisiones-kpi-last col-span-2 sm:col-span-1">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center"><DollarSign className="w-5 h-5 text-emerald-400" /></div>
            <span className="text-xs text-slate-400">Total comisiones</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{formatCurrency(totalComisiones)}</p>
        </Card>
      </div>

      <Card className="mt-4" padding="sm">
        {comisiones.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Vendedor</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Rol</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Ventas</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Total vendido</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Comisión %</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Comisión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {comisiones.map((c) => (
                  <tr key={c.id} className="hover:bg-white/5 transition-colors">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center text-sm font-semibold text-slate-300 shrink-0">
                          {c.nombre.charAt(0)}
                        </div>
                        <span className="text-sm font-medium text-slate-100">{c.nombre}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={c.rol === 'jefe' ? 'warning' : 'default'}>{rolLabel[c.rol] ?? c.rol}</Badge>
                    </td>
                    <td className="py-3 px-3 text-right text-sm text-slate-300 tabular-nums">{c.ventasCount}</td>
                    <td className="py-3 px-3 text-right text-sm text-slate-300 tabular-nums">{formatCurrency(c.totalVendido)}</td>
                    <td className="py-3 px-3 text-right text-sm text-slate-400 tabular-nums">{c.comisionPorcentaje}%</td>
                    <td className="py-3 px-3 text-right text-sm font-semibold text-emerald-400 tabular-nums">
                      {formatCurrency(c.comisionMonto)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/10">
                  <td colSpan={2} className="py-3 px-3 text-sm font-semibold text-white">Total</td>
                  <td className="py-3 px-3 text-right text-sm font-semibold text-white tabular-nums">{totalVentas}</td>
                  <td className="py-3 px-3 text-right text-sm font-semibold text-white tabular-nums">{formatCurrency(totalVendido)}</td>
                  <td className="py-3 px-3" />
                  <td className="py-3 px-3 text-right text-sm font-semibold text-emerald-400 tabular-nums">
                    {formatCurrency(totalComisiones)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="comisiones-empty-state flex flex-col items-center justify-center gap-2 px-4 py-7 sm:py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-400">
              <Percent className="h-5 w-5" />
            </div>
            <div className="max-w-sm">
              <h3 className="text-sm font-semibold text-white">Sin datos de comisiones</h3>
              <p className="mt-1 text-xs leading-5 text-slate-400">
                {usuarios.length === 0
                  ? 'No hay usuarios registrados en el sistema.'
                  : usuarios.every((u) => u.rol === 'admin')
                    ? 'Solo hay administradores. Crea vendedores o jefes para ver comisiones.'
                    : 'No se encontraron ventas completadas en el período seleccionado.'}
              </p>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}