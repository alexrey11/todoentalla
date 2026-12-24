import { useState, useEffect } from 'react';
import type { ProductoMigracion } from '../../../db';
import { STYLES, modalOverlay, modalPanel, modalTitle, modalClose, input, label } from '../../../theme';

interface Props {
    producto: ProductoMigracion | null;
    categoriasExistentes: string[];
    onGuardar: (p: ProductoMigracion) => void;
    onCancelar: () => void;
    onEliminar?: () => void;
}



/** Convierte un número a string para input (sin "undefined" ni notación rara) */
function numAStr(n: number | undefined | null): string {
    if (n === undefined || n === null) return '';
    if (typeof n !== 'number' || isNaN(n)) return '';
    if (n === 0) return '';
    return String(n);
}

/** Parsea un string a número (acepta coma decimal). Devuelve undefined si vacío, NaN si inválido */
function strANum(s: string): number | undefined {
    const t = s.trim();
    if (t === '') return undefined;
    const n = Number(t.replace(',', '.'));
    return isNaN(n) ? NaN : n;
}

export default function ModalProducto({
    producto, categoriasExistentes, onGuardar, onCancelar, onEliminar,
}: Props) {
    const esEdicion = !!producto;

    // Texto libre
    const [nombre, setNombre] = useState('');
    const [categoria, setCategoria] = useState('');
    const [codigoBarras, setCodigoBarras] = useState('');
    const [unidadMedida, setUnidadMedida] = useState('Unidad');
    const [descripcion, setDescripcion] = useState('');
    const [fechaVencimiento, setFechaVencimiento] = useState('');
    const [lote, setLote] = useState('');
    const [numeroSerie, setNumeroSerie] = useState('');

    // Numéricos como string (evita el bug de "undefined")
    const [precioVentaStr, setPrecioVentaStr] = useState('');
    const [precioCompraStr, setPrecioCompraStr] = useState('');
    const [stockActualStr, setStockActualStr] = useState('');
    const [stockMinimoStr, setStockMinimoStr] = useState('');

    const [mostrarAvanzado, setMostrarAvanzado] = useState(false);

    // Cargar datos cuando cambia el producto
    useEffect(() => {
        if (producto) {
            setNombre(producto.nombre ?? '');
            setCategoria(producto.categoria ?? '');
            setPrecioVentaStr(numAStr(producto.precioVenta));
            setPrecioCompraStr(numAStr(producto.precioCompra));
            setStockActualStr(numAStr(producto.stockActual));
            setStockMinimoStr(numAStr(producto.stockMinimo));
            setCodigoBarras(producto.codigoBarras ?? '');
            setUnidadMedida(producto.unidadMedida ?? 'Unidad');
            setDescripcion(producto.descripcion ?? '');
            setFechaVencimiento(producto.fechaVencimiento ?? '');
            setLote(producto.lote ?? '');
            setNumeroSerie(producto.numeroSerie ?? '');

            // Abrir avanzado si tiene algún campo extra cargado
            const tieneExtra = !!(
                producto.codigoBarras ||
                producto.descripcion ||
                producto.fechaVencimiento ||
                producto.lote ||
                producto.numeroSerie ||
                (producto.unidadMedida && producto.unidadMedida !== 'Unidad')
            );
            setMostrarAvanzado(tieneExtra);
        } else {
            // Nuevo producto
            setNombre('');
            setCategoria('');
            setPrecioVentaStr('');
            setPrecioCompraStr('');
            setStockActualStr('');
            setStockMinimoStr('');
            setCodigoBarras('');
            setUnidadMedida('Unidad');
            setDescripcion('');
            setFechaVencimiento('');
            setLote('');
            setNumeroSerie('');
            setMostrarAvanzado(false);
        }
    }, [producto]);

    // ===== VALIDACIÓN =====
    const precioVentaNum = strANum(precioVentaStr);
    const precioVentaValido = precioVentaNum !== undefined && !isNaN(precioVentaNum) && precioVentaNum >= 0;
    const valido = nombre.trim().length > 0 && categoria.trim().length > 0 && precioVentaValido;

    const precioVentaInvalido = precioVentaStr.trim() !== '' && (isNaN(precioVentaNum as number) || (precioVentaNum ?? 0) < 0);
    const precioCompraInvalido = precioCompraStr.trim() !== '' && isNaN(strANum(precioCompraStr) as number);
    const stockActualInvalido = stockActualStr.trim() !== '' && isNaN(strANum(stockActualStr) as number);
    const stockMinimoInvalido = stockMinimoStr.trim() !== '' && isNaN(strANum(stockMinimoStr) as number);

    // ===== GUARDAR =====
    const manejarGuardar = () => {
        if (!valido) return;

        const precioCompra = strANum(precioCompraStr);
        const stockActual = strANum(stockActualStr);
        const stockMinimo = strANum(stockMinimoStr);

        onGuardar({
            nombre: nombre.trim(),
            categoria: categoria.trim(),
            precioVenta: precioVentaNum as number,
            precioCompra: precioCompra !== undefined && !isNaN(precioCompra) ? precioCompra : undefined,
            stockActual: stockActual !== undefined && !isNaN(stockActual) ? stockActual : undefined,
            stockMinimo: stockMinimo !== undefined && !isNaN(stockMinimo) ? stockMinimo : undefined,
            codigoBarras: codigoBarras.trim() || undefined,
            unidadMedida: unidadMedida.trim() || 'Unidad',
            descripcion: descripcion.trim() || undefined,
            fechaVencimiento: fechaVencimiento.trim() || undefined,
            lote: lote.trim() || undefined,
            numeroSerie: numeroSerie.trim() || undefined,
        });
    };

    const manejarKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey && valido && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            manejarGuardar();
        }
    };

    return (
        <div className={modalOverlay}>
            <style>{STYLES}</style>
            <div className={`${modalPanel} my-4 max-w-lg`} onKeyDown={manejarKeyDown}>
                <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 to-purple-700 px-4 py-3 md:px-6 md:py-4">
                    <h2 className={modalTitle}>
                        {esEdicion ? '✏️ Editar producto' : '➕ Nuevo producto'}
                    </h2>
                    <button onClick={onCancelar} className={modalClose}>&times;</button>
                </div>

                <div className="max-h-[75vh] space-y-4 overflow-y-auto p-4 md:p-6">
                    {/* Nombre */}
                    <div>
                        <label className={label}>Nombre *</label>
                        <input
                            type="text"
                            value={nombre}
                            onChange={(e) => setNombre(e.target.value)}
                            className={input}
                            placeholder="Coca Cola 2L"
                            autoFocus
                        />
                    </div>

                    {/* Categoría */}
                    <div>
                        <label className={label}>Categoría *</label>
                        <input
                            type="text"
                            value={categoria}
                            onChange={(e) => setCategoria(e.target.value)}
                            className={input}
                            placeholder="Bebidas"
                            list="lista-categorias-migracion"
                        />
                        <datalist id="lista-categorias-migracion">
                            {categoriasExistentes.map(c => <option key={c} value={c} />)}
                        </datalist>
                        {categoriasExistentes.length > 0 && !categoriasExistentes.includes(categoria) && categoria.trim() && (
                            <p className="mt-1 text-[10px] text-cyan-300">
                                ✨ Se creará una nueva categoría
                            </p>
                        )}
                    </div>

                    {/* Precio venta + compra */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={label}>Precio venta *</label>
                            <input
                                type="text"
                                inputMode="decimal"
                                value={precioVentaStr}
                                onChange={(e) => setPrecioVentaStr(e.target.value)}
                                className={`${input} text-lg font-bold ${precioVentaInvalido ? 'border-rose-400/60 ring-1 ring-rose-400/40' : ''}`}
                                placeholder="0.00"
                            />
                            {precioVentaInvalido && (
                                <p className="mt-1 text-[10px] font-bold text-rose-400">
                                    Valor inválido
                                </p>
                            )}
                        </div>
                        <div>
                            <label className={label}>Precio compra</label>
                            <input
                                type="text"
                                inputMode="decimal"
                                value={precioCompraStr}
                                onChange={(e) => setPrecioCompraStr(e.target.value)}
                                className={`${input} ${precioCompraInvalido ? 'border-rose-400/60 ring-1 ring-rose-400/40' : ''}`}
                                placeholder="Opcional"
                            />
                            {precioCompraInvalido && (
                                <p className="mt-1 text-[10px] font-bold text-rose-400">
                                    Valor inválido
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Stock actual + mínimo */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={label}>Stock actual</label>
                            <input
                                type="text"
                                inputMode="decimal"
                                value={stockActualStr}
                                onChange={(e) => setStockActualStr(e.target.value)}
                                className={`${input} ${stockActualInvalido ? 'border-rose-400/60 ring-1 ring-rose-400/40' : ''}`}
                                placeholder="0"
                            />
                            {stockActualInvalido && (
                                <p className="mt-1 text-[10px] font-bold text-rose-400">
                                    Valor inválido
                                </p>
                            )}
                        </div>
                        <div>
                            <label className={label}>Stock mínimo</label>
                            <input
                                type="text"
                                inputMode="decimal"
                                value={stockMinimoStr}
                                onChange={(e) => setStockMinimoStr(e.target.value)}
                                className={`${input} ${stockMinimoInvalido ? 'border-rose-400/60 ring-1 ring-rose-400/40' : ''}`}
                                placeholder="0"
                            />
                            {stockMinimoInvalido && (
                                <p className="mt-1 text-[10px] font-bold text-rose-400">
                                    Valor inválido
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Toggle avanzado */}
                    <button
                        type="button"
                        onClick={() => setMostrarAvanzado(!mostrarAvanzado)}
                        className="w-full rounded-xl border border-white/10 bg-slate-800/40 py-2 text-xs font-bold text-gray-300 transition-colors hover:bg-slate-800/70"
                    >
                        {mostrarAvanzado ? '▲ Ocultar campos avanzados' : '▼ Más campos (código, unidad, fecha…)'}
                    </button>

                    {mostrarAvanzado && (
                        <div className="space-y-4 rounded-xl border border-white/10 bg-slate-800/30 p-3">
                            <div>
                                <label className={label}>Código de barras</label>
                                <input
                                    type="text"
                                    value={codigoBarras}
                                    onChange={(e) => setCodigoBarras(e.target.value)}
                                    className={`${input} font-mono`}
                                    placeholder="7461234567890"
                                />
                            </div>
                            <div>
                                <label className={label}>Unidad de medida / presentación</label>
                                <input
                                    type="text"
                                    value={unidadMedida}
                                    onChange={(e) => setUnidadMedida(e.target.value)}
                                    className={input}
                                    placeholder="Ej. lb, kg, unidad, litro, caja…"
                                    list="unidades-sugeridas"
                                    aria-describedby="unidad-medida-ayuda"
                                />
                                <p id="unidad-medida-ayuda" className="mt-1 text-[11px] text-slate-400">
                                    Elige cómo vendes este producto. Puedes escribir una unidad propia.
                                </p>
                                <datalist id="unidades-sugeridas">
                                    <option value="u" />
                                    <option value="pz" />
                                    <option value="doc" />
                                    <option value="paq" />
                                    <option value="cja" />
                                    <option value="sco" />
                                    <option value="kg" />
                                    <option value="g" />
                                    <option value="lb" />
                                    <option value="oz" />
                                    <option value="L" />
                                    <option value="ml" />
                                    <option value="m" />
                                    <option value="cm" />
                                    <option value="mz" />
                                </datalist>
                            </div>
                            <div>
                                <label className={label}>Fecha de vencimiento</label>
                                <input
                                    type="date"
                                    value={fechaVencimiento}
                                    onChange={(e) => setFechaVencimiento(e.target.value)}
                                    className={input}
                                />
                            </div>
                            <div>
                                <label className={label}>Lote</label>
                                <input
                                    type="text"
                                    value={lote}
                                    onChange={(e) => setLote(e.target.value)}
                                    className={input}
                                    placeholder="Opcional"
                                />
                            </div>
                            <div>
                                <label className={label}>Número de serie</label>
                                <input
                                    type="text"
                                    value={numeroSerie}
                                    onChange={(e) => setNumeroSerie(e.target.value)}
                                    className={input}
                                    placeholder="Opcional"
                                />
                            </div>
                            <div>
                                <label className={label}>Descripción</label>
                                <textarea
                                    value={descripcion}
                                    onChange={(e) => setDescripcion(e.target.value)}
                                    className={input}
                                    rows={2}
                                    placeholder="Opcional"
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="flex flex-col gap-2 border-t border-white/10 p-4 md:flex-row md:p-6">
                    {esEdicion && onEliminar && (
                        <button
                            onClick={onEliminar}
                            className="rounded-xl border border-rose-400/25 bg-rose-500/10 py-3 px-4 text-sm font-bold text-rose-300 transition-colors hover:bg-rose-500/20"
                        >
                            🗑️ Eliminar
                        </button>
                    )}
                    <button
                        onClick={onCancelar}
                        className="flex-1 rounded-xl border border-white/10 bg-slate-800/60 py-3 text-sm font-bold text-gray-300 transition-colors hover:bg-slate-800"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={manejarGuardar}
                        disabled={!valido}
                        className="flex-1 rounded-xl bg-gradient-to-r from-violet-600 to-purple-700 py-3 text-sm font-black text-white shadow-md transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
                    >
                        {esEdicion ? 'Guardar' : 'Agregar'}
                    </button>
                </div>
            </div>
        </div>
    );
}