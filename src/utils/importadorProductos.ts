// src/utils/importarProductosJSON.ts
import { db } from '@/db';
import type { PuntoDeVenta } from '@/db';

interface CategoriaJSON {
    nombre: string;
    descripcion?: string;
}

interface ProductoJSON {
    nombre: string;
    categoria?: string;
    precioVenta: number;
    precioCompra?: number;
    stockActual?: number;
    stockMinimo?: number;
    codigoBarras?: string;
    unidadMedida?: string;
    imagen?: string;
}

interface ArchivoJSON {
    version?: number;
    categorias?: CategoriaJSON[];
    productos: ProductoJSON[];
}

export interface ResultadoImportacion {
    categoriasCreadas: number;
    categoriasReutilizadas: number;
    productosCreados: number;
    productosOmitidos: number;
    errores: string[];
}

export async function importarProductosJSON(
    archivo: ArchivoJSON,
    pdv: PuntoDeVenta
): Promise<ResultadoImportacion> {
    const resultado: ResultadoImportacion = {
        categoriasCreadas: 0,
        categoriasReutilizadas: 0,
        productosCreados: 0,
        productosOmitidos: 0,
        errores: [],
    };

    if (!pdv?.id) {
        resultado.errores.push('No hay punto de venta activo');
        return resultado;
    }

    const catsExistentes = await db.categorias
        .where('puntoDeVentaId')
        .equals(pdv.id)
        .toArray();

    const mapaCategorias = new Map<string, number>();
    catsExistentes.forEach((c) => {
        mapaCategorias.set(c.nombre.trim().toLowerCase(), c.id!);
    });

    const nombresCategorias = new Set<string>();
    (archivo.categorias ?? []).forEach((c) => {
        if (c.nombre?.trim()) nombresCategorias.add(c.nombre.trim());
    });
    archivo.productos.forEach((p) => {
        if (p.categoria?.trim()) nombresCategorias.add(p.categoria.trim());
    });

    for (const nombre of nombresCategorias) {
        const clave = nombre.toLowerCase();
        if (mapaCategorias.has(clave)) {
            resultado.categoriasReutilizadas++;
            continue;
        }
        try {
            const descripcion =
                archivo.categorias?.find(
                    (c) => c.nombre.trim().toLowerCase() === clave
                )?.descripcion ?? '';
            const id = await db.categorias.add({
                puntoDeVentaId: pdv.id,
                nombre,
                descripcion,
                creadoEn: new Date(),
            });
            mapaCategorias.set(clave, id);
            resultado.categoriasCreadas++;
        } catch (e: unknown) {
            resultado.errores.push(`Categoría "${nombre}": ${(e instanceof Error ? e.message : String(e))}`);
        }
    }

    if (mapaCategorias.size === 0) {
        const id = await db.categorias.add({
            puntoDeVentaId: pdv.id,
            nombre: 'General',
            descripcion: 'Categoría por defecto',
            creadoEn: new Date(),
        });
        mapaCategorias.set('general', id);
        resultado.categoriasCreadas++;
    }

    const categoriaDefaultId = mapaCategorias.get('general') ?? Array.from(mapaCategorias.values())[0];
    const prodsExistentes = await db.productos
        .where('puntoDeVentaId')
        .equals(pdv.id)
        .toArray();

    const codigosExistentes = new Set(
        prodsExistentes.map((p) => p.codigoBarras).filter(Boolean) as string[]
    );
    const nombresExistentes = new Set(
        prodsExistentes.map((p) => p.nombre.trim().toLowerCase())
    );

    for (const p of archivo.productos) {
        try {
            if (!p.nombre?.trim()) {
                resultado.errores.push('Producto sin nombre, omitido');
                resultado.productosOmitidos++;
                continue;
            }
            const nombre = p.nombre.trim();
            const claveNombre = nombre.toLowerCase();

            if (
                nombresExistentes.has(claveNombre) ||
                (p.codigoBarras && codigosExistentes.has(p.codigoBarras))
            ) {
                resultado.productosOmitidos++;
                continue;
            }

            const categoriaId =
                (p.categoria && mapaCategorias.get(p.categoria.trim().toLowerCase())) ||
                categoriaDefaultId;
            const imagen = typeof p.imagen === 'string' && /^https:\/\//i.test(p.imagen.trim())
                ? p.imagen.trim()
                : undefined;

            await db.productos.add({
                puntoDeVentaId: pdv.id,
                categoriaId,
                nombre,
                precioCompra: p.precioCompra ?? 0,
                precioVenta: p.precioVenta ?? 0,
                stockActual: p.stockActual ?? 0,
                stockMinimo: p.stockMinimo ?? 0,
                unidadMedida: p.unidadMedida ?? 'unidad',
                codigoBarras: p.codigoBarras?.trim() || undefined,
                imagen,
                fechaCreacion: new Date(),
                variantes: [],
            });

            if (p.codigoBarras) codigosExistentes.add(p.codigoBarras);
            nombresExistentes.add(claveNombre);
            resultado.productosCreados++;
        } catch (e: unknown) {
            resultado.errores.push(`Producto "${p.nombre}": ${(e instanceof Error ? e.message : String(e))}`);
        }
    }

    window.dispatchEvent(new Event('productos-cambiados'));
    return resultado;
}