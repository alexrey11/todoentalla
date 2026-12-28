import { useState, useEffect } from 'react';
import {
  UserCog,
  Plus,
  Pencil,
  Trash2,
  Check,
  Store,
  KeyRound,
  Percent,
  Shield,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Select, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db } from '@/db';
import type { Usuario, PuntoDeVenta } from '@/db';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

type Rol = 'admin' | 'jefe' | 'vendedor';

const rolConfig: Record<Rol, { label: string; variant: 'info' | 'warning' | 'default' }> = {
  admin: { label: 'Administrador', variant: 'info' },
  jefe: { label: 'Jefe', variant: 'warning' },
  vendedor: { label: 'Vendedor', variant: 'default' },
};

interface FormState {
  nombre: string;
  pin: string;
  rol: Rol;
  puntosDeVentaIds: number[];
  comisionPorcentaje: string;
}

const formInicial: FormState = {
  nombre: '',
  pin: '',
  rol: 'vendedor',
  puntosDeVentaIds: [],
  comisionPorcentaje: '0',
};

interface UsuariosProps {
  usuarioActual: Usuario;
}

export function Usuarios({ usuarioActual }: UsuariosProps) {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [puntosDeVenta, setPuntosDeVenta] = useState<PuntoDeVenta[]>([]);
  const [cargando, setCargando] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [form, setForm] = useState<FormState>(formInicial);

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const [usrs, pdvs] = await Promise.all([
        db.usuarios.toArray(),
        db.puntosDeVenta.toArray(),
      ]);
      setUsuarios(usrs.sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setPuntosDeVenta(pdvs.filter(p => p.activo));
    } catch (e) {
      console.error('[usuarios] Error:', e);
      toast.error('Error al cargar usuarios');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, []);

  // ===== ACCIONES =====
  const abrirNuevo = () => {
    setEditId(null);
    setForm(formInicial);
    setModalOpen(true);
  };

  const abrirEditar = (usuario: Usuario) => {
    setEditId(usuario.id!);
    setForm({
      nombre: usuario.nombre,
      pin: '',
      rol: usuario.rol,
      puntosDeVentaIds: [...(usuario.puntosDeVentaIds || [])],
      comisionPorcentaje: String(usuario.comisionPorcentaje || 0),
    });
    setModalOpen(true);
  };

  const togglePdv = (pdvId: number) => {
    setForm((prev) => ({
      ...prev,
      puntosDeVentaIds: prev.puntosDeVentaIds.includes(pdvId)
        ? prev.puntosDeVentaIds.filter((id) => id !== pdvId)
        : [...prev.puntosDeVentaIds, pdvId],
    }));
  };

  const guardar = async () => {
    const nombre = form.nombre.trim();
    const pin = form.pin.trim();
    const usuarioEditado = editId ? usuarios.find(u => u.id === editId) : undefined;
    const pinFinal = pin || usuarioEditado?.pin || '';

    if (!nombre) {
      toast.warn('El nombre es obligatorio');
      return;
    }
    if (!editId && !pin) {
      toast.warn('El PIN es obligatorio para crear un usuario');
      return;
    }
    if (pin && !/^\d{4,8}$/.test(pin)) {
      toast.warn('El PIN debe contener entre 4 y 8 dígitos');
      return;
    }
    if (pin && (/^(\d)\1+$/.test(pin) || /^(0123|1234|2345|3456|4567|5678|6789|9876|8765|7654|6543|5432|4321)$/.test(pin))) {
      toast.warn('Elige un PIN menos predecible');
      return;
    }
    if (!Number.isFinite(Number(form.comisionPorcentaje)) || Number(form.comisionPorcentaje) < 0 || Number(form.comisionPorcentaje) > 100) {
      toast.warn('La comisión debe estar entre 0 y 100 %');
      return;
    }
    if (usuarios.some(u => u.id !== editId && u.nombre.trim().toLocaleLowerCase() === nombre.toLocaleLowerCase())) {
      toast.warn('Ya existe un usuario con ese nombre');
      return;
    }
    if (pin && usuarios.some(u => u.id !== editId && u.pin === pinFinal)) {
      toast.warn('Ese PIN ya está asignado a otro usuario. Elige uno diferente');
      return;
    }
    if (usuarioEditado?.rol === 'admin' && editId !== usuarioActual.id) {
      toast.error('Solo puedes gestionar la cuenta de administrador desde la propia cuenta del propietario');
      return;
    }
    if (form.rol === 'admin' && editId !== usuarioActual.id) {
      toast.error('Solo el propietario puede tener el rol de administrador');
      return;
    }
    if (editId === usuarioActual.id && usuarioActual.rol === 'admin' && form.rol !== 'admin') {
      toast.error('No puedes quitarte el rol de administrador mientras estás usando esta cuenta');
      return;
    }
    if (usuarioEditado?.rol === 'admin' && form.rol !== 'admin' && usuarios.filter(u => u.rol === 'admin' && u.activo !== false).length === 1) {
      toast.error('No puedes quitar el rol al único administrador. Crea otro administrador primero');
      return;
    }

    setGuardando(true);
    try {
      const nuevoUsuario: Omit<Usuario, 'id'> = {
        nombre,
        pin: pinFinal,
        rol: form.rol,
        puntosDeVentaIds: form.puntosDeVentaIds,
        comisionPorcentaje: Number(form.comisionPorcentaje),
        creadoEn: usuarioEditado?.creadoEn ?? new Date(),
        activo: usuarioEditado?.activo ?? true,
      };

      if (editId) {
        await db.usuarios.update(editId, nuevoUsuario);
        await registrarLog('usuario_editado', `Usuario editado: ${nuevoUsuario.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
        });
        toast.ok('Usuario actualizado', nuevoUsuario.nombre);
      } else {
        await db.usuarios.add(nuevoUsuario);
        await registrarLog('usuario_creado', `Usuario creado: ${nuevoUsuario.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
        });
        toast.ok('Usuario creado', nuevoUsuario.nombre);
      }

      await recargar();
      setModalOpen(false);
    } catch (e: unknown) {
      console.error('[usuarios] Error guardando:', e);
      toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!deleteId) return;
    try {
      const usr = usuarios.find(u => u.id === deleteId);
      if (deleteId === usuarioActual.id) {
        toast.error('No puedes eliminar tu propia cuenta mientras tienes la sesión iniciada');
        setDeleteId(null);
        return;
      }
      if (usr?.rol === 'admin' && usuarioActual.rol !== 'admin') {
        toast.error('Acción denegada', 'Solo el administrador propietario puede eliminar otra cuenta administradora');
        setDeleteId(null);
        return;
      }
      if (usr?.rol === 'admin' && usuarios.filter(u => u.rol === 'admin' && u.activo !== false).length === 1) {
        toast.error('Acción denegada', 'No puedes eliminar al único administrador');
        setDeleteId(null);
        return;
      }

      await db.usuarios.delete(deleteId);
      await registrarLog('usuario_eliminado', `Usuario eliminado: ${usr?.nombre}`, {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
      });
      toast.ok('Usuario eliminado');
      await recargar();
      setDeleteId(null);
    } catch (e: unknown) {
      toast.error('Error al eliminar', (e instanceof Error ? e.message : String(e)));
    }
  };

  const getNombrePdv = (id: number) =>
    puntosDeVenta.find((p) => p.id === id)?.nombre ?? 'PDV Desconocido';

  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Usuarios" subtitle="Cargando…" icon={<UserCog className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Usuarios"
        subtitle="Gestiona los usuarios y sus permisos"
        icon={<UserCog className="w-5 h-5" />}
        actions={
          <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
            Nuevo usuario
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
        {usuarios.map((usuario) => {
          const rolCfg = rolConfig[usuario.rol];
          return (
            <Card key={usuario.id} className="flex flex-col">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center text-base font-semibold text-slate-300">
                    {usuario.nombre.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-white">{usuario.nombre}</h3>
                    <Badge variant={rolCfg.variant} className="mt-1">
                      <Shield className="w-3 h-3" />
                      {rolCfg.label}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-sm text-slate-400 flex-1">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>
                    {usuario.puntosDeVentaIds?.length || 0} PDV
                    {(usuario.puntosDeVentaIds?.length || 0) !== 1 ? 's' : ''} asignado
                    {(usuario.puntosDeVentaIds?.length || 0) !== 1 ? 's' : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Percent className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Comisión: {usuario.comisionPorcentaje || 0}%</span>
                </div>
                {usuario.puntosDeVentaIds && usuario.puntosDeVentaIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {usuario.puntosDeVentaIds.map((pdvId) => (
                      <Badge key={pdvId} variant="default">
                        {getNombrePdv(pdvId)}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 mt-4 pt-4 border-t border-white/10">
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  leftIcon={<Pencil className="w-3.5 h-3.5" />}
                  onClick={() => abrirEditar(usuario)}
                >
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteId(usuario.id!)}
                  className="text-slate-500 hover:text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {usuarios.length === 0 && (
        <Card className="mt-4">
          <EmptyState
            icon={<UserCog className="w-6 h-6" />}
            title="No hay usuarios"
            description="Crea tu primer usuario para empezar a gestionar el sistema"
            action={
              <Button leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNuevo}>
                Nuevo usuario
              </Button>
            }
          />
        </Card>
      )}

      {/* Modal crear/editar */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title={editId ? 'Editar usuario' : 'Nuevo usuario'}
        description="Configura los datos y permisos del usuario"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button
              onClick={guardar}
              disabled={!form.nombre.trim() || (!editId && !form.pin.trim()) || guardando}
              loading={guardando}
              leftIcon={!guardando && <Check className="w-4 h-4" />}
            >
              {editId ? 'Guardar cambios' : 'Crear usuario'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Nombre</label>
              <Input
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                placeholder="Nombre completo"
                leftIcon={<UserCog className="w-4 h-4" />}
                autoFocus
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">PIN</label>
              <Input
                value={form.pin}
                onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                placeholder={editId ? 'Dejar vacío para conservar el PIN' : 'PIN de acceso (4-8 dígitos)'}
                leftIcon={<KeyRound className="w-4 h-4" />}
                maxLength={8}
                type="password"
                autoComplete="new-password"
                inputMode="numeric"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">Rol</label>
              {usuarios.find(u => u.id === editId)?.rol === 'admin' ? (
                <div className="flex h-11 items-center gap-2 rounded-xl border border-fuchsia-400/20 bg-fuchsia-500/10 px-3 text-sm font-semibold text-fuchsia-200">
                  <Shield className="h-4 w-4" /> Administrador · Propietario
                </div>
              ) : (
                <Select
                  value={form.rol === 'admin' ? 'jefe' : form.rol}
                  onChange={(e) => setForm({ ...form, rol: e.target.value as Rol })}
                >
                  <option value="jefe">Jefe</option>
                  <option value="vendedor">Vendedor</option>
                </Select>
              )}
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">
                Comisión (%)
              </label>
              <Input
                type="number"
                value={form.comisionPorcentaje}
                onChange={(e) => setForm({ ...form, comisionPorcentaje: e.target.value })}
                placeholder="0"
                leftIcon={<Percent className="w-4 h-4" />}
              />
            </div>
          </div>

          {/* Asignación de PDVs */}
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              Puntos de venta asignados
            </label>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {puntosDeVenta.map((pdv) => {
                const checked = form.puntosDeVentaIds.includes(pdv.id!);
                return (
                  <button
                    key={pdv.id}
                    type="button"
                    onClick={() => togglePdv(pdv.id!)}
                    className={cn(
                      'w-full flex items-center gap-3 py-2.5 px-3 rounded-lg border transition-colors duration-150 text-left',
                      checked
                        ? 'bg-blue-600/10 border-blue-500/30'
                        : 'bg-slate-800/30 border-white/5 hover:border-white/10'
                    )}
                  >
                    <div
                      className={cn(
                        'w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors duration-150',
                        checked ? 'bg-blue-600 border-blue-600' : 'border-white/20'
                      )}
                    >
                      {checked && <Check className="w-3.5 h-3.5 text-white" />}
                    </div>
                    <Store className="w-4 h-4 text-slate-500 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-100 truncate">{pdv.nombre}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal eliminar */}
      <Modal
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        title="Eliminar usuario"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteId(null)}>Cancelar</Button>
            <Button variant="danger" onClick={eliminar} leftIcon={<Trash2 className="w-4 h-4" />}>Eliminar</Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
          <p className="text-sm text-slate-400">
            ¿Seguro que deseas eliminar este usuario? El usuario perderá acceso al sistema inmediatamente. Esta acción no se puede deshacer.
          </p>
        </div>
      </Modal>
    </div>
  );
}