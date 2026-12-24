// ============================================================
// Estado persistente de la app (fuera del WebView)
// Sirve para detectar si es una actualización vs. instalación nueva
// ============================================================
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

const STATE_FILE = 'app-state.json';
const STATE_DIR = 'state';

export interface AppState {
    appVersion: string;
    firstInstallDate: string;
    lastSeenDate: string;
}

async function readState(): Promise<AppState | null> {
    if (!Capacitor.isNativePlatform()) return null;
    try {
        const result = await Filesystem.readFile({
            path: `${STATE_DIR}/${STATE_FILE}`,
            directory: Directory.Data,
            encoding: Encoding.UTF8,
        });
        return JSON.parse(result.data as string);
    } catch {
        return null;
    }
}

async function writeState(state: AppState): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
        await Filesystem.writeFile({
            path: `${STATE_DIR}/${STATE_FILE}`,
            data: JSON.stringify(state, null, 2),
            directory: Directory.Data,
            encoding: Encoding.UTF8,
            recursive: true,
        });
    } catch (e) {
        console.warn('[appState] Error escribiendo:', e);
    }
}

/**
 * Actualiza el estado al arranque.
 * Devuelve `isUpdate: true` si existe un estado anterior con una versión distinta.
 * En el primer arranque tras instalar esta versión (sin estado previo), devuelve
 * `isUpdate: false` pero `hadPreviousState: false` para que el llamador pueda
 * decidir si intentar restaurar backups (indicativo de update desde una versión
 * anterior de la app que no escribía este archivo).
 */
export async function updateAppStateOnBoot(): Promise<{
    isUpdate: boolean;
    hadPreviousState: boolean;
    previousVersion: string | null;
    currentVersion: string;
}> {
    // El plugin App solo debe consultarse en Android/iOS. En navegador web
    // getInfo puede no estar implementado y dejar la pantalla de arranque
    // bloqueada indefinidamente.
    let currentVersion = 'web';
    if (Capacitor.isNativePlatform()) {
        try {
            const info = await App.getInfo();
            currentVersion = `${info.version} (${info.build})`;
        } catch (error) {
            console.warn('[appState] No se pudo leer la versión nativa:', error);
        }
    }
    const now = new Date().toISOString();

    const existing = await readState();

    if (!existing) {
        // No hay estado previo. Puede ser:
        //  a) Instalación completamente nueva (no hay backups, no hay datos)
        //  b) Update desde una versión anterior que no guardaba este archivo
        //     (hay backups o hay datos previos)
        // En ambos casos guardamos el estado actual. El llamador decide qué hacer.
        await writeState({
            appVersion: currentVersion,
            firstInstallDate: now,
            lastSeenDate: now,
        });
        return {
            isUpdate: false,
            hadPreviousState: false,
            previousVersion: null,
            currentVersion,
        };
    }

    const isUpdate = existing.appVersion !== currentVersion;

    await writeState({
        ...existing,
        appVersion: currentVersion,
        lastSeenDate: now,
    });

    return {
        isUpdate,
        hadPreviousState: true,
        previousVersion: existing.appVersion,
        currentVersion,
    };
}