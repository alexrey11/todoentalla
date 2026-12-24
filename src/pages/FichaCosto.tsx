import { useState, useEffect, useMemo } from 'react';
import {
    ChefHat,
    Plus,
    Trash2,
    Calculator,
    ArrowLeft,
    DollarSign,
    Truck,
    Check
} from 'lucide-react';
import { Card, Button, Input, Select, EmptyState } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { db, type Producto, type Receta, type CostoAdicional, type UnidadMedida, recargarUnidadesCache } from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { toast } from '@/utils/toast';
import { formatCurrency } from '@/utils/format';
import { producirReceta, costoIngrediente } from '@/utils/recetas';

// Ahora la unidad es un string (abreviatura del catálogo dinámico)
type UnidadReceta = string;

interface IngredienteForm {
    productoId: number;
    cantidad: string;
    unidadMedida: UnidadReceta;
    mermaPorcentaje: string;
}

interface FichaCostoProps {
    usuarioNombre?: string;
}

export function FichaCosto({ usuarioNombre = 'Sistema' }: FichaCostoProps) {
    const { pdvActivo } = usePDV();
    const [recetas, setRecetas] = useState<Receta[]>([]);
    const [productos, setProductos] = useState<Producto[]>([]);
    const [cargando, setCargando] = useState(true);
    const [vista, setVista] = useState<'lista' | 'editor'>('lista');

    // 👇 Estado para las unidades del catálogo
    const [unidadesReceta, setUnidadesReceta] = useState<UnidadMedida[]>([]);

    // Editor
    const [recetaActiva, setRecetaActiva] = useState<Receta | null>(null);
    const [ingredientes, setIngredientes] = useState<IngredienteForm[]>([]);
    const [costosAdicionales, setCostosAdicionales] = useState<CostoAdicional[]>([]);
    const [guardando, setGuardando] = useState(false);
    const [produciendo, setProduciendo] = useState(false);

    // ===== CARGA DE UNIDADES (useEffect a nivel del componente) =====
    useEffect(() => {
        const cargar = async () => {
            const todas = await recargarUnidadesCache();
            setUnidadesReceta(todas.filter(u => u.activa));
        };
        cargar();
        const reload = () => cargar();
        window.addEventListener('unidades-cambiadas', reload);
        return () => window.removeEventListener('unidades-cambiadas', reload);
    }, []);

    // ===== CARGA DE RECETAS Y PRODUCTOS =====
    const recargar = async () => {
        if (!pdvActivo?.id) return;
        const [recs, prods] = await Promise.all([
            db.recetas.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
            db.productos.where('puntoDeVentaId').equals(pdvActivo.id).toArray(),
        ]);
        setRecetas(recs);
        setProductos(prods);
        setCargando(false);
    };

    useEffect(() => {
        recargar();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pdvActivo?.id]);

    // ===== CÁLCULO EN VIVO DEL RESUMEN =====
    const resumen = useMemo(() => {
        if (!recetaActiva) return null;
        let costoIng = 0;
        for (const ing of ingredientes) {
            const prod = productos.find((p) => p.id === ing.productoId);
            if (!prod || !ing.cantidad) continue;
            const cant = parseFloat(ing.cantidad);
            if (isNaN(cant) || cant <= 0) continue;
            try {
                const { costo } = costoIngrediente(
                    prod,
                    cant,
                    ing.unidadMedida,
                    parseFloat(ing.mermaPorcentaje) || 0
                );
                costoIng += costo;
            } catch {
                // Unidad no convertible — ignorar (el usuario verá costo 0 para ese ingrediente)
            }
        }
        const costoAd = costosAdicionales.reduce((s, c) => s + (c.monto || 0), 0);
        const total = costoIng + costoAd;
        const cantProducida = recetaActiva.cantidadProducida || 1;
        return {
            costoIngredientes: costoIng,
            costoAdicionales: costoAd,
            costoTotalLote: total,
            costoPorUnidad: cantProducida > 0 ? total / cantProducida : 0,
        };
    }, [ingredientes, costosAdicionales, productos, recetaActiva]);

    // ===== ABRIR EDITOR =====
    const abrirNueva = () => {
        if (!pdvActivo?.id) return;
        setRecetaActiva({
            puntoDeVentaId: pdvActivo.id,
            productoFinalId: 0,
            nombre: '',
            cantidadProducida: 1,
            unidadProducida: 'unidad',
            costosAdicionales: [],
            creadoEn: new Date(),
        });
        setIngredientes([]);
        setCostosAdicionales([]);
        setVista('editor');
    };

    const abrirEditar = async (receta: Receta) => {
        setRecetaActiva(receta);
        const ings = await db.recetaIngredientes
            .where('recetaId')
            .equals(receta.id!)
            .toArray();
        setIngredientes(
            ings.map((i) => ({
                productoId: i.productoId,
                cantidad: String(i.cantidad),
                unidadMedida: i.unidadMedida as UnidadReceta,
                mermaPorcentaje: String(i.mermaPorcentaje || 0),
            }))
        );
        setCostosAdicionales(receta.costosAdicionales || []);
        setVista('editor');
    };

    // ===== GUARDAR RECETA =====
    const guardar = async () => {
        if (!recetaActiva) return;
        if (!recetaActiva.nombre.trim()) {
            toast.warn('Falta el nombre', 'Ponle un nombre a la receta');
            return;
        }
        if (!recetaActiva.productoFinalId) {
            toast.warn('Falta el producto final', 'Elige el producto que se vende');
            return;
        }
        if (recetaActiva.cantidadProducida <= 0) {
            toast.warn('Cantidad inválida', 'La cantidad producida debe ser mayor a 0');
            return;
        }

        setGuardando(true);
        try {
            let recetaId = recetaActiva.id;
            const datosReceta = { ...recetaActiva, costosAdicionales };

            if (recetaId) {
                await db.recetas.update(recetaId, datosReceta);
                await db.recetaIngredientes.where('recetaId').equals(recetaId).delete();
            } else {
                recetaId = await db.recetas.add(datosReceta);
            }

            for (const ing of ingredientes) {
                const prod = productos.find((p) => p.id === ing.productoId);
                if (!prod) continue;
                const cant = parseFloat(ing.cantidad);
                if (isNaN(cant) || cant <= 0) continue;
                await db.recetaIngredientes.add({
                    recetaId: recetaId!,
                    productoId: ing.productoId,
                    productoNombre: prod.nombre,
                    cantidad: cant,
                    unidadMedida: ing.unidadMedida,
                    mermaPorcentaje: parseFloat(ing.mermaPorcentaje) || 0,
                });
            }

            toast.ok('Receta guardada', recetaActiva.nombre);
            await recargar();
            setVista('lista');
        } catch (e: unknown) {
            toast.error('Error al guardar', (e instanceof Error ? e.message : String(e)));
        } finally {
            setGuardando(false);
        }
    };

    // ===== PRODUCIR =====
    const handleProducir = async () => {
        if (!recetaActiva?.id) return;
        if (!confirm(`¿Producir ${recetaActiva.cantidadProducida} ${recetaActiva.unidadProducida}? Se descontarán los ingredientes del stock.`)) {
            return;
        }
        setProduciendo(true);
        try {
            const prod = await producirReceta(recetaActiva.id, 1, usuarioNombre);
            toast.ok(
                'Producción registrada',
                `${prod.cantidadProducida} ${recetaActiva.unidadProducida} · Costo total ${formatCurrency(prod.costoTotalLote)}`
            );
            await recargar();

            // 👇 Avisar al resto de la app que el stock cambió
            window.dispatchEvent(new Event('productos-cambiados'));

            setVista('lista');
        } catch (e: unknown) {
            toast.error('Error al producir', (e instanceof Error ? e.message : String(e)));
        } finally {
            setProduciendo(false);
        }
    };

    // ===== HELPERS DE FORM =====
    const agregarIngrediente = () => {
        // Unidad por defecto: primera del catálogo si existe, si no "unidad"
        const unidadDefault = unidadesReceta[0]?.abreviatura ?? 'unidad';
        setIngredientes([
            ...ingredientes,
            { productoId: 0, cantidad: '', unidadMedida: unidadDefault, mermaPorcentaje: '0' },
        ]);
    };

    const actualizarIngrediente = (
        idx: number,
        campo: keyof IngredienteForm,
        valor: string | number
    ) => {
        const copia = [...ingredientes];
        copia[idx] = { ...copia[idx], [campo]: valor };
        setIngredientes(copia);
    };

    const quitarIngrediente = (idx: number) => {
        setIngredientes(ingredientes.filter((_, i) => i !== idx));
    };

    const agregarCosto = () => {
        setCostosAdicionales([...costosAdicionales, { concepto: '', monto: 0 }]);
    };

    const actualizarCosto = (idx: number, campo: keyof CostoAdicional, valor: string | number) => {
        const copia = [...costosAdicionales];
        copia[idx] = { ...copia[idx], [campo]: valor };
        setCostosAdicionales(copia);
    };

    const quitarCosto = (idx: number) => {
        setCostosAdicionales(costosAdicionales.filter((_, i) => i !== idx));
    };

    // ===== RENDER: SIN PDV =====
    if (!pdvActivo) {
        return (
            <div className="p-6">
                <Card>
                    <EmptyState
                        icon={<ChefHat className="w-6 h-6" />}
                        title="Selecciona un punto de venta"
                        description="Elige un PDV en el sidebar para gestionar recetas"
                    />
                </Card>
            </div>
        );
    }

    if (cargando) {
        return (
            <div className="p-6 text-sm text-slate-400">Cargando recetas…</div>
        );
    }

    // ===== VISTA EDITOR =====
    if (vista === 'editor' && recetaActiva) {
        // Filtro de ingredientes: todos los productos excepto el producto final de ESTA receta
        const productosIngredientes = productos.filter(
            (p) => p.id !== recetaActiva.productoFinalId
        );

        return (
            <div className="animate-fade-in">
                <PageHeader
                    title={recetaActiva.id ? 'Editar receta' : 'Nueva ficha de costo'}
                    subtitle={pdvActivo.nombre}
                    icon={<ChefHat className="w-5 h-5" />}
                    actions={
                        <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<ArrowLeft className="w-4 h-4" />}
                            onClick={() => setVista('lista')}
                        >
                            Volver
                        </Button>
                    }
                />

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
                    {/* Columna izquierda */}
                    <div className="lg:col-span-2 space-y-4">
                        <Card>
                            <h3 className="text-sm font-semibold text-white mb-3">Datos generales</h3>
                            <div className="space-y-3">
                                <div>
                                    <label className="text-xs text-slate-400 mb-1 block">
                                        Nombre de la receta
                                    </label>
                                    <Input
                                        value={recetaActiva.nombre}
                                        onChange={(e) =>
                                            setRecetaActiva({ ...recetaActiva, nombre: e.target.value })
                                        }
                                        placeholder="Ej: Croquetas de la abuela"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs text-slate-400 mb-1 block">
                                            Producto final (el que vendes)
                                        </label>
                                        <Select
                                            value={recetaActiva.productoFinalId || ''}
                                            onChange={(e) =>
                                                setRecetaActiva({
                                                    ...recetaActiva,
                                                    productoFinalId: Number(e.target.value),
                                                })
                                            }
                                        >
                                            <option value="">Seleccionar…</option>
                                            {productos.map((p) => (
                                                <option key={p.id} value={p.id}>
                                                    {p.nombre}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                    <div>
                                        <label className="text-xs text-slate-400 mb-1 block">
                                            Cantidad que produce
                                        </label>
                                        <Input
                                            type="number"
                                            value={recetaActiva.cantidadProducida}
                                            onChange={(e) =>
                                                setRecetaActiva({
                                                    ...recetaActiva,
                                                    cantidadProducida: parseFloat(e.target.value) || 0,
                                                })
                                            }
                                        />
                                    </div>
                                </div>
                            </div>
                        </Card>

                        {/* Ingredientes */}
                        <Card>
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-sm font-semibold text-white">Ingredientes</h3>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    leftIcon={<Plus className="w-4 h-4" />}
                                    onClick={agregarIngrediente}
                                >
                                    Añadir
                                </Button>
                            </div>
                            {ingredientes.length === 0 && (
                                <p className="text-xs text-slate-500 py-4 text-center">
                                    Añade los ingredientes de la receta
                                </p>
                            )}
                            <div className="space-y-2">
                                {ingredientes.map((ing, idx) => (
                                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                                        <div className="col-span-12 sm:col-span-5">
                                            <Select
                                                value={ing.productoId || ''}
                                                onChange={(e) =>
                                                    actualizarIngrediente(idx, 'productoId', Number(e.target.value))
                                                }
                                            >
                                                <option value="">Ingrediente…</option>
                                                {productosIngredientes.map((p) => (
                                                    <option key={p.id} value={p.id}>
                                                        {p.nombre} ({p.unidadMedida || 'unidad'})
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                        <div className="col-span-12 sm:col-span-3">
                                            <Input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={ing.cantidad}
                                                onChange={(e) =>
                                                    actualizarIngrediente(idx, 'cantidad', e.target.value)
                                                }
                                                placeholder="Cant."
                                            />
                                        </div>
                                        <div className="col-span-12 sm:col-span-2">
                                            {/* 👇 SELECT DINÁMICO DE UNIDADES */}
                                            <Select
                                                value={ing.unidadMedida}
                                                onChange={(e) =>
                                                    actualizarIngrediente(
                                                        idx,
                                                        'unidadMedida',
                                                        e.target.value
                                                    )
                                                }
                                            >
                                                {unidadesReceta.map((u) => (
                                                    <option key={u.id} value={u.abreviatura}>
                                                        {u.abreviatura}
                                                    </option>
                                                ))}
                                                {/* Si la unidad guardada ya no está en el catálogo (desactivada), mostrarla igual */}
                                                {ing.unidadMedida &&
                                                    !unidadesReceta.some((u) => u.abreviatura === ing.unidadMedida) && (
                                                        <option value={ing.unidadMedida}>
                                                            {ing.unidadMedida}
                                                        </option>
                                                    )}
                                            </Select>
                                        </div>
                                        <div className="col-span-12 sm:col-span-1 flex justify-end sm:justify-start">
                                            <Input
                                                type="number"
                                                value={ing.mermaPorcentaje}
                                                onChange={(e) =>
                                                    actualizarIngrediente(idx, 'mermaPorcentaje', e.target.value)
                                                }
                                                placeholder="%"
                                                title="% de merma (pérdida al pelar/cocinar)"
                                            />
                                        </div>
                                        <div className="col-span-12 sm:col-span-1 flex justify-end sm:justify-start">
                                            <button
                                                onClick={() => quitarIngrediente(idx)}
                                                className="text-slate-500 hover:text-red-400 p-2"
                                                title="Eliminar ingrediente"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>

                        {/* Costos adicionales */}
                        <Card>
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-sm font-semibold text-white">Costos adicionales</h3>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    leftIcon={<Truck className="w-4 h-4" />}
                                    onClick={agregarCosto}
                                >
                                    Añadir
                                </Button>
                            </div>
                            {costosAdicionales.length === 0 && (
                                <p className="text-xs text-slate-500 py-2 text-center">
                                    Transporte, empaque, mano de obra…
                                </p>
                            )}
                            <div className="space-y-2">
                                {costosAdicionales.map((c, idx) => (
                                    <div key={idx} className="flex gap-2">
                                        <Input
                                            value={c.concepto}
                                            onChange={(e) => actualizarCosto(idx, 'concepto', e.target.value)}
                                            placeholder="Concepto (ej. Transporte)"
                                            className="flex-1"
                                        />
                                        <Input
                                            type="number"
                                            value={c.monto}
                                            onChange={(e) =>
                                                actualizarCosto(idx, 'monto', parseFloat(e.target.value) || 0)
                                            }
                                            placeholder="Monto"
                                            className="w-32"
                                        />
                                        <button
                                            onClick={() => quitarCosto(idx)}
                                            className="text-slate-500 hover:text-red-400 p-2"
                                            title="Eliminar"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    </div>

                    {/* Columna derecha: resumen y acciones */}
                    <div className="space-y-4">
                        <Card>
                            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                                <Calculator className="w-4 h-4" /> Resumen de costos
                            </h3>
                            {resumen ? (
                                <div className="space-y-2 text-sm">
                                    <div className="flex justify-between text-slate-400">
                                        <span>Ingredientes</span>
                                        <span className="tabular-nums">
                                            {formatCurrency(resumen.costoIngredientes)}
                                        </span>
                                    </div>
                                    <div className="flex justify-between text-slate-400">
                                        <span>Adicionales</span>
                                        <span className="tabular-nums">
                                            {formatCurrency(resumen.costoAdicionales)}
                                        </span>
                                    </div>
                                    <div className="border-t border-white/10 pt-2 flex justify-between font-semibold text-white">
                                        <span>Costo total lote</span>
                                        <span className="tabular-nums">
                                            {formatCurrency(resumen.costoTotalLote)}
                                        </span>
                                    </div>
                                    <div className="flex justify-between text-emerald-400 font-semibold">
                                        <span>Costo por unidad</span>
                                        <span className="tabular-nums">
                                            {formatCurrency(resumen.costoPorUnidad)}
                                        </span>
                                    </div>
                                </div>
                            ) : (
                                <p className="text-xs text-slate-500">
                                    Añade ingredientes para ver el cálculo
                                </p>
                            )}
                        </Card>

                        <div className="space-y-2">
                            <Button
                                fullWidth
                                onClick={guardar}
                                loading={guardando}
                                leftIcon={!guardando ? <Check className="w-4 h-4" /> : undefined}
                            >
                                {recetaActiva.id ? 'Guardar cambios' : 'Guardar receta'}
                            </Button>
                            {recetaActiva.id && (
                                <Button
                                    fullWidth
                                    variant="secondary"
                                    onClick={handleProducir}
                                    loading={produciendo}
                                    leftIcon={!produciendo ? <ChefHat className="w-4 h-4" /> : undefined}
                                >
                                    Producir y descontar stock
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // ===== VISTA LISTA =====
    return (
        <div className="animate-fade-in">
            <PageHeader
                title="Fichas de costo"
                subtitle="Recetas y escandallos por lote"
                icon={<ChefHat className="w-5 h-5" />}
                actions={
                    <Button size="sm" leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNueva}>
                        Nueva receta
                    </Button>
                }
            />

            {recetas.length === 0 ? (
                <Card className="mt-4">
                    <EmptyState
                        icon={<ChefHat className="w-6 h-6" />}
                        title="No hay recetas"
                        description="Crea tu primera ficha de costo para calcular la inversión por lote"
                        action={
                            <Button leftIcon={<Plus className="w-4 h-4" />} onClick={abrirNueva}>
                                Nueva receta
                            </Button>
                        }
                    />
                </Card>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
                    {recetas.map((r) => {
                        const prodFinal = productos.find((p) => p.id === r.productoFinalId);
                        return (
                            <Card key={r.id} hoverable onClick={() => abrirEditar(r)}>
                                <div className="flex items-start gap-3 mb-3">
                                    <div className="w-10 h-10 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                                        <ChefHat className="w-5 h-5 text-slate-400" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-white truncate">
                                            {r.nombre}
                                        </p>
                                        <p className="text-xs text-slate-500 truncate">
                                            {prodFinal?.nombre || 'Producto eliminado'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between text-xs text-slate-400">
                                    <span>
                                        Produce: {r.cantidadProducida} {r.unidadProducida}
                                    </span>
                                    <span className="flex items-center gap-1">
                                        <DollarSign className="w-3 h-3" />
                                        {r.costosAdicionales?.length || 0} extras
                                    </span>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}
        </div>
    );
}