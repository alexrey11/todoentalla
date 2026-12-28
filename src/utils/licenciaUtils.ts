// ============================================================
// Códigos de licencia offline (compatibles con códigos heredados)
// ============================================================

const _a = 'CuentaClara';
const _b = 'Biz';
const _c = '-v1.0.0-';
const _d = '2024';
const _secreto = () => [_a, _c, _b, _d].join('');

const _m1 = 'CC';
const _m2 = 'X9K2';
const _m3 = 'M4T7';
const _m4 = 'R8W3';
const _m5 = 'J5N8';
export const getMasterCode = () => [_m1, _m2, _m3, _m4, _m5].join('-');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CHAR_CLASS = '[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]';
const CODE_RE = new RegExp(`^CC-${CHAR_CLASS}{4}-${CHAR_CLASS}{4}-${CHAR_CLASS}{4}-${CHAR_CLASS}{4}$`);

export type PlanLicencia = 'mensual' | 'anual' | 'legacy' | 'master';

function hash32(str: string, seed: number): number {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

function firma(str: string): string {
    const a = hash32(str, 0x811c9dc5);
    const b = hash32(str + _secreto(), 0x9e3779b1);
    const c = hash32(_secreto() + str, 0x85ebca6b);
    let n = (a ^ b ^ c) >>> 0;
    let out = '';
    for (let i = 0; i < 4; i++) {
        out += ALPHABET[n & 31];
        n = ((n >>> 5) ^ Math.imul(n, 0x9e3779b1)) >>> 0;
    }
    return out;
}

function normalizarCodigo(codigo: string): string {
    return codigo.trim().toUpperCase().replace(/\s+/g, '');
}

export function esCodigoMaster(codigo: string): boolean {
    const limpio = normalizarCodigo(codigo).replace(/[^A-Z0-9]/g, '');
    const masterLimpio = getMasterCode().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return limpio === masterLimpio;
}

function separarCodigo(codigo: string): { cuerpo: string; firmaCodigo: string } | null {
    if (!CODE_RE.test(codigo)) return null;
    const partes = codigo.split('-');
    return {
        cuerpo: `${partes[1]}-${partes[2]}-${partes[3]}`,
        firmaCodigo: partes[4],
    };
}

function esCodigoV2(codigo: string): boolean {
    const partes = separarCodigo(codigo);
    if (!partes) return false;
    const marcador = partes.cuerpo[0];
    if (marcador !== 'M' && marcador !== 'A') return false;
    return partes.firmaCodigo === firma(`LIC-V2#${marcador}#${partes.cuerpo}`);
}

function esCodigoHeredado(codigo: string): boolean {
    const partes = separarCodigo(codigo);
    return !!partes && partes.firmaCodigo === firma(partes.cuerpo);
}

/** Códigos nuevos incorporan el plan; los antiguos siguen siendo válidos. */
function bytesAleatorios(longitud: number): Uint8Array {
    const bytes = new Uint8Array(longitud);
    const cripto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (cripto && typeof cripto.getRandomValues === 'function') {
        cripto.getRandomValues(bytes);
        return bytes;
    }
    throw new Error('No hay generador aleatorio seguro disponible para crear la licencia.');
}

export function generarCodigoLicencia(plan: 'mensual' | 'anual' = 'anual'): string {
    const bytes = bytesAleatorios(11);

    const marcador = plan === 'mensual' ? 'M' : 'A';
    let cuerpoPlano = marcador;
    for (const byte of bytes) cuerpoPlano += ALPHABET[byte % ALPHABET.length];
    const cuerpo = `${cuerpoPlano.slice(0, 4)}-${cuerpoPlano.slice(4, 8)}-${cuerpoPlano.slice(8, 12)}`;
    const firmaCodigo = firma(`LIC-V2#${marcador}#${cuerpo}`);
    return `CC-${cuerpo}-${firmaCodigo}`;
}

export function obtenerPlanLicencia(codigo: string): PlanLicencia | null {
    if (!codigo) return null;
    const limpio = normalizarCodigo(codigo);
    if (esCodigoMaster(limpio)) return 'master';
    if (esCodigoV2(limpio)) {
        const marcador = separarCodigo(limpio)!.cuerpo[0];
        return marcador === 'M' ? 'mensual' : 'anual';
    }
    if (esCodigoHeredado(limpio)) return 'legacy';
    return null;
}

export function validarCodigoLicencia(codigo: string): boolean {
    return obtenerPlanLicencia(codigo) !== null;
}

/** Firma interna usada para detectar alteraciones accidentales en datos locales. */
export function firmaInterna(str: string): string {
    return firma(str);
}
