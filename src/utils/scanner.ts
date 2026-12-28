// Escáneres USB y Bluetooth HID (keyboard wedge).
// El lector se comporta como teclado y normalmente termina cada lectura con Enter.

let buffer = '';
let ultimaTeclaTiempo = 0;
let ultimoCaracterTiempo = 0;
let secuenciaRapida = true;
let campoEditableOrigen: HTMLInputElement | HTMLTextAreaElement | null = null;
let valorOriginalCampo = '';

const VELOCIDAD_MINIMA_MS = 50;
const PAUSA_REINICIO_MS = 100;
const MIN_CODIGO = 3;
const MAX_CODIGO = 128;

export interface ScannerListener {
  (codigo: string): void;
}

let listeners: ScannerListener[] = [];
let handlerActivo: ((e: KeyboardEvent) => void) | null = null;
let campoCaptura: HTMLInputElement | null = null;
let escuchaRefCount = 0;

export function onScanBluetooth(callback: ScannerListener): () => void {
  listeners.push(callback);
  return () => {
    listeners = listeners.filter((listener) => listener !== callback);
  };
}

function limpiarBuffer(): void {
  buffer = '';
  ultimaTeclaTiempo = 0;
  ultimoCaracterTiempo = 0;
  secuenciaRapida = true;
  campoEditableOrigen = null;
  valorOriginalCampo = '';
}

function notificarCodigo(codigo: string): void {
  const limpio = codigo.trim();
  if (limpio.length < MIN_CODIGO || limpio.length > MAX_CODIGO) return;
  [...listeners].forEach((listener) => {
    try {
      listener(limpio);
    } catch (error) {
      console.error('[scanner] Error en el receptor del código:', error);
    }
  });
}

function obtenerCampoEditable(target: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  if (!(target instanceof HTMLElement) || target.closest('[data-scanner-ignore="true"]')) return null;
  if (target instanceof HTMLTextAreaElement) return target;
  if (target instanceof HTMLInputElement && ['text', 'search', 'number', 'tel', 'url', 'email'].includes(target.type)) return target;
  return null;
}

function restaurarCampoEditable(): void {
  if (!campoEditableOrigen) return;

  const prototype = campoEditableOrigen instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  setter?.call(campoEditableOrigen, valorOriginalCampo);
  campoEditableOrigen.dispatchEvent(new Event('input', { bubbles: true }));
}

function crearCampoCaptura(): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.inputMode = 'none';
  input.setAttribute('aria-label', 'Entrada de escáner de códigos');
  input.setAttribute('data-scanner-capture', 'true');
  input.style.position = 'fixed';
  input.style.width = '1px';
  input.style.height = '1px';
  input.style.opacity = '0';
  input.style.pointerEvents = 'none';
  input.style.left = '0';
  input.style.bottom = '0';
  input.style.zIndex = '-1';
  return input;
}

export function iniciarEscuchaBluetooth(): () => void {
  if (typeof window === 'undefined' || !document.body) return () => {};

  if (handlerActivo) {
    escuchaRefCount += 1;
    let liberado = false;
    return () => {
      if (liberado) return;
      liberado = true;
      escuchaRefCount = Math.max(0, escuchaRefCount - 1);
      if (escuchaRefCount === 0) detenerEscucha();
    };
  }

  campoCaptura = crearCampoCaptura();
  document.body.appendChild(campoCaptura);

  const handler = (e: KeyboardEvent) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.target instanceof HTMLInputElement && e.target.type === 'password') {
      limpiarBuffer();
      return;
    }

    const ahora = Date.now();
    const campoActual = obtenerCampoEditable(e.target);
    const vieneDelCampoScanner = e.target === campoCaptura;

    if (ahora - ultimoCaracterTiempo > PAUSA_REINICIO_MS) limpiarBuffer();
    ultimoCaracterTiempo = ahora;

    if (e.key === 'Enter' || e.key === 'Tab') {
      if (buffer.length >= MIN_CODIGO && secuenciaRapida) {
        e.preventDefault();
        e.stopPropagation();
        restaurarCampoEditable();
        const codigo = buffer;
        limpiarBuffer();
        notificarCodigo(codigo);
      } else {
        limpiarBuffer();
      }
      return;
    }

    if (e.key === 'Escape') {
      limpiarBuffer();
      return;
    }

    if (e.key.length !== 1) return;
    if (e.target instanceof HTMLElement &&
      e.target.closest('[contenteditable="true"], [data-scanner-ignore="true"]')) {
      limpiarBuffer();
      return;
    }

    const intervalo = ahora - ultimaTeclaTiempo;
    if (buffer.length > 0 && intervalo >= VELOCIDAD_MINIMA_MS) secuenciaRapida = false;

    if (buffer.length === 0 && campoActual) {
      campoEditableOrigen = campoActual;
      valorOriginalCampo = campoActual.value;
    }

    ultimaTeclaTiempo = ahora;
    buffer += e.key;

    if (buffer.length > MAX_CODIGO) {
      limpiarBuffer();
      return;
    }

    // En un campo de texto dejamos completar la secuencia; si es un escaneo
    // rápido, restauramos el valor previo al recibir Enter/Tab.
    // En el campo oculto consumimos las teclas para que no afecten a la UI.
    if (vieneDelCampoScanner) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  handlerActivo = handler;
  escuchaRefCount = 1;
  window.addEventListener('keydown', handler, true);
  campoCaptura.focus();

  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    escuchaRefCount = Math.max(0, escuchaRefCount - 1);
    if (escuchaRefCount === 0) detenerEscucha();
  };
}

export function detenerEscucha(): void {
  escuchaRefCount = 0;
  if (handlerActivo) window.removeEventListener('keydown', handlerActivo, true);
  handlerActivo = null;
  campoCaptura?.remove();
  campoCaptura = null;
  limpiarBuffer();
}
