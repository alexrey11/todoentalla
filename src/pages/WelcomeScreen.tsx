import {
    ShoppingCart, Package, Users, BarChart3, WifiOff,
    Gift, KeyRound, ArrowRight, Database, Sparkles,
} from 'lucide-react';

interface WelcomeScreenProps {
    onComenzarPrueba: () => void;
    onActivarLicencia: () => void;
}

const FEATURES = [
    { Icon: ShoppingCart, title: 'Ventas rápidas', desc: 'Cobra en segundos con carrito', tile: 'from-sky-500 to-blue-600' },
    { Icon: Package, title: 'Inventario', desc: 'Stock y precios siempre al día', tile: 'from-violet-500 to-purple-600' },
    { Icon: Users, title: 'Clientes y fiados', desc: 'Quién te debe y cuánto, claro', tile: 'from-amber-500 to-orange-600' },
    { Icon: BarChart3, title: 'Reportes', desc: 'Ganancias reales, sin calcular', tile: 'from-emerald-500 to-teal-600' },
];

const STYLES = `
@keyframes cc-fade-up {
  from { opacity: 0; transform: translateY(10px); }
  to   { opacity: 1; transform: translateY(0); }
}
.cc-fade-up { opacity: 0; animation: cc-fade-up .45s ease-out forwards; }
@media (prefers-reduced-motion: reduce) {
  .cc-fade-up { opacity: 1; animation: none; }
}
`;

export default function WelcomeScreen({ onComenzarPrueba, onActivarLicencia }: WelcomeScreenProps) {
    return (
        <div className="relative flex cc-welcome-screen relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-slate-950 p-3 sm:p-4 md:p-6">
            <style>{STYLES}</style>

            {/* Fondo: dot-grid + radial suave */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_-10%,rgba(99,102,241,0.12),transparent_55%)]" />
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.045)_1px,transparent_0)] bg-[size:24px_24px]" />
            </div>

            <div className="cc-welcome-wrap relative w-full max-w-md">
                <div className="cc-welcome-card max-h-[95vh] overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/80 p-5 sm:p-6 shadow-2xl shadow-black/60 ring-1 ring-inset ring-white/5 backdrop-blur-xl md:p-8">

                    {/* Badge de oferta */}
                    <div className="cc-fade-up mb-5 flex justify-center">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                            <span className="relative flex h-1.5 w-1.5">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-amber-400" />
                            </span>
                            CONFIGURACIÓN INICIAL EN MINUTOS
                        </span>
                    </div>

                    {/* Logo */}
                    <div className="cc-fade-up mb-5 flex justify-center" style={{ animationDelay: '0.05s' }}>
                        <div className="cc-brand-mark flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-600 to-violet-600 shadow-lg shadow-indigo-600/40 ring-2 ring-white/10">
                            <Database className="h-8 w-8 text-white" />
                        </div>
                    </div>

                    {/* Título */}
                    <div className="cc-fade-up mb-6 text-center" style={{ animationDelay: '0.1s' }}>
                        <h1 className="cc-brand-title bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-4xl font-black tracking-tight text-transparent md:text-5xl">
                            TodoenTalla
                        </h1>
                        <p className="mt-2 text-base font-medium text-slate-400 md:text-lg">
                            Tu negocio, siempre en orden.{' '}
                            <span className="font-bold text-slate-200">Aunque no haya internet.</span>
                        </p>
                    </div>

                    {/* Beneficios */}
                    <div className="mb-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {FEATURES.map((f, i) => (
                            <div
                                key={f.title}
                                className="cc-feature-card cc-fade-up group flex items-center gap-3 rounded-xl border border-white/10 bg-slate-800/40 p-3 transition-colors duration-150 hover:border-blue-400/40 hover:bg-slate-800/70"
                                style={{ animationDelay: `${0.15 + i * 0.06}s` }}
                            >
                                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${f.tile} text-white shadow-sm transition-transform duration-200 group-hover:scale-110`}>
                                    <f.Icon className="h-5 w-5" />
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-sm font-bold text-slate-100">{f.title}</span>
                                    <span className="block truncate text-xs text-slate-400">{f.desc}</span>
                                </span>
                            </div>
                        ))}
                    </div>

                    {/* Sellos de confianza */}
                    <div
                        className="cc-fade-up mb-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-white/10 bg-slate-800/30 px-4 py-3 text-[11px] font-semibold text-slate-300 md:text-xs"
                        style={{ animationDelay: '0.4s' }}
                    >
                        <span className="flex items-center gap-1.5"><KeyRound className="h-3.5 w-3.5 text-emerald-400" /> Activación por código</span>
                        <span className="h-3 w-px bg-white/10" />
                        <span className="flex items-center gap-1.5"><WifiOff className="h-3.5 w-3.5 text-emerald-400" /> Sin internet</span>
                        <span className="h-3 w-px bg-white/10" />
                        <span className="flex items-center gap-1.5"><Database className="h-3.5 w-3.5 text-emerald-400" /> Datos en tu dispositivo</span>
                    </div>

                    {/* CTA principal */}
                    <div className="cc-fade-up" style={{ animationDelay: '0.45s' }}>
                        <button
                            onClick={onComenzarPrueba}
                            className="cc-primary-button group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-indigo-600/30 transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] md:text-lg"
                        >
                            <Gift className="h-5 w-5" />
                            Comenzar prueba gratis de 15 días
                            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </button>

                        <p className="mt-2.5 text-center text-[11px] font-medium text-slate-500 md:text-xs">
                            Sin tarjeta de crédito · Instalación en 1 minuto · Tus datos son tuyos
                        </p>
                    </div>

                    {/* Separador */}
                    <div className="cc-fade-up my-5 flex items-center gap-3" style={{ animationDelay: '0.5s' }}>
                        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/10" />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">o</span>
                        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/10" />
                    </div>

                    {/* CTA secundario */}
                    <button
                        onClick={onActivarLicencia}
                        className="cc-fade-up flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-800/50 px-6 py-3 text-sm font-bold text-slate-200 transition-colors duration-150 hover:border-blue-400/50 hover:bg-blue-500/10 hover:text-blue-300 md:text-base"
                        style={{ animationDelay: '0.55s' }}
                    >
                        <KeyRound className="h-4 w-4" />
                        Ya tengo un código de licencia
                    </button>

                    {/* Nota de confianza sin métricas promocionales no verificadas */}
                    <div
                        className="cc-fade-up mt-6 rounded-xl border border-white/10 bg-slate-800/30 px-4 py-3 text-center"
                        style={{ animationDelay: '0.6s' }}
                    >
                        <p className="text-xs font-semibold text-slate-300">
                            Empieza con tu primer punto de venta y configura tu negocio paso a paso.
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                            No necesitas crear una cuenta en la nube para comenzar.
                        </p>
                    </div>

                    <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[10px] leading-relaxed text-slate-500">
                        <Sparkles className="h-3 w-3" />
                        Funciona sin conexión · Tus datos se guardan en tu dispositivo
                    </p>
                </div>
            </div>
        </div>
    );
}