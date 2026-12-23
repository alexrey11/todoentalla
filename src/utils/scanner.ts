// Escáneres USB y Bluetooth en modo HID (keyboard wedge).
// El lector se comporta como teclado: escribe el código y termina con Enter.
// No requiere permisos Bluetooth ni emparejamiento desde la app; se empareja
// en el sistema operativo o se conecta por USB/OTG antes de usarlo.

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
  listeners.forEach((listener) => listener(limpio));
}

function obtenerCampoEditable(target: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  if (!(target instanceof HTMLElement) || target.closest('[data-scanner-ignore="true"]')) return null;
  if (target instanceof HTMLTextAreaElement) return target;
  if (target instanceof HTMLInputElement && ['text', 'search'].includes(target.type)) return target;
  return null;
}

function restaurarCampoEditable(): void {
  if (!campoEditableOrigen) return;
  const setter = Object.getOwnPropertyDescriptor(
    campoEditableOrigen instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
    'value'
  )?.set;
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
  if (typeof window === 'undefined' || handlerActivo) return () => detenerEscucha();

  campoCaptura = crearCampoCaptura();
  document.body.appendChild(campoCaptura);

  const handler = (e: KeyboardEvent) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;

    const ahora = Date.now();
    const targetEsCampo = esCampoEditable(e.target);
    const vieneDelCampoScanner = e.target === campoCaptura;

    if (ahora - ultimoCaracterTiempo > PAUSA_REINICIO_MS) limpiarBuffer();
    ultimoCaracterTiempo = ahora;

    if (e.key === 'Enter' || e.key === 'Tab') {
      if (buffer.length >= MIN_CODIGO) {
        e.preventDefault();
        e.stopPropagation();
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

    // Solo consume teclas de entrada rápida de lector; deja teclado humano normal.
    // En un campo de texto dejamos que el lector complete la secuencia:
    // si termina siendo un escaneo rápido, restauramos el valor previo al recibir Enter.
    // Fuera de campos editables consumimos las teclas rápidas para no alterar la UI.
    if (!campoActual && (intervalo < VELOCIDAD_MINIMA_MS || vieneDelCampoScanner)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  handlerActivo = handler;
  window.addEventListener('keydown', handler, true);
  campoCaptura.focus();

  return () => detenerEscucha();
}

export function detenerEscucha(): void {
  if (handlerActivo) window.removeEventListener('keydown', handlerActivo, true);
  handlerActivo = null;
  campoCaptura?.remove();
  campoCaptura = null;
  limpiarBuffer();
}
