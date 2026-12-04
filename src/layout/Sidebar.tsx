import { useState, useEffect, useMemo, useRef } from 'react';
import { Menu, Search, ChevronLeft, LogOut, Store, X } from 'lucide-react';
import { cn } from '@/utils/cn';
import { navSections, type NavItem } from './navConfig';
import type { Rol } from '@/types';
import { cargarPreferencias, vendedorPuedeVer, type Preferencias, PREFERENCIAS_DEFAULT } from '@/utils/preferencias';

interface SidebarProps {
  activeId: string;
  onNavigate: (id: string) => void;
  userRol: Rol;
  userName: string;
  pdvNombre: string;
  onLogout: () => void;
}

const MAPEO_VISTAS: Record<string, string> = { 'nueva-venta': 'venta' };
const BACK_STATE_KEY = '__todoentallaNavigation';

export function Sidebar({ activeId, onNavigate, userRol, userName, pdvNombre, onLogout }: SidebarProps) {
  const [collapsed, setCollapsedState] = useState(() => {
    try { return localStorage.getItem('cc.sidebar-collapsed') === 'true'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_DEFAULT);
  const currentPageRef = useRef(activeId);
  const initializedHistoryRef = useRef(false);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsedState(next);
    try { localStorage.setItem('cc.sidebar-collapsed', String(next)); } catch { /* storage may be unavailable */ }
  };

  // Track app navigation in the WebView history. Android's system Back button
  // dispatches popstate; retaining a dashboard sentinel prevents accidental exit.
  useEffect(() => {
    const state = window.history.state;
    if (!initializedHistoryRef.current) {
      initializedHistoryRef.current = true;
      currentPageRef.current = activeId;
      if (state?.[BACK_STATE_KEY] !== true) {
        window.history.replaceState({ ...(state ?? {}), [BACK_STATE_KEY]: true, page: activeId }, '', window.location.href);
      }
      return;
    }
    if (currentPageRef.current === activeId) return;
    currentPageRef.current = activeId;
    window.history.pushState({ [BACK_STATE_KEY]: true, page: activeId }, '', window.location.href);
  }, [activeId]);

  useEffect(() => {
    const handleBack = (event: PopStateEvent) => {
      // Let the most local UI consume Back first: drawer, then dialog.
      if (mobileOpen) {
        setMobileOpen(false);
        window.history.pushState({ [BACK_STATE_KEY]: true, page: currentPageRef.current }, '', window.location.href);
        return;
      }
      const dialogClose = document.querySelector<HTMLButtonElement>(
        '[role="dialog"][aria-modal="true"] button[aria-label="Cerrar ventana"]'
      );
      if (dialogClose) {
        dialogClose.click();
        window.history.pushState({ [BACK_STATE_KEY]: true, page: currentPageRef.current }, '', window.location.href);
        return;
      }

      const destination = event.state?.[BACK_STATE_KEY] === true ? event.state.page : 'dashboard';
      if (!destination || destination === currentPageRef.current) {
        // At the root screen, keep the WebView alive rather than closing the app.
        window.history.pushState({ [BACK_STATE_KEY]: true, page: currentPageRef.current }, '', window.location.href);
        return;
      }
      currentPageRef.current = destination;
      setMobileOpen(false);
      onNavigate(destination);
    };
    window.addEventListener('popstate', handleBack);
    return () => window.removeEventListener('popstate', handleBack);
  }, [mobileOpen, onNavigate]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = (event: MediaQueryListEvent) => { if (event.matches) setMobileOpen(false); };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    cargarPreferencias().then(setPrefs).catch(() => setPrefs(PREFERENCIAS_DEFAULT));
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<Preferencias>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener('preferencias-cambiadas', handler);
    return () => window.removeEventListener('preferencias-cambiadas', handler);
  }, []);

  const puedeVerVendedor = (itemId: string) => vendedorPuedeVer(MAPEO_VISTAS[itemId] ?? itemId, prefs);
  const filteredSections = useMemo(() => {
    const filterItem = (item: NavItem) => {
      if (item.roles && !item.roles.includes(userRol)) return false;
      if (userRol === 'vendedor') return puedeVerVendedor(item.id);
      return !prefs.menuItemsOcultos.includes(item.id);
    };
    const filtered = navSections.map((section) => ({ ...section, items: section.items.filter(filterItem) })).filter((section) => section.items.length > 0);
    if (!search.trim()) return filtered;
    const query = search.toLowerCase();
    return filtered.map((section) => ({ ...section, items: section.items.filter((item) => item.label.toLowerCase().includes(query)) })).filter((section) => section.items.length > 0);
  }, [search, userRol, prefs]);

  const handleNavigate = (id: string) => {
    setMobileOpen(false);
    onNavigate(id);
  };
  const widthClass = collapsed ? 'w-16' : 'w-64';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950">
      <div className={cn('flex h-14 shrink-0 items-center border-b border-white/10 px-3', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && <div className="flex items-center gap-2.5 overflow-hidden"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600"><Store className="h-5 w-5 text-white" /></div><span className="truncate text-base font-semibold text-white">TodoenTalla</span></div>}
        {collapsed && <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600"><Store className="h-5 w-5 text-white" /></div>}
        <button type="button" onClick={toggleCollapsed} className="hidden min-h-11 min-w-11 items-center justify-center text-slate-500 transition-colors hover:text-slate-100 lg:flex" title={collapsed ? 'Expandir' : 'Colapsar'} aria-label={collapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}>
          <ChevronLeft className={cn('h-5 w-5 transition-transform', collapsed && 'rotate-180')} />
        </button>
        {!collapsed && <button type="button" onClick={() => setMobileOpen(false)} className="flex h-11 w-11 items-center justify-center text-slate-400 lg:hidden" aria-label="Cerrar menú"><X className="h-5 w-5" /></button>}
      </div>

      {!collapsed && <div className="shrink-0 px-3 pb-2 pt-3"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input type="search" placeholder="Buscar menú..." value={search} onChange={(event) => setSearch(event.target.value)} className="h-11 w-full rounded-lg border border-white/10 bg-slate-900 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20" /></div></div>}

      <nav aria-label="Navegación principal" className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-2">
        {filteredSections.length === 0 && <p className="px-3 py-6 text-center text-xs text-slate-500">No hay secciones disponibles</p>}
        {filteredSections.map((section) => <div key={section.id}>
          {!collapsed && <p className="mb-1.5 px-3 text-xs font-medium uppercase tracking-wider text-slate-500">{section.label}</p>}
          <div className="space-y-0.5">{section.items.map((item: NavItem) => {
            const active = activeId === item.id;
            const Icon = item.icon;
            return <button key={item.id} type="button" onClick={() => handleNavigate(item.id)} title={collapsed ? item.label : undefined} aria-current={active ? 'page' : undefined} className={cn('flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition-colors', collapsed && 'justify-center px-0', active ? 'bg-white/5 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white')}>
              <Icon className="h-5 w-5 shrink-0" />{!collapsed && <span className="truncate">{item.label}</span>}
            </button>;
          })}</div>
        </div>)}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-white/10 p-3">
        {!collapsed && <div className="flex items-center gap-2.5 px-1"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-slate-800 text-sm font-semibold text-slate-300">{userName.charAt(0).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-100">{userName}</p><p className="truncate text-xs capitalize text-slate-500">{userRol}</p></div><button type="button" onClick={onLogout} className="flex h-11 w-11 shrink-0 items-center justify-center text-slate-500 transition-colors hover:text-red-400" title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut className="h-5 w-5" /></button></div>}
        {!collapsed && <div className="flex items-center gap-2 px-1 text-xs text-slate-500"><Store className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{pdvNombre}</span></div>}
        {collapsed && <button type="button" onClick={onLogout} className="flex h-11 w-full items-center justify-center rounded-lg text-slate-500 hover:bg-white/5 hover:text-red-400" title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut className="h-5 w-5" /></button>}
      </div>
    </div>
  );

  return <>
    <button type="button" onClick={() => setMobileOpen(true)} className="fixed left-3 top-3 z-30 flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 transition-colors hover:text-white lg:hidden" aria-label="Abrir menú"><Menu className="h-5 w-5" /></button>
    {mobileOpen && <>
      <button type="button" className="fixed inset-0 z-40 cursor-default bg-black/60 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Cerrar menú" />
      <div id="mobile-navigation" className="fixed inset-y-0 left-0 z-50 w-[min(20rem,85vw)] shadow-2xl lg:hidden" role="dialog" aria-modal="true" aria-label="Menú de navegación">{sidebarContent}</div>
    </>}
    <aside className={cn('relative z-20 hidden h-screen shrink-0 flex-col overflow-hidden border-r border-white/10 transition-all duration-300 lg:flex', widthClass)}>{sidebarContent}</aside>
  </>;
}
