import { useState, useEffect, useRef } from 'react';
import { Construction } from 'lucide-react';

// Capacitor (botón atrás de Android)
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

// Providers y contexto
import { ThemeProvider } from './ThemeContext';
import { PuntoDeVentaProvider } from './contexts/PuntoDeVentaContext';

// Layout
import { AppShell } from './layout/AppShell';
import { Sidebar } from './layout/Sidebar';
import { PageHeader } from './layout/PageHeader';

// Pantallas
import Login from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { NuevaVenta } from './pages/NuevaVenta';
import { CierreCaja } from './pages/CierreCaja';
import { Categorias } from './pages/Categorias';
import { Clientes } from './pages/Clientes';
import { HistorialVentas } from './pages/HistorialVentas';
import { Configuracion } from './pages/Configuracion';
import { Gastos } from './pages/Gastos';
import { TasasCambio } from './pages/TasasCambio';
import { PuntosDeVenta } from './pages/PuntosDeVenta';
import { Reportes } from './pages/Reportes';
import { Compras } from './pages/Compras';
import { MovimientosInventario } from './pages/MovimientosInventario';
import { Proveedores } from './pages/Proveedores';
import { Transferencias } from './pages/Transferencias';
import { Etiquetas } from './pages/Etiquetas';
import { ConteoFisico } from './pages/ConteoFisico';
import { Cotizaciones } from './pages/Cotizaciones';
import { Devoluciones } from './pages/Devoluciones';
import { Comisiones } from './pages/Comisiones';
import { Usuarios } from './pages/Usuarios';
import { FichaCosto } from './pages/FichaCosto';
import { Seguridad } from './pages/Seguridad';
import { Ayuda } from './pages/Ayuda';
import { Mesas } from './pages/Mesas';
import { KDS } from './pages/KDS';
import { GestionMesas } from './pages/GestionMesas';
import Licencias from './pages/Licencias';
import CentroMigracion from './pages/migracion/CentroMigracion';

// Heredados
import WelcomeScreen from './pages/WelcomeScreen';
import ActivarLicencia from './pages/ActivarLicencia';
import Kiosco from './pages/Kiosco';
import ClaraIA from './pages/ClaraIA';

// Componentes compartidos
import { Card, Button, EmptyState } from './components/ui';
import ToastContainer from './components/ToastContainer';
import IndicadorAhorro from './components/IndicadorAhorro';

// Hooks y utils
import { useBateria } from './hooks/useBateria';
import { modoAhorro } from './utils/modoAhorro';
import { db } from './db';
import type { Usuario } from './db';
import {
  esPrimeraInstalacion,
  obtenerFechaInstalacion,
  obtenerInfoLicencia,
} from './utils/trialUtils';
import {
  cargarPreferencias,
  aplicarPreferenciasVisuales,
  vendedorPuedeVer,
  type Preferencias,
  PREFERENCIAS_DEFAULT,
} from './utils/preferencias';
import SistemaLicencia from './pages/SistemaLicencia';

type EstadoApp = 'cargando' | 'bienvenida' | 'activar' | 'login' | 'bloqueado' | 'app';

function App() {
  const [estado, setEstado] = useState<EstadoApp>('cargando');
  const [usuarioActual, setUsuarioActual] = useState<Usuario | null>(null);
  const [activePage, setActivePage] = useState('dashboard');

  const [esMaster, setEsMaster] = useState(false);
  const [licenciaActiva, setLicenciaActiva] = useState(false);
  const [diasRestantes, setDiasRestantes] = useState(15);

  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_DEFAULT);
  const [mostrarLoginKiosco, setMostrarLoginKiosco] = useState(false);
  const [iaAbierta, setIaAbierta] = useState(false);

  // 🔋 Modo ahorro
  const bateria = useBateria();
  const [ahorroManual, setAhorroManual] = useState(() => {
    try {
      return localStorage.getItem('cc.modo-ahorro-manual') === '1';
    } catch {
      return false;
    }
  });

  const timeoutRef = useRef<number | null>(null);

  // ===== ARRANQUE =====
  useEffect(() => {
    (async () => {
      // 1) Seed inicial
      try {
        let pdvs = await db.puntosDeVenta.toArray();
        let pdvId: number;
        if (pdvs.length === 0) {
          pdvId = await db.puntosDeVenta.add({
            nombre: 'Principal',
            icono: '🏪',
            activo: true,
            creadoEn: new Date(),
          });
        } else {
          pdvId = pdvs[0].id!;
        }

        const cats = await db.categorias.toArray();
        if (cats.length === 0) {
          await db.categorias.add({
            puntoDeVentaId: pdvId,
            nombre: 'General',
            descripcion: 'Categoría por defecto',
            creadoEn: new Date(),
          });
        }

        const usuarios = await db.usuarios.toArray();
        if (usuarios.length === 0) {
          await db.usuarios.add({
            nombre: 'Administrador',
            pin: '1234',
            rol: 'admin',
            creadoEn: new Date(),
            puntosDeVentaIds: [pdvId],
            activo: true,
          });
        }
      } catch (e) {
        console.error('[seed] Error:', e);
      }

      // 2) Arranque normal
      const p = await cargarPreferencias();
      setPrefs(p);
      aplicarPreferenciasVisuales(p);

      const esPrimera = await esPrimeraInstalacion();
      if (esPrimera) {
        setEstado('bienvenida');
        return;
      }

      const info = await obtenerInfoLicencia();
      setEsMaster(info.esMaster);
      setLicenciaActiva(info.activa);
      setDiasRestantes(info.diasRestantes);

      if (info.activa) {
        setEstado('login');
        return;
      }
      setEstado(info.activa || info.diasRestantes > 0 ? 'login' : 'bloqueado');
    })();
  }, []);

  // ===== APLICAR PREFERENCIAS VISUALES =====
  useEffect(() => {
    aplicarPreferenciasVisuales(prefs);
  }, [prefs]);

  // ===== ESCUCHAR CAMBIOS DE PREFERENCIAS =====
  useEffect(() => {
    const handler = (e: any) => {
      if (e?.detail) setPrefs(e.detail);
    };
    window.addEventListener('preferencias-cambiadas', handler);
    return () => window.removeEventListener('preferencias-cambiadas', handler);
  }, []);

  // ===== MODO AHORRO =====
  useEffect(() => {
    const debeAhorrar = ahorroManual || bateria.ahorroPorBateria;
    modoAhorro.set(debeAhorrar);
  }, [ahorroManual, bateria.ahorroPorBateria]);

  useEffect(() => {
    const handler = () => {
      try {
        const saved = localStorage.getItem('cc.modo-ahorro-manual') === '1';
        if (saved !== ahorroManual) setAhorroManual(saved);
      } catch {
        /* noop */
      }
    };
    window.addEventListener('storage', handler);
    window.addEventListener('cc-ahorro-cambiado', handler);
    return () => {
      window.removeEventListener('storage', handler);
      window.removeEventListener('cc-ahorro-cambiado', handler);
    };
  }, [ahorroManual]);

  // ===== AUTO-LOGOUT =====
  useEffect(() => {
    if (!usuarioActual || !prefs.autoLogoutMinutos) return;

    const limpiar = () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };

    const resetear = () => {
      limpiar();
      timeoutRef.current = window.setTimeout(() => {
        alert('⏱️ Sesión cerrada por inactividad');
        setUsuarioActual(null);
        setActivePage('dashboard');
        setMostrarLoginKiosco(false);
        setEstado('login');
      }, prefs.autoLogoutMinutos * 60 * 1000);
    };

    const eventos = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    eventos.forEach((e) => window.addEventListener(e, resetear));
    resetear();

    return () => {
      limpiar();
      eventos.forEach((e) => window.removeEventListener(e, resetear));
    };
  }, [usuarioActual, prefs.autoLogoutMinutos]);

  // ===== VALIDAR PERMISOS DEL VENDEDOR =====
  useEffect(() => {
    if (!usuarioActual || usuarioActual.rol !== 'vendedor') return;
    if (activePage === 'nueva-venta' || activePage === 'ayuda') return;
    const vistaTraducida = activePage === 'nueva-venta' ? 'venta' : activePage;
    if (!vendedorPuedeVer(vistaTraducida, prefs)) {
      setActivePage('nueva-venta');
    }
  }, [activePage, usuarioActual, prefs.vistasPermitidasVendedor]);

  // ===== CERRAR CLARA SI SE OCULTA =====
  useEffect(() => {
    if (!prefs.mostrarIA && iaAbierta) setIaAbierta(false);
  }, [prefs.mostrarIA, iaAbierta]);

  // ===== BOTÓN ATRÁS DE ANDROID =====
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let handle: { remove: () => void } | null = null;
    let cancelled = false;

    (async () => {
      const h = await CapacitorApp.addListener('backButton', () => {
        // 1) Si el menú móvil está abierto, cerrarlo primero
        const mobileMenu = document.getElementById('mobile-navigation');
        if (mobileMenu) {
          const closeBtn = mobileMenu.querySelector<HTMLButtonElement>('[aria-label="Cerrar menú"]');
          closeBtn?.click();
          return;
        }

        // 2) Si hay un diálogo modal abierto, cerrarlo
        const dialogClose = document.querySelector<HTMLButtonElement>(
          '[role="dialog"][aria-modal="true"] button[aria-label="Cerrar ventana"]'
        );
        if (dialogClose) {
          dialogClose.click();
          return;
        }

        // 3) En pantallas previas al login (bienvenida, activar, login, bloqueado) → salir
        if (estado !== 'app' || !usuarioActual) {
          CapacitorApp.exitApp();
          return;
        }

        // 4) Si estamos en una vista secundaria → volver a la home del rol
        const home = usuarioActual.rol === 'vendedor' ? 'nueva-venta' : 'dashboard';
        if (activePage !== home) {
          setActivePage(home);
          return;
        }

        // 5) Ya estamos en la home → salir de la app
        CapacitorApp.exitApp();
      });

      if (cancelled) {
        h.remove();
      } else {
        handle = h;
      }
    })();

    return () => {
      cancelled = true;
      handle?.remove();
    };
  }, [estado, activePage, usuarioActual]);

  // ===== HELPERS =====
  const refrescarInfoLicencia = async () => {
    const info = await obtenerInfoLicencia();
    setEsMaster(info.esMaster);
    setLicenciaActiva(info.activa);
    setDiasRestantes(info.diasRestantes);
  };

  const comenzarPrueba = async () => {
    await obtenerFechaInstalacion();
    await refrescarInfoLicencia();
    setEstado('login');
  };

  const irAActivar = () => {
    setEstado('activar');
  };

  const handleLogin = (usuario: Usuario) => {
    setUsuarioActual(usuario);
    setActivePage(usuario.rol === 'vendedor' ? 'nueva-venta' : 'dashboard');
    setEstado('app');
    setMostrarLoginKiosco(false);
  };

  const cerrarSesion = () => {
    setUsuarioActual(null);
    setActivePage('dashboard');
    setMostrarLoginKiosco(false);
    setIaAbierta(false);
    setEstado('login');
  };

  const cambiarVista = (vista: string) => {
    setActivePage(vista);
  };

  // ===== RENDER POR ESTADO =====
  if (estado === 'cargando') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-blue-500/30 border-t-blue-500" />
          <p className="text-sm font-semibold text-slate-400">Cargando TodoenTalla…</p>
        </div>
      </div>
    );
  }

  if (estado === 'bienvenida') {
    return (
      <ThemeProvider>
        <WelcomeScreen
          onComenzarPrueba={comenzarPrueba}
          onActivarLicencia={irAActivar}
        />
      </ThemeProvider>
    );
  }

  if (estado === 'activar') {
    return (
      <ThemeProvider>
        <ActivarLicencia
          bloqueada={false}
          onActivar={async () => {
            await refrescarInfoLicencia();
            setEstado('login');
          }}
        />
      </ThemeProvider>
    );
  }

  if (estado === 'bloqueado') {
    return (
      <ThemeProvider>
        <ActivarLicencia
          bloqueada={true}
          onActivar={async () => {
            await refrescarInfoLicencia();
            setEstado('login');
          }}
        />
      </ThemeProvider>
    );
  }

  if (estado === 'login' || !usuarioActual) {
    if (prefs.kiosco.activo && !mostrarLoginKiosco) {
      return (
        <ThemeProvider>
          <Kiosco
            config={prefs.kiosco}
            onIniciarSesion={() => setMostrarLoginKiosco(true)}
          />
        </ThemeProvider>
      );
    }
    return (
      <ThemeProvider>
        <Login onLogin={handleLogin} />
      </ThemeProvider>
    );
  }

  // ===== ROUTING DE PANTALLAS (DENTRO DEL APP SHELL) =====
  const renderPage = () => {
    if (activePage === 'dashboard') return <Dashboard />;
    if (activePage === 'nueva-venta') return <NuevaVenta usuarioActual={usuarioActual} />;
    if (activePage === 'historial') return <HistorialVentas />;
    if (activePage === 'cierre') return <CierreCaja />;
    if (activePage === 'categorias') return <Categorias />;
    if (activePage === 'clientes') return <Clientes />;
    if (activePage === 'configuracion') return <Configuracion usuarioActual={usuarioActual} />;
    if (activePage === 'gastos') return <Gastos usuarioActual={usuarioActual} />;
    if (activePage === 'tasas') return <TasasCambio usuarioActual={usuarioActual} />;
    if (activePage === 'proveedores') return <Proveedores usuarioActual={usuarioActual} />;
    if (activePage === 'compras') return <Compras usuarioActual={usuarioActual} />;
    if (activePage === 'movimientos') return <MovimientosInventario />;
    if (activePage === 'puntos-venta') return <PuntosDeVenta usuarioActual={usuarioActual} />;
    if (activePage === 'transferencias') return <Transferencias usuarioActual={usuarioActual} />;
    if (activePage === 'etiquetas') return <Etiquetas />;
    if (activePage === 'conteo') return <ConteoFisico usuarioActual={usuarioActual} />;
    if (activePage === 'devoluciones') return <Devoluciones usuarioActual={usuarioActual} />;
    if (activePage === 'cotizaciones') return <Cotizaciones usuarioActual={usuarioActual} onIrAVista={cambiarVista} />;
    if (activePage === 'comisiones') return <Comisiones />;
    if (activePage === 'usuarios') return <Usuarios usuarioActual={usuarioActual} />;
    if (activePage === 'reportes') return <Reportes usuarioActual={usuarioActual} />;
    if (activePage === 'seguridad') return <Seguridad />;
    if (activePage === 'ficha-costo') return <FichaCosto />;
    if (activePage === 'mesas') return <Mesas usuarioActual={usuarioActual} />;
    if (activePage === 'kds') return <KDS />;
    if (activePage === 'gestion-mesas') return <GestionMesas />;
    if (activePage === 'ayuda') return <Ayuda />;
    if (activePage === 'Licencias') return <Licencias usuarioActual={usuarioActual} />;

    // Rutas de Administrador
    if (activePage === 'Sistemalicencias') {
      return (
        <SistemaLicencia
          onActivar={async () => {
            await refrescarInfoLicencia();
            setActivePage('dashboard');
          }}
        />
      );
    }

    if (activePage === 'centro-migracion') {
      return (
        <CentroMigracion
          usuarioActual={usuarioActual}
          onVolver={() => setActivePage('dashboard')}
        />
      );
    }

    // Placeholder
    return (
      <div className="animate-fade-in">
        <PageHeader
          title={pageTitle(activePage)}
          subtitle="Esta sección se implementará en las próximas fases"
        />
        <Card className="mt-4">
          <EmptyState
            icon={<Construction className="w-6 h-6" />}
            title="Próximamente"
            description="Esta pantalla se conectará a la lógica real en la siguiente fase del proyecto."
            action={
              <Button variant="secondary" onClick={() => setActivePage('dashboard')}>
                Volver al Dashboard
              </Button>
            }
          />
        </Card>
      </div>
    );
  };

  const esAdminOJefe = usuarioActual.rol === 'admin' || usuarioActual.rol === 'jefe';

  return (
    <ThemeProvider>
      <PuntoDeVentaProvider usuarioActual={usuarioActual}>
        <AppShell
          sidebar={
            <Sidebar
              activeId={activePage}
              onNavigate={cambiarVista}
              userRol={usuarioActual.rol}
              userName={usuarioActual.nombre}
              pdvNombre="Principal"
              onLogout={cerrarSesion}
            />
          }
          sidebarWidth="w-64"
        >
          {renderPage()}
        </AppShell>

        {/* Botón flotante de Clara */}
        {!iaAbierta && prefs.mostrarIA && esAdminOJefe && (
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              setIaAbierta(true);
            }}
            aria-label="Abrir Clara"
            className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 hover:bg-blue-700 text-2xl text-white shadow-lg transition-colors md:bottom-6 md:right-6"
          >
            🤖
          </button>
        )}

        {/* Panel de Clara IA */}
        {esAdminOJefe && (
          <ClaraIA
            usuarioActual={usuarioActual}
            abierto={iaAbierta}
            onCerrar={() => setIaAbierta(false)}
          />
        )}

        <ToastContainer />

        {(bateria.ahorroPorBateria || ahorroManual) && (
          <IndicadorAhorro
            nivel={bateria.nivel}
            soportado={bateria.soportado}
            manual={ahorroManual && !bateria.ahorroPorBateria}
            onDesactivar={
              ahorroManual
                ? () => {
                  setAhorroManual(false);
                  try {
                    localStorage.setItem('cc.modo-ahorro-manual', '0');
                  } catch {
                    /* noop */
                  }
                  window.dispatchEvent(new Event('cc-ahorro-cambiado'));
                }
                : undefined
            }
          />
        )}
      </PuntoDeVentaProvider>
    </ThemeProvider>
  );
}

function pageTitle(id: string): string {
  const titles: Record<string, string> = {
    proveedores: 'Proveedores',
    compras: 'Compras',
    movimientos: 'Movimientos de Inventario',
    transferencias: 'Transferencias',
    etiquetas: 'Etiquetas',
    conteo: 'Conteo Físico',
    devoluciones: 'Devoluciones',
    cotizaciones: 'Cotizaciones',
    comisiones: 'Comisiones',
    usuarios: 'Usuarios',
    seguridad: 'Seguridad / Logs',
    ayuda: 'Ayuda / Guía',
  };
  return titles[id] ?? 'Página';
}

export default App;