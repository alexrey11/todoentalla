import { useState, useEffect, useMemo } from 'react';
import {
    FileBarChart,
    Download,
    FileText,
    FileSpreadsheet,
    Package,
    TrendingUp,
    Users,
    DollarSign,
    AlertTriangle,
    Check
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency } from '@/utils/format';
import { db, stockTotalProducto } from '@/db';
import type { Producto, Venta, Cliente, Usuario } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { reporteInventario, reporteFiados } from '@/utils/reportePDF';
import { guardarArchivo } from '@/utils/descargas';
import { toast } from '@/utils/toast';

interface ReportesProps {
  usuarioActual: Usuario;
}

export function Reportes({ usuarioActual }: ReportesProps) {
  const { pdvActivo, modoTodos } = usePDV();

  const [productos, setProductos] = useState<Producto[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);

  const [generando, setGenerando] = useState<string | null>(null);
  const [generado, setGenerado] = useState<string | null>(null);

  // ===== CARGA =====
  useEffect(() => {
    (async () => {
      try {
        const [prods, vts, clis] = await Promise.all([
          db.productos.toArray(),
          db.ventas.toArray(),
          db.clientes.toArray(),
        ]);
        setProductos(prods);
        setVentas(vts);
        setClientes(clis);
      } catch (e) {
        console.error('[reportes] Error:', e);
      } finally {
        setCargando(false);
      }
    })();
  }, []);

  // ===== FILTRADO POR PDV =====
  const productosFiltrados = useMemo(() => {
    if (modoTodos || !pdvActivo?.id) return productos;
    return productos.filter(p => p.puntoDeVentaId === pdvActivo.id);
  }, [productos, pdvActivo, modoTodos]);

  const ventasFiltradas = useMemo(() => {
    if (modoTodos || !pdvActivo?.id) return ventas;
    return ventas.filter(v => v.puntoDeVentaId === pdvActivo.id);
  }, [ventas, pdvActivo, modoTodos]);

  // ===== MÉTRICAS =====
  const valorInventario = productosFiltrados.reduce(
    (s, p) => s + p.precioVenta * stockTotalProducto(p),
    0
  );
  const valorVenta = ventasFiltradas
    .filter((v) => v.estado === 'completada')
    .reduce((s, v) => s + v.total, 0);
  const gananciaPotencial = ventasFiltradas
    .filter((v) => v.estado === 'completada')
    .reduce((s, v) => {
      const costo = (v.items || []).reduce((c, item) => c + (item.precioCompra || 0) * item.cantidad, 0);
      return s + v.total - costo - (v.impuestoMonto || 0);
    }, 0);
  const totalFiado = clientes.reduce((s, c) => s + c.saldoPendiente, 0);
  const productosStockBajo = productosFiltrados.filter(
    (p) => !p.esCompuesto && stockTotalProducto(p) <= p.stockMinimo
  ).length;

  // ===== GENERADORES =====
  const generarPDF = async (tipo: 'inventario' | 'fiados') => {
    setGenerando(tipo);
    try {
      const ctx = {
        nombre: pdvActivo?.nombre || 'Mi Negocio',
        direccion: pdvActivo?.direccion,
        telefono: pdvActivo?.telefono,
        usuarioNombre: usuarioActual.nombre,
      };

      let blob: Blob;
      let nombre: string;

      if (tipo === 'inventario') {
        blob = await reporteInventario(ctx, productosFiltrados);
        nombre = `Inventario_${new Date().toISOString().split('T')[0]}.pdf`;
      } else {
        blob = await reporteFiados(ctx, clientes);
        nombre = `Fiados_${new Date().toISOString().split('T')[0]}.pdf`;
      }

      const res = await guardarArchivo(blob, nombre, 'application/pdf');
      if (res.ok) {
        setGenerado(tipo);
        setTimeout(() => setGenerado(null), 3000);
        toast.ok('PDF generado', nombre);
      }
    } catch (e: unknown) {
      toast.error('Error al generar PDF', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGenerando(null);
    }
  };

  const generarCSV = async (tipo: 'inventario' | 'cierres' | 'clientes') => {
    setGenerando(tipo);
    try {
      let csv = '';
      let nombre = '';

      if (tipo === 'inventario') {
        csv = 'Producto,Cod.Barras,Stock,Stock Min,Precio Compra,Precio Venta,Valor Compra,Valor Venta,Ganancia Potencial\n';
        productosFiltrados.forEach(p => {
          const stock = stockTotalProducto(p);
          csv += `"${p.nombre}","${p.codigoBarras || ''}",${stock},${p.stockMinimo},${p.precioCompra},${p.precioVenta},${(stock * p.precioCompra).toFixed(2)},${(stock * p.precioVenta).toFixed(2)},${(stock * (p.precioVenta - p.precioCompra)).toFixed(2)}\n`;
        });
        nombre = `Inventario_${new Date().toISOString().split('T')[0]}.csv`;
      } else if (tipo === 'cierres') {
        const cierres = await db.cierres.toArray();
        const cierresFiltrados = (!modoTodos && pdvActivo) ? cierres.filter(c => c.puntoDeVentaId === pdvActivo.id) : cierres;
        csv = 'Fecha,Total Ventas,Cantidad,Monto Real,Diferencia,Realizado Por\n';
        cierresFiltrados.forEach(c => {
          csv += `"${new Date(c.fecha).toLocaleDateString('es-ES')}",${c.totalVentas},${c.cantidadVentas},${c.montoReal},${c.diferencia},"${c.realizadoPor}"\n`;
        });
        nombre = `Cierres_${new Date().toISOString().split('T')[0]}.csv`;
      } else {
        csv = 'Nombre,Telefono,Direccion,Saldo Pendiente,Notas\n';
        clientes.forEach(c => {
          csv += `"${c.nombre}","${c.telefono || ''}","${c.direccion || ''}",${c.saldoPendiente},"${c.notas || ''}"\n`;
        });
        nombre = `Clientes_${new Date().toISOString().split('T')[0]}.csv`;
      }

      const res = await guardarArchivo(csv, nombre, 'text/csv;charset=utf-8;');
      if (res.ok) {
        setGenerado(tipo);
        setTimeout(() => setGenerado(null), 3000);
        toast.ok('CSV generado', nombre);
      }
    } catch (e: unknown) {
      toast.error('Error al generar CSV', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGenerando(null);
    }
  };

  if (cargando) {
    return (
      <div className="app-reports animate-fade-in">
        <PageHeader title="Reportes" subtitle="Cargando…" icon={<FileBarChart className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Reportes"
        subtitle={`${pdvActivo?.nombre.replace(/^[^\s]+\s/, '') ?? 'Todos los PDV'} — Exportación de datos`}
        icon={<FileBarChart className="w-5 h-5" />}
      />

      {/* Resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        {[
          { label: 'Valor de inventario', value: formatCurrency(valorInventario), icon: Package, color: 'text-white', sub: `${productosFiltrados.length} productos` },
          { label: 'Valor de ventas', value: formatCurrency(valorVenta), icon: TrendingUp, color: 'text-emerald-400', sub: `${ventasFiltradas.filter(v => v.estado === 'completada').length} ventas` },
          { label: 'Ganancia potencial', value: formatCurrency(gananciaPotencial), icon: DollarSign, color: 'text-blue-400', sub: 'Después de costo' },
          { label: 'Total fiado', value: formatCurrency(totalFiado), icon: Users, color: 'text-amber-400', sub: `${clientes.filter(c => c.saldoPendiente > 0).length} clientes` },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                  <Icon className={cn('w-5 h-5', card.color)} />
                </div>
                <span className="text-xs text-slate-400">{card.label}</span>
              </div>
              <p className={cn('text-xl font-semibold tabular-nums tracking-tight', card.color)}>{card.value}</p>
              <p className="text-xs text-slate-500 mt-0.5">{card.sub}</p>
            </Card>
          );
        })}
      </div>

      {productosStockBajo > 0 && (
        <Card className="mt-4 border-amber-500/20">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-100">{productosStockBajo} producto{productosStockBajo !== 1 ? 's' : ''} con stock bajo</p>
            </div>
            <Badge variant="warning" dot>Atención</Badge>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* PDFs */}
        <Card>
          <div className="flex items-center gap-2 mb-4">
            <FileText className="w-5 h-5 text-red-400" />
            <h3 className="text-sm font-semibold text-white">Reportes PDF</h3>
            <Badge variant="default">Con logo y firma</Badge>
          </div>
          <div className="space-y-3">
            {[
              { id: 'inventario', title: 'Inventario completo', description: 'Listado de todos los productos con stock y precios' },
              { id: 'fiados', title: 'Cuentas por cobrar', description: 'Clientes con saldo pendiente' },
            ].map((r) => {
              const isGen = generando === r.id;
              const isDone = generado === r.id;
              return (
                <div key={r.id} className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-100">{r.title}</p>
                      <p className="text-xs text-slate-500 truncate">{r.description}</p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => generarPDF(r.id as 'inventario' | 'fiados')}
                    loading={isGen}
                    leftIcon={!isGen && !isDone ? <Download className="w-3.5 h-3.5" /> : undefined}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : isGen ? '' : 'PDF'}
                  </Button>
                </div>
              );
            })}
          </div>
        </Card>

        {/* CSVs */}
        <Card>
          <div className="flex items-center gap-2 mb-4">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Reportes CSV</h3>
            <Badge variant="default">Para Excel/Sheets</Badge>
          </div>
          <div className="space-y-3">
            {[
              { id: 'inventario', title: 'Inventario (CSV)', description: 'Exporta todos los productos para Excel' },
              { id: 'cierres', title: 'Cierres de caja (CSV)', description: 'Historial de cierres con totales' },
              { id: 'clientes', title: 'Clientes (CSV)', description: 'Listado completo con saldos' },
            ].map((r) => {
              const isGen = generando === r.id;
              const isDone = generado === r.id;
              return (
                <div key={r.id} className="flex items-center justify-between py-3 px-3 rounded-lg bg-slate-800/30 border border-white/5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-100">{r.title}</p>
                      <p className="text-xs text-slate-500 truncate">{r.description}</p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => generarCSV(r.id as 'inventario' | 'cierres' | 'clientes')}
                    loading={isGen}
                    leftIcon={!isGen && !isDone ? <Download className="w-3.5 h-3.5" /> : undefined}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : isGen ? '' : 'CSV'}
                  </Button>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Vista previa */}
      <Card className="mt-4">
        <h3 className="text-sm font-semibold text-white mb-4">Vista previa: Inventario</h3>
        <div className="mobile-card-table mobile-card-table--reports overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/10">
                <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Producto</th>
                <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">P. Compra</th>
                <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">P. Venta</th>
                <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Stock</th>
                <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {productosFiltrados.slice(0, 8).map((p) => {
                const stock = stockTotalProducto(p);
                return (
                  <tr key={p.id} className="hover:bg-white/5 transition-colors duration-100">
                    <td className="py-3 px-3 text-sm font-medium text-slate-100">{p.nombre}</td>
                    <td className="py-3 px-3 text-right text-sm text-slate-400 tabular-nums">{formatCurrency(p.precioCompra)}</td>
                    <td className="py-3 px-3 text-right text-sm text-slate-100 tabular-nums">{formatCurrency(p.precioVenta)}</td>
                    <td className="py-3 px-3 text-right text-sm tabular-nums">{stock}</td>
                    <td className="py-3 px-3 text-right text-sm font-medium text-white tabular-nums">{formatCurrency(p.precioVenta * stock)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}