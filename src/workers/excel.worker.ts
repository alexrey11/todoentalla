import * as XLSX from 'xlsx';

type Solicitud = { buffer: ArrayBuffer };
type Respuesta =
  | { ok: true; nombresHojas: string[]; hojas: Record<string, string[][]> }
  | { ok: false; error: string };

const contexto = self as unknown as {
  onmessage: ((event: MessageEvent<Solicitud>) => void) | null;
  postMessage: (message: Respuesta) => void;
  close: () => void;
};

contexto.onmessage = (event: MessageEvent<Solicitud>) => {
  try {
    const workbook = XLSX.read(event.data.buffer, {
      type: 'array',
      cellDates: true,
      WTF: false,
    });

    const hojas: Record<string, string[][]> = {};
    for (const nombre of workbook.SheetNames) {
      const hoja = workbook.Sheets[nombre];
      if (!hoja) continue;
      const filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: false,
      });

      if (filas.length > 100_000) {
        throw new Error(`La hoja "${nombre}" supera el límite de 100.000 filas`);
      }

      hojas[nombre] = filas.map((fila) =>
        fila.slice(0, 100).map((celda) => String(celda ?? '').trim())
      ).filter((fila) => fila.some((celda) => celda.length > 0));
    }

    const respuesta: Respuesta = {
      ok: true,
      nombresHojas: workbook.SheetNames,
      hojas,
    };
    contexto.postMessage(respuesta);
  } catch (error: unknown) {
    const respuesta: Respuesta = {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo interpretar el archivo',
    };
    contexto.postMessage(respuesta);
  } finally {
    contexto.close();
  }
};
