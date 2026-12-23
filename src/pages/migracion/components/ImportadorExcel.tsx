import { useState, useMemo } from 'react';
import { sectionTitle, input, label } from '../../../theme';
import {
    leerArchivoExcel, detectarMapeo, pareceCabecera,
} from '../../../utils/excelUtils';
import { filasAProductos } from '../../../utils/migracionUtils';
import type { ProductoMigracion } from '../../../db';

interface Props {
    onAgregar: (productos: ProductoMigracion[]) => void;
    /** Mapeo guardado del proyecto (reutilizable) */
    mapeoGuardado?: Record<string, number>;
    /** Callback para guardar el mapeo en el proyecto */
    onGuardarMapeo?: (mapeo: Record<string, number>) => void;
}

const CAMPOS_DESTINO = [
    { id: 'nombre', label: 'Nombre', requerido: true },
    { id: 'categoria', label: 'Categoría', requerido: true },
    { id: 'precioVenta', label: 'Precio venta', requerido: true },
    { id: 'precioCompra', label: 'Precio compra', requerido: false },
    { id: 'stockActual', label: 'Stock actual', requerido: false },
    { id: 'stockMinimo', label: 'Stock mínimo', requerido: false },
    { id: 'codigoBarras', label: 'Código de barras', requerido: false },
    { id: 'unidadMedida', label: 'Unidad', requerido: false },
    { id: 'descripcion', label: 'Descripción', requerido: false },
    { id: 'fechaVencimiento', label: 'Vencimiento', requerido: false },
];

export default function ImportadorExcel({ onAgregar, mapeoGuardado, onGuardarMapeo }: Props) {
    const [nombreArchivo, setNombreArchivo] = useState<string | null>(null);
    const [hojas, setHojas] = useState<Record<string, string[][]> | null>(null);
    const [hojaActual, setHojaActual] = useState<string>('');
    const [filas, setFilas] = useState<string[][]>([]);
    const [mapeo, setMapeo] = useState<Record<string, number>>({});
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [primeraEsHeader, setPrimeraEsHeader] = useState(true);

    // Cuando cambia la hoja, extraer filas
    const filasEfectivas = useMemo(() => {
        if (filas.length === 0) return [];
        return primeraEsHeader ? filas.slice(1) : filas;
    }, [filas, primeraEsHeader]);

    const headers = useMemo(() => {
        if (filas.length === 0) return [];
        return primeraEsHeader ? filas[0] : filas[0].map((_, i) => `Col ${i + 1}`);
    }, [filas, primeraEsHeader]);

    const numColumnas = filas[0]?.length ?? 0;

    const aplicarHoja = (hojasIn: Record<string, string[][]>, hoja: string) => {
        const nuevasFilas = hojasIn[hoja] ?? [];
        setFilas(nuevasFilas);
        const tieneHeader = nuevasFilas.length > 0 && pareceCabecera(nuevasFilas[0]);
        setPrimeraEsHeader(tieneHeader);

        // Detección automática
        const headersDetectados = tieneHeader
            ? nuevasFilas[0]
            : nuevasFilas[0]?.map((_, i) => `Col ${i + 1}`) ?? [];

        // Prioridad: mapeo guardado del proyecto > detección automática
        if (mapeoGuardado && Object.keys(mapeoGuardado).length > 0) {
            setMapeo(mapeoGuardado);
        } else {
            setMapeo(detectarMapeo(headersDetectados));
        }
    };

    const manejarArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setCargando(true);
        setError(null);
        try {
            const res = await leerArchivoExcel(file);
            if (!res.ok) {
                setError(res.error);
                return;
            }
            setNombreArchivo(file.name);
            setHojas(res.data.hojas);
            const primeraHoja = res.data.nombresHojas[0];
            setHojaActual(primeraHoja);
            aplicarHoja(res.data.hojas, primeraHoja);
        } catch (error: unknown) {
            setError(`Error inesperado: ${error instanceof Error ? error.message : 'desconocido'}`);
        } finally {
            setCargando(false);
            if (e.target) e.target.value = '';
        }
    };

    const cambiarHoja = (nueva: string) => {
        if (!hojas) return;
        setHojaActual(nueva);
        aplicarHoja(hojas, nueva);
    };

    const setMapeoCampo = (campo: string, idx: number) => {
        const nuevo = { ...mapeo };
        if (idx < 0) {
            delete nuevo[campo];
        } else {
            Object.keys(nuevo).forEach(k => {
                if (k !== campo && nuevo[k] === idx) delete nuevo[k];
            });
            nuevo[campo] = idx;
        }
        setMapeo(nuevo);
    };

    const productosPreview = useMemo(() => {
        if (filasEfectivas.length === 0) return [];
        return filasAProductos(filasEfectivas.slice(0, 5), mapeo);
    }, [filasEfectivas, mapeo]);

    const manejarAgregar = () => {
        if (filasEfectivas.length === 0) return;
        const todos = filasAProductos(filasEfectivas, mapeo);
        if (todos.length === 0) {
            alert('No se generó ningún producto con el mapeo actual. Revisa las columnas.');
            return;
        }
        if (onGuardarMapeo) onGuardarMapeo(mapeo);
        onAgregar(todos);
        // Limpiar
        setNombreArchivo(null);
        setHojas(null);
        setHojaActual('');
        setFilas([]);
        setMapeo({});
    };

    const cancelar = () => {
        setNombreArchivo(null);
        setHojas(null);
        setHojaActual('');
        setFilas([]);
        setMapeo({});
        setError(null);
    };

    const camposRequeridosListos =
        mapeo.nombre !== undefined &&
        mapeo.categoria !== undefined &&
        mapeo.precioVenta !== undefined;

    // ===== RENDER =====
    return (
        <div className="space-y-4">
            {/* Si no hay archivo cargado, mostrar dropzone */}
            {filas.length === 0 && (
                <>
                    <label className={`flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-white/15 bg-slate-800/40 p-8 text-center transition-colors hover:border-emerald-400/40 hover:bg-slate-800/60 ${cargando ? 'pointer-events-none opacity-60' : ''}`}>
                        <input
                            type="file"
                            accept=".xlsx,.xls,.csv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/vnd.oasis.opendocument.spreadsheet"
                            onChange={manejarArchivo}
                            className="hidden"
                        />
                        <div>
                            <p className="mb-1 text-4xl">{cargando ? '⏳' : '📊'}</p>
                            <p className="text-sm font-bold text-gray-200">
                                {cargando ? 'Leyendo archivo…' : 'Subir Excel o CSV'}
                            </p>
                            <p className="mt-1 text-[11px] text-gray-500">
                                .xlsx · .xls · .csv · .ods
                            </p>
                        </div>
                    </label>
                    {error && (
                        <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-xs font-bold text-rose-300">
                            ⚠️ {error}
                        </div>
                    )}
                </>
            )}

            {/* Archivo cargado: mostrar selector de hoja, mapeo y preview */}
            {filas.length > 0 && (
                <>
                    {/* Info del archivo */}
                    <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-emerald-200">
                                    📄 {nombreArchivo}
                                </p>
                                <p className="mt-0.5 text-[11px] text-emerald-100/70">
                                    {filasEfectivas.length} fila{filasEfectivas.length !== 1 ? 's' : ''} · {numColumnas} columna{numColumnas !== 1 ? 's' : ''}
                                </p>
                            </div>
                            <button
                                onClick={cancelar}
                                className="shrink-0 rounded-lg border border-white/10 bg-slate-800/60 px-2 py-1 text-xs font-bold text-gray-300 hover:bg-slate-800"
                            >
                                ✕
                            </button>
                        </div>
                    </div>

                    {/* Selector de hoja */}
                    {hojas && Object.keys(hojas).length > 1 && (
                        <div>
                            <label className={label}>Hoja del libro</label>
                            <select
                                value={hojaActual}
                                onChange={(e) => cambiarHoja(e.target.value)}
                                className={input}
                            >
                                {Object.keys(hojas).map(h => (
                                    <option key={h} value={h}>{h}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    {/* Toggle primera fila como header */}
                    <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-800/40 p-3">
                        <input
                            type="checkbox"
                            checked={primeraEsHeader}
                            onChange={(e) => {
                                setPrimeraEsHeader(e.target.checked);
                                // Re-detectar con el nuevo modo
                                if (hojas) aplicarHoja(hojas, hojaActual);
                            }}
                            className="h-4 w-4 accent-blue-500"
                        />
                        <span className="text-xs font-bold text-gray-200">
                            La primera fila contiene los nombres de las columnas
                        </span>
                    </label>

                    {/* Mapeo */}
                    <div>
                        <p className={`${sectionTitle} mb-2`}>Mapea las columnas</p>
                        <div className="space-y-2">
                            {CAMPOS_DESTINO.map(campo => (
                                <div key={campo.id} className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-800/40 p-2">
                                    <span className="min-w-0 flex-1 truncate text-xs font-bold text-gray-200">
                                        {campo.label}
                                        {campo.requerido && <span className="ml-1 text-rose-400">*</span>}
                                    </span>
                                    <select
                                        value={mapeo[campo.id] ?? -1}
                                        onChange={(e) => setMapeoCampo(campo.id, parseInt(e.target.value))}
                                        className="w-44 shrink-0 rounded-lg border border-white/10 bg-slate-800 px-2 py-1.5 text-xs text-gray-100 outline-none"
                                    >
                                        <option value={-1}>— ignorar —</option>
                                        {Array.from({ length: numColumnas }).map((_, i) => (
                                            <option key={i} value={i}>
                                                {headers[i]?.slice(0, 22) || `Col ${i + 1}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Preview */}
                    {productosPreview.length > 0 && (
                        <div>
                            <p className={`${sectionTitle} mb-2`}>Vista previa (primeros 5)</p>
                            <div className="overflow-x-auto rounded-xl border border-white/10 bg-slate-900/40">
                                <table className="w-full text-xs">
                                    <thead className="border-b border-white/10 bg-slate-900/70">
                                        <tr>
                                            <th className="px-2 py-2 text-left font-bold text-gray-300">Nombre</th>
                                            <th className="px-2 py-2 text-left font-bold text-gray-300">Categoría</th>
                                            <th className="px-2 py-2 text-right font-bold text-gray-300">Precio</th>
                                            <th className="px-2 py-2 text-right font-bold text-gray-300">Stock</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {productosPreview.map((p, i) => (
                                            <tr key={i} className="border-b border-white/5 last:border-0">
                                                <td className="max-w-[180px] truncate px-2 py-1.5 text-gray-100">{p.nombre || '—'}</td>
                                                <td className="max-w-[100px] truncate px-2 py-1.5 text-gray-400">{p.categoria || '—'}</td>
                                                <td className="px-2 py-1.5 text-right font-mono text-blue-300">${p.precioVenta.toFixed(2)}</td>
                                                <td className="px-2 py-1.5 text-right font-mono text-gray-400">{p.stockActual ?? 0}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Botón agregar */}
                    <button
                        onClick={manejarAgregar}
                        disabled={!camposRequeridosListos || filasEfectivas.length === 0}
                        className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 py-3 text-base font-black text-white shadow-md transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
                    >
                        {!camposRequeridosListos
                            ? '⚠️ Mapea nombre, categoría y precio'
                            : `➕ Agregar ${filasEfectivas.length} producto${filasEfectivas.length !== 1 ? 's' : ''}`}
                    </button>
                </>
            )}
        </div>
    );
}