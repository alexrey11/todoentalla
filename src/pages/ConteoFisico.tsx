import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ClipboardCheck,
  Save,
  Search,
  Package,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Input, Select, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, permiteFracciones } from '@/db';
import type { Producto, Categoria, Usuario } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

interface ConteoFisicoProps {
  usuarioActual: Usuario;
}

interface FilaConteo {
  key: string;
  producto: Producto;
  varianteId?: string;
  varianteNombre?: string;
  codigoBarras?: string;
  stockActual: number;
}

export function ConteoFisico({ usuarioActual }: ConteoFisicoProps) {
  const { pdvActivo } = usePDV();

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cargando, setCargando] = useState(true);

  const [search, setSearch] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('todas');
  const [filtroDiferencia, setFiltroDiferencia] = useState<string>('todas');
  const [filas, setFilas] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const [guardado, setGuardado] = useState(false);

  // ===== CARGA =====
  useEffect(() => {
    setFilas({});
    setGuardado(false);
    if (!pdvActivo?.id) {
      setProductos([]);
      setCategorias([]);
      setCargando(false);
      return;
    }
    setCargando(true);
    (async () => {
      try {
        const [prods, cats] = await Promise.all([
          db.productos.where('puntoDeVentaId').equals(pdvActivo.id!).toArray(),
          db.categorias.where('puntoDeVentaId').equals(pdvActivo.id!).toArray(),
        ]);
        setProductos(prods);
        setCategorias(cats);
      } catch (e) {
        console.error('[conteo] Error:', e);
        toast.error('No se pudo cargar el inventario para el conteo');
      } finally {
        setCargando(false);
      }
    })();
  }, [pdvActivo?.id]);

  const filasConteo = useMemo<FilaConteo[]>(() => productos.flatMap((producto) => {
    if (producto.esCompuesto) return [];
    if (producto.tieneVariantes) {
      return (producto.variantes ?? []).map((variante) => ({
        key: `${producto.id}: ${variante.id}`,
        producto,
        varianteId: variante.id,
        varianteNombre: variante.nombre,
        codigoBarras: variante.codigoBarras || producto.codigoBarras,
        stockActual: variante.stockActual,
      }));
    }
    return [{
      key: String(producto.id),
      producto,
      codigoBarras: producto.codigoBarras,
      stockActual: producto.stockActual,
    }];
  }), [productos]);

  const getDiferencia = useCallback((fila: FilaConteo): number | null => {
    const valor = filas[fila.key];
    if (valor === undefined || valor.trim() === '') return null;
    const fisico = Number(valor);
    if (!Number.isFinite(fisico) || fisico < 0) return null;
    return fisico - fila.stockActual;
  }, [filas]);

  const filasFiltradas = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return filasConteo.filter((fila) => {
      const producto = fila.producto;
      if (filtroCategoria !== 'todas' && producto.categoriaId !== Number(filtroCategoria)) return false;
      if (q && !producto.nombre.toLocaleLowerCase().includes(q) &&
          !(fila.varianteNombre ?? '').toLocaleLowerCase().includes(q) &&
          !(fila.codigoBarras ?? '').toLocaleLowerCase().includes(q)) return false;
      const diff = getDiferencia(fila);
      if (filtroDiferencia === 'con_diferencia') return diff !== null && diff !== 0;
      if (filtroDiferencia === 'sin_diferencia') return diff === 0;
      if (filtroDiferencia === 'faltante') return diff !== null && diff < 0;
      if (filtroDiferencia === 'sobrante') return diff !== null && diff > 0;
      return true;
    });
  }, [filasConteo, search, filtroCategoria, filtroDiferencia, getDiferencia]);

  const resumen = useMemo(() => {
    let conDiferencia = 0;
    let totalAjustes = 0;
    let contados = 0;
    filasConteo.forEach((fila) => {
      const diff = getDiferencia(fila);
      if (diff !== null) {
        contados++;
        if (diff !== 0) {
          conDiferencia++;
          totalAjustes += Math.abs(diff);
        }
      }
    });
    return { total: filasConteo.length, contados, conDiferencia, totalAjustes };
  }, [filasConteo, getDiferencia]);

  const actualizarConteo = (key: string, valor: string) => {
    setFilas((prev) => ({ ...prev, [key]: valor }));
    setGuardado(false);
  };

  // ===== GUARDAR CONTEO =====
  const guardarConteo = async () => {
    if (resumen.contados === 0 || !pdvActivo?.id || guardandoRef.current) return;

    guardandoRef.current = true;
    setGuardando(true);
    try {
      await db.transaction('rw', db.productos, db.movimientosInventario, async () => {
        for (const fila of filasConteo) {
          const valor = filas[fila.key];
          if (valor === undefined || valor.trim() === '') continue;
          const nuevoStock = Number(valor);
          if (!Number.isFinite(nuevoStock) || nuevoStock < 0 ||
              (!permiteFracciones(fila.producto.unidadMedida) && !Number.isInteger(nuevoStock))) {
            throw new Error(`El conteo de ${fila.producto.nombre} debe ser un número válido y no negativo`);
          }

          const productoActual = await db.productos.get(fila.producto.id!);
          if (!productoActual || productoActual.puntoDeVentaId !== pdvActivo.id || productoActual.esCompuesto) {
            throw new Error(`El producto ${fila.producto.nombre} ya no está disponible en este punto de venta`);
          }

          if (fila.varianteId) {
            if (!productoActual.tieneVariantes) throw new Error(`Las variantes de ${productoActual.nombre} han cambiado`);
            const varianteActual = productoActual.variantes?.find((v) => v.id === fila.varianteId);
            if (!varianteActual) throw new Error(`No se encuentra la variante ${fila.varianteNombre ?? ''}`);
            const diferencia = nuevoStock - varianteActual.stockActual;
            if (diferencia === 0) continue;
            const variantesActualizadas = (productoActual.variantes ?? []).map((v) =>
              v.id === varianteActual.id ? { ...v, stockActual: nuevoStock } : v
            );
            await db.productos.update(productoActual.id!, {
              variantes: variantesActualizadas,
              stockActual: variantesActualizadas.reduce((suma, v) => suma + v.stockActual, 0),
            });
            await db.movimientosInventario.add({
              productoId: productoActual.id!,
              productoNombre: productoActual.nombre,
              tipo: 'conteo',
              cantidad: diferencia,
              motivo: 'Ajuste por Conteo Físico',
              fecha: new Date(),
              realizadoPor: usuarioActual.nombre,
              stockAnterior: varianteActual.stockActual,
              stockNuevo: nuevoStock,
              puntoDeVentaId: pdvActivo.id,
              varianteId: varianteActual.id,
              varianteNombre: varianteActual.nombre,
            });
          } else {
            if (productoActual.tieneVariantes) throw new Error(`Falta contar las variantes de ${productoActual.nombre}`);
            const diferencia = nuevoStock - productoActual.stockActual;
            if (diferencia === 0) continue;
            await db.productos.update(productoActual.id!, { stockActual: nuevoStock });
            await db.movimientosInventario.add({
              productoId: productoActual.id!,
              productoNombre: productoActual.nombre,
              tipo: 'conteo',
              cantidad: diferencia,
              motivo: 'Ajuste por Conteo Físico',
              fecha: new Date(),
              realizadoPor: usuarioActual.nombre,
              stockAnterior: productoActual.stockActual,
              stockNuevo: nuevoStock,
              puntoDeVentaId: pdvActivo.id,
            });
          }
        }
      });

      await registrarLog('conteo_inventario', 'Conteo físico guardado', {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
        puntoDeVentaId: pdvActivo.id,
        detalles: `${resumen.conDiferencia} ajustes, ${resumen.totalAjustes} unidades`,
      });

      toast.ok('Conteo guardado', 'Stock ajustado correctamente');
      setGuardado(true);
      const prods = await db.productos.where('puntoDeVentaId').equals(pdvActivo.id).toArray();
      setProductos(prods);
      setFilas({});
    } catch (e: unknown) {
      console.error('[conteo] Error guardando:', e);
      toast.error('Error al guardar', e instanceof Error ? e.message : undefined);
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  const getNombreCategoria = (categoriaId: number) => {
    return categorias.find((c) => c.id === categoriaId)?.nombre ?? 'Sin categoría';
  };

  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Conteo Físico" subtitle="Cargando…" icon={<ClipboardCheck className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Conteo Físico"
        subtitle={`${pdvActivo?.nombre.replace(/^[^\s]+\s/, '') ?? 'Sin PDV'} — Ajuste de inventario`}
        icon={<ClipboardCheck className="w-5 h-5" />}
        actions={
          <Button
            size="sm"
            leftIcon={<Save className="w-4 h-4" />}
            onClick={guardarConteo}
            disabled={resumen.contados === 0 || guardando}
            loading={guardando}
          >
            Guardar conteo
          </Button>
        }
      />

      {/* Resumen */}
      <div className="mobile-kpi-grid conteo-kpis grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <Package className="w-5 h-5 text-slate-400" />
            </div>
            <span className="text-xs text-slate-400">Artículos y variantes</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{resumen.total}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-blue-400" />
            </div>
            <span className="text-xs text-slate-400">Contados</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{resumen.contados}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <span className="text-xs text-slate-400">Con diferencias</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{resumen.conDiferencia}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
            </div>
            <span className="text-xs text-slate-400">Total ajustes</span>
          </div>
          <p className="text-xl font-semibold text-white tabular-nums">{resumen.totalAjustes} u</p>
        </Card>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-4">
        <Input
          type="text"
          placeholder="Buscar producto o código de barras..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
        <Select value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)}>
          <option value="todas">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>{c.nombre}</option>
          ))}
        </Select>
        <Select value={filtroDiferencia} onChange={(e) => setFiltroDiferencia(e.target.value)}>
          <option value="todas">Todas las diferencias</option>
          <option value="con_diferencia">Con diferencia</option>
          <option value="sin_diferencia">Sin diferencia</option>
          <option value="faltante">Faltantes</option>
          <option value="sobrante">Sobrantes</option>
        </Select>
      </div>

      {/* Tabla de conteo */}
      <Card padding="sm" className="mt-4">
        {filasFiltradas.length > 0 ? (
          <div className="mobile-card-table mobile-card-table--count overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Producto</th>
                  <th className="text-left text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3 hidden md:table-cell">Categoría</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Stock teórico</th>
                  <th className="text-center text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Conteo físico</th>
                  <th className="text-right text-xs font-medium text-slate-500 uppercase tracking-wider py-3 px-3">Diferencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filasFiltradas.map((fila) => {
                  const p = fila.producto;
                  const diff = getDiferencia(fila);
                  const valorFila = filas[fila.key] ?? '';
                  return (
                    <tr key={fila.key} className="hover:bg-white/5 transition-colors duration-100">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                            <Package className="w-4 h-4 text-slate-500" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-100 truncate">
                              {p.nombre}{fila.varianteNombre ? ` · ${fila.varianteNombre}` : ''}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">{fila.codigoBarras}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 hidden md:table-cell">
                        <span className="text-xs text-slate-400">{getNombreCategoria(p.categoriaId)}</span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className="text-sm font-medium text-slate-200 tabular-nums">{fila.stockActual}</span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex justify-center">
                          <Input
                            type="number"
                            value={valorFila}
                            onChange={(e) => actualizarConteo(fila.key, e.target.value)}
                            placeholder="—"
                            className="w-20 text-center tabular-nums"
                            min="0"
                            step={permiteFracciones(p.unidadMedida) ? 'any' : 1}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {diff === null ? (
                          <span className="text-sm text-slate-600">—</span>
                        ) : diff === 0 ? (
                          <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-400 tabular-nums">
                            <CheckCircle2 className="w-4 h-4" /> 0
                          </span>
                        ) : (
                          <span className={cn('inline-flex items-center gap-1 text-sm font-semibold tabular-nums', diff < 0 ? 'text-red-400' : 'text-emerald-400')}>
                            {diff < 0 ? <TrendingDown className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
                            {diff > 0 ? '+' : ''}{diff}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<ClipboardCheck className="w-6 h-6" />}
            title="No hay productos"
            description="No se encontraron productos con los filtros aplicados"
          />
        )}
      </Card>

      {guardado && (
        <div className="mt-4 flex items-center gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-4 animate-fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-emerald-400">Conteo guardado correctamente</p>
            <p className="text-xs text-slate-400 mt-0.5">Se generaron los movimientos de ajuste en el inventario.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setGuardado(false)} rightIcon={<ArrowRight className="w-4 h-4" />}>
            Cerrar
          </Button>
        </div>
      )}
    </div>
  );
}