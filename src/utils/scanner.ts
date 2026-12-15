// ============================================================
// Servicio de escáner Bluetooth HID (keyboard wedge)
// La cámara se maneja con html5-qrcode en EscanerCamara.tsx
// ============================================================

let buffer = '';
let ultimaTeclaTiempo = 0;
const VELOCIDAD_MINIMA_MS = 50;

export interface ScannerListener {
    (codigo: string): void;
}

let listeners: ScannerListener[] = [];

export function onScanBluetooth(callback: ScannerListener): () => void {
    listeners.push(callback);
    return () => {
        listeners = listeners.filter(l => l !== callback);
    };
}

export function iniciarEscuchaBluetooth(): () => void {
    if (typeof window === 'undefined') return () => { };

    const handler = (e: KeyboardEvent) => {
        const ahora = Date.now();

        if (ahora - ultimaTeclaTiempo > 100) buffer = '';

        if (e.key.length === 1) {
            const intervalo = ahora - ultimaTeclaTiempo;
            ultimaTeclaTiempo = ahora;
            buffer += e.key;
            if (intervalo < VELOCIDAD_MINIMA_MS || buffer.length > 8) e.preventDefault();
        }

        if (e.key === 'Enter' && buffer.length >= 4) {
            const codigo = buffer.trim();
            buffer = '';
            ultimaTeclaTiempo = 0;
            if (codigo.length >= 4) {
                e.preventDefault();
                listeners.forEach(l => l(codigo));
            }
        }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
}