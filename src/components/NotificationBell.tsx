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
                    className="notification-bell-panel absolute right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl shadow-2xl animate-fade-in"
                    style={{ width: '360px', maxWidth: '92vw' }}
                >
                    {/* Header */}
                    <div className="notification-bell-header flex items-center justify-between px-4 py-3.5">
                        <div className="flex items-center gap-2">
                            <span className="notification-bell-title text-sm font-semibold">Notificaciones</span>
                            {noLeidas > 0 && (
                                <span className="notification-bell-unread rounded-full px-2 py-0.5 text-[10px] font-semibold">
                                    {noLeidas} nueva{noLeidas !== 1 ? 's' : ''}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-1">
                            {noLeidas > 0 && (
                                <button
                                    onClick={marcarTodasLeidas}
                                    className="notification-action rounded-lg p-2 transition-colors"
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
                                    className="notification-action notification-action-danger rounded-lg p-2 transition-colors"
                                    title="Borrar todas"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* 👇 Chips de filtro */}
                    {notificaciones.length > 0 && (
                        <div className="notification-bell-filters flex items-center gap-1.5 overflow-x-auto px-3 py-2.5 scrollbar-none">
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
                                                ? 'notification-filter-active'
                                                : 'notification-filter-idle'
                                        )}
                                    >
                                        <span>{f.label}</span>
                                        <span
                                            className={cn(
                                                'tabular-nums',
                                                activo ? 'notification-filter-count-active' : 'notification-filter-count'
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
                            <div className="notification-empty flex flex-col items-center justify-center py-12 text-center">
                                <div className="notification-empty-icon mb-3 flex h-12 w-12 items-center justify-center rounded-2xl">
                                    <Bell className="h-6 w-6" />
                                </div>
                                <p className="notification-empty-title text-sm font-semibold">Todo al día</p>
                                <p className="notification-empty-copy mt-1 text-xs">
                                    No tienes notificaciones pendientes
                                </p>
                            </div>
                        ) : filtradas.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 text-center">
                                <div className="notification-empty-icon mb-3 flex h-10 w-10 items-center justify-center rounded-xl">
                                    <Bell className="h-5 w-5" />
                                </div>
                                <p className="notification-empty-title text-sm font-semibold">
                                    Sin notificaciones de este tipo
                                </p>
                                <button
                                    onClick={() => setFiltro('todas')}
                                    className="notification-view-all mt-2 text-xs font-semibold"
                                >
                                    Ver todas
                                </button>
                            </div>
                        ) : (
                            <div className="notification-list divide-y">
                                {filtradas.map((n) => {
                                    const Icono = iconoTipo[n.tipo];
                                    return (
                                        <div
                                            key={n.id}
                                            className={cn(
                                                'group relative flex items-start gap-3 px-4 py-3 transition-colors',
                                                !n.leida
                                                    ? 'notification-row-unread'
                                                    : 'notification-row-read'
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
                                                                'notification-row-title text-sm leading-snug',
                                                                !n.leida ? 'font-semibold' : 'font-medium'
                                                            )}
                                                        >
                                                            {n.titulo}
                                                        </p>
                                                        {!n.leida && (
                                                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-400" />
                                                        )}
                                                    </div>
                                                    {n.mensaje && (
                                                        <p className="notification-row-message mt-0.5 line-clamp-2 text-xs">
                                                            {n.mensaje}
                                                        </p>
                                                    )}
                                                    <p className="notification-row-time mt-1 text-[11px]">
                                                        {hace(n.fecha)}
                                                    </p>
                                                </div>
                                            </button>
                                            <button
                                                onClick={() => eliminar(n.id)}
                                                className="notification-remove absolute right-2 top-2 rounded-lg p-1.5 opacity-0 transition-opacity hover:opacity-100 group-hover:opacity-100"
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