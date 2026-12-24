# Periféricos de Nueva Venta (POS)

## Escáneres de códigos

Nueva Venta escucha lectores que funcionan en modo **HID / teclado (keyboard wedge)**. El lector envía los dígitos del código como pulsaciones y termina con Enter o Tab.

- Bluetooth HID: emparejar primero el lector con Android, Windows o el equipo donde corre la app.
- USB HID: conectar el lector al equipo; en Android puede requerir un adaptador USB OTG que admita datos y alimentación.
- La app no empareja lectores Bluetooth propietarios ni habla directamente con protocolos seriales/SDK específicos.
- Cámara integrada: sigue disponible como alternativa.

Para una prueba rápida, abre Nueva Venta, conecta el lector y escanea un código de barras registrado. Debe mostrar la confirmación del producto y añadirlo al carrito.

## Impresoras térmicas

En Android nativo (Capacitor) se integra transporte ESC/POS directo:

- Bluetooth clásico SPP: impresora encendida y emparejada en Ajustes de Android.
- USB: impresora conectada con USB Host/OTG; el sistema muestra un diálogo de permiso por dispositivo.
- Se manda el ticket en bytes ESC/POS a la impresora, sin depender del diálogo de impresión del navegador.
- RawBT queda como alternativa para impresoras Bluetooth que no funcionen con el transporte nativo.
- En navegador/PC, «Imprimir ticket» usa el diálogo estándar del sistema.

**Compatibilidad:** la conexión física requiere impresora ESC/POS y soporte del dispositivo Android para USB Host/OTG. No todos los adaptadores USB-C permiten datos/OTG. Las impresoras Bluetooth BLE, protocolos propietarios, impresoras de etiquetas TSPL/ZPL y USB que solo funcionan con driver específico pueden necesitar integración aparte.

iOS no ofrece USB Host ni Bluetooth clásico SPP genérico para estas impresoras. Para iPhone/iPad se mantiene impresión del sistema o impresoras de red compatibles; BLE/MFi requiere soporte específico del fabricante.

## Prueba en hardware antes de dar compatibilidad por confirmada

1. Emparejar una impresora Bluetooth ESC/POS y verificar que aparece en «Buscar Bluetooth».
2. Seleccionarla y aceptar permiso si Android lo solicita.
3. Imprimir ticket de prueba con caracteres acentuados, cantidades fraccionarias, descuentos, impuestos y fiado.
4. Desconectar y volver a emparejar; confirmar mensaje claro y recuperación.
5. Conectar impresora por OTG, aceptar permiso Android y repetir prueba.
6. Probar escáner HID Bluetooth y USB, con Enter y Tab, en búsqueda vacía y con foco en campos de entrada.
7. Confirmar que el lector no interrumpe escritura manual, atajos, formularios ni navegación.

El build/CI no sustituye esta prueba física. La compatibilidad definitiva se confirma por modelo de impresora, lector, Android y adaptador OTG.
