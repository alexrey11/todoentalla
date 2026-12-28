import { useState, useEffect, useMemo } from 'react';
import {
  DollarSign,
  Plus,
  Pencil,
  Trash2,
  Check,
  TrendingUp,
  Calendar,
  ArrowRight,
  RefreshCw,
  User,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { formatCurrency } from '@/utils/format';
import { db } from '@/db';
import type { TasaCambio, Usuario } from '@/db';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

const monedaInfo: Record<
  TasaCambio['moneda'],
  { label: string; color: string }
> = {
  USD: { label: 'Dólar EE.UU.', color: 'text-emerald-400' },
  EUR: { label: 'Euro', color: 'text-blue-400' },
  MLC: { label: 'Moneda Libremente Convertible', color: 'text-amber-400' },
};

const MONEDAS_DISPONIBLES: TasaCambio['moneda'][] = ['USD', 'EUR', 'MLC'];

interface TasasCambioProps {
  usuarioActual: Usuario;
}

export function TasasCambio({ usuarioActual }: TasasCambioProps) {
  const [tasas, setTasas] = useState<TasaCambio[]>([]);
  const [cargando, setCargando] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [form, setForm] = useState({
    moneda: 'USD' as TasaCambio['moneda'],
    valorCUP: '',
  });

  // Conversor
  const [convertirDe, setConvertirDe] = useState<TasaCambio['moneda']>('USD');
  const [convertirCant, setConvertirCant] = useState('1');

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const todas = await db.tasasCambio.toArray();
      setTasas(todas);
    } catch (e: unknown) {
      console.error('[tasas] Error:', e);
      toast.error('Error al cargar tasas');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, []);

  // ===== HANDLERS =====
  const abrirNuevo = () => {
    setEditId(null);
    setForm({ moneda: 'USD', valorCUP: '' });
    setModalOpen(true);
  };

  const abrirEditar = (t: TasaCambio) => {
    setEditId(t.id!);
    setForm({ moneda: t.moneda, valorCUP: String(t.tasa) });
    setModalOpen(true);
  };

  const guardar = async () => {
    if (!form.valorCUP || parseFloat(form.valorCUP) <= 0) {
      toast.warn('Valor inválido', 'Debe ser mayor que 0');
      return;
    }
    setGuardando(true);
    try {
      const valor = parseFloat(form.valorCUP);
      const ahora = new Date();

      if (editId) {
        // Editar existente
        await db.tasasCambio.update(editId, {
          moneda: form.moneda,
          tasa: valor,
          fechaActualizacion: ahora,
          actualizadoPor: usuarioActual.nombre,
        });
        await registrarLog('tasa_editada', `Tasa ${form.moneda} actualizada`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
          detalles: `1 ${form.moneda} = ${valor} CUP`,
        });
        toast.ok('Tasa actualizada', `1 ${form.moneda} = ${formatCurrency(valor)} CUP`);
      } else {
        // Upsert por moneda
        const existente = tasas.find((t) => t.moneda === form.moneda);
        if (existente) {
          await db.tasasCambio.update(existente.id!, {
            tasa: valor,
            fechaActualizacion: ahora,
            actualizadoPor: usuarioActual.nombre,
          });
          await registrarLog('tasa_editada', `Tasa ${form.moneda} actualizada`, {
            usuarioId: usuarioActual.id,
            usuarioNombre: usuarioActual.nombre,
            detalles: `1 ${form.moneda} = ${valor} CUP (upsert)`,
          });
          toast.ok('Tasa actualizada', `1 ${form.moneda} = ${formatCurrency(valor)} CUP`);
        } else {
          await db.tasasCambio.add({
            moneda: form.moneda,
            tasa: valor,
            fechaActualizacion: ahora,
            actualizadoPor: usuarioActual.nombre,
          });
          await registrarLog('tasa_editada', `Tasa ${form.moneda} creada`, {
            usuarioId: usuarioActual.id,
            usuarioNombre: usuarioActual.nombre,
            detalles: `1 ${form.moneda} = ${valor} CUP`,
          });
          toast.ok('Tasa creada', `1 ${form.moneda} = ${formatCurrency(valor)} CUP`);
        }
      }

      await recargar();
      setModalOpen(false);
    } catch (e: unknown) {
      console.error('[tasas] Error guardando:', e);
      toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!deleteId) return;
    try {
      const t = tasas.find((x) => x.id === deleteId);
      await db.tasasCambio.delete(deleteId);
      await registrarLog('tasa_editada', `Tasa ${t?.moneda ?? ''} eliminada`, {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
      });
      toast.ok('Tasa eliminada');
      await recargar();
      setDeleteId(null);
    } catch (e: unknown) {
      console.error('[tasas] Error eliminando:', e);
      toast.error('Error al eliminar', (e instanceof Error ? e.message : String(e)));
    }
  };

  // ===== CÁLCULOS =====
  const ordenadas = useMemo(
    () => [...tasas].sort((a, b) => a.moneda.localeCompare(b.moneda)),
    [tasas]
  );

  const cant = parseFloat(convertirCant) || 0;
  const tasaDe = tasas.find((t) => t.moneda === convertirDe);
  const resultadoCUP = tasaDe ? cant * tasaDe.tasa : 0;

  // Monedas que aún no tienen tasa (para el modal)
  const monedasDisponiblesParaNueva = MONEDAS_DISPONIBLES.filter(
    (m) => !tasas.some((t) => t.moneda === m)
  );

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader
          title="Tasas de Cambio"
          subtitle="Cargando…"
          icon={<DollarSign className="w-5 h-5" />}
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
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Tasas de Cambio"
        subtitle="Actualiza los valores de conversión a CUP"
        icon={<DollarSign className="w-5 h-5" />}
        actions={
          <Button
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={abrirNuevo}
            disabled={monedasDisponiblesParaNueva.length === 0 && tasas.length > 0}
          >
            Actualizar tasa
          </Button>
        }
      />

      {/* Cards de tasas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
        {ordenadas.map((tasa) => {
          const info = monedaInfo[tasa.moneda];
          return (
            <Card key={tasa.id}>
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center">
                    <DollarSign className={cn('w-6 h-6', info.color)} />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-white">{tasa.moneda}</p>
                    <p className="text-xs text-slate-500">{info.label}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => abrirEditar(tasa)}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-100 hover:bg-white/5 transition-colors duration-150"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteId(tasa.id!)}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-red-400 hover:bg-white/5 transition-colors duration-150"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="bg-slate-800/50 rounded-lg p-4 text-center">
                <p className="text-xs text-slate-500 mb-1">1 {tasa.moneda} equivale a</p>
                <p className="text-2xl font-semibold text-white tabular-nums tracking-tight">
                  {formatCurrency(tasa.tasa)}
                </p>
                <p className="text-xs text-slate-500 mt-1">CUP</p>
              </div>

              <div className="flex items-center justify-between mt-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>
                    {new Date(tasa.fechaActualizacion).toLocaleDateString('es', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                </div>
                <Badge variant="success" dot>
                  Activa
                </Badge>
              </div>

              {tasa.actualizadoPor && (
                <div className="mt-2 flex items-center gap-1 text-xs text-slate-600">
                  <User className="w-3 h-3" />
                  <span className="truncate">Por {tasa.actualizadoPor}</span>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {ordenadas.length === 0 && (
        <Card className="mt-4">
          <EmptyState
            icon={<DollarSign className="w-6 h-6" />}
            title="No hay tasas configuradas"
            description="Agrega la primera tasa de cambio para usar el conversor"
            action={
              <Button leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
                Actualizar tasa
              </Button>
            }
          />
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {/* Conversor */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-slate-400" />
            Conversor rápido
          </h3>
          {tasas.length > 0 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 mb-1.5 block">
                    Cantidad
                  </label>
                  <Input
                    type="number"
                    value={convertirCant}
                    onChange={(e) => setConvertirCant(e.target.value)}
                    className="tabular-nums text-lg"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1.5 block">Moneda</label>
                  <div className="flex items-center gap-1 bg-slate-900 border border-white/10 rounded-lg h-10 px-2">
                    {tasas.map((t) => (
                      <button
                        key={t.moneda}
                        onClick={() => setConvertirDe(t.moneda)}
                        className={cn(
                          'flex-1 h-7 rounded-md text-xs font-medium transition-colors duration-150',
                          convertirDe === t.moneda
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        )}
                      >
                        {t.moneda}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center">
                <ArrowRight className="w-5 h-5 text-slate-600 rotate-90" />
              </div>

              <div className="bg-slate-800/50 rounded-lg p-4 text-center">
                <p className="text-xs text-slate-500 mb-1">
                  {cant} {convertirDe} equivale a
                </p>
                <p className="text-3xl font-semibold text-white tabular-nums tracking-tight">
                  {formatCurrency(resultadoCUP)}
                </p>
                <p className="text-xs text-slate-500 mt-1">CUP</p>
              </div>

              {tasaDe && (
                <p className="text-xs text-slate-500 text-center">
                  Tasa aplicada: 1 {convertirDe} = {formatCurrency(tasaDe.tasa)} CUP
                </p>
              )}
            </div>
          ) : (
            <EmptyState
              icon={<RefreshCw className="w-6 h-6" />}
              title="Sin tasas"
              description="Configura al menos una tasa para usar el conversor"
            />
          )}
        </Card>

        {/* Historial */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-slate-400" />
            Historial de actualizaciones
          </h3>
          {ordenadas.length > 0 ? (
            <div className="space-y-2">
              {ordenadas.map((tasa) => {
                const info = monedaInfo[tasa.moneda];
                return (
                  <div
                    key={tasa.id}
                    className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-slate-800/30 border border-white/5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                        <DollarSign className={cn('w-4 h-4', info.color)} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100">{tasa.moneda}</p>
                        <p className="text-xs text-slate-500">
                          {new Date(tasa.fechaActualizacion).toLocaleDateString('es', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <p className="text-sm font-semibold text-white tabular-nums">
                        {formatCurrency(tasa.tasa)}
                      </p>
                      <p className="text-xs text-slate-500">CUP</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-500 text-center py-4">Sin tasas configuradas</p>
          )}
        </Card>
      </div>

      {/* Modal crear/editar */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title={editId ? 'Editar tasa' : 'Actualizar tasa de cambio'}
        description="Define cuántos CUP equivale una unidad de esta moneda"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalOpen(false)}
              disabled={guardando}
            >
              Cancelar
            </Button>
            <Button
              onClick={guardar}
              disabled={!form.valorCUP || parseFloat(form.valorCUP) <= 0 || guardando}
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
            <label className="text-xs text-slate-400 mb-1.5 block">Moneda</label>
            <div className="flex items-center gap-1 bg-slate-900 border border-white/10 rounded-lg h-10 px-2">
              {MONEDAS_DISPONIBLES.map((m) => {
                const yaExiste = tasas.some(
                  (t) => t.moneda === m && t.id !== editId
                );
                return (
                  <button
                    key={m}
                    onClick={() => setForm({ ...form, moneda: m })}
                    disabled={yaExiste}
                    className={cn(
                      'flex-1 h-7 rounded-md text-xs font-medium transition-colors duration-150',
                      form.moneda === m
                        ? 'bg-blue-600 text-white'
                        : yaExiste
                          ? 'text-slate-600 cursor-not-allowed'
                          : 'text-slate-400 hover:text-slate-100'
                    )}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
            {tasas.some((t) => t.moneda === form.moneda && t.id !== editId) && (
              <p className="text-xs text-amber-400 mt-1">
                Ya existe una tasa para {form.moneda}. Se actualizará.
              </p>
            )}
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              Valor en CUP (1 {form.moneda} = ? CUP)
            </label>
            <Input
              type="number"
              value={form.valorCUP}
              onChange={(e) => setForm({ ...form, valorCUP: e.target.value })}
              placeholder="320"
              className="tabular-nums text-lg"
              leftIcon={<DollarSign className="w-4 h-4" />}
              autoFocus
            />
          </div>
        </div>
      </Modal>

      {/* Modal eliminar */}
      <Modal
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        title="Eliminar tasa"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={eliminar}
              leftIcon={<Trash2 className="w-4 h-4" />}
            >
              Eliminar
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-400">
          ¿Seguro que deseas eliminar esta tasa de cambio? Las ventas existentes no se verán
          afectadas, pero no podrás convertir en esta moneda hasta que crees otra.
        </p>
      </Modal>
    </div>
  );
}