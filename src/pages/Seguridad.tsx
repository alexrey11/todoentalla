import { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Search,
  Calendar,
  User,
  Info,
} from 'lucide-react';
import { Card, Badge, Input, Select, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db } from '@/db';
import type { LogSeguridad, PuntoDeVenta } from '@/db';

const tipoConfig: Record<
  string,
  { label: string; variant: 'default' | 'success' | 'danger' | 'warning' | 'info' }
> = {
  login_ok: { label: 'Login OK', variant: 'success' },
  login_fallido: { label: 'Login fallido', variant: 'danger' },
  logout: { label: 'Cierre de sesión', variant: 'default' },
  venta_creada: { label: 'Venta registrada', variant: 'success' },
  devolucion_registrada: { label: 'Devolución registrada', variant: 'warning' },
  venta_cancelada: { label: 'Venta cancelada', variant: 'danger' },
  venta_devuelta: { label: 'Venta devuelta', variant: 'warning' },
  pago_fiado: { label: 'Pago de fiado', variant: 'success' },
  caja_cerrada: { label: 'Cierre de caja', variant: 'warning' },
  caja_reabierta: { label: 'Caja reabierta', variant: 'danger' },
  caja_movimiento: { label: 'Movimiento de caja', variant: 'info' },
  transferencia_creada: { label: 'Transferencia de stock', variant: 'info' },
  compra_registrada: { label: 'Compra registrada', variant: 'success' },
  conteo_inventario: { label: 'Conteo de inventario', variant: 'warning' },
  gasto_creado: { label: 'Gasto registrado', variant: 'default' },
  usuario_editado: { label: 'Usuario editado', variant: 'info' },
  backup_exportado: { label: 'Backup exportado', variant: 'info' },
  backup_importado: { label: 'Backup importado', variant: 'info' },
  cierre_caja: { label: 'Cierre de caja', variant: 'warning' },
  usuario_creado: { label: 'Usuario creado', variant: 'info' },
  usuario_eliminado: { label: 'Usuario eliminado', variant: 'danger' },
  configuracion: { label: 'Configuración', variant: 'default' },
  licencia_activada: { label: 'Licencia activada', variant: 'success' },
  datos_borrados: { label: 'Datos borrados', variant: 'danger' },
};

export function Seguridad() {
  const [logs, setLogs] = useState<LogSeguridad[]>([]);
  const [pdvs, setPdvs] = useState<PuntoDeVenta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [search, setSearch] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<string>('todos');

  useEffect(() => {
    Promise.all([db.logsSeguridad.toArray(), db.puntosDeVenta.toArray()])
      .then(([data, puntos]) => {
        setLogs(data.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()));
        setPdvs(puntos);
      })
      .catch((error: unknown) => {
        console.error('[seguridad] No se pudieron cargar los registros:', error);
        setLogs([]);
        setPdvs([]);
      })
      .finally(() => setCargando(false));
  }, []);

  const logsFiltrados = useMemo(() => {
    let lista = logs;
    if (filtroTipo !== 'todos') lista = lista.filter((l) => l.tipo === filtroTipo);
    if (search.trim()) {
      const q = search.toLowerCase();
      lista = lista.filter(
        (l) =>
          (l.usuarioNombre && l.usuarioNombre.toLowerCase().includes(q)) ||
          (l.descripcion && l.descripcion.toLowerCase().includes(q)) ||
          (l.detalles && l.detalles.toLowerCase().includes(q)) ||
          l.tipo.toLowerCase().includes(q)
      );
    }
    return lista;
  }, [logs, search, filtroTipo]);

  const tiposPresentes = useMemo(
    () => Array.from(new Set(logs.map((l) => l.tipo))),
    [logs]
  );

  const getTipoConfig = (tipo: string) =>
    tipoConfig[tipo] ?? { label: tipo, variant: 'default' as const };

  const getNombrePDV = (id?: number) => {
    if (!id) return '—';
    return pdvs.find((pdv) => pdv.id === id)?.nombre ?? `PDV #${id}`;
  };

  const formatDate = (fecha: Date) =>
    new Date(fecha).toLocaleDateString('es', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Seguridad" subtitle="Cargando…" icon={<ShieldCheck className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Seguridad"
        subtitle={`${logs.length} registros de auditoría`}
        icon={<ShieldCheck className="w-5 h-5" />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
        <div className="sm:col-span-2">
          <Input
            type="text"
            placeholder="Buscar por usuario, detalle o tipo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
        <Select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
          <option value="todos">Todos los tipos</option>
          {tiposPresentes.map((tipo) => {
            const cfg = getTipoConfig(tipo);
            return <option key={tipo} value={tipo}>{cfg.label}</option>;
          })}
        </Select>
      </div>

      <Card className="mt-4" padding="sm">
        {logsFiltrados.length > 0 ? (
          <>
            {/* VISTA MÓVIL (Tarjetas) */}
            <div className="block md:hidden space-y-3 p-1">
              {logsFiltrados.map((log) => {
                const cfg = getTipoConfig(log.tipo);
                return (
                  <div key={log.id} className="bg-slate-800/40 border border-white/5 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-400 flex items-center gap-1.5 font-medium">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        {formatDate(log.fecha)}
                      </span>
                      <Badge variant={cfg.variant}>{cfg.label}</Badge>
                    </div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                      <User className="w-4 h-4 text-slate-500" />
                      {log.usuarioNombre || 'Sistema'}
                    </div>
                    {log.puntoDeVentaId && (
                      <p className="text-xs text-slate-400">Punto de venta: {getNombrePDV(log.puntoDeVentaId)}</p>
                    )}
                    <div className="text-xs text-slate-300 bg-slate-900/60 p-3 rounded-lg border border-white/5 leading-relaxed">
                      {log.descripcion} {log.detalles ? <span className="text-slate-500 block mt-1">— {log.detalles}</span> : ''}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* VISTA TABLET / ESCRITORIO (Tabla) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Fecha</th>
                    <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Usuario</th>
                    <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Tipo</th>
                    <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Punto de venta</th>
                    <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {logsFiltrados.map((log) => {
                    const cfg = getTipoConfig(log.tipo);
                    return (
                      <tr key={log.id} className="hover:bg-white/5 transition-colors duration-100">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="text-sm text-slate-400 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-600" />
                            {formatDate(log.fecha)}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="text-sm text-slate-200 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-600" />
                            {log.usuarioNombre || 'Sistema'}
                          </span>
                        </td>
                        <td className="py-3 px-3"><Badge variant={cfg.variant}>{cfg.label}</Badge></td>
                        <td className="py-3 px-3"><span className="text-xs text-slate-400">{getNombrePDV(log.puntoDeVentaId)}</span></td>
                        <td className="py-3 px-3">
                          <span className="text-sm text-slate-400 flex items-start gap-1.5 max-w-md">
                            <Info className="w-3.5 h-3.5 text-slate-600 shrink-0 mt-0.5" />
                            {log.descripcion} {log.detalles ? `— ${log.detalles}` : ''}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState
            icon={<ShieldCheck className="w-6 h-6" />}
            title="No hay registros"
            description="No se encontraron logs con los filtros aplicados"
          />
        )}
      </Card>
    </div>
  );
}