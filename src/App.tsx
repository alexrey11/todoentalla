import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Construction } from 'lucide-react';

// Capacitor
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

// Utils de arranque
import { runAutoBackup } from './utils/autoBackup';
import { updateAppStateOnBoot } from './utils/appState';
import { restaurarUltimoBackup } from './utils/restoreBackup';
import { toast } from './utils/toast';

// Providers (eager — se usan en toda la app)
import { ThemeProvider } from './ThemeContext';
import { PuntoDeVentaProvider } from './contexts/PuntoDeVentaContext';

// Layout (eager — se renderizan en cada página)
import { AppShell } from './layout/AppShell';
import { Sidebar } from './layout/Sidebar';
import { PageHeader } from './layout/PageHeader';
import { NotificationProvider } from './contexts/NotificationContext';
import { recargarUnidadesCache } from './db';

// ============ LAZY: Pantallas ============
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const NuevaVenta = lazy(() => import('./pages/NuevaVenta').then(m => ({ default: m.NuevaVenta })));
const CierreCaja = lazy(() => import('./pages/CierreCaja').then(m => ({ default: m.CierreCaja })));
const Categorias = lazy(() => import('./pages/Categorias').then(m => ({ default: m.Categorias })));
const Clientes = lazy(() => import('./pages/Clientes').then(m => ({ default: m.Clientes })));
const HistorialVentas = lazy(() => import('./pages/HistorialVentas').then(m => ({ default: m.HistorialVentas })));
const Configuracion = lazy(() => import('./pages/Configuracion').then(m => ({ default: m.Configuracion })));
const Gastos = lazy(() => import('./pages/Gastos').then(m => ({ default: m.Gastos })));
const TasasCambio = lazy(() => import('./pages/TasasCambio').then(m => ({ default: m.TasasCambio })));
const PuntosDeVenta = lazy(() => import('./pages/PuntosDeVenta').then(m => ({ default: m.PuntosDeVenta })));
const Reportes = lazy(() => import('./pages/Reportes').then(m => ({ default: m.Reportes })));
const Compras = lazy(() => import('./pages/Compras').then(m => ({ default: m.Compras })));
const MovimientosInventario = lazy(() => import('./pages/MovimientosInventario').then(m => ({ default: m.MovimientosInventario })));
const Proveedores = lazy(() => import('./pages/Proveedores').then(m => ({ default: m.Proveedores })));
const Transferencias = lazy(() => import('./pages/Transferencias').then(m => ({ default: m.Transferencias })));
const Etiquetas = lazy(() => import('./pages/Etiquetas').then(m => ({ default: m.Etiquetas })));
const ConteoFisico = lazy(() => import('./pages/ConteoFisico').then(m => ({ default: m.ConteoFisico })));
const Cotizaciones = lazy(() => import('./pages/Cotizaciones').then(m => ({ default: m.Cotizaciones })));
const Devoluciones = lazy(() => import('./pages/Devoluciones').then(m => ({ default: m.Devoluciones })));
const Comisiones = lazy(() => import('./pages/Comisiones').then(m => ({ default: m.Comisiones })));
const Usuarios = lazy(() => import('./pages/Usuarios').then(m => ({ default: m.Usuarios })));
const FichaCosto = lazy(() => import('./pages/FichaCosto').then(m => ({ default: m.FichaCosto })));
const Seguridad = lazy(() => import('./pages/Seguridad').then(m => ({ default: m.Seguridad })));
const Ayuda = lazy(() => import('./pages/Ayuda').then(m => ({ default: m.Ayuda })));
const Mesas = lazy(() => import('./pages/Mesas').then(m => ({ default: m.Mesas })));
const KDS = lazy(() => import('./pages/KDS').then(m => ({ default: m.KDS })));
const GestionMesas = lazy(() => import('./pages/GestionMesas').then(m => ({ default: m.GestionMesas })));
const Licencias = lazy(() => import('./pages/Licencias'));
const CentroMigracion = lazy(() => import('./pages/migracion/CentroMigracion'));

// ============ LAZY: Heredados ============
const WelcomeScreen = lazy(() => import('./pages/WelcomeScreen'));
const ActivarLicencia = lazy(() => import('./pages/ActivarLicencia'));
const Kiosco = lazy(() => import('./pages/Kiosco'));
const ClaraIA = lazy(() => import('./pages/ClaraIA'));
const SistemaLicencia = lazy(() => import('./pages/SistemaLicencia'));

// ============ EAGER: compartidos ============
import { Card, Button, EmptyState } from './components/ui';
import ToastContainer from './components/ToastContainer';
import IndicadorAhorro from './components/IndicadorAhorro';

// ============ Hooks y utils ============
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

type EstadoApp = 'cargando' | 'bienvenida' | 'activar' | 'login' | 'bloqueado' | 'app';

// Fallback mientras carga un chunk lazy
function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
    </div>
  );
}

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

  // Camino C: cuántos items hay en el carrito (para confirmar al cerrar)
  const [carritoCount, setCarritoCount] = useState(0);

  // 🔋 Modo ahorro
  const bateria = useBateria();
  const [ahorroManual, setAhorroManual] = useState(() => {
    try { return localStorage.getItem('cc.modo-ahorro-manual') === '1'; } catch { return false; }
  });

  const timeoutRef = useRef<number | null>(null);

  // ===== ARRANQUE =====
  useEffect(() => {
    (async () => {
      // 0) ¿Es una actualización? ¿Hay que restaurar backup?
      let restoreInfo: { ok: boolean; archivo?: string; error?: string } | null = null;
      try {
        const state = await updateAppStateOnBoot();

        // Contar datos "reales" (productos, ventas, clientes) que el seed NO crea.
        const totalProductos = await db.productos.count();
        const totalVentas = await db.ventas.count();
        const totalClientes = await db.clientes.count();
        const baseDeDatosVacia = totalProductos === 0 && totalVentas === 0 && totalClientes === 0;

        // Restauramos si:
        //  - Es un update conocido con DB vacía (state.isUpdate && vacía)
        //  - O es el primer arranque tras actualizar a esta versión (sin estado
        //    previo) y la DB está vacía (podría ser update desde versión antigua)
        const debeIntentarRestaurar =
          baseDeDatosVacia && (state.isUpdate || !state.hadPreviousState);

        if (debeIntentarRestaurar) {
          console.warn('[update] Base de datos vacía tras arranque. Buscando backup...');
          restoreInfo = await restaurarUltimoBackup();
          if (restoreInfo.ok) {
            console.log('[update] Backup restaurado:', restoreInfo.archivo);
          } else {
            console.warn('[update] No se pudo restaurar:', restoreInfo.error);
          }
        }
      } catch (e) {
        console.warn('[update] Error en verificación:', e);
      }
      await recargarUnidadesCache();
      // 1) Seed inicial (solo actuará si la DB sigue vacía tras el intento de restauración)
      try {
        let pdvs = await db.puntosDeVenta.toArray();
        let pdvId: number;
        if (pdvs.length === 0) {
          pdvId = await db.puntosDeVenta.add({
            nombre: 'Principal', icono: '🏪', activo: true, creadoEn: new Date(),
          });
        } else {
          pdvId = pdvs[0].id!;
        }
        const cats = await db.categorias.toArray();
        if (cats.length === 0) {
          await db.categorias.add({
            puntoDeVentaId: pdvId, nombre: 'General',
            descripcion: 'Categoría por defecto', creadoEn: new Date(),
          });
        }
        // No crear credenciales por defecto. El primer usuario se configura
        // desde el asistente de bienvenida/login para evitar accesos conocidos.
      } catch (e) {
        console.error('[seed] Error:', e);
      }

      // 2) Auto-backup semanal (silencioso)
      runAutoBackup().catch(() => { /* noop */ });

      // 3) Arranque normal
      const p = await cargarPreferencias();
      setPrefs(p);
      aplicarPreferenciasVisuales(p);

      const esPrimera = await esPrimeraInstalacion();
      if (esPrimera) {
        setEstado('bienvenida');
      } else {
        const info = await obtenerInfoLicencia();
        setEsMaster(info.esMaster);
        setLicenciaActiva(info.activa);
        setDiasRestantes(info.diasRestantes);

        if (info.activa) {
          setEstado('login');
        } else {
          setEstado(info.activa || (info.trialIniciado && info.diasRestantes > 0) ? 'login' : 'bloqueado');
        }
      }

      // 4) Avisar al usuario si hubo restauración (delay para que monte ToastContainer)
      if (restoreInfo) {
        setTimeout(() => {
          if (restoreInfo!.ok) {
            toast.ok(
              'Datos restaurados',
              `Se recuperó el backup "${restoreInfo!.archivo}"`
            );
          } else {
            toast.warn(
              'No se pudo restaurar',
              restoreInfo!.error ?? 'Importa tu backup manualmente desde Configuración'
            );
          }
        }, 1500);
      }
    })();
  }, []);
  // Recargar unidades globales
  useEffect(() => {
    const reload = () => recargarUnidadesCache();
    window.addEventListener('unidades-cambiadas', reload);
    return () => window.removeEventListener('unidades-cambiadas', reload);
  }, []);
  // ===== APLICAR PREFERENCIAS VISUALES =====
  useEffect(() => {
    aplicarPreferenciasVisuales(prefs);
  }, [prefs]);

  // ===== ESCUCHAR CAMBIOS DE PREFERENCIAS =====
  useEffect(() => {
    const handler = (e: any) => { if (e?.detail) setPrefs(e.detail); };
    window.addEventListener('preferencias-cambiadas', handler);
    return () => window.removeEventListener('preferencias-cambiadas', handler);
  }, []);

  // ===== MODO AHORRO =====
  useEffect(() => {
    modoAhorro.set(ahorroManual || bateria.ahorroPorBateria);
  }, [ahorroManual, bateria.ahorroPorBateria]);

  useEffect(() => {
    const handler = () => {
      try {
        const saved = localStorage.getItem('cc.modo-ahorro-manual') === '1';
        if (saved !== ahorroManual) setAhorroManual(saved);
      } catch { /* noop */ }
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

    const limpiar = () => { if (timeoutRef.current) clearTimeout(timeoutRef.current); };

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

  // ===== VENCIMIENTO EN TIEMPO DE EJECUCIÓN =====
  // No mantener una sesión abierta indefinidamente si vence el plan o la prueba.
  useEffect(() => {
    if (!usuarioActual || estado !== 'app') return;

    let comprobando = false;
    const comprobarAcceso = async () => {
      if (comprobando) return;
      comprobando = true;
      try {
        const info = await obtenerInfoLicencia();
        const puedeContinuar = info.activa || (info.trialIniciado && info.diasRestantes > 0);
        if (!puedeContinuar) {
          setUsuarioActual(null);
          setActivePage('dashboard');
          setMostrarLoginKiosco(false);
          setEstado('bloqueado');
        }
      } catch (error) {
        // Un fallo temporal de lectura no debe cerrar la sesión de forma inesperada.
        console.warn('[licencia] No se pudo comprobar el vencimiento:', error);
      } finally {
        comprobando = false;
      }
    };

    void comprobarAcceso();
    const intervalo = window.setInterval(comprobarAcceso, 60_000);
    return () => window.clearInterval(intervalo);
  }, [usuarioActual, estado]);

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

  // ===== Camino C: escuchar cambios del carrito =====
  useEffect(() => {
    const handler = (e: Event) => {
      const count = (e as CustomEvent<{ count: number }>).detail?.count ?? 0;
      setCarritoCount(count);
    };
    window.addEventListener('carrito-actualizado', handler);
    return () => window.removeEventListener('carrito-actualizado', handler);
  }, []);

  // ===== BOTÓN ATRÁS DE ANDROID =====
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let handle: { remove: () => void } | null = null;
    let cancelled = false;

    (async () => {
      const h = await CapacitorApp.addListener('backButton', () => {
        // 1) Menú móvil abierto → cerrarlo
        const mobileMenu = document.getElementById('mobile-navigation');
        if (mobileMenu) {
          const closeBtn = mobileMenu.querySelector<HTMLButtonElement>('[aria-label="Cerrar menú"]');
          closeBtn?.click();
          return;
        }

        // 2) Diálogo modal abierto → cerrarlo
        const dialogClose = document.querySelector<HTMLButtonElement>(
          '[role="dialog"][aria-modal="true"] button[aria-label="Cerrar ventana"]'
        );
        if (dialogClose) {
          dialogClose.click();
          return;
        }

        // 3) Pre-login → salir
        if (estado !== 'app' || !usuarioActual) {
          CapacitorApp.exitApp();
          return;
        }

        // 4) Vista secundaria → volver a home del rol
        const home = usuarioActual.rol === 'vendedor' ? 'nueva-venta' : 'dashboard';
        if (activePage !== home) {
          setActivePage(home);
          return;
        }

        // 5) Ya en home, pero hay carrito con items → confirmar
        if (carritoCount > 0) {
          const ok = window.confirm(
            `Tienes ${carritoCount} producto${carritoCount !== 1 ? 's' : ''} en el carrito. ¿Cerrar la app de todos modos?`
          );
          if (!ok) return;
        }

        // 6) Salir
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
  }, [estado, activePage, usuarioActual, carritoCount]);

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
    setCarritoCount(0);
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
        <NotificationProvider>
          <Suspense fallback={<PageLoader />}>
            <WelcomeScreen
              onComenzarPrueba={comenzarPrueba}
              onActivarLicencia={irAActivar}
            />
          </Suspense>
          <ToastContainer />
        </NotificationProvider>
      </ThemeProvider>
    );
  }

  if (estado === 'activar') {
    return (
      <ThemeProvider>
        <NotificationProvider>
          <Suspense fallback={<PageLoader />}>
            <ActivarLicencia
              bloqueada={false}
              onVolver={() => setEstado('bienvenida')}
              onActivar={async () => {
                await refrescarInfoLicencia();
                setEstado('login');
              }}
            />
          </Suspense>
          <ToastContainer />
        </NotificationProvider>
      </ThemeProvider>
    );
  }

  if (estado === 'bloqueado') {
    return (
      <ThemeProvider>
        <NotificationProvider>
          <Suspense fallback={<PageLoader />}>
            <ActivarLicencia
              bloqueada={true}
              onActivar={async () => {
                await refrescarInfoLicencia();
                setEstado('login');
              }}
            />
          </Suspense>
          <ToastContainer />
        </NotificationProvider>
      </ThemeProvider>
    );
  }

  if (estado === 'login' || !usuarioActual) {
    if (prefs.kiosco.activo && !mostrarLoginKiosco) {
      return (
        <ThemeProvider>
          <NotificationProvider>
            <Suspense fallback={<PageLoader />}>
              <Kiosco
                config={prefs.kiosco}
                onIniciarSesion={() => setMostrarLoginKiosco(true)}
              />
            </Suspense>
            <ToastContainer />
          </NotificationProvider>
        </ThemeProvider>
      );
    }
    return (
      <ThemeProvider>
        <NotificationProvider>
          <Suspense fallback={<PageLoader />}>
            <Login onLogin={handleLogin} />
          </Suspense>
          <ToastContainer />
        </NotificationProvider>
      </ThemeProvider>
    );
  }

  // ===== ROUTING DE PANTALLAS (DENTRO DEL APP SHELL) =====
  const renderPage = () => {
    if (activePage === 'dashboard') return <Dashboard />;
    if (activePage === 'nueva-venta') return <NuevaVenta usuarioActual={usuarioActual} />;
    if (activePage === 'historial') return <HistorialVentas usuarioActual={usuarioActual} />;
    if (activePage === 'cierre') return <CierreCaja usuarioActual={usuarioActual} />;
    if (activePage === 'categorias') return <Categorias />;
    if (activePage === 'clientes') return <Clientes usuarioActual={usuarioActual} />;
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
          <Suspense fallback={<PageLoader />}>
            {renderPage()}
          </Suspense>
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
          <Suspense fallback={null}>
            <ClaraIA
              usuarioActual={usuarioActual}
              abierto={iaAbierta}
              onCerrar={() => setIaAbierta(false)}
            />
          </Suspense>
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