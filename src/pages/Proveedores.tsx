import { useState, useEffect, useMemo } from 'react';
import {
  Truck,
  Search,
  Plus,
  Pencil,
  Trash2,
  Phone,
  MapPin,
  Mail,
  User,
} from 'lucide-react';
import { PageHeader } from '@/layout/PageHeader';
import { Card, Button, Input, Modal, EmptyState } from '@/components/ui';

import { db } from '@/db';
import type { Proveedor, Usuario } from '@/db';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';

interface ProveedoresProps {
  usuarioActual: Usuario;
}

export function Proveedores({ usuarioActual }: ProveedoresProps) {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [cargando, setCargando] = useState(true);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    nombre: '',
    telefono: '',
    email: '',
    direccion: '',
    notas: '',
  });
  const [formError, setFormError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const [deleteProveedor, setDeleteProveedor] = useState<Proveedor | null>(null);

  // ===== CARGA =====
  const recargar = async () => {
    try {
      const todos = await db.proveedores.toArray();
      setProveedores(todos.sort((a, b) => a.nombre.localeCompare(b.nombre)));
    } catch (e: unknown) {
      console.error('[proveedores] Error:', e);
      toast.error('Error al cargar proveedores');
    }
  };

  useEffect(() => {
    setCargando(true);
    recargar().finally(() => setCargando(false));
  }, []);

  // ===== FILTRO =====
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return proveedores;
    return proveedores.filter(
      (p) =>
        p.nombre.toLowerCase().includes(q) ||
        (p.notas && p.notas.toLowerCase().includes(q)) ||
        (p.telefono && p.telefono.includes(q))
    );
  }, [proveedores, search]);

  // ===== HANDLERS =====
  function openAdd() {
    setEditingId(null);
    setForm({ nombre: '', telefono: '', email: '', direccion: '', notas: '' });
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(prov: Proveedor) {
    setEditingId(prov.id!);
    setForm({
      nombre: prov.nombre,
      telefono: prov.telefono ?? '',
      email: prov.email ?? '',
      direccion: prov.direccion ?? '',
      notas: prov.notas ?? '',
    });
    setFormError('');
    setModalOpen(true);
  }

  async function saveProveedor() {
    if (!form.nombre.trim()) {
      setFormError('El nombre es obligatorio');
      return;
    }
    setGuardando(true);

    try {
      if (editingId) {
        await db.proveedores.update(editingId, {
          nombre: form.nombre.trim(),
          telefono: form.telefono.trim(),
          email: form.email.trim(),
          direccion: form.direccion.trim(),
          notas: form.notas.trim(),
        });
        await registrarLog('proveedor_editado', `Proveedor editado: ${form.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
        });
        toast.ok('Proveedor actualizado', form.nombre);
      } else {
        await db.proveedores.add({
          nombre: form.nombre.trim(),
          telefono: form.telefono.trim() || undefined,
          email: form.email.trim() || undefined,
          direccion: form.direccion.trim() || undefined,
          notas: form.notas.trim() || undefined,
          creadoEn: new Date(),
        });
        await registrarLog('proveedor_creado', `Proveedor creado: ${form.nombre}`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
        });
        toast.ok('Proveedor creado', form.nombre);
      }

      await recargar();
      setModalOpen(false);
    } catch (e: unknown) {
      console.error('[proveedores] Error guardando:', e);
      toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
    } finally {
      setGuardando(false);
    }
  }

  async function confirmDelete() {
    if (!deleteProveedor) return;
    try {
      // Opcional: verificar si el proveedor tiene compras asociadas
      const compras = await db.compras.where('proveedorId').equals(deleteProveedor.id!).count();
      if (compras > 0) {
        toast.error('Proveedor con compras', `Tiene ${compras} compras registradas. No se puede eliminar.`);
        setDeleteProveedor(null);
        return;
      }

      await db.proveedores.delete(deleteProveedor.id!);
      await registrarLog('proveedor_eliminado', `Proveedor eliminado: ${deleteProveedor.nombre}`, {
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
      });
      toast.ok('Proveedor eliminado');
      await recargar();
      setDeleteProveedor(null);
    } catch (e: unknown) {
      console.error('[proveedores] Error eliminando:', e);
      toast.error('Error al eliminar', (e instanceof Error ? e.message : String(e)));
    }
  }

  if (cargando) {
    return (
      <div className="app-business-page animate-fade-in">
        <PageHeader title="Proveedores" subtitle="Cargando…" icon={<Truck className="w-5 h-5" />} />
        <Card className="mt-4 flex items-center justify-center py-12">
          <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
        </Card>
      </div>
    );
  }

  return (
    <div className="app-business-page animate-fade-in">
      <PageHeader
        title="Proveedores"
        subtitle="Gestiona los proveedores de tu negocio"
        icon={<Truck className="w-5 h-5" />}
        actions={
          <Button leftIcon={<Plus className="w-4 h-4" />} onClick={openAdd}>
            Nuevo proveedor
          </Button>
        }
      />

      {/* KPI */}
      <div className="mobile-kpi-grid proveedores-kpis grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Total proveedores</p>
              <p className="text-xl font-semibold text-white mt-0.5">{proveedores.length}</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300">
              <User className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Resultados mostrados</p>
              <p className="text-xl font-semibold text-white mt-0.5">{filtered.length}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Search */}
      <div className="mt-6 max-w-md">
        <Input
          placeholder="Buscar por nombre, contacto o teléfono..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <Card padding="md" className="mt-4">
          <EmptyState
            icon={<Truck className="w-6 h-6" />}
            title="Sin proveedores"
            description="No se encontraron proveedores con los criterios de búsqueda."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
          {filtered.map((prov) => (
            <Card key={prov.id} padding="md" className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300 shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{prov.nombre}</p>
                    {prov.notas && (
                      <p className="text-xs text-slate-400 mt-0.5 truncate">{prov.notas}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(prov)} aria-label="Editar">
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteProveedor(prov)}
                    aria-label="Eliminar"
                    className="hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>{prov.telefono || 'Sin teléfono'}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  <span className="truncate">{prov.direccion || 'Sin dirección'}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Mail className="w-3.5 h-3.5 text-slate-500" />
                  <span className="truncate">{prov.email || 'Sin email'}</span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => !guardando && setModalOpen(false)}
        title={editingId ? 'Editar proveedor' : 'Nuevo proveedor'}
        description="Información de contacto del proveedor."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button onClick={saveProveedor} loading={guardando}>
              {editingId ? 'Guardar cambios' : 'Crear proveedor'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Nombre</label>
            <Input
              value={form.nombre}
              onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
              placeholder="Nombre del proveedor"
              error={!!formError}
              autoFocus
            />
            {formError && <p className="text-xs text-red-400 mt-1.5">{formError}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Teléfono</label>
            <Input
              value={form.telefono}
              onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))}
              placeholder="+53 5555-0000"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Persona de contacto</label>
            <Input
              value={form.notas}
              onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))}
              placeholder="Nombre del contacto"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Dirección</label>
            <Input
              value={form.direccion}
              onChange={(e) => setForm((f) => ({ ...f, direccion: e.target.value }))}
              placeholder="Dirección del proveedor"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Email</label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="proveedor@ejemplo.com"
            />
          </div>
        </div>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!deleteProveedor}
        onClose={() => setDeleteProveedor(null)}
        title="Eliminar proveedor"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteProveedor(null)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={confirmDelete}>
              Eliminar
            </Button>
          </>
        }
      >
        {deleteProveedor && (
          <p className="text-sm text-slate-300">
            ¿Seguro que deseas eliminar a <span className="font-semibold text-white">{deleteProveedor.nombre}</span>?
            Esta acción no se puede deshacer.
          </p>
        )}
      </Modal>
    </div>
  );
}