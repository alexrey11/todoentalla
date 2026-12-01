import { useState, useEffect } from 'react';
import { UtensilsCrossed, Plus, Trash2, Check, MapPin } from 'lucide-react';
import { Card, Button, Input, Modal, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, type Mesa, type Zona } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { crearMesa, crearZona } from '@/utils/restaurante';

export function GestionMesas() {
    const { pdvActivo } = usePDV();
    const [mesas, setMesas] = useState<Mesa[]>([]);
    const [zonas, setZonas] = useState<Zona[]>([]);
    const [cargando, setCargando] = useState(true);
    const [modalMesa, setModalMesa] = useState(false);
    const [modalZona, setModalZona] = useState(false);
    const [formMesa, setFormMesa] = useState({ numero: '', zonaId: '', capacidad: '' });
    const [formZona, setFormZona] = useState({ nombre: '' });

    const recargar = async () => {
        if (!pdvActivo?.id) return;
        const [ms, zs] = await Promise.all([
            db.mesas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.zonas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        ]);
        setMesas(ms.sort((a, b) => a.numero.localeCompare(b.numero)));
        setZonas(zs);
        setCargando(false);
    };

    useEffect(() => { recargar(); /* eslint-disable-next-line */ }, [pdvActivo?.id]);

    const guardarMesa = async () => {
        if (!formMesa.numero.trim() || !pdvActivo?.id) return;
        await crearMesa(pdvActivo.id, formMesa.numero.trim(), formMesa.zonaId ? Number(formMesa.zonaId) : undefined, formMesa.capacidad ? parseInt(formMesa.capacidad) : undefined);
        await recargar(); setModalMesa(false); setFormMesa({ numero: '', zonaId: '', capacidad: '' });
        toast.ok('Mesa creada');
    };

    const guardarZona = async () => {
        if (!formZona.nombre.trim() || !pdvActivo?.id) return;
        await crearZona(pdvActivo.id, formZona.nombre.trim());
        await recargar(); setModalZona(false); setFormZona({ nombre: '' });
        toast.ok('Zona creada');
    };

    if (!pdvActivo) return <div className="p-6"><EmptyState icon={<UtensilsCrossed className="w-6 h-6" />} title="Selecciona un PDV" /></div>;
    if (cargando) return <div className="p-6 text-sm text-slate-400">Cargando…</div>;

    return (
        <div className="animate-fade-in">
            <PageHeader title="Gestión de mesas" subtitle={`${mesas.length} mesas · ${zonas.length} zonas`} icon={<UtensilsCrossed className="w-5 h-5" />} actions={<><Button size="sm" variant="secondary" leftIcon={<MapPin className="w-4 h-4" />} onClick={() => setModalZona(true)}>Nueva zona</Button><Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={() => setModalMesa(true)}>Nueva mesa</Button></>} />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
                {mesas.map(m => (
                    <Card key={m.id}>
                        <div className="flex items-center justify-between mb-2">
                            <p className="text-base font-semibold text-white">Mesa {m.numero}</p>
                            <button onClick={async () => { await db.mesas.delete(m.id!); recargar(); }} className="text-slate-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
                        </div>
                        <p className="text-xs text-slate-500">{zonas.find(z => z.id === m.zonaId)?.nombre || 'Sin zona'} · Cap. {m.capacidad || '—'}</p>
                    </Card>
                ))}
            </div>
            <Modal open={modalMesa} onClose={() => setModalMesa(false)} title="Nueva mesa" footer={<><Button variant="ghost" onClick={() => setModalMesa(false)}>Cancelar</Button><Button onClick={guardarMesa}>Crear</Button></>}>
                <div className="space-y-3">
                    <Input value={formMesa.numero} onChange={e => setFormMesa({ ...formMesa, numero: e.target.value })} placeholder="Número (ej. 1, Terraza-3)" />
                    <select value={formMesa.zonaId} onChange={e => setFormMesa({ ...formMesa, zonaId: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-100">
                        <option value="">Sin zona</option>
                        {zonas.map(z => <option key={z.id} value={z.id}>{z.nombre}</option>)}
                    </select>
                    <Input type="number" value={formMesa.capacidad} onChange={e => setFormMesa({ ...formMesa, capacidad: e.target.value })} placeholder="Capacidad (opcional)" />
                </div>
            </Modal>
            <Modal open={modalZona} onClose={() => setModalZona(false)} title="Nueva zona" footer={<><Button variant="ghost" onClick={() => setModalZona(false)}>Cancelar</Button><Button onClick={guardarZona}>Crear</Button></>}>
                <Input value={formZona.nombre} onChange={e => setFormZona({ nombre: e.target.value })} placeholder="Nombre de la zona (ej. Salón, Terraza)" autoFocus />
            </Modal>
        </div>
    );
}