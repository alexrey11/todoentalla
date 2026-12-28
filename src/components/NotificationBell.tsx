import { useState, useEffect, useRef } from 'react';
import {
    Bell,
    Check,
    Trash2,
    X,
    CheckCircle,
    AlertCircle,
    AlertTriangle,
    Info,
} from 'lucide-react';
import {
    useNotifications,
    type Notificacion,
    type NotificationTipo,
} from '@/contexts/NotificationContext';
import { cn } from '@/utils/cn';

const iconoTipo = {
    success: CheckCircle,
    error: AlertCircle,
    warning: AlertTriangle,
    info: Info,
};

const colorTipo = {
    success: 'text-emerald-400',
    error: 'text-red-400',
    warning: 'text-amber-400',
    info: 'text-blue-400',
};

const bgTipo = {
    success: 'bg-emerald-500/10 border-emerald-500/20',
    error: 'bg-red-500/10 border-red-500/20',
    warning: 'bg-amber-500/10 border-amber-500/20',
    info: 'bg-blue-500/10 border-blue-500/20',
};

// Chips de filtro: etiqueta + tipo
const FILTROS: { id: NotificationTipo | 'todas'; label: string }[] = [
    { id: 'todas', label: 'Todas' },
    { id: 'success', label: 'Éxito' },
    { id: 'error', label: 'Error' },
    { id: 'warning', label: 'Warn' },
    { id: 'info', label: 'Info' },
];

function hace(ts: number): string {
    const seg = Math.floor((Date.now() - ts) / 1000);
    if (seg < 60) return 'ahora';
    const min = Math.floor(seg / 60);
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.floor(h / 24);
    if (d < 7) return `hace ${d} d`;
    return new Date(ts).toLocaleDateString('es', { day: '2-digit', month: 'short' });
}

export function NotificationBell({ className }: { className?: string }) {
    const {
        notificaciones,
        noLeidas,
        marcarLeida,
        marcarTodasLeidas,
        eliminar,
        limpiarTodas,
    } = useNotifications();
    const [open, setOpen] = useState(false);
    const [filtro, setFiltro] = useState<NotificationTipo | 'todas'>('todas');
    const panelRef = useRef<HTMLDivElement>(null);

    // Cerrar al click fuera
    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    // Cerrar con Escape
    useEffect(() => {
        if (!open) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [open]);

    // Reset del filtro al cerrar el panel (opcional: quítalo si prefieres que se recuerde)
    useEffect(() => {
        if (!open) setFiltro('todas');
    }, [open]);

    const handleNotifClick = (n: Notificacion) => {
        if (!n.leida) marcarLeida(n.id);
    };

    // Conteos por tipo (para los chips y el estado vacío)
    const conteoPorTipo: Record<string, number> = {
        todas: notificaciones.length,
        success: 0,
        error: 0,
        warning: 0,
        info: 0,
    };
    notificaciones.forEach((n) => {
        conteoPorTipo[n.tipo] = (conteoPorTipo[n.tipo] ?? 0) + 1;
    });

    // Lista filtrada
    const filtradas =
        filtro === 'todas'
            ? notificaciones
            : notificaciones.filter((n) => n.tipo === filtro);

    return (
        <div className={cn('notification-bell relative inline-flex shrink-0 items-center justify-center', className)} ref={panelRef}>
            <button
                onClick={() => setOpen((v) => !v)}
                className="notification-bell-trigger relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white/5 hover:text-current"
                aria-label="Notificaciones"
                aria-expanded={open}
            >
                <Bell className="h-5 w-5" />
                {noLeidas > 0 && (
                    <span className="notification-bell-count absolute -right-0.5 -top-0.5 z-10 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white dark:ring-neutral-900">
                        {noLeidas > 99 ? '99+' : noLeidas > 9 ? '9+' : noLeidas}
                    </span>
                )}
            </button>

            {open && (
                <div
                    className="notification-bell-panel absolute right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-white/10 bg-slate-900 shadow-2xl animate-fade-in"
                    style={{ width: '360px', maxWidth: '92vw' }}
                >
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                        <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white">Notificaciones</span>
                            {noLeidas > 0 && (
                                <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-medium text-red-300">
                                    {noLeidas} nueva{noLeidas !== 1 ? 's' : ''}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-1">
                            {noLeidas > 0 && (
                                <button
                                    onClick={marcarTodasLeidas}
                                    className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-blue-400"
                                    title="Marcar todas como leídas"
                                >
                                    <Check className="h-4 w-4" />
                                </button>
                            )}
                            {notificaciones.length > 0 && (
                                <button
                                    onClick={() => {
                                        if (confirm('¿Borrar todas las notificaciones?')) limpiarTodas();
                                    }}
                                    className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-red-400"
                                    title="Borrar todas"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* 👇 Chips de filtro */}
                    {notificaciones.length > 0 && (
                        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 px-3 py-2 scrollbar-none">
                            {FILTROS.map((f) => {
                                const count = conteoPorTipo[f.id] ?? 0;
                                const activo = filtro === f.id;
                                // No mostrar chips vacíos excepto "Todas"
                                if (f.id !== 'todas' && count === 0) return null;
                                return (
                                    <button
                                        key={f.id}
                                        onClick={() => setFiltro(f.id)}
                                        className={cn(
                                            'flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors',
                                            activo
                                                ? 'bg-blue-600 text-white'
                                                : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                                        )}
                                    >
                                        <span>{f.label}</span>
                                        <span
                                            className={cn(
                                                'tabular-nums',
                                                activo ? 'text-blue-100' : 'text-slate-500'
                                            )}
                                        >
                                            {count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Lista */}
                    <div className="max-h-[60vh] overflow-y-auto overscroll-contain">
                        {notificaciones.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-center">
                                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-800">
                                    <Bell className="h-6 w-6 text-slate-600" />
                                </div>
                                <p className="text-sm font-medium text-slate-300">Todo al día</p>
                                <p className="mt-1 text-xs text-slate-500">
                                    No tienes notificaciones pendientes
                                </p>
                            </div>
                        ) : filtradas.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 text-center">
                                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-800">
                                    <Bell className="h-5 w-5 text-slate-600" />
                                </div>
                                <p className="text-sm font-medium text-slate-300">
                                    Sin notificaciones de este tipo
                                </p>
                                <button
                                    onClick={() => setFiltro('todas')}
                                    className="mt-2 text-xs font-medium text-blue-400 hover:text-blue-300"
                                >
                                    Ver todas
                                </button>
                            </div>
                        ) : (
                            <div className="divide-y divide-white/5">
                                {filtradas.map((n) => {
                                    const Icono = iconoTipo[n.tipo];
                                    return (
                                        <div
                                            key={n.id}
                                            className={cn(
                                                'group relative flex items-start gap-3 px-4 py-3 transition-colors',
                                                !n.leida
                                                    ? 'bg-blue-500/[0.03] hover:bg-blue-500/[0.06]'
                                                    : 'hover:bg-white/5'
                                            )}
                                        >
                                            <button
                                                onClick={() => handleNotifClick(n)}
                                                className="flex min-w-0 flex-1 items-start gap-3 text-left"
                                            >
                                                <div
                                                    className={cn(
                                                        'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                                                        bgTipo[n.tipo]
                                                    )}
                                                >
                                                    <Icono className={cn('h-4 w-4', colorTipo[n.tipo])} />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <p
                                                            className={cn(
                                                                'text-sm leading-snug',
                                                                !n.leida
                                                                    ? 'font-semibold text-white'
                                                                    : 'font-medium text-slate-300'
                                                            )}
                                                        >
                                                            {n.titulo}
                                                        </p>
                                                        {!n.leida && (
                                                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-400" />
                                                        )}
                                                    </div>
                                                    {n.mensaje && (
                                                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">
                                                            {n.mensaje}
                                                        </p>
                                                    )}
                                                    <p className="mt-1 text-[11px] text-slate-500">
                                                        {hace(n.fecha)}
                                                    </p>
                                                </div>
                                            </button>
                                            <button
                                                onClick={() => eliminar(n.id)}
                                                className="absolute right-2 top-2 rounded p-1 text-slate-500 opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100"
                                                title="Eliminar"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}