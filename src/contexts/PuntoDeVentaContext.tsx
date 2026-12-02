import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import { db } from '../db';
import type { PuntoDeVenta, Usuario } from '../db';

interface ContextoPDV {
    pdvActivo: PuntoDeVenta | null;
    pdvList: PuntoDeVenta[];
    modoTodos: boolean;
    cargando: boolean;
    cambiarPDV: (pdv: PuntoDeVenta | null) => void;
    activarModoTodos: () => void;
    recargarPDV: () => Promise<void>;
}

const Ctx = createContext<ContextoPDV | null>(null);

const LS_KEY_PDV = 'cc.pdv.activo';

interface ProviderProps {
    children: ReactNode;
    usuarioActual: Usuario | null;
}

/** Elige el "Principal" si existe, si no el primero de la lista. */
function elegirPrincipal(lista: PuntoDeVenta[]): PuntoDeVenta | null {
    if (lista.length === 0) return null;
    const principal = lista.find((p) => /principal/i.test(p.nombre));
    return principal ?? lista[0];
}

export function PuntoDeVentaProvider({ children, usuarioActual }: ProviderProps) {
    const [pdvActivo, setPdvActivo] = useState<PuntoDeVenta | null>(null);
    const [pdvList, setPdvList] = useState<PuntoDeVenta[]>([]);
    const [modoTodos, setModoTodos] = useState(false);
    const [cargando, setCargando] = useState(true);

    const cargarPDV = useCallback(
        async (usuario: Usuario | null): Promise<PuntoDeVenta[]> => {
            setCargando(true);
            const todos = await db.puntosDeVenta.toArray();
            todos.sort((a, b) => {
                if (a.activo !== b.activo) return a.activo ? -1 : 1;
                return a.nombre.localeCompare(b.nombre);
            });

            let filtrados: PuntoDeVenta[];
            if (!usuario) {
                filtrados = [];
            } else if (usuario.rol === 'admin' || usuario.rol === 'jefe') {
                filtrados = todos;
            } else {
                const ids = usuario.puntosDeVentaIds || [];
                filtrados = todos.filter((p) => ids.includes(p.id!));
            }

            // Priorizar activos; si todos están inactivos, mostrar todos igual
            const activos = filtrados.filter((p) => p.activo);
            const listaFinal = activos.length > 0 ? activos : filtrados;

            setPdvList(listaFinal);
            setCargando(false);
            return listaFinal;
        },
        []
    );

    useEffect(() => {
        (async () => {
            if (!usuarioActual) {
                setPdvActivo(null);
                setModoTodos(false);
                setPdvList([]);
                setCargando(false);
                return;
            }

            const lista = await cargarPDV(usuarioActual);
            const guardado = localStorage.getItem(LS_KEY_PDV);
            const puedeVerTodos = usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe';

            // 1. Si el usuario guardó explícitamente "Todos", respetarlo
            if (guardado === 'TODOS' && puedeVerTodos && lista.length > 1) {
                setModoTodos(true);
                setPdvActivo(null);
                return;
            }

            // 2. Intentar restaurar el PDV guardado
            if (guardado && guardado !== 'TODOS') {
                const pdv = lista.find((p) => p.id === Number(guardado));
                if (pdv) {
                    setPdvActivo(pdv);
                    setModoTodos(false);
                    return;
                }
            }

            // 3. Sin preferencia válida → elegir el "Principal" (o el primero)
            //    ⬅️ ESTE ES EL CAMBIO CLAVE: ya no arranca en "Todos"
            const principal = elegirPrincipal(lista);
            if (principal) {
                setPdvActivo(principal);
                setModoTodos(false);
                localStorage.setItem(LS_KEY_PDV, String(principal.id));
            } else {
                // Solo si no hay ningún PDV creado
                setPdvActivo(null);
                setModoTodos(false);
            }
        })();
    }, [usuarioActual, cargarPDV]);

    // Red de seguridad: si por cualquier motivo pdvActivo queda null
    // pero hay PDVs disponibles y NO estamos en modoTodos, re-seleccionar.
    useEffect(() => {
        if (cargando) return;
        if (modoTodos) return;
        if (pdvActivo) return;
        if (pdvList.length === 0) return;

        const principal = elegirPrincipal(pdvList);
        if (principal) {
            setPdvActivo(principal);
            localStorage.setItem(LS_KEY_PDV, String(principal.id));
        }
    }, [cargando, modoTodos, pdvActivo, pdvList]);

    const cambiarPDV = useCallback((pdv: PuntoDeVenta | null) => {
        setPdvActivo(pdv);
        setModoTodos(false);
        if (pdv) {
            localStorage.setItem(LS_KEY_PDV, String(pdv.id));
            localStorage.removeItem('cc.pdv.todos');
        }
    }, []);

    const activarModoTodos = useCallback(() => {
        setPdvActivo(null);
        setModoTodos(true);
        localStorage.setItem(LS_KEY_PDV, 'TODOS');
        localStorage.setItem('cc.pdv.todos', '1');
    }, []);

    const recargarPDV = useCallback(async () => {
        if (!usuarioActual) return;
        const lista = await cargarPDV(usuarioActual);
        if (pdvActivo && !lista.find((p) => p.id === pdvActivo.id)) {
            if (lista.length > 0) cambiarPDV(elegirPrincipal(lista));
            else setPdvActivo(null);
        }
    }, [usuarioActual, cargarPDV, pdvActivo, cambiarPDV]);

    return (
        <Ctx.Provider
            value={{
                pdvActivo,
                pdvList,
                modoTodos,
                cargando,
                cambiarPDV,
                activarModoTodos,
                recargarPDV,
            }}
        >
            {children}
        </Ctx.Provider>
    );
}

export function usePDV() {
    const ctx = useContext(Ctx);
    if (!ctx) {
        throw new Error('usePDV debe usarse dentro de PuntoDeVentaProvider');
    }
    return ctx;
}