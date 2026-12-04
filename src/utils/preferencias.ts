/* Persisted values remain readable for old backups, but font size is now fixed
   so scaling rem-based layout unexpectedly cannot break screens. */
export function aplicarTamanoFuente(_tamano: TamanoFuente) {
    document.documentElement.style.fontSize = '16px';
}

/** Aplica el modo compacto (clase en el body) */
export function aplicarModoCompacto(activo: boolean) {
    if (activo) document.body.classList.add('modo-compacto');
    else document.body.classList.remove('modo-compacto');
}

/** Aplica animaciones on/off (clase en el body) */
export function aplicarAnimaciones(activas: boolean) {
    if (!activas) document.body.classList.add('sin-animaciones');
    else document.body.classList.remove('sin-animaciones');
}

/** Aplica TODAS las preferencias visuales al documento */
export function aplicarPreferenciasVisuales(prefs: Preferencias) {
    aplicarTamanoFuente(prefs.tamanoFuente);
    aplicarModoCompacto(prefs.modoCompacto);
    aplicarAnimaciones(prefs.animacionesActivas);
}
