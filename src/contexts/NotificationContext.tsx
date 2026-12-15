import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';

export type NotificationTipo = 'success' | 'error' | 'warning' | 'info';

export interface Notificacion {
    id: string;
    titulo: string;
    mensaje?: string;
    tipo: NotificationTipo;
    fecha: number;
    leida: boolean;
}

interface NotificationContextValue {
    notificaciones: Notificacion[];
    noLeidas: number;
    agregar: (n: Omit<Notificacion, 'id' | 'fecha' | 'leida'>) => void;
    marcarLeida: (id: string) => void;
    marcarTodasLeidas: () => void;
    eliminar: (id: string) => void;
    limpiarTodas: () => void;
}

const STORAGE_KEY = 'cc.notificaciones';
const MAX_NOTIFICACIONES = 50;

const Ctx = createContext<NotificationContextValue | null>(null);

function uuid(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
}

function cargarDeStorage(): Notificacion[] {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.slice(0, MAX_NOTIFICACIONES);
    } catch {
        return [];
    }
}

function guardarEnStorage(notifs: Notificacion[]) {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(notifs.slice(0, MAX_NOTIFICACIONES))
        );
    } catch {
        // Storage lleno o no disponible: ignorar silenciosamente
    }
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
    const [notificaciones, setNotificaciones] = useState<Notificacion[]>(() =>
        cargarDeStorage()
    );

    useEffect(() => {
        guardarEnStorage(notificaciones);
    }, [notificaciones]);

    const agregar = useCallback(
        (n: Omit<Notificacion, 'id' | 'fecha' | 'leida'>) => {
            const nueva: Notificacion = {
                ...n,
                id: uuid(),
                fecha: Date.now(),
                leida: false,
            };
            setNotificaciones((prev) => [nueva, ...prev].slice(0, MAX_NOTIFICACIONES));

            // 📳 Vibración en nativo (patrón distinto según el tipo)
            if (Capacitor.isNativePlatform() && typeof navigator !== 'undefined' && navigator.vibrate) {
                switch (n.tipo) {
                    case 'success':
                        navigator.vibrate(30);
                        break;
                    case 'warning':
                        navigator.vibrate([40, 60, 40]);
                        break;
                    case 'error':
                        navigator.vibrate([80, 40, 80]);
                        break;
                    case 'info':
                    default:
                        navigator.vibrate(20);
                        break;
                }
            }
        },
        []
    );

    const marcarLeida = useCallback((id: string) => {
        setNotificaciones((prev) =>
            prev.map((n) => (n.id === id ? { ...n, leida: true } : n))
        );
    }, []);

    const marcarTodasLeidas = useCallback(() => {
        setNotificaciones((prev) => prev.map((n) => ({ ...n, leida: true })));
    }, []);

    const eliminar = useCallback((id: string) => {
        setNotificaciones((prev) => prev.filter((n) => n.id !== id));
    }, []);

    const limpiarTodas = useCallback(() => {
        setNotificaciones([]);
    }, []);

    // 👇 Escucha los eventos que emite el sistema de toast
    useEffect(() => {
        const handler = (e: Event) => {
            const detail = (e as CustomEvent).detail as
                | Omit<Notificacion, 'id' | 'fecha' | 'leida'>
                | undefined;
            if (!detail) return;
            agregar({
                titulo: detail.titulo,
                mensaje: detail.mensaje,
                tipo: detail.tipo ?? 'info',
            });
        };
        window.addEventListener('nueva-notificacion', handler);
        return () => window.removeEventListener('nueva-notificacion', handler);
    }, [agregar]);

    const noLeidas = notificaciones.filter((n) => !n.leida).length;

    return (
        <Ctx.Provider
            value={{
                notificaciones,
                noLeidas,
                agregar,
                marcarLeida,
                marcarTodasLeidas,
                eliminar,
                limpiarTodas,
            }}
        >
            {children}
        </Ctx.Provider>
    );
}

export function useNotifications() {
    const ctx = useContext(Ctx);
    if (!ctx) {
        throw new Error('useNotifications debe usarse dentro de NotificationProvider');
    }
    return ctx;
}