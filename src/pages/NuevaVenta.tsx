import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  ScanLine,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CreditCard,
  Banknote,
  ArrowLeftRight,
  Check,
  X,
  AlertCircle,
  Package,
  Tag,
  Printer,
  ArrowLeft,
  Percent,
  Weight,
  ChevronUp,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Badge, Input, Select, Modal } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';
import { NotificationBell } from '@/components/NotificationBell';
import { ProductThumbnail } from '@/components/ui/ProductThumbnail';
import { formatCurrency, formatCurrencyWithSymbol } from '@/utils/format';
import { db, stockTotalProducto, permiteFracciones, precioParaCliente } from '@/db';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Capacitor } from '@capacitor/core';
import type {
  Producto,
  Venta,
  Usuario,
  Cliente,
  Categoria,
  MetodoPago,
  ItemCarrito,
  VarianteProducto,
} from '@/db';
import { usePDV } from '@/contexts/PuntoDeVentaContext';
import { cargarPreferencias, type Preferencias, PREFERENCIAS_DEFAULT } from '@/utils/preferencias';
import { sonidos } from '@/utils/sonidos';
import { toast } from '@/utils/toast';
import { registrarLog } from '@/utils/logger';
import { estaCajaCerrada, reabrirCaja, obtenerEstadoCaja } from '@/utils/estadoCaja';
import { escucharCarrito } from '@/utils/carritoBus';
import { onScanBluetooth, iniciarEscuchaBluetooth } from '@/utils/scanner';
import EscanerCamara from '@/components/EscanerCamara';
import TicketPreview from '@/components/TicketPreview';

type PasoVenta = 'carrito' | 'pago' | 'confirmacion';

// Una línea del carrito se identifica por producto + variante
type LineaRef = { productoId: number; varianteId?: string };
const esLinea = (item: ItemCarrito, ref: LineaRef) =>
  item.productoId === ref.productoId && item.varianteId === ref.varianteId;

interface NuevaVentaProps {
  usuarioActual: Usuario;
  onCerrarSesion?: () => void;
}

export function NuevaVenta({ usuarioActual }: NuevaVentaProps) {
  const { pdvActivo, modoTodos } = usePDV();

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_DEFAULT);

  const [search, setSearch] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<string | 'todas'>('todas');
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [descuentoGlobalPorcentaje, setDescuentoGlobalPorcentaje] = useState(0);
  const [clienteId, setClienteId] = useState<number | ''>('');
  const [montoFiado, setMontoFiado] = useState('');
  const [notas, setNotas] = useState('');
  const [mostrarEscaner, setMostrarEscaner] = useState(false);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);

  const [paso, setPaso] = useState<PasoVenta>('carrito');
  const [metodoActivo, setMetodoActivo] = useState<MetodoPago['tipo'] | 'combinado'>('efectivo');
  const [efectivoRecibido, setEfectivoRecibido] = useState('');
  const [pagoExternoConfirmado, setPagoExternoConfirmado] = useState(false);
  const [pagoCombinado, setPagoCombinado] = useState({ efectivo: '', tarjeta: '', transferencia: '' });

  const [modalDescuentoItem, setModalDescuentoItem] = useState<LineaRef | null>(null);
  const [modalDescuentoGlobal, setModalDescuentoGlobal] = useState(false);
  const [modalVariantes, setModalVariantes] = useState<Producto | null>(null);
  const [modalCantidad, setModalCantidad] = useState<(LineaRef & { cantidad: string }) | null>(null);
  const [mostrarFiado, setMostrarFiado] = useState(false);
  const [ultimoEscaneo, setUltimoEscaneo] = useState<string | null>(null);

  const [cajaCerrada, setCajaCerrada] = useState(false);
  const [motivoReapertura, setMotivoReapertura] = useState('');
  const [modalReapertura, setModalReapertura] = useState(false);

  const [ultimaVenta, setUltimaVenta] = useState<Venta | null>(null);
  const [ventaParaTicket, setVentaParaTicket] = useState<Venta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [registrandoVenta, setRegistrandoVenta] = useState(false);
  const registrandoVentaRef = useRef(false);
  const ultimoEscaneoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const procesarCodigoEscaneadoRef = useRef<(codigo: string) => void>(() => {});

  // ===== CARGA INICIAL =====
  useEffect(() => {
    (async () => {
      try {
        const [cats, clis, p] = await Promise.all([
          db.categorias.toArray(),
          db.clientes.toArray(),
          cargarPreferencias(),
        ]);
        setCategorias(cats);
        setClientes(clis);
        setPrefs(p);
        sonidos.setActivos(p.sonidoAlCobrar);
      } catch (e) {
        console.error('[nueva-venta] Error cargando:', e);
      } finally {
        setCargando(false);
      }
    })();
  }, []);

  // Mantener pantalla despierta solo en nativo
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    KeepAwake.keepAwake().catch(() => { });
    return () => {
      KeepAwake.allowSleep().catch(() => { });
    };
  }, []);

  // ===== CARGA PRODUCTOS POR PDV =====
  useEffect(() => {
    if (!pdvActivo?.id) {
      setProductos([]);
      return;
    }
    db.productos
      .where('puntoDeVentaId')
      .equals(pdvActivo.id)
      .toArray()
      .then((prods) => {
        setProductos(prods.filter((p) => stockTotalProducto(p) > 0 || p.esCompuesto));
      });
  }, [pdvActivo?.id]);

  // ===== RECARGAR PRODUCTOS CUANDO OTRA PANTALLA CAMBIA EL STOCK =====
  useEffect(() => {
    const reload = () => {
      if (!pdvActivo?.id) return;
      db.productos
        .where('puntoDeVentaId')
        .equals(pdvActivo.id)
        .toArray()
        .then((prods) => {
          setProductos(prods.filter((p) => stockTotalProducto(p) > 0 || p.esCompuesto));
        });
    };
    window.addEventListener('productos-cambiados', reload);
    return () => window.removeEventListener('productos-cambiados', reload);
  }, [pdvActivo?.id]);

  // ===== CAJA CERRADA =====
  useEffect(() => {
    setCajaCerrada(pdvActivo?.id ? estaCajaCerrada(pdvActivo.id) : false);
  }, [pdvActivo?.id]);

  // ===== AVISAR AL APP CUÁNTOS ITEMS HAY EN EL CARRITO =====
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('carrito-actualizado', { detail: { count: carrito.length } })
    );
  }, [carrito.length]);

  useEffect(() => {
    if (carrito.length !== 0) return;

    setCartSheetOpen(false);
    setDescuentoGlobalPorcentaje(0);
    setClienteId('');
    setMontoFiado('');
    setMostrarFiado(false);
    setEfectivoRecibido('');
    setPagoCombinado({ efectivo: '', tarjeta: '', transferencia: '' });
    setMetodoActivo('efectivo');
    setNotas('');
    setModalDescuentoItem(null);
    setModalDescuentoGlobal(false);
    setModalVariantes(null);
    setModalCantidad(null);
  }, [carrito.length]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(
        new CustomEvent('carrito-actualizado', { detail: { count: 0 } })
      );
      if (ultimoEscaneoTimeoutRef.current) {
        clearTimeout(ultimoEscaneoTimeoutRef.current);
      }
    };
  }, []);

  // ===== 🛡️ REVALIDAR CARRITO CUANDO CAMBIAN LOS PRODUCTOS =====
  useEffect(() => {
    let huboAjustes = false;
    const carritoValidado = carrito.flatMap((item) => {
      const producto = productos.find((p) => p.id === item.productoId);
      if (!producto) {
        huboAjustes = true;
        return [];
      }
      if (producto.esCompuesto) return [item];

      const stock = item.varianteId
        ? producto.variantes?.find((variante) => variante.id === item.varianteId)?.stockActual ?? 0
        : stockTotalProducto(producto);

      // Para unidades indivisibles nunca ajustar una línea a un stock fraccionario.
      const stockDisponible = item.permiteFracciones ? stock : Math.floor(stock);
      if (stockDisponible <= 0) {
        huboAjustes = true;
        toast.warn('Producto agotado', `${item.productoNombre} se quitó del carrito`);
        return [];
      }
      if (item.cantidad > stockDisponible) {
        huboAjustes = true;
        toast.warn('Stock actualizado', `${item.productoNombre}: cantidad ajustada a ${stockDisponible}`);
        return [{
          ...item,
          cantidad: stockDisponible,
          subtotal: stockDisponible * item.precioUnitario * (1 - (item.descuentoPorcentaje ?? 0) / 100),
        }];
      }
      return [item];
    });

    if (huboAjustes) setCarrito(carritoValidado);
    // El carrito se revalida cuando cambia el catálogo o el stock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productos]);

  // ===== ESCÁNER USB / BLUETOOTH HID (lector teclado) =====
  useEffect(() => {
    const cleanup = iniciarEscuchaBluetooth();
    const unsub = onScanBluetooth((codigo) => procesarCodigoEscaneadoRef.current(codigo));
    return () => {
      cleanup();
      unsub();
    };
  }, []);

  // ===== ESCUCHAR A CLARA =====
  useEffect(() => {
    const off = escucharCarrito((items) => {
      agregarMultiplesAlCarrito(items);
    });
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productos, clienteId, carrito]);

  // ===== CÁLCULOS =====
  const productosFiltrados = useMemo(() => {
    let lista = productos;
    if (categoriaFiltro !== 'todas') {
      lista = lista.filter((p) => String(p.categoriaId) === categoriaFiltro);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      lista = lista.filter(
        (p) =>
          p.nombre.toLowerCase().includes(q) ||
          (p.codigoBarras && p.codigoBarras.includes(q))
      );
    }
    return lista;
  }, [productos, categoriaFiltro, search]);

  const categoriasFiltradas = useMemo(() => {
    if (!pdvActivo) return categorias;
    return categorias.filter((c) => c.puntoDeVentaId === pdvActivo.id);
  }, [categorias, pdvActivo]);

  const clienteSeleccionado = useMemo(
    () => clientes.find((c) => c.id === clienteId) ?? null,
    [clientes, clienteId]
  );

  const subtotal = carrito.reduce((s, item) => s + item.subtotal, 0);
  const descuentoGlobal = (subtotal * descuentoGlobalPorcentaje) / 100;
  const baseImponible = Math.max(0, subtotal - descuentoGlobal);
  const impuestoPct = pdvActivo?.impuestoPorcentaje ?? 0;
  const impuesto = Math.round(baseImponible * (impuestoPct / 100));
  const total = baseImponible + impuesto;
  const totalItems = carrito.reduce((s, i) => s + i.cantidad, 0);

  const fiadoNumRaw = parseFloat(montoFiado) || 0;
  const fiadoNum = Math.min(Math.max(0, fiadoNumRaw), total);
  const montoAPagar = Math.max(0, total - fiadoNum);

  const efectivoNum = parseFloat(efectivoRecibido) || 0;
  const vuelto = efectivoNum - montoAPagar;

  const importesCombinados = [
    pagoCombinado.efectivo,
    pagoCombinado.tarjeta,
    pagoCombinado.transferencia,
  ].map((valor) => (valor.trim() === '' ? 0 : Number(valor)));
  const pagosCombinadosValidos = importesCombinados.every(
    (importe) => Number.isFinite(importe) && importe >= 0
  );
  const pagosCombinadosTotal = importesCombinados.reduce((suma, importe) => suma + importe, 0);
  const combinadoCompleto =
    montoAPagar === 0 ||
    (pagosCombinadosValidos && Math.abs(pagosCombinadosTotal - montoAPagar) < 0.01);
  const combinadoRequiereConfirmacion =
    Number(pagoCombinado.tarjeta) > 0 || Number(pagoCombinado.transferencia) > 0;
  const combinadoListo =
    combinadoCompleto && (!combinadoRequiereConfirmacion || pagoExternoConfirmado);

  const pagoCubierto =
    montoAPagar === 0
      ? true
      : metodoActivo === 'efectivo'
        ? efectivoNum >= montoAPagar
        : metodoActivo === 'combinado'
          ? combinadoListo
          : pagoExternoConfirmado;

  useEffect(() => {
    setPagoExternoConfirmado(false);
  }, [montoAPagar, metodoActivo, pagoCombinado.tarjeta, pagoCombinado.transferencia]);

  const clienteRequerido = fiadoNum > 0 || total === 0;
  const clienteValido = !clienteRequerido || Boolean(clienteSeleccionado);

  const puedeRegistrar =
    carrito.length > 0 &&
    !cajaCerrada &&
    pagoCubierto &&
    clienteValido;

  const teclearEfectivo = (tecla: string) => {
    if (tecla === '⌫') {
      setEfectivoRecibido((prev) => prev.slice(0, -1));
      return;
    }
    if (tecla === '.' && efectivoRecibido.includes('.')) return;
    setEfectivoRecibido((prev) => {
      if (prev === '0' && tecla !== '.') return tecla;
      return (prev + tecla).slice(0, 10);
    });
  };

  // ===== ACCIONES SOBRE EL CARRITO =====
  const precioPara = (producto: Producto): number => {
    return precioParaCliente(producto, clienteSeleccionado);
  };

  const seleccionarCliente = (nuevoClienteId: number | '') => {
    const nuevoCliente = clientes.find((cliente) => cliente.id === nuevoClienteId) ?? null;
    const carritoActualizado = carrito.map((item) => {
      const producto = productos.find((p) => p.id === item.productoId);
      if (!producto) return item;
      const variante = item.varianteId
        ? producto.variantes?.find((v) => v.id === item.varianteId)
        : undefined;
      const precioUnitario =
        precioParaCliente(producto, nuevoCliente) + (variante?.precioExtra ?? 0);
      return {
        ...item,
        precioUnitario,
        subtotal:
          item.cantidad *
          precioUnitario *
          (1 - (item.descuentoPorcentaje ?? 0) / 100),
      };
    });

    setClienteId(nuevoClienteId);
    setCarrito(carritoActualizado);
  };

  const agregarAlCarrito = (producto: Producto, variante?: VarianteProducto): boolean => {
    const precio = precioPara(producto) + (variante?.precioExtra ?? 0);
    const stock = variante ? variante.stockActual : stockTotalProducto(producto);
    const permiteFraccion = permiteFracciones(producto.unidadMedida);

    const existente = carrito.find(
      (item) =>
        item.productoId === producto.id &&
        ((variante && item.varianteId === variante.id) || (!variante && !item.varianteId))
    );
    const cantidadExistente = existente?.cantidad ?? 0;
    const disponible = producto.esCompuesto ? Number.POSITIVE_INFINITY : stock - cantidadExistente;
    const cantidadAAgregar = producto.esCompuesto
      ? 1
      : permiteFraccion
        ? Math.min(1, disponible)
        : 1;

    if (
      !producto.esCompuesto &&
      (disponible <= 0 || (!permiteFraccion && disponible < 1) || cantidadAAgregar <= 0)
    ) {
      sonidos.error();
      toast.error(
        'Stock insuficiente',
        `${producto.nombre}${variante ? ` (${variante.nombre})` : ''}: quedan ${Math.max(0, disponible)} disponibles`
      );
      return false;
    }

    if (existente) {
      const nuevaCantidad = existente.cantidad + cantidadAAgregar;
      setCarrito(
        carrito.map((item) =>
          item === existente
            ? {
                ...item,
                cantidad: nuevaCantidad,
                subtotal:
                  nuevaCantidad *
                  item.precioUnitario *
                  (1 - (item.descuentoPorcentaje ?? 0) / 100),
              }
            : item
        )
      );
    } else {
      setCarrito([
        ...carrito,
        {
          productoId: producto.id!,
          productoNombre: producto.nombre,
          codigoBarras: variante?.codigoBarras || producto.codigoBarras,
          cantidad: cantidadAAgregar,
          precioUnitario: precio,
          precioCompra: producto.precioCompra ?? 0,
          subtotal: precio * cantidadAAgregar,
          descuentoPorcentaje: 0,
          unidadMedida: producto.unidadMedida,
          permiteFracciones: permiteFraccion,
          esCompuesto: producto.esCompuesto,
          componentes: producto.componentes,
          varianteId: variante?.id,
          varianteNombre: variante?.nombre,
          imagen: producto.imagen,
        },
      ]);
    }

    sonidos.agregar();
    return true;
  };

  const agregarMultiplesAlCarrito = (items: { productoId: number; cantidad: number }[]) => {
    const nuevo = [...carrito];
    let algunoAgregado = false;
    const noAgregados: string[] = [];

    for (const item of items) {
      const prod = productos.find((p) => p.id === item.productoId);
      if (!prod) continue;
      if (prod.tieneVariantes) {
        noAgregados.push(`${prod.nombre} (elige una variante)`);
        continue;
      }

      const cantidadSolicitada = Number(item.cantidad);
      const permiteFraccion = permiteFracciones(prod.unidadMedida);
      if (
        !Number.isFinite(cantidadSolicitada) ||
        cantidadSolicitada <= 0 ||
        (!permiteFraccion && !Number.isInteger(cantidadSolicitada))
      ) {
        noAgregados.push(prod.nombre);
        continue;
      }

      const precio = precioPara(prod);
      const stock = stockTotalProducto(prod);
      const stockDisponible = permiteFraccion ? stock : Math.floor(stock);

      if (!prod.esCompuesto && stockDisponible <= 0) {
        noAgregados.push(prod.nombre);
        continue;
      }

      const idx = nuevo.findIndex((i) => i.productoId === prod.id && !i.varianteId);

      if (idx >= 0) {
        const existente = nuevo[idx];
        const cantidadAcumulada = existente.cantidad + cantidadSolicitada;
        const nuevaCantidad = prod.esCompuesto
          ? cantidadAcumulada
          : Math.min(cantidadAcumulada, stockDisponible);
        if (nuevaCantidad > existente.cantidad) {
          nuevo[idx] = {
            ...existente,
            cantidad: nuevaCantidad,
            subtotal:
              nuevaCantidad *
              existente.precioUnitario *
              (1 - (existente.descuentoPorcentaje ?? 0) / 100),
          };
          algunoAgregado = true;
          if (nuevaCantidad < cantidadAcumulada) {
            noAgregados.push(`${prod.nombre} (stock disponible: ${stockDisponible})`);
          }
        } else {
          noAgregados.push(prod.nombre);
        }
      } else {
        const cantidad = prod.esCompuesto
          ? cantidadSolicitada
          : Math.min(cantidadSolicitada, stockDisponible);
        if (cantidad <= 0) {
          noAgregados.push(prod.nombre);
          continue;
        }
        nuevo.push({
          productoId: prod.id!,
          productoNombre: prod.nombre,
          codigoBarras: prod.codigoBarras,
          cantidad,
          precioUnitario: precio,
          precioCompra: prod.precioCompra ?? 0,
          subtotal: precio * cantidad,
          descuentoPorcentaje: 0,
          unidadMedida: prod.unidadMedida,
          permiteFracciones: permiteFraccion,
          esCompuesto: prod.esCompuesto,
          componentes: prod.componentes,
          imagen: prod.imagen,
        });
        algunoAgregado = true;
        if (cantidad < cantidadSolicitada) {
          noAgregados.push(`${prod.nombre} (stock disponible: ${stockDisponible})`);
        }
      }
    }

    if (algunoAgregado) {
      setCarrito(nuevo);
      sonidos.agregar();
    }
    if (noAgregados.length > 0) {
      toast.warn('Algunos productos no se agregaron', `${noAgregados.join(', ')}`);
    }
  };

  const handleClickProducto = async (producto: Producto) => {
    let prodFresco: Producto | undefined;
    try {
      prodFresco = await db.productos.get(producto.id!);
    } catch (e) {
      console.error('[nueva-venta] Error recargando producto:', e);
    }

    if (!prodFresco) {
      toast.error('Producto no encontrado');
      return;
    }

    setProductos((prev) => {
      const existe = prev.some((p) => p.id === prodFresco!.id);
      if (existe) {
        return prev.map((p) => (p.id === prodFresco!.id ? prodFresco! : p));
      }
      return prev;
    });

    const stockFresco = stockTotalProducto(prodFresco);

    if (!prodFresco.esCompuesto && !prodFresco.tieneVariantes && stockFresco <= 0) {
      sonidos.error();
      toast.error('Sin stock', `${prodFresco.nombre} no tiene stock disponible`);
      return;
    }

    if (prodFresco.tieneVariantes) {
      const conStock = prodFresco.variantes?.filter((v) => v.stockActual > 0) ?? [];
      if (conStock.length === 0) {
        sonidos.error();
        toast.error('Sin stock', `${prodFresco.nombre} no tiene variantes disponibles`);
        return;
      }
      if (conStock.length === 1) {
        agregarAlCarrito(prodFresco, conStock[0]);
        return;
      }
      setModalVariantes(prodFresco);
      return;
    }

    agregarAlCarrito(prodFresco);
  };

  const cambiarCantidad = (item: ItemCarrito, delta: number) => {
    const producto = productos.find((p) => p.id === item.productoId);
    if (!producto) return;

    const stock = item.varianteId
      ? producto.variantes?.find((v) => v.id === item.varianteId)?.stockActual ?? 0
      : stockTotalProducto(producto);

    let nuevaCantidad = item.cantidad + delta;
    if (!item.esCompuesto && delta > 0 && item.permiteFracciones && nuevaCantidad > stock) {
      nuevaCantidad = stock;
    }

    if (
      !item.esCompuesto &&
      (nuevaCantidad > stock || (delta > 0 && nuevaCantidad <= item.cantidad))
    ) {
      sonidos.error();
      toast.error('Stock insuficiente', `Solo quedan ${stock}`);
      return;
    }

    if (nuevaCantidad <= 0) {
      setCarrito((prev) => prev.filter((i) => i !== item));
      sonidos.quitar();
      return;
    }

    setCarrito((prev) =>
      prev.map((i) =>
        i === item
          ? {
            ...i,
            cantidad: nuevaCantidad,
            subtotal:
              nuevaCantidad * i.precioUnitario * (1 - (i.descuentoPorcentaje ?? 0) / 100),
          }
          : i
      )
    );
    sonidos.tecla();
  };

  const aplicarDescuentoItem = (ref: LineaRef, pct: number) => {
    setCarrito((prev) =>
      prev.map((item) =>
        esLinea(item, ref)
          ? {
            ...item,
            descuentoPorcentaje: pct,
            subtotal: item.cantidad * item.precioUnitario * (1 - pct / 100),
          }
          : item
      )
    );
    setModalDescuentoItem(null);
  };

  const aplicarCantidadModal = () => {
    if (!modalCantidad) return;
    const cant = Number(modalCantidad.cantidad);
    if (!Number.isFinite(cant) || cant <= 0) {
      toast.error('Cantidad inválida');
      return;
    }

    const item = carrito.find((i) => esLinea(i, modalCantidad));
    if (!item) return;

    const producto = productos.find((p) => p.id === item.productoId);
    const stock = item.varianteId
      ? producto?.variantes?.find((v) => v.id === item.varianteId)?.stockActual ?? 0
      : producto ? stockTotalProducto(producto) : 0;

    if (!item.permiteFracciones && !Number.isInteger(cant)) {
      toast.error('Cantidad inválida', 'Este producto se vende por unidades enteras');
      return;
    }

    if (!item.esCompuesto && cant > stock) {
      sonidos.error();
      toast.error('Stock insuficiente', `Solo quedan ${stock}`);
      return;
    }

    setCarrito((prev) =>
      prev.map((i) =>
        esLinea(i, modalCantidad)
          ? {
            ...i,
            cantidad: cant,
            subtotal: cant * i.precioUnitario * (1 - (i.descuentoPorcentaje ?? 0) / 100),
          }
          : i
      )
    );
    setModalCantidad(null);
  };

  const eliminarItem = (item: ItemCarrito) => {
    setCarrito((prev) => prev.filter((i) => i !== item));
    sonidos.quitar();
  };

  const limpiarCarrito = () => {
    setCarrito([]);
    setDescuentoGlobalPorcentaje(0);
    setClienteId('');
    setMontoFiado('');
    setEfectivoRecibido('');
    setPagoCombinado({ efectivo: '', tarjeta: '', transferencia: '' });
    setMostrarFiado(false);
    setNotas('');
    setCartSheetOpen(false);
  };

  // ===== ESCÁNER =====
  const procesarCodigoEscaneado = async (codigo: string) => {
    const limpio = codigo.trim();
    if (!limpio) return;
    if (!pdvActivo?.id) return;

    try {
      const prodsFrescos = await db.productos
        .where('puntoDeVentaId')
        .equals(pdvActivo.id)
        .toArray();

      let producto = prodsFrescos.find((p) => p.codigoBarras === limpio);
      let variante: VarianteProducto | undefined;

      if (!producto) {
        for (const p of prodsFrescos) {
          const v = p.variantes?.find((v) => v.codigoBarras === limpio);
          if (v) {
            producto = p;
            variante = v;
            break;
          }
        }
      }

      if (producto) {
        setProductos((prev) => prev.map((p) => (p.id === producto!.id ? producto! : p)));

        if (!variante && producto.tieneVariantes) {
          const variantesConStock = producto.variantes?.filter((v) => v.stockActual > 0) ?? [];
          if (variantesConStock.length === 0) {
            sonidos.error();
            setUltimoEscaneo(`❌ ${producto.nombre}: sin variantes disponibles`);
          } else if (variantesConStock.length === 1) {
            variante = variantesConStock[0];
            const agregado = agregarAlCarrito(producto, variante);
            setUltimoEscaneo(
              agregado
                ? `✅ ${producto.nombre} (${variante.nombre}) agregado`
                : `❌ ${producto.nombre} (${variante.nombre}): stock insuficiente`
            );
          } else {
            setModalVariantes(producto);
            setUltimoEscaneo(`ℹ️ ${producto.nombre}: elige una variante`);
          }
        } else {
          const agregado = agregarAlCarrito(producto, variante);
          setUltimoEscaneo(
            agregado
              ? `✅ ${producto.nombre}${variante ? ` (${variante.nombre})` : ''} agregado`
              : `❌ ${producto.nombre}: stock insuficiente`
          );
        }
        if (prefs.vibracionAlEscanear && navigator.vibrate) navigator.vibrate(50);
      } else {
        sonidos.error();
        setUltimoEscaneo(`❌ Código no registrado: ${limpio}`);
      }
    } catch (e) {
      console.error('[nueva-venta] Error escaneo:', e);
    }
    if (ultimoEscaneoTimeoutRef.current) {
      clearTimeout(ultimoEscaneoTimeoutRef.current);
    }
    ultimoEscaneoTimeoutRef.current = setTimeout(() => {
      setUltimoEscaneo(null);
      ultimoEscaneoTimeoutRef.current = null;
    }, 3000);
  };
  procesarCodigoEscaneadoRef.current = procesarCodigoEscaneado;

  // ===== PAGO =====
  const iniciarPago = (metodo: MetodoPago['tipo'] | 'combinado' = 'efectivo') => {
    setCartSheetOpen(false);
    setPaso('pago');
    setMetodoActivo(metodo);
    setEfectivoRecibido('');
    setPagoCombinado({ efectivo: '', tarjeta: '', transferencia: '' });
    setPagoExternoConfirmado(false);
  };

  const registrarVenta = async (forzarTicket = false) => {
    // Evita que dos pulsaciones rápidas creen dos ventas iguales.
    if (registrandoVentaRef.current) return;

    const pdvId = pdvActivo?.id;
    if (!pdvId) {
      toast.error('Sin punto de venta');
      return;
    }
    // No confiar solo en el estado React: otra pestaña/dispositivo puede
    // haber cerrado la caja desde que se montó esta pantalla.
    if (cajaCerrada || estaCajaCerrada(pdvId)) {
      setCajaCerrada(true);
      toast.error('Caja cerrada', 'Reabre la caja para vender');
      return;
    }
    if (carrito.length === 0) {
      toast.warn('Carrito vacío');
      return;
    }
    if (clienteRequerido && !clienteSeleccionado) {
      toast.warn('Cliente requerido', 'Selecciona un cliente válido para registrar esta venta');
      return;
    }
    if (montoAPagar > 0 && !pagoCubierto) {
      toast.warn('Pago incompleto', 'Revisa el importe recibido o los métodos de pago');
      return;
    }

    registrandoVentaRef.current = true;
    setRegistrandoVenta(true);

    try {
      const metodosPago: MetodoPago[] = [];

      if (fiadoNum > 0) {
        metodosPago.push({
          tipo: 'fiado',
          monto: fiadoNum,
          moneda: 'CUP',
          montoEnCUP: fiadoNum,
        });
      }

      if (montoAPagar > 0) {
        if (metodoActivo === 'combinado') {
          const ef = parseFloat(pagoCombinado.efectivo) || 0;
          const ta = parseFloat(pagoCombinado.tarjeta) || 0;
          const tr = parseFloat(pagoCombinado.transferencia) || 0;
          if (ef > 0) metodosPago.push({ tipo: 'efectivo', monto: ef, moneda: 'CUP', montoEnCUP: ef });
          if (ta > 0) metodosPago.push({ tipo: 'tarjeta', monto: ta, moneda: 'CUP', montoEnCUP: ta });
          if (tr > 0) metodosPago.push({ tipo: 'transferencia', monto: tr, moneda: 'CUP', montoEnCUP: tr });
        } else if (metodoActivo === 'efectivo') {
          metodosPago.push({ tipo: 'efectivo', monto: montoAPagar, moneda: 'CUP', montoEnCUP: montoAPagar });
        } else {
          metodosPago.push({ tipo: metodoActivo, monto: montoAPagar, moneda: 'CUP', montoEnCUP: montoAPagar });
        }
      }

      const vendedor = await db.usuarios.get(usuarioActual.id!);
      const comision = vendedor?.comisionPorcentaje
        ? total * (vendedor.comisionPorcentaje / 100)
        : 0;

      const venta: Omit<Venta, 'id'> = {
        items: carrito,
        total,
        subtotalSinDescuento: subtotal,
        descuentoGlobalPorcentaje: descuentoGlobalPorcentaje || undefined,
        descuentoGlobalMonto: descuentoGlobal || undefined,
        impuestoPorcentaje: impuestoPct || undefined,
        impuestoMonto: impuesto || undefined,
        totalConImpuesto: impuesto > 0 ? total : undefined,
        fecha: new Date(),
        vendedorId: usuarioActual.id!,
        vendedorNombre: usuarioActual.nombre,
        estado: 'completada',
        metodosPago,
        notas: notas || undefined,
        comisionVendedor: comision,
        esFiado: fiadoNum > 0,
        clienteId: clienteSeleccionado?.id,
        clienteNombre: clienteSeleccionado?.nombre,
        vueltoCUP: metodoActivo === 'efectivo' && vuelto > 0 ? vuelto : 0,
        puntoDeVentaId: pdvId,
        puntoDeVentaNombre: pdvActivo.nombre,
      };

      // Venta, inventario, movimientos y saldo del cliente se confirman juntos.
      // Si cualquier escritura falla, Dexie revierte toda la operación.
      const resultado = await db.transaction(
        'rw',
        db.ventas,
        db.productos,
        db.movimientosInventario,
        db.clientes,
        async () => {
          // Segunda comprobación justo antes de escribir la venta para reducir
          // la ventana de carrera con un cierre efectuado desde otra pantalla.
          if (estaCajaCerrada(pdvId)) throw new Error('CAJA_CERRADA');
          const productosPdv = await db.productos
            .where('puntoDeVentaId')
            .equals(pdvId)
            .toArray();
          const productosPorId = new Map<number, Producto>(
            productosPdv.map((producto) => [producto.id!, producto] as [number, Producto])
          );

          const obtenerProducto = async (id: number) => {
            const cacheado = productosPorId.get(id);
            if (cacheado) return cacheado;
            const producto = await db.productos.get(id);
            if (producto) productosPorId.set(id, producto);
            return producto;
          };

          const requerimientos = new Map<
            string,
            { productoId: number; varianteId?: string; cantidad: number; nombre: string; esVariante: boolean }
          >();
          const problemasStock: string[] = [];

          const acumularRequerimiento = (
            productoId: number,
            cantidad: number,
            nombre: string,
            varianteId?: string
          ) => {
            const esVariante = Boolean(varianteId);
            const key = esVariante
              ? `variante:${productoId}:${varianteId}`
              : `producto:${productoId}`;
            const actual = requerimientos.get(key);
            requerimientos.set(key, {
              productoId,
              varianteId,
              cantidad: (actual?.cantidad ?? 0) + cantidad,
              nombre,
              esVariante,
            });
          };

          // Agrupa cantidades repetidas para no validar cada línea contra el
          // mismo stock completo (incluye ingredientes de productos compuestos).
          for (const item of carrito) {
            if (!Number.isFinite(item.cantidad) || item.cantidad <= 0) {
              problemasStock.push(`${item.productoNombre}: cantidad inválida`);
              continue;
            }

            const producto = await obtenerProducto(item.productoId);
            if (!producto) {
              problemasStock.push(`${item.productoNombre}: producto no encontrado`);
              continue;
            }
            if (producto.puntoDeVentaId !== pdvId) {
              problemasStock.push(`${producto.nombre}: pertenece a otro punto de venta`);
              continue;
            }
            if (!permiteFracciones(producto.unidadMedida) && !Number.isInteger(item.cantidad)) {
              problemasStock.push(`${producto.nombre}: debe venderse en unidades enteras`);
              continue;
            }
            if (
              producto.esCompuesto &&
              (!producto.componentes?.length || producto.tieneVariantes)
            ) {
              problemasStock.push(`${producto.nombre}: receta vacía o incompatible con variantes`);
              continue;
            }

            if (item.varianteId) {
              acumularRequerimiento(
                producto.id!,
                item.cantidad,
                `${producto.nombre} (${item.varianteNombre ?? 'variante'})`,
                item.varianteId
              );
            } else if (producto.esCompuesto && producto.componentes?.length) {
              for (const componente of producto.componentes) {
                const productoComponente = await obtenerProducto(componente.productoId);
                if (!productoComponente) {
                  problemasStock.push(`${componente.productoNombre}: componente no encontrado`);
                  continue;
                }
                if (productoComponente.puntoDeVentaId !== pdvId) {
                  problemasStock.push(`${productoComponente.nombre}: componente de otro punto de venta`);
                  continue;
                }
                if (!Number.isFinite(componente.cantidad) || componente.cantidad <= 0) {
                  problemasStock.push(`${productoComponente.nombre}: cantidad de receta inválida`);
                  continue;
                }
                const cantidadComponente = componente.cantidad * item.cantidad;
                if (
                  !permiteFracciones(productoComponente.unidadMedida) &&
                  !Number.isInteger(cantidadComponente)
                ) {
                  problemasStock.push(
                    `${productoComponente.nombre}: la receta requiere una fracción de una unidad indivisible`
                  );
                  continue;
                }
                if (productoComponente.tieneVariantes || productoComponente.esCompuesto) {
                  problemasStock.push(`${productoComponente.nombre}: componente con variantes o receta compuesta no compatible`);
                  continue;
                }
                acumularRequerimiento(
                  productoComponente.id!,
                  componente.cantidad * item.cantidad,
                  productoComponente.nombre
                );
              }
            } else if (producto.tieneVariantes) {
              problemasStock.push(`${producto.nombre}: selecciona una variante`);
            } else if (!producto.esCompuesto) {
              acumularRequerimiento(producto.id!, item.cantidad, producto.nombre);
            }
          }

          for (const requerimiento of requerimientos.values()) {
            const producto = await obtenerProducto(requerimiento.productoId);
            const variante = requerimiento.esVariante
              ? producto?.variantes?.find((v) => v.id === requerimiento.varianteId)
              : undefined;
            const disponible = requerimiento.esVariante
              ? variante?.stockActual ?? 0
              : producto?.stockActual ?? 0;

            if (!producto || disponible + 0.000001 < requerimiento.cantidad) {
              problemasStock.push(
                `${requerimiento.nombre} (disponible: ${disponible}, necesario: ${requerimiento.cantidad})`
              );
            }
          }

          if (problemasStock.length > 0) {
            return {
              ventaId: null as number | null,
              problemasStock,
              saldoClienteActualizado: undefined as number | undefined,
            };
          }

          const ventaId = await db.ventas.add(venta);

          for (const item of carrito) {
            const producto = await db.productos.get(item.productoId);
            if (!producto) throw new Error(`No se encontró el producto ${item.productoNombre}`);
            if (producto.puntoDeVentaId !== pdvId) {
              throw new Error(`${producto.nombre} pertenece a otro punto de venta`);
            }

            if (item.varianteId) {
              const variante = producto.variantes?.find((v) => v.id === item.varianteId);
              if (!variante) throw new Error(`No se encontró la variante de ${producto.nombre}`);

              const stockNuevoVariante = variante.stockActual - item.cantidad;
              const variantesActualizadas = producto.variantes!.map((v) =>
                v.id === item.varianteId ? { ...v, stockActual: stockNuevoVariante } : v
              );
              const stockTotal = variantesActualizadas.reduce((s, v) => s + v.stockActual, 0);

              await db.productos.update(producto.id!, {
                variantes: variantesActualizadas,
                stockActual: stockTotal,
              });
              await db.movimientosInventario.add({
                productoId: producto.id!,
                productoNombre: `${producto.nombre} (${item.varianteNombre})`,
                tipo: 'salida',
                cantidad: item.cantidad,
                motivo: 'Venta',
                fecha: new Date(),
                realizadoPor: usuarioActual.nombre,
                stockAnterior: variante.stockActual,
                stockNuevo: stockNuevoVariante,
                puntoDeVentaId: pdvId,
                varianteId: item.varianteId,
                varianteNombre: item.varianteNombre,
              });
            } else if (producto.esCompuesto && producto.componentes) {
              for (const componente of producto.componentes) {
                const productoComponente = await db.productos.get(componente.productoId);
                if (!productoComponente) {
                  throw new Error(`No se encontró el componente ${componente.productoNombre}`);
                }
                if (
                  productoComponente.puntoDeVentaId !== pdvId ||
                  productoComponente.tieneVariantes ||
                  productoComponente.esCompuesto
                ) {
                  throw new Error(`El componente ${productoComponente.nombre} no se puede descontar de este punto de venta`);
                }
                const cantidadConsumida = componente.cantidad * item.cantidad;
                const stockNuevo = productoComponente.stockActual - cantidadConsumida;

                await db.productos.update(productoComponente.id!, { stockActual: stockNuevo });
                await db.movimientosInventario.add({
                  productoId: productoComponente.id!,
                  productoNombre: productoComponente.nombre,
                  tipo: 'salida',
                  cantidad: cantidadConsumida,
                  motivo: `Consumido en venta de ${producto.nombre}`,
                  fecha: new Date(),
                  realizadoPor: usuarioActual.nombre,
                  stockAnterior: productoComponente.stockActual,
                  stockNuevo,
                  puntoDeVentaId: pdvId,
                });
              }
            } else {
              const stockNuevo = producto.stockActual - item.cantidad;
              await db.productos.update(producto.id!, { stockActual: stockNuevo });
              await db.movimientosInventario.add({
                productoId: producto.id!,
                productoNombre: producto.nombre,
                tipo: 'salida',
                cantidad: item.cantidad,
                motivo: 'Venta',
                fecha: new Date(),
                realizadoPor: usuarioActual.nombre,
                stockAnterior: producto.stockActual,
                stockNuevo,
                puntoDeVentaId: pdvId,
              });
            }
          }

          let saldoClienteActualizado: number | undefined;
          if (fiadoNum > 0 && clienteSeleccionado?.id) {
            const clienteActual = await db.clientes.get(clienteSeleccionado.id);
            if (!clienteActual) throw new Error('No se encontró el cliente seleccionado');
            saldoClienteActualizado = clienteActual.saldoPendiente + fiadoNum;
            await db.clientes.update(clienteActual.id!, {
              saldoPendiente: saldoClienteActualizado,
            });
          }

          return { ventaId, problemasStock: [] as string[], saldoClienteActualizado };
        }
      );

      if (!resultado.ventaId) {
        toast.error(
          'No se pudo validar la venta',
          `Revisa: ${resultado.problemasStock.slice(0, 3).join(', ')}${resultado.problemasStock.length > 3 ? '…' : ''}`
        );
        const productosActualizados = await db.productos
          .where('puntoDeVentaId')
          .equals(pdvId)
          .toArray();
        setProductos(productosActualizados.filter((p) => stockTotalProducto(p) > 0 || p.esCompuesto));
        return;
      }

      const ventaId = resultado.ventaId;
      if (resultado.saldoClienteActualizado !== undefined && clienteSeleccionado?.id !== undefined) {
        setClientes((prev) =>
          prev.map((cliente) =>
            cliente.id === clienteSeleccionado.id
              ? { ...cliente, saldoPendiente: resultado.saldoClienteActualizado! }
              : cliente
          )
        );
      }

      // El registro de auditoría no debe convertir una venta ya confirmada
      // en un falso error de cobro si falla por separado.
      try {
        await registrarLog('venta_creada', `Venta #${ventaId} registrada`, {
          usuarioId: usuarioActual.id,
          usuarioNombre: usuarioActual.nombre,
          puntoDeVentaId: pdvId,
          detalles: `Total: $${total.toFixed(2)}${fiadoNum > 0 ? ` (Fiado: $${fiadoNum.toFixed(2)})` : ''}`,
        });
      } catch (errorLog) {
        console.warn('[nueva-venta] No se pudo registrar la auditoría de la venta:', errorLog);
      }

      const ventaGuardada: Venta = { ...venta, id: ventaId };

      sonidos.exito();
      toast.ok(
        'Venta registrada',
        `$${total.toFixed(2)} CUP${vuelto > 0 ? ` · Vuelto: $${vuelto.toFixed(2)}` : ''}${fiadoNum > 0 ? ` · Fiado: $${fiadoNum.toFixed(2)}` : ''}`
      );

      try {
        const productosActualizados = await db.productos
          .where('puntoDeVentaId')
          .equals(pdvId)
          .toArray();
        setProductos(productosActualizados.filter((p) => stockTotalProducto(p) > 0 || p.esCompuesto));
      } catch (errorRecarga) {
        console.warn('[nueva-venta] No se pudo actualizar la lista de productos:', errorRecarga);
      }

      setUltimaVenta(ventaGuardada);
      setPaso('confirmacion');

      if ((forzarTicket || prefs.ticketAutomatico)) {
        setVentaParaTicket(ventaGuardada);
      }
    } catch (e: unknown) {
      console.error('[nueva-venta] Error registrando:', e);
      const mensaje = e instanceof Error ? e.message : 'Error inesperado';
      if (mensaje === 'CAJA_CERRADA') {
        setCajaCerrada(true);
        toast.error('Caja cerrada', 'Reabre la caja para vender');
      } else {
        toast.error('Error al registrar venta', mensaje);
      }
    } finally {
      registrandoVentaRef.current = false;
      setRegistrandoVenta(false);
    }
  };

  const nuevaVenta = () => {
    limpiarCarrito();
    setPaso('carrito');
    setUltimaVenta(null);
  };

  // ===== RENDER: CARGANDO =====
  if (cargando) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Nueva Venta" subtitle="Cargando…" />
        <Card className="mt-4">
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: SIN PDV =====
  if (!pdvActivo) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Nueva Venta" subtitle="Selecciona un punto de venta" />
        <Card className="mt-4">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center mb-4">
              <Package className="w-8 h-8 text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              {modoTodos ? 'Elige un punto de venta' : 'Sin punto de venta asignado'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-sm">
              {modoTodos
                ? 'Cambia del modo "Todos" a un PDV específico en el sidebar para vender.'
                : 'Contacta al administrador para que te asigne un punto de venta.'}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // ===== RENDER: CAJA CERRADA =====
  if (cajaCerrada) {
    const estado = obtenerEstadoCaja(pdvActivo.id!);
    const puedeReabrir = usuarioActual.rol === 'admin';

    return (
      <div className="animate-fade-in">
        <PageHeader title="Nueva Venta" subtitle="Caja cerrada" />
        <Card className="mt-4 max-w-lg mx-auto">
          <div className="text-center py-6">
            <div className="w-16 h-16 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="w-8 h-8 text-red-400" />
            </div>
            <h2 className="text-lg font-semibold text-white">Caja cerrada</h2>
            <p className="text-sm text-slate-400 mt-1 mb-4">
              No puedes vender hasta que se reabra la caja.
            </p>

            {estado && (
              <div className="rounded-lg border border-white/10 bg-slate-800/40 p-3 mb-4 text-left text-xs text-slate-400">
                <p>
                  <strong className="text-slate-200">Cerrada por:</strong> {estado.cerradaPor}
                </p>
                <p>
                  <strong className="text-slate-200">Cuándo:</strong>{' '}
                  {new Date(estado.cerradaEn).toLocaleString('es-ES')}
                </p>
                {estado.motivo && <p className="mt-1">📝 {estado.motivo}</p>}
              </div>
            )}

            {puedeReabrir && (
              <Button
                onClick={() => setModalReapertura(true)}
                leftIcon={<Check className="w-4 h-4" />}
              >
                Reabrir caja
              </Button>
            )}
            {!puedeReabrir && (
              <p className="text-xs text-slate-500">Contacta al jefe o administrador.</p>
            )}
          </div>
        </Card>

        <Modal
          open={modalReapertura}
          onClose={() => setModalReapertura(false)}
          title="Reabrir caja"
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setModalReapertura(false)}>
                Cancelar
              </Button>
              <Button
                onClick={async () => {
                  if (!motivoReapertura.trim()) {
                    toast.warn('Motivo requerido');
                    return;
                  }
                  if (usuarioActual.rol !== 'admin') {
                    toast.error('Solo el administrador propietario puede reabrir la caja.');
                    return;
                  }
                  if (!reabrirCaja(pdvActivo.id!, usuarioActual.nombre, motivoReapertura.trim())) {
                    toast.error('No se pudo actualizar el estado de la caja. Inténtalo de nuevo.');
                    return;
                  }
                  await registrarLog('caja_reabierta', 'Caja reabierta', {
                    usuarioId: usuarioActual.id,
                    usuarioNombre: usuarioActual.nombre,
                    puntoDeVentaId: pdvActivo.id,
                    detalles: 'PDV: ' + pdvActivo.nombre + ' · Motivo: ' + motivoReapertura.trim(),
                  });
                  setCajaCerrada(false);
                  setModalReapertura(false);
                  setMotivoReapertura('');
                  toast.ok('Caja reabierta');
                }}
                disabled={!motivoReapertura.trim()}
              >
                Reabrir
              </Button>
            </>
          }
        >
          <label className="text-xs text-slate-400 mb-1.5 block">Motivo *</label>
          <textarea
            value={motivoReapertura}
            onChange={(e) => setMotivoReapertura(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 px-3 py-2 focus:outline-none focus:border-blue-500"
            rows={3}
            placeholder="Ej: Faltó cobrar una venta…"
          />
        </Modal>
      </div>
    );
  }

  // ===== RENDER: CONFIRMACIÓN =====
  if (paso === 'confirmacion' && ultimaVenta) {
    const cobradoAhora = ultimaVenta.metodosPago.reduce(
      (suma, metodo) => suma + (metodo.tipo === 'fiado' ? 0 : metodo.monto),
      0
    );

    return (
      <div className="animate-fade-in">
        <PageHeader title="Nueva Venta" subtitle="Venta registrada exitosamente" />
        <div className="flex flex-col items-center justify-center py-12">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4 animate-fade-in">
            <Check className="w-8 h-8 text-emerald-400" />
          </div>
          <h2 className="text-xl font-semibold text-white">Venta completada</h2>
          <p className="text-sm text-slate-400 mt-1">La venta se registró correctamente</p>

          <Card className="mt-6 w-full max-w-md">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-400">Total de la venta</span>
                <span className="text-lg font-semibold text-white tabular-nums">
                  {formatCurrencyWithSymbol(ultimaVenta.total)}
                </span>
              </div>
              {(ultimaVenta.vueltoCUP ?? 0) > 0 && (
                <div className="flex items-center justify-between pt-3 border-t border-white/10">
                  <span className="text-sm text-slate-400">Vuelto</span>
                  <span className="text-lg font-semibold text-emerald-400 tabular-nums">
                    {formatCurrencyWithSymbol(ultimaVenta.vueltoCUP!)}
                  </span>
                </div>
              )}
              {ultimaVenta.esFiado && (
                <>
                  <div className="flex items-center justify-between pt-3 border-t border-white/10">
                    <span className="text-sm text-slate-400">Cobrado ahora</span>
                    <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                      {formatCurrencyWithSymbol(cobradoAhora)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-400">Pendiente de cobro</span>
                    <span className="text-sm font-semibold text-amber-400 tabular-nums">
                      {formatCurrencyWithSymbol(ultimaVenta.total - cobradoAhora)}
                    </span>
                  </div>
                  {ultimaVenta.clienteNombre && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-400">Fiado a</span>
                      <span className="text-sm font-medium text-amber-400">
                        {ultimaVenta.clienteNombre}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </Card>

          <div className="flex items-center gap-3 mt-6">
            {ultimaVenta && (
              <Button
                variant="secondary"
                leftIcon={<Printer className="w-4 h-4" />}
                onClick={() => setVentaParaTicket(ultimaVenta)}
              >
                Imprimir ticket
              </Button>
            )}
            <Button onClick={nuevaVenta} leftIcon={<ShoppingCart className="w-4 h-4" />}>
              Nueva venta
            </Button>
          </div>
        </div>

        {ventaParaTicket && (
          <TicketPreview
            venta={ventaParaTicket}
            nombreNegocio={pdvActivo.nombre}
            direccionNegocio={pdvActivo.direccion}
            telefonoNegocio={pdvActivo.telefono}
            onCerrar={() => setVentaParaTicket(null)}
          />
        )}
      </div>
    );
  }

  // ===== RENDER: PAGO (ESTILO TECOPOS) =====
  if (paso === 'pago') {
    const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];

    return (
      <div className="pos-payment-screen animate-fade-in">
        <PageHeader
          title="Facturar orden"
          subtitle={`${totalItems} artículo${totalItems !== 1 ? 's' : ''} · ${pdvActivo.nombre}`}
          actions={
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              onClick={() => setPaso('carrito')}
            >
              Volver al catálogo
            </Button>
          }
        />

        <div className="grid grid-cols-1 tablet:grid-cols-12 gap-3 mt-3 pb-24 tablet:pb-0 tablet:items-start">
          {/* Columna izquierda */}
          <div className="contents tablet:flex tablet:flex-col tablet:gap-3 tablet:col-span-5 tablet:min-w-0">
            <Card className="order-1">
              <h3 className="hidden tablet:block text-sm font-semibold text-white mb-3">Resumen de la orden</h3>
              <div className="space-y-2">
                {(descuentoGlobal > 0 || impuesto > 0) && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400">Subtotal</span>
                    <span className="text-slate-100 tabular-nums">{formatCurrency(subtotal)}</span>
                  </div>
                )}
                {descuentoGlobal > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400">Descuento</span>
                    <span className="text-red-400 tabular-nums">
                      -{formatCurrency(descuentoGlobal)}
                    </span>
                  </div>
                )}
                {impuesto > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400">Impuesto ({impuestoPct}%)</span>
                    <span className="text-slate-100 tabular-nums">
                      {formatCurrency(impuesto)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-base font-semibold text-white">Total</span>
                  <span className="text-2xl font-semibold text-white tabular-nums">
                    {formatCurrency(total)}
                  </span>
                </div>
              </div>
            </Card>

            {montoAPagar > 0 && (
              <Card className="order-2">
                <h3 className="text-sm font-semibold text-white mb-3">
                  Forma de pago ({formatCurrency(montoAPagar)})
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'efectivo' as const, label: 'Efectivo', icon: Banknote },
                    { id: 'tarjeta' as const, label: 'Tarjeta', icon: CreditCard },
                    { id: 'transferencia' as const, label: 'Transf.', icon: ArrowLeftRight },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = metodoActivo === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMetodoActivo(m.id)}
                        className={cn(
                          'flex flex-col items-center justify-center gap-1 h-16 rounded-lg border transition-colors duration-150',
                          active
                            ? 'bg-blue-600/10 border-blue-500 text-white'
                            : 'bg-slate-900 border-white/10 text-slate-400 hover:text-slate-100'
                        )}
                      >
                        <Icon className="w-5 h-5" />
                        <span className="text-xs font-medium">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setMetodoActivo('combinado')}
                  className={cn(
                    'w-full mt-2 h-10 rounded-lg border text-sm font-medium transition-colors duration-150 flex items-center justify-center gap-2',
                    metodoActivo === 'combinado'
                      ? 'bg-blue-600/10 border-blue-500 text-white'
                      : 'bg-slate-900 border-white/10 text-slate-400 hover:text-slate-100'
                  )}
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  Combinar métodos
                </button>
              </Card>
            )}
            {/* Fiado parcial (plegado hasta que haga falta) */}
            <div className="order-4">
              {!mostrarFiado && montoFiado === '' ? (
                <Button
                  variant="secondary"
                  fullWidth
                  leftIcon={<Tag className="w-4 h-4 text-amber-400" />}
                  onClick={() => setMostrarFiado(true)}
                >
                  Fiar (todo o una parte)
                </Button>
              ) : (
                <Card className={cn(fiadoNum > 0 && 'border-amber-500/30')}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Tag className="w-4 h-4 text-amber-400" />
                      <div>
                        <p className="text-sm font-semibold text-white">Fiar parte de la venta</p>
                        <p className="text-xs text-slate-400">Cobra una parte y deja el resto a crédito</p>
                      </div>
                    </div>
                    {fiadoNum > 0 ? (
                      <Button variant="ghost" size="sm" onClick={() => setMontoFiado('')}>
                        Quitar fiado
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setMontoFiado(String(total))}
                      >
                        Fiar todo
                      </Button>
                    )}
                  </div>
    
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs text-slate-400 mb-1 block">Monto a fiar (CUP)</label>
                        <Input
                          type="number"
                          value={montoFiado}
                          onChange={(e) => setMontoFiado(e.target.value)}
                          placeholder="0"
                          className="tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 mb-1 block">A cobrar ahora</label>
                        <div className="h-10 flex items-center px-3 rounded-lg bg-slate-900 border border-white/10 text-sm font-semibold text-emerald-400 tabular-nums">
                          {formatCurrency(montoAPagar)}
                        </div>
                      </div>
                    </div>
    
                    {(fiadoNum > 0 || clienteId !== '') && (
                      <div>
                        <label className="text-xs text-amber-400 mb-1 block">
                          Cliente {fiadoNum > 0 ? '* (obligatorio para fiar)' : '(opcional)'}
                        </label>
                        <Select
                          value={String(clienteId)}
                          onChange={(e) =>
                            seleccionarCliente(e.target.value ? Number(e.target.value) : '')
                          }
                          className={fiadoNum > 0 && !clienteId ? 'border-amber-500/60' : ''}
                        >
                          <option value="">Selecciona cliente…</option>
                          {clientes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                              {c.saldoPendiente > 0
                                ? ` (Debe ${formatCurrency(c.saldoPendiente)})`
                                : ''}
                            </option>
                          ))}
                        </Select>
                        {fiadoNum > 0 && !clienteId && (
                          <p className="text-xs text-amber-400 mt-1.5 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" />
                            Selecciona un cliente para registrar la deuda
                          </p>
                        )}
                        {fiadoNum > 0 && clienteSeleccionado && (
                          <p className="text-xs text-slate-400 mt-1.5">
                            Nueva deuda de {clienteSeleccionado.nombre}:{' '}
                            <strong className="text-amber-300">
                              {formatCurrency(clienteSeleccionado.saldoPendiente + fiadoNum)}
                            </strong>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </Card>
              )}
            </div>
          </div>

          {/* Columna derecha: Teclado numérico */}
          <div className="order-3 tablet:order-none tablet:col-span-7 min-w-0 space-y-3">
            {montoAPagar === 0 ? (
              <Card className="h-full flex flex-col justify-center items-center text-center py-10">
                <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-4">
                  <Tag className="w-8 h-8 text-amber-400" />
                </div>
                <h3 className="text-lg font-semibold text-white">Venta 100% fiada</h3>
                <p className="text-sm text-slate-400 mt-1 max-w-sm">
                  No se cobra efectivo ahora. Se sumará{' '}
                  <strong className="text-amber-300">{formatCurrency(fiadoNum)}</strong> al saldo de{' '}
                  {clienteSeleccionado?.nombre || 'el cliente'}.
                </p>
              </Card>
            ) : metodoActivo === 'efectivo' ? (
              <Card className="flex flex-col">
                <div className="space-y-2 pb-3 border-b border-white/10">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-xs text-slate-400">Total a pagar</p>
                      <p className="text-2xl font-bold text-white tabular-nums">
                        {formatCurrency(montoAPagar)}
                      </p>
                    </div>
                    <div className="text-right" aria-live="polite">
                      <p className="text-xs text-slate-400">
                        {efectivoNum > 0 && vuelto < 0 ? 'Falta' : 'Vuelto'}
                      </p>
                      <p
                        className={cn(
                          'text-3xl font-bold tabular-nums',
                          efectivoNum === 0 ? 'text-slate-600' : vuelto >= 0 ? 'text-emerald-400' : 'text-red-400'
                        )}
                      >
                        {formatCurrency(efectivoNum > 0 ? Math.abs(vuelto) : 0)}
                      </p>
                    </div>
                  </div>
                    <label className="text-xs text-slate-400 block">Monto entregado</label>
                    <div className="h-12 rounded-lg border border-white/10 bg-slate-950 px-3 flex items-center justify-between">
                      <span className="text-xl font-bold text-white tabular-nums">
                        {efectivoRecibido || '0'}
                      </span>
                      {efectivoRecibido && (
                        <button
                          type="button"
                          onClick={() => setEfectivoRecibido('')}
                          className="text-slate-500 hover:text-red-400"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        fullWidth
                        onClick={() => setEfectivoRecibido(String(montoAPagar))}
                      >
                        Exacto
                      </Button>
                      {[100, 200, 500, 1000].map((amt) => (
                        <Button
                          key={amt}
                          variant="secondary"
                          size="sm"
                          fullWidth
                          onClick={() => setEfectivoRecibido(String(amt))}
                        >
                          {amt}
                        </Button>
                      ))}
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-3">
                  {teclas.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => teclearEfectivo(t)}
                      className={cn(
                        'h-12 tablet:h-14 rounded-xl border border-white/10 bg-slate-800/80 text-xl font-semibold text-white active:bg-slate-700 transition-colors',
                        t === '⌫' && 'bg-red-500/10 border-red-500/20 text-red-400'
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>

              </Card>
            ) : metodoActivo === 'combinado' ? (
              <Card>
                <h3 className="text-sm font-semibold text-white mb-3">
                  Pago combinado ({formatCurrency(montoAPagar)})
                </h3>
                <div className="space-y-3">
                  {(['efectivo', 'tarjeta', 'transferencia'] as const).map((m) => (
                    <div key={m}>
                      <label className="text-xs text-slate-400 mb-1.5 block capitalize">
                        {m}
                      </label>
                      <Input
                        type="number"
                        value={pagoCombinado[m]}
                        onChange={(e) =>
                          setPagoCombinado({ ...pagoCombinado, [m]: e.target.value })
                        }
                        placeholder="0"
                        className="tabular-nums"
                      />
                    </div>
                  ))}
                </div>
                <div
                  className={cn(
                    'mt-3 rounded-lg p-3 text-center',
                    combinadoListo
                      ? 'bg-emerald-500/10 border border-emerald-500/20'
                      : 'bg-slate-800/50 border border-white/10'
                  )}
                >
                  <p className="text-xs text-slate-400 mb-1">Suma de pagos</p>
                  <p
                    className={cn(
                      'text-lg font-semibold tabular-nums',
                      combinadoListo ? 'text-emerald-400' : 'text-slate-100'
                    )}
                  >
                    {formatCurrency(pagosCombinadosTotal)}
                  </p>
                  {pagosCombinadosTotal > 0 && !combinadoCompleto && (
                    <p className="text-xs text-red-400 mt-1">
                      Faltan {formatCurrency(montoAPagar - pagosCombinadosTotal)}
                    </p>
                  )}
                  {combinadoCompleto && combinadoRequiereConfirmacion && (
                    <div className="mt-3">
                      <Button
                        fullWidth
                        size="sm"
                        variant={pagoExternoConfirmado ? 'secondary' : 'primary'}
                        onClick={() => setPagoExternoConfirmado(true)}
                        aria-pressed={pagoExternoConfirmado}
                        leftIcon={<Check className="w-4 h-4" />}
                      >
                        {pagoExternoConfirmado
                          ? 'Pago externo verificado'
                          : 'Confirmar tarjeta / transferencia'}
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ) : (
              <Card>
                <h3 className="text-sm font-semibold text-white mb-3">
                  Pago con {metodoActivo === 'tarjeta' ? 'tarjeta' : 'transferencia'}
                </h3>
                <div className="bg-slate-800/50 rounded-lg p-4 mb-4 text-center">
                  {metodoActivo === 'tarjeta' ? (
                    <CreditCard className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                  ) : (
                    <ArrowLeftRight className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                  )}
                  <p className="text-xs text-slate-500 mb-1">Total a cobrar</p>
                  <p className="text-3xl font-semibold text-white tabular-nums">
                    {formatCurrency(montoAPagar)}
                  </p>
                </div>
                <p className="text-sm text-slate-400 text-center mb-4">
                  {metodoActivo === 'tarjeta'
                    ? 'Procesa el pago en el POS bancario.'
                    : 'Verifica que la transferencia haya llegado a la cuenta.'}
                </p>
                <Button
                  fullWidth
                  variant={pagoExternoConfirmado ? 'secondary' : 'primary'}
                  onClick={() => setPagoExternoConfirmado(true)}
                  aria-pressed={pagoExternoConfirmado}
                  leftIcon={<Check className="w-4 h-4" />}
                >
                  {pagoExternoConfirmado ? 'Pago recibido y verificado' : 'Confirmar pago recibido'}
                </Button>
                {!pagoExternoConfirmado && (
                  <p className="mt-2 text-center text-xs text-amber-400">
                    Confirma el cobro antes de finalizar la venta.
                  </p>
                )}
              </Card>
            )}
            {/* Botones de cobro: fijos abajo en teléfono */}
            <div
              className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-[auto_1fr] gap-2 border-t border-white/10 bg-slate-950/95 p-3 tablet:static tablet:border-0 tablet:bg-transparent tablet:p-0"
              style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
            >
              <Button
                size="lg"
                variant="secondary"
                disabled={!puedeRegistrar || registrandoVenta}
                loading={registrandoVenta}
                onClick={() => registrarVenta(true)}
                aria-label="Facturar e imprimir"
              >
                <Printer className="w-5 h-5" />
              </Button>
              <Button
                size="lg"
                disabled={!puedeRegistrar || registrandoVenta}
                loading={registrandoVenta}
                onClick={() => registrarVenta(false)}
                leftIcon={<Check className="w-5 h-5" />}
                className="whitespace-nowrap"
              >
                Facturar {formatCurrency(total)}
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== RENDER: CARRITO / POS =====

  const renderCartItems = (compact: boolean) => {
    if (carrito.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-12 text-center px-4">
          <ShoppingCart className="w-8 h-8 text-slate-600 mb-3" />
          <p className="text-sm font-medium text-slate-100">Carrito vacío</p>
          <p className="text-xs text-slate-500 mt-1">Toca un producto para agregarlo</p>
        </div>
      );
    }

    return (
      <div className={cn('divide-y divide-white/5', compact && 'pb-2')}>
        {carrito.map((item) => (
          <div
            key={`${item.productoId}-${item.varianteId ?? 'base'}`}
            className={cn('pos-cart-item animate-fade-in', compact ? 'px-4 py-3' : 'p-3')}
          >
            <div className="pos-cart-item-head flex items-start gap-3 mb-2">
              <ProductThumbnail
                producto={{ nombre: item.productoNombre, imagen: item.imagen }}
                size={40}
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-100 leading-snug truncate">
                  {item.productoNombre}
                </p>
                {item.varianteNombre && (
                  <p className="text-xs text-blue-600 font-medium">Variante: {item.varianteNombre}</p>
                )}
                <p className="text-xs text-slate-500 tabular-nums">
                  {formatCurrency(item.precioUnitario)} / {item.unidadMedida || 'Unidad'}
                </p>
              </div>
              <button
                onClick={() => eliminarItem(item)}
                className="text-slate-500 hover:text-red-400 transition-colors shrink-0 p-1 -m-1"
                aria-label={`Eliminar ${item.productoNombre}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pl-[52px] tablet:pl-0 lg:pl-[52px]">
              <div className="pos-cart-quantity flex items-center gap-1">
                <button
                  onClick={() => cambiarCantidad(item, -1)}
                  className="w-10 h-10 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/10 flex items-center justify-center text-slate-300 transition-colors"
                  aria-label="Restar cantidad"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() =>
                    setModalCantidad({
                      productoId: item.productoId,
                      varianteId: item.varianteId,
                      cantidad: String(item.cantidad),
                    })
                  }
                  className="h-10 min-w-12 px-1 text-sm font-semibold text-white tabular-nums flex items-center gap-0.5 justify-center underline decoration-dotted decoration-slate-500 underline-offset-4"
                  aria-label={`Cantidad de ${item.productoNombre}`}
                >
                  {item.permiteFracciones && <Weight className="w-3 h-3 text-slate-500" />}
                  {item.cantidad} <span className="text-[10px] font-medium text-slate-500">{item.unidadMedida || 'unid.'}</span>
                </button>
                <button
                  onClick={() => cambiarCantidad(item, 1)}
                  className="w-10 h-10 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/10 flex items-center justify-center text-slate-300 transition-colors"
                  aria-label="Sumar cantidad"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setModalDescuentoItem({ productoId: item.productoId, varianteId: item.varianteId })}
                  className="text-slate-500 hover:text-emerald-400 transition-colors p-1"
                  title="Descuento"
                  aria-label="Descuento"
                >
                  <Percent className="w-4 h-4" />
                </button>
                <div className="text-right min-w-[60px]">
                  <p className="text-sm font-semibold text-white tabular-nums">
                    {formatCurrency(item.subtotal)}
                  </p>
                  {(item.descuentoPorcentaje ?? 0) > 0 && (
                    <p className="text-xs text-red-400">-{item.descuentoPorcentaje}%</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderCartFooter = () => (
    <div className="pos-cart-footer border-t border-white/10 p-3 shrink-0 space-y-3">
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-slate-400">Subtotal</span>
          <span className="text-slate-100 tabular-nums">{formatCurrency(subtotal)}</span>
        </div>
        <div className="pos-cart-adjustment flex justify-between text-xs">
          <span className="text-slate-400">Descuento</span>
          <span className={cn('tabular-nums', descuentoGlobal > 0 ? 'text-red-500' : 'text-slate-500')}>
            {descuentoGlobal > 0 ? '-' : ''}{formatCurrency(descuentoGlobal)}
          </span>
        </div>
        <div className="pos-cart-adjustment flex justify-between text-xs">
          <span className="text-slate-400">Impuestos ({impuestoPct}%)</span>
          <span className="text-slate-100 tabular-nums">{formatCurrency(impuesto)}</span>
        </div>
        <div className="pos-cart-total flex justify-between pt-2 border-t border-white/10">
          <span className="text-sm font-semibold text-white">Total</span>
          <span className="text-xl font-semibold text-white tabular-nums">
            {formatCurrency(total)}
          </span>
        </div>
      </div>

      <button
        onClick={() => setModalDescuentoGlobal(true)}
        className="w-full text-xs text-slate-400 hover:text-emerald-400 transition-colors text-center py-1"
      >
        {descuentoGlobal > 0
          ? `Cambiar descuento (-${formatCurrency(descuentoGlobal)})`
          : 'Aplicar descuento global'}
      </button>

      <div className="pos-payment-shortcuts" aria-label="Métodos de pago">
        <button type="button" onClick={() => iniciarPago('efectivo')}><Banknote /><span>Efectivo</span></button>
        <button type="button" onClick={() => iniciarPago('tarjeta')}><CreditCard /><span>Tarjeta</span></button>
        <button type="button" onClick={() => iniciarPago('transferencia')}><ArrowLeftRight /><span>Transferencia</span></button>
        <button type="button" onClick={() => iniciarPago('combinado')}><Plus /><span>Mixto</span></button>
      </div>
      <Button
        fullWidth
        size="lg"
        className="pos-cart-pay"
        onClick={() => iniciarPago()}
        leftIcon={<CreditCard className="w-5 h-5" />}
      >
        Cobrar venta
      </Button>
    </div>
  );

  const chip = (activo: boolean) =>
    cn(
      'h-9 px-4 rounded-full text-xs font-medium whitespace-nowrap transition-colors duration-150 shrink-0 border',
      activo ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
    );

  return (
    <div className="pos-screen animate-fade-in">
      <div className="pos-reference-topbar">
        <div className="pos-reference-brand">
          <span className="pos-reference-brand-mark"><Package className="h-5 w-5" /></span>
          <span><strong>Todo en Talla</strong><small>Tu tienda, más fácil</small></span>
        </div>
        <div className="pos-reference-location"><span className="pos-reference-pin">●</span><span><small>Punto de venta</small><strong>{pdvActivo.nombre}</strong></span><i /> <span className="pos-reference-online"><b /> En línea</span></div>
        <div className="pos-reference-user"><span className="pos-reference-avatar">{usuarioActual.nombre.charAt(0).toUpperCase()}</span><span><strong>{usuarioActual.nombre}</strong><small>{usuarioActual.rol === 'admin' ? 'Administrador' : usuarioActual.rol === 'jefe' ? 'Jefe' : 'Vendedor'}</small></span><span className="pos-reference-cash"><b /> {cajaCerrada ? "Caja cerrada" : "Caja abierta"}</span></div>
      </div>
      <div className="pos-heading flex items-center justify-between gap-3 mb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-400">Punto de venta</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Nueva venta</h1>
          <p className="text-xs sm:text-sm text-slate-400 truncate">{pdvActivo.nombre} <span className="text-emerald-400">· Caja abierta</span></p>
        </div>
        <div className="hidden sm:flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-slate-300">
          <ShoppingCart className="h-4 w-4 text-blue-400" />
          <span>{totalItems} {totalItems === 1 ? 'artículo' : 'artículos'}</span>
        </div>
      </div>

      <div className="pos-layout grid grid-cols-1 tablet:grid-cols-[minmax(0,1fr)_17rem] lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem] gap-3 pb-24 tablet:pb-0">
        {/* Catálogo */}
        <div className="min-w-0">
          {/* Búsqueda y categorías siempre a mano */}
          <div className="pos-catalog-section-title"><strong>Productos</strong><span>{productosFiltrados.length} disponibles</span></div>
          <div className="pos-catalog-toolbar sticky -top-3 sm:-top-4 md:-top-6 z-20 bg-slate-950/95 backdrop-blur-xl py-2 space-y-2">
            <div className="flex items-center gap-2 pl-[3.25rem] lg:pl-0">
              <div className="flex-1 min-w-0">
                <Input
                  placeholder="Buscar producto"
                  aria-label={`Buscar producto en ${pdvActivo.nombre}`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>
              <Button
                variant="secondary"
                className="h-11 w-11 shrink-0 !px-0"
                aria-label="Escanear código"
                onClick={() => setMostrarEscaner(true)}
              >
                <ScanLine className="w-5 h-5" />
              </Button>
              <NotificationBell />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto">
              <button onClick={() => setCategoriaFiltro('todas')} className={chip(categoriaFiltro === 'todas')}>
                Todas
              </button>
              {categoriasFiltradas.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategoriaFiltro(String(cat.id))}
                  className={chip(categoriaFiltro === String(cat.id))}
                >
                  {cat.nombre}
                </button>
              ))}
            </div>
          </div>

          {ultimoEscaneo && (
            <div
              role="status"
              className={cn(
                'rounded-lg border p-3 text-sm font-medium mb-2 animate-fade-in',
                ultimoEscaneo.startsWith('✅')
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : ultimoEscaneo.startsWith('ℹ️')
                    ? 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                    : 'bg-red-500/10 border-red-500/20 text-red-400'
              )}
            >
              {ultimoEscaneo}
            </div>
          )}

          {/* Cuadrícula: se adapta sola al ancho (teléfono, tablet, escritorio) */}
          <div className="pos-product-grid grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-2.5">
            {productosFiltrados.map((producto) => {
              const precio = precioPara(producto);
              const stock = stockTotalProducto(producto);
              const sinStock = stock <= 0 && !producto.esCompuesto;
              const stockBajo = !producto.esCompuesto && stock <= producto.stockMinimo;
              const lineas = carrito.filter((i) => i.productoId === producto.id);
              const enCarrito = lineas.reduce((n, i) => n + i.cantidad, 0);
              const linea = producto.tieneVariantes ? undefined : lineas[0];
              return (
                <div
                  key={producto.id}
                  className={cn(
                    'pos-product-card relative flex flex-col overflow-hidden rounded-2xl border bg-slate-800/90',
                    sinStock ? 'border-white/5 opacity-45' : enCarrito > 0 ? 'border-blue-500' : 'border-white/10'
                  )}
                >
                  <button
                    type="button"
                    disabled={sinStock}
                    onClick={() => handleClickProducto(producto)}
                    aria-label={`Agregar ${producto.nombre}`}
                    className="flex flex-1 flex-col text-left active:bg-slate-700"
                  >
                    <span className="pos-product-media">
                      {producto.imagen ? (
                        <img
                          src={producto.imagen}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain p-3"
                        />
                      ) : (
                        <Package className="h-8 w-8 text-slate-600" aria-hidden="true" />
                      )}
                    </span>
                    <span className="flex w-full flex-1 flex-col gap-1 p-2.5">
                      <span className={cn('text-sm font-medium text-slate-100 leading-snug line-clamp-2 min-h-[2.5rem]', !producto.imagen && enCarrito > 0 && 'pr-7')}>
                        {producto.nombre}
                      </span>
                      <span className="text-base font-bold text-white tabular-nums">
                        {formatCurrency(precio)} <span className="pos-product-unit-price">/ {producto.unidadMedida || 'Unidad'}</span>
                      </span>
                      <span className={cn('text-xs tabular-nums', stockBajo ? 'text-amber-400' : 'text-slate-400')}>
                        {sinStock
                          ? 'Sin stock'
                          : producto.tieneVariantes
                            ? `${producto.variantes?.length ?? 0} variantes`
                            : producto.esCompuesto
                              ? 'Compuesto'
                              : `Quedan ${stock}`}
                      </span>
                    </span>
                  </button>

                  {enCarrito > 0 && (
                    <span className="pointer-events-none absolute right-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-blue-600 px-1.5 text-xs font-bold text-white">
                      {enCarrito}
                    </span>
                  )}

                  {linea && (
                    <div className="flex h-11 items-stretch border-t border-white/10 bg-slate-950/80">
                      <button type="button" className="flex flex-1 items-center justify-center text-slate-300 active:bg-slate-700" aria-label={`Restar ${producto.nombre}`} onClick={() => cambiarCantidad(linea, -1)}>
                        <Minus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        className="flex-1 text-sm font-semibold text-white tabular-nums underline decoration-dotted decoration-slate-500 underline-offset-4"
                        aria-label={`Cantidad exacta de ${producto.nombre}`}
                        onClick={() => setModalCantidad({ productoId: linea.productoId, cantidad: String(linea.cantidad) })}
                      >
                        {linea.cantidad}
                      </button>
                      <button type="button" className="flex flex-1 items-center justify-center text-slate-300 active:bg-blue-700" aria-label={`Sumar ${producto.nombre}`} onClick={() => handleClickProducto(producto)}>
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {productosFiltrados.length === 0 && (
            <Card>
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Search className="w-8 h-8 text-slate-600 mb-3" />
                <p className="text-sm font-medium text-slate-100">No se encontraron productos</p>
                <p className="text-xs text-slate-500 mt-1">Prueba otro término o cambia de categoría</p>
              </div>
            </Card>
          )}
        </div>

        {/* Carrito desktop */}
        <div className="pos-cart-column hidden tablet:block sticky top-0 self-start min-w-0">
          <Card padding="sm" className="flex flex-col h-[calc(100dvh-1.5rem)] lg:h-[calc(100dvh-3rem)] bg-slate-900/95 border-white/10">
            <div className="pos-cart-header flex items-center justify-between p-3 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-slate-400" />
                <span className="text-sm font-semibold text-white">Nueva Venta</span>
                {carrito.length > 0 && <Badge variant="info">{carrito.length}</Badge>}
              </div>
              {carrito.length > 0 && (
                <Button variant="ghost" size="sm" leftIcon={<X className="w-4 h-4" />} onClick={limpiarCarrito}>
                  Limpiar
                </Button>
              )}
            </div>

            {carrito.length > 0 && (
              <div className="px-3 pt-3 shrink-0">
                <label className="text-xs text-slate-400 mb-1.5 block">
                  Cliente (opcional / para fiado)
                </label>
                <Select
                  value={String(clienteId)}
                  onChange={(e) =>
                    seleccionarCliente(e.target.value ? Number(e.target.value) : '')
                  }
                >
                  <option value="">Sin cliente</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                      {c.saldoPendiente > 0
                        ? ` (Debe ${formatCurrency(c.saldoPendiente)})`
                        : ''}
                      {(c.preciosEspeciales?.length ?? 0) > 0 ? ' 💎' : ''}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="flex-1 overflow-y-auto min-h-0">
              {renderCartItems(false)}
            </div>

            {carrito.length > 0 && renderCartFooter()}
          </Card>
        </div>
      </div>

      {/* Sticky bar móvil */}
      {!cartSheetOpen && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-slate-950/95 backdrop-blur-sm shadow-2xl tablet:hidden animate-slide-up"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <div className="flex items-center gap-2 p-3 max-w-2xl mx-auto">
            <button
              onClick={() => setCartSheetOpen(true)}
              className="flex flex-1 items-center gap-3 min-w-0 text-left rounded-lg -m-1 p-1 transition-colors hover:bg-white/5"
              aria-label="Ver detalle del carrito"
            >
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-600">
                <ShoppingCart className="w-5 h-5 text-white" />
                <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {totalItems}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-400 flex items-center gap-1">
                  Ver carrito <ChevronUp className="w-3 h-3" />
                </p>
                <p className="text-lg font-semibold text-white tabular-nums leading-tight">
                  {formatCurrency(total)}
                </p>
              </div>
            </button>
            <Button
              size="lg"
              disabled={carrito.length === 0}
              onClick={() => iniciarPago()}
              leftIcon={<CreditCard className="w-5 h-5" />}
              className="shrink-0"
            >
              Pagar
            </Button>
          </div>
        </div>
      )}

      {/* Bottom sheet móvil */}
      {cartSheetOpen && (
        <div
          className="fixed inset-0 z-50 tablet:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Carrito de venta"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/70 cursor-default animate-fade-in"
            onClick={() => setCartSheetOpen(false)}
            aria-label="Cerrar carrito"
          />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[90dvh] flex-col rounded-t-2xl border-t border-white/10 bg-slate-900 shadow-2xl animate-slide-up">
            <div className="flex justify-center pt-3 pb-1 shrink-0">
              <div className="h-1 w-10 rounded-full bg-slate-700" />
            </div>
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-slate-300" />
                <h3 className="text-base font-semibold text-white">
                  Carrito
                  <span className="ml-2 text-sm font-normal text-slate-400">
                    ({totalItems} {totalItems === 1 ? 'item' : 'items'})
                  </span>
                </h3>
              </div>
              <Button variant="ghost" size="sm" className="ml-auto" onClick={limpiarCarrito}>
                Limpiar
              </Button>
              <button
                onClick={() => setCartSheetOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-md text-slate-400 transition-colors hover:text-white"
                aria-label="Cerrar ventana"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 pt-3 shrink-0">
              <label className="text-xs text-slate-400 mb-1.5 block">
                Cliente (opcional / para fiado)
              </label>
              <Select
                value={String(clienteId)}
                onChange={(e) =>
                  seleccionarCliente(e.target.value ? Number(e.target.value) : '')
                }
              >
                <option value="">Sin cliente</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {c.saldoPendiente > 0
                      ? ` (Debe ${formatCurrency(c.saldoPendiente)})`
                      : ''}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0">
              {renderCartItems(true)}
            </div>
            {carrito.length > 0 && (
              <div
                className="shrink-0"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
              >
                {renderCartFooter()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modales secundarios */}
      {modalVariantes && (
        <Modal
          open
          onClose={() => setModalVariantes(null)}
          title="Elige una variante"
          size="sm"
        >
          <div className="space-y-2">
            {modalVariantes.variantes?.map((v) => {
              const sinStock = v.stockActual <= 0;
              return (
                <button
                  key={v.id}
                  disabled={sinStock}
                  onClick={() => {
                    if (sinStock) return;
                    const agregado = agregarAlCarrito(modalVariantes, v);
                    if (ultimoEscaneo?.startsWith('ℹ️')) {
                      setUltimoEscaneo(
                        agregado
                          ? `✅ ${modalVariantes.nombre} (${v.nombre}) agregado`
                          : `❌ ${modalVariantes.nombre} (${v.nombre}): stock insuficiente`
                      );
                    }
                    setModalVariantes(null);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-colors',
                    sinStock
                      ? 'border-white/5 opacity-40 cursor-not-allowed'
                      : 'border-white/10 hover:border-blue-500/40'
                  )}
                >
                  <div>
                    <p className="text-sm font-medium text-slate-100">{v.nombre}</p>
                    {v.codigoBarras && (
                      <p className="text-xs text-slate-500 font-mono">{v.codigoBarras}</p>
                    )}
                  </div>
                  <p
                    className={cn(
                      'text-sm font-semibold',
                      sinStock ? 'text-red-400' : 'text-emerald-400'
                    )}
                  >
                    {sinStock ? 'Agotado' : `${v.stockActual} disp.`}
                  </p>
                </button>
              );
            })}
          </div>
        </Modal>
      )}

      {modalDescuentoItem !== null && (
        <Modal
          open
          onClose={() => setModalDescuentoItem(null)}
          title="Descuento por producto"
          size="sm"
        >
          <div className="grid grid-cols-4 gap-2">
            {[0, 5, 10, 15, 20, 25, 30, 50].map((pct) => (
              <button
                key={pct}
                onClick={() => aplicarDescuentoItem(modalDescuentoItem, pct)}
                className="rounded-lg border border-white/10 bg-slate-800/60 py-3 text-sm font-medium text-slate-100 hover:border-blue-500/40 transition-colors"
              >
                {pct === 0 ? 'Sin desc.' : `${pct}%`}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {modalDescuentoGlobal && (
        <Modal
          open
          onClose={() => setModalDescuentoGlobal(false)}
          title="Descuento sobre el total"
          size="sm"
        >
          <div className="rounded-lg border border-white/10 bg-slate-800/50 p-3 mb-4">
            <p className="text-xs text-slate-400">Subtotal</p>
            <p className="text-xl font-semibold text-white tabular-nums">
              {formatCurrency(subtotal)}
            </p>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[0, 3, 5, 10, 15, 20, 25, 30].map((pct) => (
              <button
                key={pct}
                onClick={() => {
                  setDescuentoGlobalPorcentaje(pct);
                  setModalDescuentoGlobal(false);
                }}
                className="rounded-lg border border-white/10 bg-slate-800/60 py-3 text-sm font-medium text-slate-100 hover:border-blue-500/40 transition-colors"
              >
                {pct === 0 ? 'Sin desc.' : `${pct}%`}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {modalCantidad && (
        <Modal
          open
          onClose={() => setModalCantidad(null)}
          title="Cantidad exacta"
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setModalCantidad(null)}>
                Cancelar
              </Button>
              <Button onClick={aplicarCantidadModal}>Aplicar</Button>
            </>
          }
        >
          <Input
            type="number"
            min={carrito.find((item) => esLinea(item, modalCantidad))?.permiteFracciones ? '0.001' : '1'}
            step={carrito.find((item) => esLinea(item, modalCantidad))?.permiteFracciones ? 'any' : '1'}
            value={modalCantidad.cantidad}
            onChange={(e) =>
              setModalCantidad({ ...modalCantidad, cantidad: e.target.value })
            }
            className="text-center text-2xl font-semibold"
            autoFocus
          />
        </Modal>
      )}

      {mostrarEscaner && (
        <EscanerCamara
          onDetectado={(codigo) => {
            setMostrarEscaner(false);
            procesarCodigoEscaneado(codigo);
          }}
          onCancelar={() => setMostrarEscaner(false)}
        />
      )}

      {ventaParaTicket && (
        <TicketPreview
          venta={ventaParaTicket}
          nombreNegocio={pdvActivo.nombre}
          direccionNegocio={pdvActivo.direccion}
          telefonoNegocio={pdvActivo.telefono}
          onCerrar={() => setVentaParaTicket(null)}
        />
      )}
    </div>
  );
}