// src/components/ui/ProductThumbnail.tsx
import { Package } from 'lucide-react';
import { cn } from '@/utils/cn';

interface ProductThumbnailProps {
    producto: { nombre: string; imagen?: string };
    /** Tamaño en píxeles (ancho = alto). Por defecto 64 */
    size?: number;
    className?: string;
}

export function ProductThumbnail({ producto, size = 64, className }: ProductThumbnailProps) {
    const initials = producto.nombre
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');

    return (
        <div
            className={cn(
                'relative shrink-0 overflow-hidden rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center',
                className
            )}
            style={{ width: size, height: size }}
        >
            {producto.imagen ? (
                <img
                    src={producto.imagen}
                    alt={producto.nombre}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    onError={(e) => {
                        // Si la imagen falla, ocultarla y mostrar fallback
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                />
            ) : (
                <div className="flex flex-col items-center justify-center text-slate-400">
                    {initials ? (
                        <span className="text-sm font-semibold tracking-tight">{initials}</span>
                    ) : (
                        <Package className="h-5 w-5" />
                    )}
                </div>
            )}
        </div>
    );
}