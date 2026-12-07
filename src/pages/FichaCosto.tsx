import { useEffect, useMemo, useState } from 'react';
import { ChefHat, Plus, Trash2, Calculator, ArrowLeft, Package, DollarSign, Truck, Check } from 'lucide-react';
import { Card, Button, Input, Select, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, type Producto, type Receta, type CostoAdicional } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { formatCurrency } from '@/utils/format';
import { producirReceta, costoIngrediente } from '@/utils/recetas';

type UnidadReceta = 'g' | 'kg' | 'lb' | 'ml' | 'l' | 'unidad' | 'docena' | 'm';
interface IngredienteForm { productoId: number; cantidad: string; unidadMedida: UnidadReceta; mermaPorcentaje: string }
interface FichaCostoProps { usuarioNombre?: string }

export function FichaCosto({ usuarioNombre = 'Sistema' }: FichaCostoProps) {
    const { pdvActivo } = usePDV();
    const [recetas, setRecetas] = useState<Receta[]>([]);
    const [productos, setProductos] = useState<Producto[]>([]);
    const [cargando, setCargando] = useState(true);
    const [vista, setVista] = useState<'lista' | 'editor'>('lista');
    const [recetaActiva, setRecetaActiva] = useState<Receta | null>(null);
    const [ingredientes, setIngredientes] = useState<IngredienteForm[]>([]);
    const [costosAdicionales, setCostosAdicionales] = useState<CostoAdicional[]>([]);
    const [guardando, setGuardando] = useState(false);
    const [produciendoId, setProduciendoId] = useState<number | null>(null);

    const recargar = async () => {
        if (!pdvActivo?.id) { setRecetas([]); setProductos([]); setCargando(false); return; }
        try {
            const [recs, prods] = await Promise.all([
                db.recetas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
                db.productos.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            ]);
            setRecetas(recs);
            setProductos(prods);
        } catch (error: any) {
            toast.error('No se pudieron cargar las fichas', error?.message);
        } finally { setCargando(false); }
    };

    useEffect(() => { setCargando(true); void recargar(); }, [pdvActivo?.id]);

    const resumen = useMemo(() => {
        if (!recetaActiva) return null;
        let costoIng = 0;
        const errores: string[] = [];
        ingredientes.forEach((ing, idx) => {
            const producto = productos.find((p) => p.id === ing.productoId);
            const cantidad = Number(ing.cantidad);
            if (!producto || !Number.isFinite(cantidad) || cantidad <= 0) return;
            try {
                costoIng += costoIngrediente(producto, cantidad, ing.unidadMedida, Number(ing.mermaPorcentaje) || 0).costo;
            } catch (error: any) {
                errores.push(`Ingrediente ${idx + 1}: ${error?.message || 'unidades incompatibles'}`);
            }
        });
        const costoAd = costosAdicionales.reduce((s, c) => s + (Number(c.monto) || 0), 0);
        const cantidadProducida = recetaActiva.cantidadProducida || 1;
        return {
            costoIngredientes: costoIng,
            costoAdicionales: costoAd,
            costoTotalLote: costoIng + costoAd,
            costoPorUnidad: cantidadProducida > 0 ? (costoIng + costoAd) / cantidadProducida : 0,
            errores,
        };
    }, [ingredientes, costosAdicionales, productos, recetaActiva]);

    const abrirNueva = () => {
        if (!pdvActivo?.id) return;
        setRecetaActiva({ puntoDeVentaId: pdvActivo.id, productoFinalId: 0, nombre: '', cantidadProducida: 1, unidadProducida: 'unidad', costosAdicionales: [], creadoEn: new Date() });
        setIngredientes([]);
        setCostosAdicionales([]);
        setVista('editor');
    };

    const abrirEditar = async (receta: Receta) => {
        setRecetaActiva(receta);
        const filas = await db.recetaIngredientes.where('recetaId').equals(receta.id!).toArray();
        setIngredientes(filas.map((i) => ({ productoId: i.productoId, cantidad: String(i.cantidad), unidadMedida: i.unidadMedida as UnidadReceta, mermaPorcentaje: String(i.mermaPorcentaje || 0) })));
        setCostosAdicionales(receta.costosAdicionales || []);
        setVista('editor');
    };

    const producir = async (receta: Receta) => {
        if (!receta.id || produciendoId !== null) return;
        const productoFinal = productos.find((p) => p.id === receta.productoFinalId);
        const pregunta = `¿Producir ${receta.cantidadProducida} ${receta.unidadProducida} de ${productoFinal?.nombre || receta.nombre}? Se descontarán los ingredientes y se añadirá el producto final al inventario.`;
        if (!window.confirm(pregunta)) return;
        setProduciendoId(receta.id);
        try {
            const lote = await producirReceta(receta.id, 1, usuarioNombre);
            toast.ok('Producción registrada', `${lote.cantidadProducida} ${receta.unidadProducida}; costo ${formatCurrency(lote.costoTotalLote)}`);
            await recargar();
            setVista('lista');
        } catch (error: any) {
            toast.error('No se pudo producir', error?.message || 'Revisa ingredientes y existencias');
        } finally { setProduciendoId(null); }
    };

    const agregarIngrediente = () => setIngredientes((actuales) => [...actuales, { productoId: 0, cantidad: '', unidadMedida: 'g', mermaPorcentaje: '0' }]);
    const actualizarIngrediente = (idx: number, campo: keyof IngredienteForm, valor: string | number) => {
        setIngredientes((actuales) => actuales.map((item, i) => i === idx ? { ...item, [campo]: valor } : item));
    };
    const agregarCosto = () => setCostosAdicionales((actuales) => [...actuales, { concepto: '', monto: 0 }]);
    const actualizarCosto = (idx: number, campo: keyof CostoAdicional, valor: string | number) => {
        setCostosAdicionales((actuales) => actuales.map((item, i) => i === idx ? { ...item, [campo]: valor } : item));
    };

    const guardar = async () => {
        if (!recetaActiva) return;
        if (!recetaActiva.nombre.trim()) { toast.warn('Falta el nombre', 'Ponle un nombre a la receta'); return; }
        if (!recetaActiva.productoFinalId) { toast.warn('Falta el producto final', 'Elige el producto que se venderá'); return; }
        if (recetaActiva.cantidadProducida <= 0) { toast.warn('Cantidad inválida', 'La producción debe ser mayor a cero'); return; }
        if (ingredientes.length === 0) { toast.warn('Faltan ingredientes', 'Añade al menos una materia prima'); return; }
        if (ingredientes.some((i) => !i.productoId || !Number.isFinite(Number(i.cantidad)) || Number(i.cantidad) <= 0)) {
            toast.warn('Revisa los ingredientes', 'Cada fila debe tener un producto y una cantidad mayor a cero'); return;
        }
        if (ingredientes.some((i) => i.productoId === recetaActiva.productoFinalId)) {
            toast.warn('Producto final repetido', 'El producto que se produce no puede ser ingrediente de su propia receta'); return;
        }
        if (resumen?.errores.length) { toast.warn('Unidades incompatibles', resumen.errores[0]); return; }

        setGuardando(true);
        try {
            const datosReceta = { ...recetaActiva, nombre: recetaActiva.nombre.trim(), costosAdicionales };
            const recetaId = recetaActiva.id
                ? (await db.recetas.update(recetaActiva.id, datosReceta), recetaActiva.id)
                : await db.recetas.add(datosReceta);
            await db.recetaIngredientes.where('recetaId').equals(recetaId).delete();
            for (const ing of ingredientes) {
                const producto = productos.find((p) => p.id === ing.productoId);
                if (!producto) throw new Error('No se encontró uno de los ingredientes seleccionados');
                await db.recetaIngredientes.add({
                    recetaId,
                    productoId: ing.productoId,
                    productoNombre: producto.nombre,
                    cantidad: Number(ing.cantidad),
                    unidadMedida: ing.unidadMedida,
                    mermaPorcentaje: Number(ing.mermaPorcentaje) || 0,
                });
            }
            toast.ok('Ficha guardada', `${recetaActiva.nombre}. Para descontar materias primas usa “Producir lote”.`);
            await recargar();
            setVista('lista');
        } catch (error: any) {
            toast.error('Error al guardar la ficha', error?.message);
        } finally { setGuardando(false); }
    };

    if (!pdvActivo) return <div className="p-6"><Card><EmptyState icon={<ChefHat className="h-6 w-6" />} title="Selecciona un punto de venta" description="Elige un PDV para gestionar fichas de costo" /></Card></div>;
    if (cargando) return <div className="p-6 text-sm text-slate-400">Cargando fichas…</div>;

    if (vista === 'editor' && recetaActiva) {
        const productosIngredientes = productos.filter((p) => p.id !== recetaActiva.productoFinalId);
        return (
            <div className="animate-fade-in">
                <PageHeader title={recetaActiva.id ? 'Editar ficha de costo' : 'Nueva ficha de costo'} subtitle={pdvActivo.nombre} icon={<ChefHat className="h-5 w-5" />} actions={<Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => setVista('lista')}>Volver</Button>} />
                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <div className="space-y-4 lg:col-span-2">
                        <Card>
                            <h3 className="mb-3 text-sm font-semibold text-white">Datos generales</h3>
                            <div className="space-y-3">
                                <label className="block text-xs text-slate-400">Nombre de la receta<Input value={recetaActiva.nombre} onChange={(e) => setRecetaActiva({ ...recetaActiva, nombre: e.target.value })} placeholder="Ej.: Croquetas de la abuela" /></label>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <label className="block text-xs text-slate-400">Producto final (el que se vende)<Select value={recetaActiva.productoFinalId || ''} onChange={(e) => setRecetaActiva({ ...recetaActiva, productoFinalId: Number(e.target.value) })}><option value="">Seleccionar…</option>{productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Select></label>
                                    <label className="block text-xs text-slate-400">Cantidad que produce<Input type="number" min="0.01" step="0.01" value={recetaActiva.cantidadProducida} onChange={(e) => setRecetaActiva({ ...recetaActiva, cantidadProducida: Number(e.target.value) || 0 })} /></label>
                                </div>
                                <label className="block text-xs text-slate-400">Unidad producida<Select value={recetaActiva.unidadProducida} onChange={(e) => setRecetaActiva({ ...recetaActiva, unidadProducida: e.target.value })}><option value="unidad">Unidad</option><option value="docena">Docena</option><option value="kg">Kilogramo (kg)</option><option value="lb">Libra (lb)</option><option value="l">Litro (L)</option></Select></label>
                            </div>
                        </Card>
                        <Card>
                            <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-white">Ingredientes / materias primas</h3><Button size="sm" variant="secondary" leftIcon={<Plus className="h-4 w-4" />} onClick={agregarIngrediente}>Añadir</Button></div>
                            {ingredientes.length === 0 && <p className="py-4 text-center text-xs text-slate-500">Añade los materiales que se consumirán al producir.</p>}
                            <div className="space-y-3">
                                {ingredientes.map((ing, idx) => (
                                    <div key={idx} className="grid grid-cols-1 items-end gap-2 rounded-lg border border-white/5 bg-slate-800/20 p-3 sm:grid-cols-12 sm:border-0 sm:bg-transparent sm:p-0">
                                        <div className="sm:col-span-5"><label className="mb-1 block text-xs text-slate-500 sm:hidden">Producto</label><Select value={ing.productoId || ''} onChange={(e) => actualizarIngrediente(idx, 'productoId', Number(e.target.value))}><option value="">Ingrediente…</option>{productosIngredientes.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.unidadMedida || 'unidad'})</option>)}</Select></div>
                                        <div className="grid grid-cols-2 gap-2 sm:col-span-5 sm:grid-cols-5">
                                            <div className="sm:col-span-3"><label className="mb-1 block text-xs text-slate-500 sm:hidden">Cantidad</label><Input type="number" min="0.001" step="0.001" value={ing.cantidad} onChange={(e) => actualizarIngrediente(idx, 'cantidad', e.target.value)} placeholder="Cantidad" /></div>
                                            <div className="sm:col-span-2"><label className="mb-1 block text-xs text-slate-500 sm:hidden">Unidad</label><Select value={ing.unidadMedida} onChange={(e) => actualizarIngrediente(idx, 'unidadMedida', e.target.value as UnidadReceta)}><option value="g">g</option><option value="kg">kg</option><option value="lb">lb</option><option value="ml">ml</option><option value="l">L</option><option value="unidad">unidad</option><option value="docena">docena</option><option value="m">metro</option></Select></div>
                                        </div>
                                        <div className="flex items-center gap-2 sm:col-span-2"><label className="min-w-0 flex-1 text-xs text-slate-500 sm:hidden">Merma %<Input type="number" min="0" max="100" step="0.1" value={ing.mermaPorcentaje} onChange={(e) => actualizarIngrediente(idx, 'mermaPorcentaje', e.target.value)} placeholder="Merma %" /></label><label className="hidden min-w-0 flex-1 text-xs text-slate-500 sm:block">Merma %<Input type="number" min="0" max="100" step="0.1" value={ing.mermaPorcentaje} onChange={(e) => actualizarIngrediente(idx, 'mermaPorcentaje', e.target.value)} placeholder="%" /></label><button type="button" onClick={() => setIngredientes((actuales) => actuales.filter((_, i) => i !== idx))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-500/10 hover:text-red-400" aria-label="Quitar ingrediente"><Trash2 className="h-4 w-4" /></button></div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                        <Card>
                            <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-white">Costos adicionales</h3><Button size="sm" variant="secondary" leftIcon={<Truck className="h-4 w-4" />} onClick={agregarCosto}>Añadir</Button></div>
                            {costosAdicionales.length === 0 && <p className="py-2 text-center text-xs text-slate-500">Transporte, empaque, mano de obra…</p>}
                            <div className="space-y-2">{costosAdicionales.map((c, idx) => <div key={idx} className="flex flex-col gap-2 sm:flex-row"><Input value={c.concepto} onChange={(e) => actualizarCosto(idx, 'concepto', e.target.value)} placeholder="Concepto (ej. Transporte)" className="flex-1" /><Input type="number" min="0" step="0.01" value={c.monto} onChange={(e) => actualizarCosto(idx, 'monto', Number(e.target.value) || 0)} placeholder="Monto" className="sm:w-32" /><button type="button" onClick={() => setCostosAdicionales((actuales) => actuales.filter((_, i) => i !== idx))} className="flex h-10 w-10 items-center justify-center self-end rounded-lg text-slate-500 hover:text-red-400" aria-label="Quitar costo"><Trash2 className="h-4 w-4" /></button></div>)}</div>
                        </Card>
                    </div>
                    <div className="space-y-4">
                        <Card>
                            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Calculator className="h-4 w-4" />Resumen de costos</h3>
                            {resumen && <div className="space-y-2 text-sm"><div className="flex justify-between text-slate-400"><span>Ingredientes</span><span>{formatCurrency(resumen.costoIngredientes)}</span></div><div className="flex justify-between text-slate-400"><span>Adicionales</span><span>{formatCurrency(resumen.costoAdicionales)}</span></div><div className="flex justify-between border-t border-white/10 pt-2 font-semibold text-white"><span>Costo lote</span><span>{formatCurrency(resumen.costoTotalLote)}</span></div><div className="flex justify-between font-semibold text-emerald-400"><span>Costo por unidad</span><span>{formatCurrency(resumen.costoPorUnidad)}</span></div>{resumen.errores.map((error) => <p key={error} className="text-xs text-amber-400">{error}</p>)}</div>}
                            <p className="mt-3 rounded-lg border border-blue-500/20 bg-blue-500/5 p-3 text-xs text-blue-200">Guardar la ficha solo calcula costos. Usa <strong>Producir lote</strong> para descontar materias primas y sumar existencias del producto final.</p>
                        </Card>
                        <div className="space-y-2"><Button fullWidth onClick={guardar} loading={guardando} leftIcon={!guardando ? <Check className="h-4 w-4" /> : undefined}>Guardar ficha</Button>{recetaActiva.id && <Button fullWidth variant="secondary" onClick={() => producir(recetaActiva)} loading={produciendoId === recetaActiva.id} leftIcon={<ChefHat className="h-4 w-4" />}>Producir lote y descontar stock</Button>}</div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <PageHeader title="Fichas de costo" subtitle="Costos, recetas y producción de inventario" icon={<ChefHat className="h-5 w-5" />} actions={<Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={abrirNueva}>Nueva receta</Button>} />
            {recetas.length === 0 ? <Card className="mt-4"><EmptyState icon={<ChefHat className="h-6 w-6" />} title="No hay recetas" description="Crea una ficha para calcular los costos y producir el artículo final." action={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={abrirNueva}>Nueva receta</Button>} /></Card> : (
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {recetas.map((receta) => {
                        const final = productos.find((p) => p.id === receta.productoFinalId);
                        return <Card key={receta.id} className="flex flex-col gap-3">
                            <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => void abrirEditar(receta)}>
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-800"><ChefHat className="h-5 w-5 text-slate-400" /></span>
                                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{receta.nombre}</span><span className="block truncate text-xs text-slate-400">Producto final: {final?.nombre || 'No encontrado'}</span></span>
                            </button>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-slate-400"><span>Produce {receta.cantidadProducida} {receta.unidadProducida}</span><span className="inline-flex items-center gap-1"><Package className="h-3 w-3" />Stock: {final?.stockActual ?? '—'}</span></div>
                            <div className="flex flex-col gap-2 sm:flex-row"><Button size="sm" variant="secondary" className="flex-1" onClick={() => void abrirEditar(receta)}>Ver / editar</Button><Button size="sm" className="flex-1" onClick={() => void producir(receta)} loading={produciendoId === receta.id} leftIcon={<ChefHat className="h-4 w-4" />}>Producir lote</Button></div>
                        </Card>;
                    })}
                </div>
            )}
        </div>
    );
}
