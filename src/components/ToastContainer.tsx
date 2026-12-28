import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { toast, type ToastItem, type ToastType } from '@/utils/toast';
import { cn } from '@/utils/cn';

const iconoPorTipo: Record<ToastType, typeof CheckCircle2> = {
    ok: CheckCircle2,
    error: AlertCircle,
    warn: AlertTriangle,
    info: Info,
};

const colorPorTipo: Record<ToastType, string> = {
    ok: 'text-emerald-400',
    error: 'text-red-400',
    warn: 'text-amber-400',
    info: 'text-neutral-400',
};

const borderPorTipo: Record<ToastType, string> = {
    ok: 'border-emerald-500/30',
    error: 'border-red-500/30',
    warn: 'border-amber-500/30',
    info: 'border-neutral-500/30',
};

const bgPorTipo: Record<ToastType, string> = {
    ok: 'bg-emerald-500/10',
    error: 'bg-red-500/10',
    warn: 'bg-amber-500/10',
    info: 'bg-neutral-500/10',
};

export default function ToastContainer() {
    const [items, setItems] = useState<ToastItem[]>([]);

    useEffect(() => {
        return toast.subscribe(setItems);
    }, []);

    // Cerrar con Escape
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && items.length > 0) {
                toast.dismiss(items[items.length - 1].id);
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [items]);

    if (items.length === 0) return null;

    return (
        <div
            className="fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-3 pt-3 pointer-events-none"
            style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
            aria-live="polite"
            aria-atomic="false"
        >
            {items.map((t) => {
                const Icono = iconoPorTipo[t.type];
                return (
                    <div
                        key={t.id}
                        className={cn(
                            'toast-card pointer-events-auto w-full max-w-md rounded-xl border backdrop-blur-sm shadow-2xl',
                            'animate-toast-in',
                            borderPorTipo[t.type]
                        )}
                        role="alert"
                    >
                        <div className="flex items-start gap-3 p-3">
                            <div
                                className={cn(
                                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                                    bgPorTipo[t.type],
                                    borderPorTipo[t.type]
                                )}
                            >
                                <Icono className={cn('h-4 w-4', colorPorTipo[t.type])} />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="toast-title text-sm font-semibold leading-snug">
                                    {t.title}
                                </p>
                                {t.sub && (
                                    <p className="toast-copy mt-0.5 text-xs leading-snug">
                                        {t.sub}
                                    </p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => toast.dismiss(t.id)}
                                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white/5 hover:text-white"
                                aria-label="Cerrar notificación"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        </div>
                        {/* Barra de progreso (indica cuándo se va a cerrar) */}
                        {t.duration > 0 && (
                            <div className="h-0.5 w-full overflow-hidden rounded-b-xl bg-white/5">
                                <div
                                    className={cn(
                                        'h-full rounded-full',
                                        colorPorTipo[t.type]
                                    )}
                                    style={{
                                        backgroundColor: 'currentColor',
                                        animation: `toast-progress ${t.duration}ms linear forwards`,
                                    }}
                                />
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}