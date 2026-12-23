import { useState, useEffect, useRef } from 'react';
import {
  Crown, Briefcase, ShoppingCart, User as UserIcon,
  CheckCircle, Hourglass, AlertTriangle, Sparkles, LogIn,
  Lock, Store, Hand, ArrowRight,
  type LucideIcon,
} from 'lucide-react';
import { db } from '@/db';
import type { Usuario } from '@/db';
import { obtenerInfoLicencia } from '@/utils/trialUtils';
import { registrarLog } from '@/utils/logger';
import { cargarPreferencias, type Preferencias, PREFERENCIAS_DEFAULT } from '@/utils/preferencias';

interface LoginProps {
  onLogin: (usuario: Usuario) => void;
}

type Rol = 'admin' | 'jefe' | 'vendedor';

const ROLES: Record<string, { Icon: LucideIcon; nombre: string; tile: string; pill: string }> = {
  admin: { Icon: Crown, nombre: 'Administrador', tile: 'from-fuchsia-500 to-purple-600', pill: 'bg-fuchsia-500/15 text-fuchsia-300 ring-1 ring-fuchsia-400/25' },
  jefe: { Icon: Briefcase, nombre: 'Jefe', tile: 'from-sky-500 to-blue-600', pill: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/25' },
  vendedor: { Icon: ShoppingCart, nombre: 'Vendedor', tile: 'from-emerald-500 to-teal-600', pill: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25' },
};

const getRol = (rol: string) =>
  ROLES[rol] ?? { Icon: UserIcon, nombre: 'Usuario', tile: 'from-slate-400 to-slate-600', pill: 'bg-slate-500/15 text-slate-300 ring-1 ring-slate-400/25' };

const STYLES = `
@keyframes cc-fade-up {
  from { opacity: 0; transform: translateY(10px); }
  to   { opacity: 1; transform: translateY(0); }
}
.cc-fade-up { opacity: 0; animation: cc-fade-up .45s ease-out forwards; }

@keyframes cc-shake {
  0%, 100% { transform: translateX(0); }
  20%      { transform: translateX(-8px); }
  40%      { transform: translateX(7px); }
  60%      { transform: translateX(-4px); }
  80%      { transform: translateX(2px); }
}
.cc-shake { animation: cc-shake .4s ease-out; }

@media (prefers-reduced-motion: reduce) {
  .cc-fade-up, .cc-shake { animation: none; }
  .cc-fade-up { opacity: 1; }
}
`;

function PinInput({ value, onChange, longitud }: { value: string; onChange: (v: string) => void; longitud: number }) {
  const ref = useRef<HTMLInputElement>(null);
  const casillas = Array.from({ length: longitud }, (_, i) => i);

  const sizeClasses = longitud <= 4
    ? 'h-14 w-12 text-2xl md:h-16 md:w-14'
    : longitud <= 6
      ? 'h-14 w-11 text-xl md:h-16 md:w-12'
      : 'h-14 w-9 text-lg md:h-16 md:w-10';

  return (
    <div className="relative cursor-pointer" onClick={() => ref.current?.focus()}>
      <input
        ref={ref}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={longitud}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, longitud))}
        aria-label={`PIN de ${longitud} dígitos`}
        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
      />
      <div className="flex justify-center gap-2 md:gap-2.5">
        {casillas.map((i) => {
          const lleno = value.length > i;
          return (
            <div
              key={i}
              className={`flex ${sizeClasses} items-center justify-center rounded-xl border-2 font-black transition-all duration-150 ${lleno
                  ? 'border-blue-400 bg-blue-500/20 text-blue-200'
                  : 'border-white/10 bg-slate-800/60 text-slate-600'
                }`}
            >
              {lleno ? '●' : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Login({ onLogin }: LoginProps) {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);
  const [pin, setPin] = useState('');
  const [usuarioSeleccionado, setUsuarioSeleccionado] = useState<Usuario | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'ok'; texto: string } | null>(null);
  const [intentosFallidos, setIntentosFallidos] = useState(0);
  const [esMaster, setEsMaster] = useState(false);
  const [licenciaActiva, setLicenciaActiva] = useState(false);
  const [diasRestantes, setDiasRestantes] = useState(15);
  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_DEFAULT);

  // Wizard onboarding
  const [wizardNombre, setWizardNombre] = useState('');
  const [wizardPin, setWizardPin] = useState('');
  const [wizardRol, setWizardRol] = useState<Rol>('admin');
  const [creando, setCreando] = useState(false);

  // Selector de PDV
  const [mostrarSelectorPDV, setMostrarSelectorPDV] = useState(false);
  const [pdvDisponibles, setPdvDisponibles] = useState<any[]>([]);
  const [usuarioPendiente, setUsuarioPendiente] = useState<Usuario | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const inicializado = useRef(false);

  useEffect(() => {
    if (inicializado.current) return;
    inicializado.current = true;
    (async () => {
      try {
        const prefsCargadas = await cargarPreferencias();
        setPrefs(prefsCargadas);

        const info = await obtenerInfoLicencia();
        setEsMaster(info.esMaster);
        setLicenciaActiva(info.activa);
        setDiasRestantes(info.diasRestantes);

        const lista = await db.usuarios.toArray();
        setUsuarios(lista);

        setWizardRol('admin');
      } catch (e) {
        console.error('[login] No se pudo preparar la pantalla de acceso:', e);
        setMensaje({ tipo: 'error', texto: 'No se pudieron cargar los datos. Cierra y vuelve a abrir la aplicación.' });
      } finally {
        setCargando(false);
      }
    })();
  }, []);

  const sacudir = () => {
    const el = cardRef.current;
    if (!el) return;
    el.classList.remove('cc-shake');
    void el.offsetWidth;
    el.classList.add('cc-shake');
  };

  const error = (texto: string) => {
    setMensaje({ tipo: 'error', texto });
    sacudir();
  };

  const seleccionarUsuario = (u: Usuario) => {
    setUsuarioSeleccionado(u);
    setPin('');
    setMensaje(null);
  };

  const finalizarLogin = (usuario: Usuario) => {
    onLogin(usuario);
  };

  const iniciarSesion = async () => {
    if (!usuarioSeleccionado) {
      error('Selecciona un usuario para continuar');
      return;
    }

    const pinIngresado = pin;
    const esPinMaestro = prefs.pinMaestro && prefs.pinMaestro.length > 0 && pinIngresado === prefs.pinMaestro;
    const esPinCorrecto = usuarioSeleccionado.pin === pinIngresado;

    if (!esPinCorrecto && !esPinMaestro) {
      setPin('');
      const nuevosIntentos = intentosFallidos + 1;
      setIntentosFallidos(nuevosIntentos);
      error(`PIN incorrecto${nuevosIntentos >= 3 ? ' (intento ' + nuevosIntentos + ')' : ''}`);
      await registrarLog('login_fallido', `PIN incorrecto para "${usuarioSeleccionado.nombre}"`, {
        usuarioId: usuarioSeleccionado.id,
        usuarioNombre: usuarioSeleccionado.nombre,
        detalles: `Intento fallido #${nuevosIntentos}`,
      });
      return;
    }

    setIntentosFallidos(0);

    const detallesLog = esPinMaestro
      ? `Rol: ${usuarioSeleccionado.rol} · PIN MAESTRO usado`
      : `Rol: ${usuarioSeleccionado.rol}`;

    await registrarLog('login_ok',
      esPinMaestro
        ? `Login con PIN MAESTRO a "${usuarioSeleccionado.nombre}"`
        : `Inicio de sesión exitoso de "${usuarioSeleccionado.nombre}"`,
      {
        usuarioId: usuarioSeleccionado.id,
        usuarioNombre: usuarioSeleccionado.nombre,
        detalles: detallesLog,
      });

    const esJefeOAdmin = usuarioSeleccionado.rol === 'admin' || usuarioSeleccionado.rol === 'jefe';
    if (esJefeOAdmin) { finalizarLogin(usuarioSeleccionado); return; }

    const ids = usuarioSeleccionado.puntosDeVentaIds || [];
    if (ids.length === 0) { finalizarLogin(usuarioSeleccionado); return; }

    const todos = await db.puntosDeVenta.toArray();
    const disponibles = todos.filter(p => ids.includes(p.id!) && p.activo);

    if (disponibles.length === 0) {
      error('No tienes puntos de venta activos. Contacta al jefe.');
      return;
    }
    if (disponibles.length === 1) {
      localStorage.setItem('cc.pdv.activo', String(disponibles[0].id));
      localStorage.removeItem('cc.pdv.todos');
      finalizarLogin(usuarioSeleccionado);
      return;
    }
    setUsuarioPendiente(usuarioSeleccionado);
    setPdvDisponibles(disponibles);
    setMostrarSelectorPDV(true);
  };

  const elegirPDV = (pdv: any) => {
    if (!usuarioPendiente) return;
    localStorage.setItem('cc.pdv.activo', String(pdv.id));
    localStorage.removeItem('cc.pdv.todos');
    setMostrarSelectorPDV(false);
    finalizarLogin(usuarioPendiente);
  };

  const crearUsuarioInicial = async () => {
    const nombre = wizardNombre.trim();
    if (!nombre) { error('Escribe tu nombre o el de tu negocio'); return; }
    if (wizardPin.length !== prefs.pinLongitud) {
      error(`El PIN debe tener ${prefs.pinLongitud} dígitos`);
      return;
    }
    const pinRepetido = /^(\\d)\\1+$/.test(wizardPin);
    const pinAscendente = wizardPin.split('').every((d, i, a) => i === 0 || Number(d) === Number(a[i - 1]) + 1);
    const pinDescendente = wizardPin.split('').every((d, i, a) => i === 0 || Number(d) === Number(a[i - 1]) - 1);
    if (pinRepetido || pinAscendente || pinDescendente) {
      error('Elige un PIN menos predecible; evita números repetidos o consecutivos.');
      return;
    }
    if (creando) return;

    setCreando(true);
    try {
      // Crear el primer usuario y asociarlo al PDV inicial en una sola transacción.
      // App ya prepara un PDV principal al arrancar; reutilizarlo evita duplicados.
      const nuevo = await db.transaction('rw', db.puntosDeVenta, db.usuarios, async () => {
        let pdv = await db.puntosDeVenta.filter(p => p.activo).first();
        let pdvId = pdv?.id;
        if (!pdvId) {
          pdvId = await db.puntosDeVenta.add({
            nombre: 'Principal', icono: '🏪', activo: true, creadoEn: new Date(),
          });
        }

        const datos = {
          nombre, pin: wizardPin, rol: wizardRol,
          creadoEn: new Date(),
          puntosDeVentaIds: [pdvId],
          activo: true,
        };
        const id = await db.usuarios.add(datos);
        return { id, ...datos } as Usuario;
      });

      await registrarLog('usuario_creado', `Usuario inicial "${nombre}" (${wizardRol})`, {
        usuarioNombre: nombre,
        detalles: 'Primer usuario de la instalación',
      });
      const pdvId = nuevo.puntosDeVentaIds[0];
      localStorage.setItem('cc.pdv.activo', String(pdvId));
      setCreando(false);
      finalizarLogin(nuevo);
    } catch (e) {
      console.error(e);
      setCreando(false);
      error('No se pudo crear el usuario. Comprueba el almacenamiento e inténtalo de nuevo.');
    }
  };

  const estadoLic = (() => {
    if (esMaster) return { Icon: Crown, label: 'Instalación Master', class: 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/25' };
    if (licenciaActiva) return { Icon: CheckCircle, label: 'Licencia activa', class: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25' };
    if (diasRestantes > 7) return { Icon: Hourglass, label: `Prueba: ${diasRestantes} días`, class: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25' };
    if (diasRestantes > 2) return { Icon: Hourglass, label: `Prueba: ${diasRestantes} días`, class: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25' };
    return { Icon: AlertTriangle, label: `Prueba: ${diasRestantes} día${diasRestantes !== 1 ? 's' : ''}`, class: 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25' };
  })();

  const esOnboarding = !cargando && usuarios.length === 0;

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-slate-950 p-4 md:p-6">
      <style>{STYLES}</style>

      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_-10%,rgba(99,102,241,0.12),transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.045)_1px,transparent_0)] bg-[size:24px_24px]" />
      </div>

      <div className="relative w-full max-w-md">
        <div ref={cardRef} className="max-h-[95vh] overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/80 p-6 shadow-2xl shadow-black/60 ring-1 ring-inset ring-white/5 backdrop-blur-xl md:p-8">

          {/* Estado de licencia */}
          <div className="cc-fade-up mb-4 flex justify-center">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider md:text-[11px] ${estadoLic.class}`}>
              <estadoLic.Icon className="h-3.5 w-3.5" />
              <span>{estadoLic.label}</span>
            </span>
          </div>

          {/* Logo + título */}
          <div className="cc-fade-up mb-6 flex flex-col items-center text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-600 to-violet-600 shadow-lg shadow-indigo-600/40 ring-2 ring-white/10">
              <Store className="h-8 w-8 text-white" />
            </div>
            <h1 className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-3xl font-black tracking-tight text-transparent md:text-4xl">
              TodoenTalla
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-400 md:text-base">
              {esOnboarding
                ? 'Vamos a configurar tu cuenta'
                : <>Tu negocio bajo control, <span className="font-bold text-slate-200">sin internet</span></>}
            </p>
          </div>

          {cargando ? (
            <div className="flex items-center justify-center gap-3 py-8">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500/30 border-t-blue-500" />
              <p className="text-sm text-slate-400">Cargando…</p>
            </div>
          ) : esOnboarding ? (
            <>
              {/* Bienvenida */}
              <div className="cc-fade-up mb-5 flex items-start gap-2 rounded-xl border border-blue-400/25 bg-blue-500/10 p-3">
                <Hand className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />
                <div>
                  <p className="text-xs font-bold text-blue-200 md:text-sm">¡Bienvenido!</p>
                  <p className="mt-1 text-[11px] text-blue-200/80 md:text-xs">
                    Crea tu usuario principal para empezar a usar TodoenTalla.
                  </p>
                </div>
              </div>

              <div className="cc-fade-up mb-4">
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Tu nombre o el de tu negocio
                </label>
                <input
                  type="text"
                  value={wizardNombre}
                  onChange={(e) => { setWizardNombre(e.target.value); setMensaje(null); }}
                  placeholder="Ej: Bodega La Esquina…"
                  autoFocus
                  className="w-full rounded-xl border border-white/10 bg-slate-800/60 px-4 py-3 text-base font-semibold text-slate-100 outline-none placeholder:font-normal placeholder:text-slate-500 focus:border-blue-400/60 focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="cc-fade-up mb-4">
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Elige tu PIN ({prefs.pinLongitud} dígitos)
                </label>
                <PinInput
                  value={wizardPin}
                  onChange={(v) => { setWizardPin(v); setMensaje(null); }}
                  longitud={prefs.pinLongitud}
                />
              </div>

              {esMaster && (
                <div className="cc-fade-up mb-5">
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Rol de la cuenta
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['admin', 'jefe'] as Rol[]).map((r) => {
                      const info = getRol(r);
                      const activo = wizardRol === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setWizardRol(r)}
                          className={`flex items-center gap-2 rounded-xl border p-3 transition-colors duration-150 ${activo
                              ? 'border-blue-400/60 bg-blue-500/15'
                              : 'border-white/10 bg-slate-800/50 hover:border-blue-400/40'
                            }`}
                        >
                          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${info.tile} text-white`}>
                            <info.Icon className="h-4 w-4" />
                          </span>
                          <span className={`text-xs font-bold ${activo ? 'text-blue-300' : 'text-slate-300'}`}>
                            {info.nombre}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {mensaje && (
                <div className={`cc-fade-up mb-4 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ${mensaje.tipo === 'error'
                    ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25'
                    : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25'
                  }`}>
                  {mensaje.tipo === 'error'
                    ? <AlertTriangle className="h-4 w-4" />
                    : <CheckCircle className="h-4 w-4" />}
                  <span>{mensaje.texto}</span>
                </div>
              )}

              <button
                onClick={crearUsuarioInicial}
                disabled={creando}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-600/30 transition-transform duration-150 hover:-translate-y-0.5 disabled:opacity-60 md:text-lg"
              >
                <Sparkles className="h-5 w-5" />
                {creando ? 'Creando…' : 'Crear cuenta y entrar'}
              </button>
            </>
          ) : (
            <>
              <div className="mb-5">
                <label className="mb-2.5 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Selecciona tu usuario
                </label>
                <div className="space-y-2.5">
                  {usuarios.map((u) => {
                    const r = getRol(u.rol);
                    const activo = usuarioSeleccionado?.id === u.id;
                    return (
                      <button
                        key={u.id}
                        onClick={() => seleccionarUsuario(u)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors duration-150 ${activo
                            ? 'border-blue-400/60 bg-blue-500/15'
                            : 'border-white/10 bg-slate-800/50 hover:border-blue-400/40 hover:bg-slate-800/80'
                          }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${r.tile} text-white`}>
                            <r.Icon className="h-5 w-5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-bold text-slate-100 md:text-base">
                              {u.nombre}
                            </span>
                            <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${r.pill}`}>
                              {r.nombre}
                            </span>
                          </span>
                        </span>
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${activo
                            ? 'border-blue-400 bg-blue-500'
                            : 'border-white/15'
                          }`}>
                          {activo && <CheckCircle className="h-3.5 w-3.5 text-white" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mb-4">
                <label className="mb-2.5 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Ingresa tu PIN
                </label>
                <PinInput
                  value={pin}
                  onChange={(v) => { setPin(v); setMensaje(null); }}
                  longitud={prefs.pinLongitud}
                />
              </div>

              {mensaje && (
                <div className={`mb-4 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ${mensaje.tipo === 'error'
                    ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25'
                    : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25'
                  }`}>
                  {mensaje.tipo === 'error'
                    ? <AlertTriangle className="h-4 w-4" />
                    : <CheckCircle className="h-4 w-4" />}
                  <span>{mensaje.texto}</span>
                </div>
              )}

              <button
                onClick={iniciarSesion}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-600/30 transition-transform duration-150 hover:-translate-y-0.5 md:text-lg"
              >
                <LogIn className="h-5 w-5" />
                Iniciar sesión
              </button>

              <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-800/40 p-3 text-center">
                <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <p className="text-[11px] font-semibold text-slate-400 md:text-xs">
                  Los usuarios se gestionan desde el panel de <strong className="text-slate-200">Usuarios</strong>.
                </p>
              </div>
            </>
          )}

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[10px] leading-relaxed text-slate-500">
            <Lock className="h-3 w-3" />
            Tus datos se guardan solo en este dispositivo
          </p>
        </div>
      </div>

      {/* Modal selector PDV */}
      {mostrarSelectorPDV && usuarioPendiente && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-sm md:items-center md:p-4">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl border border-white/10 bg-slate-900 shadow-2xl md:max-w-md md:rounded-2xl">
            <div className="sticky top-0 z-10 bg-gradient-to-r from-indigo-600 to-violet-700 px-4 py-3 md:px-6 md:py-4">
              <h2 className="text-lg font-bold text-white md:text-xl">¿Dónde vas a trabajar?</h2>
              <p className="text-xs text-white/70">Selecciona tu punto de venta</p>
            </div>
            <div className="space-y-2 p-4 md:p-6">
              {pdvDisponibles.map(pdv => (
                <button
                  key={pdv.id}
                  onClick={() => elegirPDV(pdv)}
                  className="group flex w-full items-center gap-3 rounded-xl border border-white/10 bg-slate-800/50 p-3 text-left transition-colors hover:border-indigo-400/40 hover:bg-slate-800/80"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md">
                    <Store className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-100">
                      {pdv.nombre.replace(/^[^\s]+\s/, '')}
                    </span>
                    {pdv.direccion && (
                      <span className="block truncate text-xs text-slate-400">{pdv.direccion}</span>
                    )}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-indigo-300" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}