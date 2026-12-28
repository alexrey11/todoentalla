import { Capacitor } from '@capacitor/core';
import { ThermalPrinter, bytesToBase64 } from '@devlas/capacitor-thermal-printer';
import { generarTextoPlanoTicket } from './impresion';
import type { Venta } from '../db';

export type TransporteImpresora = 'bluetooth' | 'usb';

export interface ImpresoraBluetooth {
  transport: 'bluetooth';
  address: string;
  name: string;
}

export interface ImpresoraUSB {
  transport: 'usb';
  vendorId: number;
  productId: number;
  deviceId: number;
  name: string;
  canPrint: boolean;
  hasPermission: boolean;
}

export type ImpresoraTermica = ImpresoraBluetooth | ImpresoraUSB;

export interface DatosNegocioTicket {
  nombreNegocio?: string;
  direccionNegocio?: string;
  telefonoNegocio?: string;
}

const STORAGE_KEY = 'todoentalla.impresora-termica.v1';

function guardarImpresora(impresora: ImpresoraTermica): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(impresora));
  } catch {
    // La selección seguirá activa durante esta sesión aunque el almacenamiento no esté disponible.
  }
}

export function olvidarImpresora(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // La impresora deja de estar seleccionada en memoria aunque el storage falle.
  }
}

export function impresoraGuardada(): ImpresoraTermica | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!value || typeof value !== 'object') return null;
    const item = value as Partial<ImpresoraTermica>;
    if (item.transport === 'bluetooth' && 'address' in item && item.address) {
      return item as ImpresoraBluetooth;
    }
    if (
      item.transport === 'usb' &&
      'vendorId' in item &&
      typeof item.vendorId === 'number' &&
      'productId' in item &&
      typeof item.productId === 'number'
    ) {
      return item as ImpresoraUSB;
    }
    return null;
  } catch {
    return null;
  }
}

function comprobarNativo(): void {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('La impresión directa requiere la app nativa. En navegador usa Imprimir ticket del sistema.');
  }
}

export async function listarImpresoras(
  transporte: TransporteImpresora
): Promise<ImpresoraTermica[]> {
  comprobarNativo();
  const { devices } = await ThermalPrinter.list({ transport: transporte });
  return devices as ImpresoraTermica[];
}

export async function seleccionarImpresora(
  impresora: ImpresoraTermica
): Promise<void> {
  comprobarNativo();
  if (impresora.transport === 'usb') {
    const { granted } = await ThermalPrinter.requestPermission({
      transport: 'usb',
      vendorId: impresora.vendorId,
      productId: impresora.productId,
    });
    if (!granted) throw new Error('Android no concedió permiso para esa impresora USB. Revisa el diálogo del sistema.');
  } else {
    await ThermalPrinter.requestPermission({
      transport: 'bluetooth',
      address: impresora.address,
    });
  }
  guardarImpresora(impresora);
}

async function enviarDatosImpresora(impresora: ImpresoraTermica, texto: string): Promise<void> {
  // El test usa ASCII básico para evitar depender de la tabla de caracteres
  // configurada en cada modelo ESC/POS.
  const data = bytesToBase64(new TextEncoder().encode(texto));
  if (impresora.transport === 'usb') {
    await ThermalPrinter.print({
      transport: 'usb',
      vendorId: impresora.vendorId,
      productId: impresora.productId,
      data,
    });
  } else {
    await ThermalPrinter.print({
      transport: 'bluetooth',
      address: impresora.address,
      data,
    });
  }
}

export async function imprimirPruebaTermica(
  impresora: ImpresoraTermica | null = impresoraGuardada()
): Promise<void> {
  comprobarNativo();
  if (!impresora) throw new Error('Primero selecciona una impresora Bluetooth o USB.');
  const prueba = [
    '\x1B\x40', // Inicializar
    '\x1B\x61\x01', // Centrar
    '\x1B\x45\x01',
    'TODOENTALLA',
    '\x1B\x45\x00',
    '\nPRUEBA DE IMPRESION',
    '\nConexion ESC/POS OK',
    '\x1B\x61\x00',
    '\n------------------------------',
    '\nSi puedes leer este texto,',
    '\nla impresora esta conectada.',
    '\n\n\n',
  ].join('');
  await enviarDatosImpresora(impresora, prueba);
}

export async function imprimirTicketTermico(
  venta: Venta,
  datosNegocio: DatosNegocioTicket = {},
  impresora: ImpresoraTermica | null = impresoraGuardada()
): Promise<void> {
  comprobarNativo();
  if (!impresora) throw new Error('Primero selecciona una impresora Bluetooth o USB.');

  const texto = generarTextoPlanoTicket({
    venta,
    nombreNegocio: datosNegocio.nombreNegocio,
    direccionNegocio: datosNegocio.direccionNegocio,
    telefonoNegocio: datosNegocio.telefonoNegocio,
  });
  await enviarDatosImpresora(impresora, texto);
}

export function mensajeErrorImpresora(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'unavailable':
      return 'Este dispositivo no admite esa conexión de impresora.';
    case 'not_found':
      return 'No se encontró la impresora. Comprueba que esté encendida y emparejada o conectada por OTG.';
    case 'permission_denied':
      return 'Permiso denegado. Acepta el permiso de Bluetooth o USB en Android.';
    case 'connect_failed':
      return 'No se pudo conectar. Comprueba el cable OTG, la alimentación y que la impresora esté encendida.';
    case 'write_failed':
      return 'La impresora se conectó, pero no recibió el ticket completo. Revisa el papel y vuelve a intentarlo.';
    case 'invalid_transport':
    case 'invalid_data':
      return 'La configuración o los datos enviados a la impresora no son válidos.';
    default:
      return error instanceof Error ? error.message : 'Error desconocido al imprimir.';
  }
}
