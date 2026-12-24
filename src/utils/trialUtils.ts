// ============================================================
// Control de prueba de 15 días + activación de licencia
// ============================================================
import { db } from '../db';
import { firmaInterna, validarCodigoLicencia, esCodigoMaster, obtenerPlanLicencia, type PlanLicencia } from './licenciaUtils';

const LS_TRIAL = 'cc.meta.v1';
const LS_LIC = 'cc.lic.v1';
const IDB_TRIAL = 'trial_meta';
const IDB_LIC = 'licencia_activa';

export const DIAS_PRUEBA = 15;

function b64e(s: string): string {
    try { return btoa(unescape(encodeURIComponent(s))); } catch { return s; }
}
function b64d(s: string): string {
    try { return decodeURIComponent(escape(atob(s))); } catch { return s; }
}

// ---------- Trial ----------

interface RegistroTrial { fecha: string; firma: string; }
const firmaTrial = (fecha: string) => firmaInterna(`TRIAL#${fecha}`);

async function escribirTrial(reg: RegistroTrial): Promise<void> {
    const json = JSON.stringify(reg);
    let guardado = false;

    // IndexedDB es el almacenamiento principal; localStorage sirve como respaldo.
    try {
        await db.config.put({ key: IDB_TRIAL, value: json });
        guardado = true;
    } catch (error) {
        console.warn('[licencia] No se pudo guardar la prueba en IndexedDB:', error);
    }
    try {
        localStorage.setItem(LS_TRIAL, b64e(json));
        guardado = true;
    } catch (error) {
        console.warn('[licencia] No se pudo guardar la prueba en localStorage:', error);
    }

    if (!guardado) {
        throw new Error('No se pudo guardar la fecha de inicio de la prueba en este dispositivo.');
    }
}

async function leerTrial(): Promise<RegistroTrial | null> {
    try {
        const idb = await db.config.get(IDB_TRIAL);
        if (idb) {
            const r = JSON.parse(idb.value) as RegistroTrial;
            if (r?.fecha && r.firma === firmaTrial(r.fecha)) return r;
        }
    } catch { /* noop */ }

    try {
        const ls = localStorage.getItem(LS_TRIAL);
        if (ls) {
            const r = JSON.parse(b64d(ls)) as RegistroTrial;
            if (r?.fecha && r.firma === firmaTrial(r.fecha)) {
                // La copia local sigue siendo válida aunque falle la migración a IndexedDB.
                try { await db.config.put({ key: IDB_TRIAL, value: JSON.stringify(r) }); } catch { /* respaldo local disponible */ }
                return r;
            }
        }
    } catch { /* noop */ }

    return null;
}

export async function esPrimeraInstalacion(): Promise<boolean> {
    // Una licencia ya activada también identifica una instalación existente.
    // Así, al vencer, no se vuelve a ofrecer otra prueba gratuita.
    const trial = await leerTrial();
    if (trial) return false;
    return (await leerLicencia()) === null;
}

export async function obtenerFechaInstalacion(): Promise<Date> {
    const reg = await leerTrial();
    if (reg) return new Date(reg.fecha);
    const ahora = new Date();
    await escribirTrial({
        fecha: ahora.toISOString(),
        firma: firmaTrial(ahora.toISOString()),
    });
    return ahora;
}



// ---------- Licencia activada ----------

interface LicenciaGuardada {
    codigo: string;
    fechaActivacion: string;
    esMaster: boolean;
    plan?: 'mensual' | 'anual';
    fechaExpiracion?: string;
    firma: string;
}

const firmaLic = (
    codigo: string,
    fecha: string,
    esMaster: boolean,
    plan?: 'mensual' | 'anual',
    fechaExpiracion?: string,
) => plan && fechaExpiracion
    ? firmaInterna(`LIC2#${codigo}#${fecha}#${esMaster ? 'M' : 'R'}#${plan}#${fechaExpiracion}`)
    : firmaInterna(`LIC#${codigo}#${fecha}#${esMaster ? 'M' : 'R'}`);

const sumarDias = (fecha: Date, dias: number): Date => {
    const resultado = new Date(fecha);
    resultado.setDate(resultado.getDate() + dias);
    return resultado;
};

const licenciaVigente = (lic: LicenciaGuardada | null): boolean => {
    if (!lic) return false;
    if (lic.esMaster || !lic.fechaExpiracion) return true;
    const vencimiento = new Date(lic.fechaExpiracion).getTime();
    return Number.isFinite(vencimiento) && Date.now() < vencimiento;
};

async function escribirLicencia(lic: LicenciaGuardada): Promise<void> {
    const json = JSON.stringify(lic);
    let guardado = false;

    try {
        await db.config.put({ key: IDB_LIC, value: json });
        guardado = true;
    } catch (error) {
        console.warn('[licencia] No se pudo guardar la licencia en IndexedDB:', error);
    }
    try {
        localStorage.setItem(LS_LIC, b64e(json));
        guardado = true;
    } catch (error) {
        console.warn('[licencia] No se pudo guardar la licencia en localStorage:', error);
    }

    if (!guardado) {
        throw new Error('No se pudo guardar la licencia en este dispositivo. Libera espacio y vuelve a intentarlo.');
    }
}

async function leerLicencia(): Promise<LicenciaGuardada | null> {
    const validar = (l: LicenciaGuardada): boolean => {
        if (!l?.codigo || !l.fechaActivacion || typeof l.esMaster !== 'boolean' || !validarCodigoLicencia(l.codigo)) {
            return false;
        }
        if (l.plan) {
            if ((l.plan !== 'mensual' && l.plan !== 'anual') || !l.fechaExpiracion) return false;
            const expiracion = new Date(l.fechaExpiracion).getTime();
            return Number.isFinite(expiracion)
                && obtenerPlanLicencia(l.codigo) === l.plan
                && l.firma === firmaLic(l.codigo, l.fechaActivacion, l.esMaster, l.plan, l.fechaExpiracion);
        }
        // Licencias antiguas y master conservan su firma original.
        return !l.fechaExpiracion && l.firma === firmaLic(l.codigo, l.fechaActivacion, l.esMaster);
    };

    try {
        const idb = await db.config.get(IDB_LIC);
        if (idb) {
            const l = JSON.parse(idb.value) as LicenciaGuardada;
            if (validar(l)) return l;
        }
    } catch { /* noop */ }

    try {
        const ls = localStorage.getItem(LS_LIC);
        if (ls) {
            const l = JSON.parse(b64d(ls)) as LicenciaGuardada;
            if (validar(l)) {
                // No invalidar una licencia válida por un fallo al migrar el respaldo.
                try { await db.config.put({ key: IDB_LIC, value: JSON.stringify(l) }); } catch { /* respaldo local disponible */ }
                return l;
            }
        }
    } catch { /* noop */ }

    return null;
}

export async function estaActivada(): Promise<boolean> {
    return licenciaVigente(await leerLicencia());
}

export async function activarLicencia(codigo: string): Promise<{ ok: boolean; error?: string }> {
    const limpio = codigo.trim().toUpperCase().replace(/\s+/g, '');
    if (!validarCodigoLicencia(limpio)) {
        return { ok: false, error: 'Código inválido. Verifica que lo copiaste bien.' };
    }
    const ahora = new Date();
    const fecha = ahora.toISOString();
    const esMaster = esCodigoMaster(limpio);
    const planCodigo = obtenerPlanLicencia(limpio);
    const plan = planCodigo === 'mensual' || planCodigo === 'anual' ? planCodigo : undefined;
    const fechaExpiracion = plan
        ? sumarDias(ahora, plan === 'mensual' ? 30 : 365).toISOString()
        : undefined;

    await escribirLicencia({
        codigo: limpio,
        fechaActivacion: fecha,
        esMaster,
        ...(plan ? { plan, fechaExpiracion } : {}),
        firma: firmaLic(limpio, fecha, esMaster, plan, fechaExpiracion),
    });
    return { ok: true };
}

// ─────────────────────────────────────────────
// REEMPLAZA esta función por la versión read-only
// ─────────────────────────────────────────────
export async function obtenerInfoLicencia(): Promise<{
    activa: boolean;
    esMaster: boolean;
    codigo: string | null;
    fechaActivacion: string | null;
    diasRestantes: number;
    trialIniciado: boolean;
    trialVencido: boolean;
    plan: PlanLicencia | null;
    fechaExpiracion: string | null;
    diasLicenciaRestantes: number | null;
    licenciaVencida: boolean;
}> {
    const lic = await leerLicencia();
    const trialReg = await leerTrial();

    let dias: number;
    if (trialReg) {
        const fecha = new Date(trialReg.fecha);
        const diferencia = Date.now() - fecha.getTime();
        const usados = !Number.isFinite(fecha.getTime()) || diferencia < 0
            ? DIAS_PRUEBA + 1   // fecha inválida o reloj atrasado → prueba vencida
            : Math.floor(diferencia / 86_400_000);
        dias = Math.max(0, DIAS_PRUEBA - usados);
    } else {
        dias = DIAS_PRUEBA;     // no iniciado → potencial de 15
    }

    const activa = licenciaVigente(lic);
    const vencimiento = lic?.fechaExpiracion ? new Date(lic.fechaExpiracion).getTime() : null;
    const diasLicenciaRestantes = vencimiento === null
        ? null
        : Math.max(0, Math.ceil((vencimiento - Date.now()) / 86_400_000));

    return {
        activa,
        esMaster: lic?.esMaster ?? false,
        codigo: lic?.codigo ?? null,
        fechaActivacion: lic?.fechaActivacion ?? null,
        diasRestantes: dias,
        trialIniciado: trialReg !== null,
        trialVencido: trialReg !== null && dias === 0,
        plan: lic?.plan ?? (lic?.esMaster ? 'master' : lic ? 'legacy' : null),
        fechaExpiracion: lic?.fechaExpiracion ?? null,
        diasLicenciaRestantes,
        licenciaVencida: !!lic && !activa,
    };
}

// ─────────────────────────────────────────────
// AÑADE esta función nueva
// ─────────────────────────────────────────────
export async function iniciarTrial(): Promise<void> {
    const reg = await leerTrial();
    if (reg) return;   // ya iniciado, no hacer nada
    const ahora = new Date();
    await escribirTrial({
        fecha: ahora.toISOString(),
        firma: firmaTrial(ahora.toISOString()),
    });
}

// ─────────────────────────────────────────────
// REEMPLAZA diasRestantesPrueba por versión read-only
// ─────────────────────────────────────────────
export async function diasRestantesPrueba(): Promise<number> {
    const reg = await leerTrial();
    if (!reg) return DIAS_PRUEBA;    // no iniciado
    const fecha = new Date(reg.fecha);
    const diferencia = Date.now() - fecha.getTime();
    if (!Number.isFinite(fecha.getTime()) || diferencia < 0) return 0;
    const usados = Math.floor(diferencia / 86_400_000);
    return Math.max(0, DIAS_PRUEBA - usados);
}