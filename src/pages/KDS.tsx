import { useState, useEffect, useMemo } from 'react';
import { ChefHat, Check, Clock, AlertTriangle } from 'lucide-react';
import { Card, Button, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, type PedidoMesa, type ItemPedido, type EstacionKDS } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { formatCurrency } from '@/utils/format';
import { marcarItemListo } from '@/utils/restaurante';

export function KDS() {
    const { pdvActivo } = usePDV();
    const [pedidos, setPedidos] = useState<PedidoMesa[]>([]);
    const [estaciones, setEstaciones] = useState<EstacionKDS[]>([]);
    const [estacionActiva, setEstacionActiva] = useState<string>('cocina');
    const [cargando, setCargando] = useState(true);

    const recargar = async () => {
        if (!pdvActivo?.id) return;
        const [ps, es] = await Promise.all([
            db.pedidosMesa.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.estacionesKDS.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        ]);
        setPedidos(ps);
        setEstaciones(es);
        setCargando(false);
    };

    useEffect(() => { recargar(); const interval = setInterval(recargar, 5000); return () => clearInterval(interval); }, [pdvActivo?.id]);

    const itemsPendientes = useMemo(() => {
        const items: { pedidoId: number; itemIndex: number; item: ItemPedido; mesa: string; hora: Date }[] = [];
        pedidos.forEach(p => {
            if (p.estado !== 'abierto' && p.estado !== 'por_cobrar') return;
            p.items.forEach((item, idx) => {
                if (item.estado === 'en_preparacion' && (item.estacion === estacionActiva || !estacionActiva)) {
                    items.push({ pedidoId: p.id!, itemIndex: idx, item, mesa: p.mesaNumero, hora: new Date(p.abiertoEn) });
                }
            });
        });
        return items.sort((a, b) => a.hora.getTime() - b.hora.getTime());
    }, [pedidos, estacionActiva]);

    if (!pdvActivo) return <div className="p-6"><EmptyState icon={<ChefHat className="w-6 h-6" />} title="Selecciona un PDV" /></div>;

    return (
        <div className="animate-fade-in">
            <PageHeader title="KDS · Cocina" subtitle={`${itemsPendientes.length} items pendientes`} icon={<ChefHat className="w-5 h-5" />} />
            <div className="flex gap-2 mt-4 mb-4">
                {estaciones.map(e => (
                    <button key={e.id} onClick={() => setEstacionActiva(e.nombre)} className={`px-3 py-1.5 text-xs font-medium rounded-lg ${estacionActiva === e.nombre ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'}`}>{e.nombre}</button>
                ))}
            </div>
            {itemsPendientes.length === 0 ? (
                <Card><EmptyState icon={<Check className="w-6 h-6" />} title="Todo al día" description="No hay items en preparación" /></Card>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
                    {itemsPendientes.map(({ pedidoId, itemIndex, item, mesa }) => (
                        <Card key={`${pedidoId}-${itemIndex}`} className="flex flex-col">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-sm font-semibold text-white">Mesa {mesa}</span>
                                <span className="text-xs text-amber-400 flex items-center gap-1"><Clock className="w-3 h-3" /> {item.curso}</span>
                            </div>
                            <p className="text-base text-slate-100">{item.productoNombre}</p>
                            <p className="text-xs text-slate-500 mb-2">Asiento {item.asiento}</p>
                            <Button size="sm" onClick={async () => { await marcarItemListo(pedidoId, itemIndex); recargar(); }} leftIcon={<Check className="w-3.5 h-3.5" />} className="mt-auto">Marcar listo</Button>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}