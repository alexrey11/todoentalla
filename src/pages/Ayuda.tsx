import { useState, useMemo } from 'react';
import {
  BookOpen,
  Search,
  ChevronDown,
  ChevronRight,
  Check,
  MessageCircle,
  Home,
  CalendarDays,
  Settings2,
  LifeBuoy,
  Bell,
  Package,
  Ruler,
  ChefHat,
  Store,
  Users,
  FileText,
  RotateCcw,
  Tag,
  ShieldCheck,
  Database,
  WifiOff,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card, Button, Input, EmptyState, Badge } from '@/components/ui';
import { PageHeader } from '@/layout/PageHeader';

interface SeccionAyuda {
  id: string;
  titulo: string;
  pasos: string[];
}

interface CategoriaAyuda {
  id: string;
  nombre: string;
  icon: typeof Home;
  secciones: SeccionAyuda[];
}

const categorias: CategoriaAyuda[] = [
  {
    id: 'inicio',
    nombre: 'Primeros pasos',
    icon: Home,
    secciones: [
      {
        id: 'inicio-1',
        titulo: 'Cómo iniciar sesión',
        pasos: [
          'En la pantalla de login, ingresa tu PIN (4, 6 u 8 dígitos según lo configurado)',
          'Si es la primera vez, el usuario administrador por defecto tiene PIN 1234',
          'Si hay varios puntos de venta, el sistema te asigna el PDV configurado',
          'Presiona "Ingresar" para acceder al panel principal',
        ],
      },
      {
        id: 'inicio-2',
        titulo: 'Navegación por el menú lateral',
        pasos: [
          'Usa la barra lateral izquierda para moverte entre todos los módulos',
          'El Dashboard muestra el resumen del día: vendido, ganancia, ticket promedio',
          'En móvil, toca el botón ☰ (arriba a la izquierda) para abrir el menú',
          'Los administradores pueden ocultar items del menú desde Configuración → Menú',
        ],
      },
      {
        id: 'inicio-3',
        titulo: 'Cambiar de punto de venta (PDV)',
        pasos: [
          'Ve a "Puntos de Venta" en el menú',
          'En el selector superior, elige el PDV donde quieres operar',
          'O toca el botón "Activar como PDV actual" en la tarjeta del PDV',
          'Los datos (productos, ventas, stock) cambian automáticamente al PDV seleccionado',
          'Los administradores pueden activar el modo "Todos los PDVs" para ver consolidado',
        ],
      },
      {
        id: 'inicio-4',
        titulo: 'Campanita de notificaciones',
        pasos: [
          'Todas las acciones importantes (ventas, errores, stock bajo) generan una notificación',
          'El badge rojo en la campanita (arriba a la derecha) muestra las no leídas',
          'Toca la campanita para abrir el historial',
          'Usa los chips de filtro: Todas / Éxito / Error / Warn / Info',
          'Toca una notificación para marcarla como leída, o el botón ✓ para marcarlas todas',
          'En el cel, el teléfono vibra según el tipo de notificación (corto=éxito, doble=error)',
        ],
      },
      {
        id: 'inicio-5',
        titulo: 'Modo Kiosco (tablet en mostrador)',
        pasos: [
          'Actívalo en Configuración → Kiosco',
          'Configura título, subtítulo, mensaje de bienvenida y logo',
          'Personaliza el color del tema (azul, violeta, verde, rojo, ámbar)',
          'Cuando nadie ha iniciado sesión, se muestra el kiosco en pantalla completa',
          'Al tocar la pantalla, el cliente puede iniciar sesión con su PIN',
        ],
      },
    ],
  },
  {
    id: 'diario',
    nombre: 'Operaciones diarias',
    icon: CalendarDays,
    secciones: [
      {
        id: 'diario-1',
        titulo: 'Registrar una nueva venta',
        pasos: [
          'Ve a "Nueva Venta" en el menú principal',
          'Busca productos por nombre o código, o toca "Escanear" para usar la cámara',
          'Si el producto tiene variantes (tallas/colores), elige una al tocarlo',
          'Toca la tarjeta del producto o el botón de calculadora a la derecha para agregarlo',
          'El carrito se actualiza en la "Bolsa de compra" (derecha en tablet, abajo en cel)',
          'Ajusta cantidades con +/- o toca el número para ingresar cantidad exacta',
          'Aplica descuentos por producto (%) o descuento global desde el carrito',
          'Toca "Ir a pagar" cuando tengas todo listo',
        ],
      },
      {
        id: 'diario-2',
        titulo: 'Cobrar con métodos de pago',
        pasos: [
          'En "Facturar orden", elige: Efectivo, Tarjeta, Transferencia o Combinado',
          'Para efectivo: usa el teclado numérico o los botones rápidos (Exacto, 100, 200, 500, 1000)',
          'El sistema calcula automáticamente el vuelto o lo que falta',
          'Para pago combinado: reparte el monto entre varios métodos',
          'Toca "Facturar e imprimir" para cobrar y abrir el ticket, o "FACTURAR" para solo registrar',
        ],
      },
      {
        id: 'diario-3',
        titulo: 'Fiado parcial (cobrar parte y fiar el resto)',
        pasos: [
          'En "Facturar orden", en el bloque "Fiar parte de la venta"',
          'Escribe el monto a fiar (ej: 100) o toca "Fiar todo" para fiar la venta completa',
          'El sistema muestra automáticamente cuánto se cobra ahora ("A cobrar ahora")',
          'Selecciona el cliente en el dropdown (obligatorio si hay fiado)',
          'Verás la nueva deuda total del cliente debajo del selector',
          'Completa el pago de lo que sí se cobra (efectivo/tarjeta/transferencia)',
          'Al facturar, la deuda se suma al saldo del cliente y se registra en el ticket',
        ],
      },
      {
        id: 'diario-4',
        titulo: 'Realizar el cierre de caja',
        pasos: [
          'Al final del día, ve a "Cierre de Caja"',
          'Cuenta el efectivo físico en caja e ingresa el monto real',
          'El sistema calcula el efectivo esperado (ventas en efectivo - gastos)',
          'Muestra la diferencia: SOBRANTE, FALTANTE o Cuadrado',
          'Confirma el cierre para registrar el cuadre del día',
          'Puedes exportar el cierre en PDF con 4 secciones claras (ventas, métodos de pago, movimientos de efectivo, arqueo)',
        ],
      },
      {
        id: 'diario-5',
        titulo: 'Gestionar clientes y fiados',
        pasos: [
          'Registra clientes desde la sección "Clientes" (nombre, teléfono, notas)',
          'El saldo pendiente se actualiza automáticamente al fiar ventas',
          'Para abonar a un fiado, ve al perfil del cliente y registra el pago',
          'Los clientes pueden tener precios especiales por producto (💎)',
          'Exporta la libreta de fiados en PDF desde Reportes',
        ],
      },
      {
        id: 'diario-6',
        titulo: 'Crear y convertir cotizaciones',
        pasos: [
          'Ve a "Cotizaciones" y presiona "Nueva cotización"',
          'Ingresa el nombre del cliente y agrega los productos',
          'El total se calcula automáticamente con el impuesto del PDV',
          'Genera el PDF de la cotización para enviar al cliente',
          'Cuando el cliente acepte, toca "Convertir" para cargarla en Nueva Venta',
          'Estados disponibles: pendiente, aceptada, rechazada, vencida, convertida',
        ],
      },
      {
        id: 'diario-7',
        titulo: 'Registrar devoluciones',
        pasos: [
          'Ve a "Devoluciones" y toca "Registrar devolución"',
          'Selecciona la venta en el dropdown (muestra el resumen de productos)',
          'Elige el producto específico que se devuelve',
          'Indica cantidad y motivo (defectuoso, vencido, error de venta, etc.)',
          'El stock se devuelve automáticamente al inventario',
          'Si era una venta fiada, se descuenta del saldo del cliente',
        ],
      },
      {
        id: 'diario-8',
        titulo: 'Imprimir tickets',
        pasos: [
          'Al facturar, si tienes "Ticket automático" activado, se abre el preview',
          'Toca "Imprimir ticket" para abrir el diálogo del sistema',
          'Si tienes impresora térmica Bluetooth, instala RawBT desde Play Store',
          'Toca "Imprimir con RawBT" para enviar directo a la impresora',
          'Puedes copiar el ticket como texto para enviarlo por WhatsApp',
        ],
      },
    ],
  },
  {
    id: 'inventario',
    nombre: 'Inventario y catálogo',
    icon: Package,
    secciones: [
      {
        id: 'inv-1',
        titulo: 'Categorías y productos',
        pasos: [
          'Ve a "Categorías" para crear las categorías de tu negocio (Camisetas, Pantalones, etc.)',
          'Entra a una categoría y toca "Agregar producto"',
          'Completa: nombre, precios (compra y venta), stock actual y mínimo',
          'Agrega código de barras para escanearlo en ventas',
          'Sube una imagen del producto (se comprime automáticamente)',
          'Elige la unidad de medida del catálogo configurable',
        ],
      },
      {
        id: 'inv-2',
        titulo: 'Unidades de medida (nomenclador)',
        pasos: [
          'Ve a Configuración → Unidades (solo admin/jefe)',
          'Verás las 15 unidades del sistema: u, pz, doc, paq, cja, sco, kg, g, lb, oz, L, ml, m, cm, mj',
          'Toca "Nueva unidad" para crear las tuyas: Mazo (mz), Manojo (mj), Saco 50kg (s50)...',
          'Activa "Permite fracciones" si acepta decimales en stock (ej: 1.5 kg)',
          'Las unidades del sistema no se pueden eliminar, solo desactivar',
          'Si una unidad está en uso, no se puede cambiar su abreviatura ni eliminar',
          'Las unidades activas aparecen automáticamente al crear productos y recetas',
        ],
      },
      {
        id: 'inv-3',
        titulo: 'Movimientos de inventario',
        pasos: [
          'Ve a "Movimientos" y toca "Nuevo movimiento"',
          'Elige el producto y el tipo de movimiento',
          'Entrada/Compra/Devolución: suman stock',
          'Salida/Pérdida: restan stock',
          'Ajuste/Conteo físico: fijan el stock final (la cantidad que ingresas ES el nuevo stock)',
          'El sistema muestra un preview: "Stock: 5 → 15"',
          'Ingresa el motivo y confirma; el movimiento queda registrado en el historial',
        ],
      },
      {
        id: 'inv-4',
        titulo: 'Transferencias entre puntos de venta',
        pasos: [
          'Ve a "Transferencias"',
          'Selecciona el PDV origen y el producto a transferir',
          'Indica la cantidad (no puede exceder el stock disponible)',
          'Selecciona el PDV destino (debe ser distinto al origen)',
          'El sistema descuenta del origen y suma al destino',
          'Si el producto no existe en destino, se clona con la misma categoría',
          'Si la categoría no existe en destino, se crea automáticamente',
          'Ambos movimientos quedan registrados en el historial',
        ],
      },
      {
        id: 'inv-5',
        titulo: 'Fichas de costo y recetas',
        pasos: [
          'Ve a "Fichas de costo" y toca "Nueva receta"',
          'Elige el producto final (el que se vende) y la cantidad que produce',
          'Añade ingredientes con cantidad, unidad de medida y % de merma',
          'Añade costos adicionales (transporte, empaque, mano de obra)',
          'El resumen muestra el costo total del lote y el costo por unidad',
          'Guarda la receta; luego puedes "Producir y descontar stock"',
          'Al producir, se descuentan los ingredientes del inventario automáticamente',
        ],
      },
      {
        id: 'inv-6',
        titulo: 'Productos con variantes',
        pasos: [
          'Al crear un producto puedes agregar variantes (talla, color)',
          'Cada variante tiene su propio stock y código de barras',
          'Al vender, si el producto tiene variantes, el sistema te pregunta cuál',
          'Si solo una variante tiene stock, se agrega automáticamente',
          'El stock total del producto es la suma de todas las variantes',
        ],
      },
      {
        id: 'inv-7',
        titulo: 'Etiquetas con código de barras',
        pasos: [
          'Ve a "Etiquetas"',
          'Elige el producto y el tamaño (Pequeña, Mediana, Grande)',
          'Selecciona qué incluir: nombre, precio, código de barras, stock',
          'Indica la cantidad de etiquetas a generar',
          'Toca "Generar PDF"; se guarda en Documentos y puedes compartirlo',
        ],
      },
    ],
  },
  {
    id: 'avanzado',
    nombre: 'Configuración avanzada',
    icon: Settings2,
    secciones: [
      {
        id: 'av-1',
        titulo: 'Puntos de venta (multi-sucursal)',
        pasos: [
          'Ve a "Puntos de Venta" y toca "Nuevo PDV"',
          'Configura: nombre, dirección, teléfono, % de impuesto, activo',
          'Cada PDV tiene su propio inventario, ventas y configuración',
          'Usa el selector rápido o "Activar como PDV actual" para cambiar',
          'La "Vista consolidada" muestra el total de productos y categorías de todos los PDVs',
          'Un PDV con ventas asociadas no se puede eliminar',
        ],
      },
      {
        id: 'av-2',
        titulo: 'Usuarios, roles y permisos',
        pasos: [
          'Ve a "Usuarios" para crear: admin, jefe o vendedor',
          'Cada usuario tiene su PIN y puede tener un % de comisión',
          'Los vendedores solo ven "Nueva Venta" y "Ayuda" por defecto',
          'Configura qué secciones extra puede ver un vendedor en Configuración → Permisos',
          'El PIN maestro (Configuración → Seguridad) desbloquea cualquier cuenta',
          'El admin/jefe puede asignar qué PDVs ve cada vendedor',
        ],
      },
      {
        id: 'av-3',
        titulo: 'Configuración general',
        pasos: [
          'Tema: modo compacto, animaciones, mostrar Clara IA, modo ahorro',
          'General: símbolo de moneda, formato de fecha y hora, notificaciones',
          'Venta: ticket automático, vibrar al escanear, sonido al cobrar',
          'Confirmaciones: pedir confirmación al eliminar, al cerrar sesión, banner, guía',
          'Seguridad: longitud del PIN, auto-logout por inactividad',
          'Kiosco: configuración completa de la pantalla de bienvenida',
          'Menú: oculta items del sidebar que no uses',
        ],
      },
      {
        id: 'av-4',
        titulo: 'Reportes y PDFs profesionales',
        pasos: [
          'Ve a "Reportes" para ver métricas de ventas y ganancias',
          'Filtra por período (Hoy, Semana, Mes, Todo), PDV o vendedor',
          'Exporta reportes en PDF con logo, cabecera de marca y firmas',
          'Reporte de inventario: stock actual, valor, productos bajo mínimo',
          'Reporte de fiados: clientes con deuda ordenados por monto',
          'Reporte de cierre de caja: 4 secciones claras (ventas, métodos, efectivo, arqueo)',
        ],
      },
      {
        id: 'av-5',
        titulo: 'Gestión de mesas y zonas (restaurante)',
        pasos: [
          'Ve a "Gestión de mesas"',
          'Crea zonas primero (Salón, Terraza, VIP) con el botón "Nueva zona"',
          'Cada zona se puede editar (✏️) o eliminar (🗑️)',
          'Crea mesas con: número, zona (opcional), capacidad (opcional)',
          'Si eliminas una zona con mesas, las mesas quedan "Sin zona" (no se borran)',
          'No se permiten zonas con nombres duplicados en el mismo PDV',
        ],
      },
      {
        id: 'av-6',
        titulo: 'Tasas de cambio',
        pasos: [
          'Ve a "Tasas de Cambio"',
          'Configura las tasas de USD, EUR y MLC a CUP',
          'Se usan al cobrar en monedas extranjeras',
          'Actualiza las tasas periódicamente según el mercado',
        ],
      },
      {
        id: 'av-7',
        titulo: 'Gastos y proveedores',
        pasos: [
          'Registra gastos desde "Gastos" (luz, agua, alquiler, salario, etc.)',
          'Los gastos del día se descuentan del efectivo esperado en el cierre',
          'Registra proveedores desde "Proveedores"',
          'Las compras a proveedores se registran en "Compras"',
        ],
      },
    ],
  },
  {
    id: 'soporte',
    nombre: 'Backup y soporte',
    icon: LifeBuoy,
    secciones: [
      {
        id: 'sop-1',
        titulo: 'Backup y restauración',
        pasos: [
          'Ve a Configuración → Backup',
          'Exportar backup: descarga un JSON con TODOS los datos',
          'Compartir backup: envía el respaldo por WhatsApp o email',
          'Importar backup: carga un JSON; detecta automáticamente si es backup completo o productos',
          'La app hace auto-backup cada 7 días (se guarda en Documentos)',
          'Antes de "Borrar datos de negocio", exporta un backup por seguridad',
        ],
      },
      {
        id: 'sop-2',
        titulo: 'Importar productos desde JSON',
        pasos: [
          'Prepara un JSON con "categorias" y "productos" (nombre, categoría, precios, stock)',
          'Ve a Configuración → Backup → Importar backup',
          'El sistema detecta el formato de productos automáticamente',
          'Selecciona el PDV activo (obligatorio)',
          'Los duplicados por nombre o código de barras se omiten automáticamente',
          'Las categorías nuevas se crean solas en el PDV activo',
          'Los productos sin categoría válida se asignan a "General"',
        ],
      },
      {
        id: 'sop-3',
        titulo: 'Logs de auditoría',
        pasos: [
          'Ve a "Seguridad" para ver el historial de acciones',
          'Filtra por tipo: login, ventas, backups, licencias, cambios de PDV, etc.',
          'Busca por usuario o detalle para encontrar eventos específicos',
          'Todos los cambios importantes quedan registrados con fecha y usuario',
        ],
      },
      {
        id: 'sop-4',
        titulo: 'Licencia y activación',
        pasos: [
          'La app funciona en prueba gratuita por 15 días',
          'Si eres el desarrollador (master), la app está siempre activa',
          'Para activar: ve a Configuración → Licencia e ingresa el código (CC-XXXX-...)',
          'Una vez activada, la licencia es permanente',
          'El "Reset total" (solo master) borra TODO: DB, trial y licencia',
        ],
      },
      {
        id: 'sop-5',
        titulo: 'Solución de problemas comunes',
        pasos: [
          '¿No aparecen los productos? Verifica que estás en el PDV correcto (arriba en el sidebar)',
          '¿No puedes vender? Puede ser que la caja esté cerrada; un admin puede reabrirla',
          '¿El stock no baja al producir? Revisa que los ingredientes tengan stock > 0',
          '¿El ticket se ve roto en móvil? La versión actual ya es responsive; actualiza la app',
          '¿La campanita no aparece? Debe estar el NotificationProvider en main.tsx',
          '¿Error de "General no indexada"? Actualiza la app (versión DB 22 con índice orden)',
          '¿No se generan PDFs? Verifica que la app tenga permiso de almacenamiento',
        ],
      },
      {
        id: 'sop-6',
        titulo: 'Contactar soporte técnico',
        pasos: [
          'Usa el botón de WhatsApp al final de esta página',
          'Describe el problema con el mayor detalle posible',
          'Incluye capturas de pantalla si es necesario',
          'Ten a mano tu número de PDV y versión de la app',
          'Indica si el problema ocurre en un celular, tablet o PC',
        ],
      },
    ],
  },
];

export function Ayuda() {
  const [search, setSearch] = useState('');
  const [expandido, setExpandido] = useState<string | null>(null);

  const seccionesFiltradas = useMemo(() => {
    if (!search.trim()) return categorias;
    const q = search.toLowerCase();
    return categorias
      .map((cat) => ({
        ...cat,
        secciones: cat.secciones.filter(
          (sec) =>
            sec.titulo.toLowerCase().includes(q) ||
            sec.pasos.some((p) => p.toLowerCase().includes(q)) ||
            cat.nombre.toLowerCase().includes(q)
        ),
      }))
      .filter((cat) => cat.secciones.length > 0);
  }, [search]);

  const totalSecciones = categorias.reduce((s, c) => s + c.secciones.length, 0);

  const toggleSeccion = (id: string) => {
    setExpandido((prev) => (prev === id ? null : id));
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Ayuda"
        subtitle={`${totalSecciones} guías en ${categorias.length} categorías`}
        icon={<BookOpen className="w-5 h-5" />}
      />

      {/* Buscador */}
      <div className="mt-4">
        <Input
          type="text"
          placeholder="Buscar en las guías de ayuda..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
      </div>

      {/* Categorías */}
      {seccionesFiltradas.length > 0 ? (
        <div className="space-y-6 mt-4">
          {seccionesFiltradas.map((cat) => {
            const CatIcon = cat.icon;
            return (
              <div key={cat.id}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-800 border border-white/10 flex items-center justify-center">
                    <CatIcon className="w-4 h-4 text-slate-300" />
                  </div>
                  <h2 className="text-base font-semibold text-white">{cat.nombre}</h2>
                  <Badge variant="default">{cat.secciones.length}</Badge>
                </div>

                <div className="space-y-2">
                  {cat.secciones.map((sec) => {
                    const isOpen = expandido === sec.id;
                    return (
                      <Card key={sec.id} padding="sm" className="overflow-hidden">
                        <button
                          onClick={() => toggleSeccion(sec.id)}
                          className="w-full flex items-center gap-3 text-left"
                        >
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <span className="text-sm font-medium text-slate-100 flex-1">
                            {sec.titulo}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="mt-3 pl-7 space-y-2 animate-fade-in">
                            {sec.pasos.map((paso, i) => (
                              <div key={i} className="flex items-start gap-2.5">
                                <div className="w-5 h-5 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0 mt-0.5">
                                  <Check className="w-3 h-3 text-emerald-400" />
                                </div>
                                <span className="text-sm text-slate-400">{paso}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="mt-4">
          <EmptyState
            icon={<BookOpen className="w-6 h-6" />}
            title="No se encontraron resultados"
            description="Intenta con otros términos de búsqueda"
          />
        </Card>
      )}

      {/* Botón de soporte WhatsApp */}
      <Card className="mt-6">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center">
              <MessageCircle className="w-6 h-6 text-slate-300" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">¿Necesitas más ayuda?</h3>
              <p className="text-sm text-slate-400 mt-0.5">
                Contáctanos por WhatsApp y te responderemos lo antes posible
              </p>
            </div>
          </div>
          <Button
            size="lg"
            leftIcon={<MessageCircle className="w-5 h-5" />}
            onClick={() =>
              window.open('https://wa.me/5355501545?text=Hola%2C%20necesito%20ayuda%20con%20TodoenTalla', '_blank')
            }
          >
            Contactar soporte
          </Button>
        </div>
      </Card>
    </div>
  );
}