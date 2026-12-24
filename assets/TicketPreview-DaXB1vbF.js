const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./web-balanza-C6T5BcRF.js","./vendor-capacitor-DrkzXLTf.js","./web-LK3h0WGM.js"])))=>i.map(i=>d[i]);
import{j as r}from"./vendor-charts-B24GxtAP.js";import{a as $}from"./vendor-icons-DOJ4aZDz.js";import{f as A,a as D}from"./formato-CMoKKqlm.js";import{r as M,_ as O,C as E}from"./vendor-capacitor-DrkzXLTf.js";function L(a){const{venta:e,nombreNegocio:o,direccionNegocio:d,telefonoNegocio:p}=a,f=A(e.fecha),m=D(e.fecha),I=(e.items&&e.items.length>0?e.items:[{productoId:e.productoId||0,productoNombre:e.productoNombre||"Producto",cantidad:e.cantidad||1,precioUnitario:e.precioUnitario||e.total,precioCompra:0,subtotal:e.total}]).map(i=>{const w=i.descuentoPorcentaje?`<div class="item-descuento">Descuento: -${i.descuentoPorcentaje}%</div>`:"",l=i.varianteNombre?`<div class="item-descuento">👕 ${x(i.varianteNombre)}</div>`:"",j=i.unidadMedida&&i.permiteFracciones?` ${i.unidadMedida}`:"";return`
            <div class="item">
                <div class="item-nombre">${x(i.productoNombre)}</div>
                ${l}
                ${w}
                <div class="item-linea">
                    <span>${i.cantidad}${j} x $${i.precioUnitario.toFixed(2)}</span>
                    <span class="item-subtotal">$${i.subtotal.toFixed(2)}</span>
                </div>
            </div>
        `}).join(""),b=e.total-(e.impuestoMonto??0),g=e.subtotalSinDescuento??b+(e.descuentoGlobalMonto??0),h=e.descuentoGlobalMonto??Math.max(0,g-b),N=(e.metodosPago||[]).filter(i=>i.tipo==="fiado").reduce((i,w)=>i+w.montoEnCUP,0),v=(e.metodosPago||[]).map(i=>`<div class="linea"><span>${i.tipo==="efectivo"?"Efectivo":i.tipo==="transferencia"?"Transferencia":i.tipo==="tarjeta"?"Tarjeta":"Fiado"} (${i.moneda})</span><span>$${i.montoEnCUP.toFixed(2)}</span></div>`).join(""),s=e.impuestoMonto&&e.impuestoMonto>0,c=e.totalConImpuesto??e.total;return`
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Ticket ${e.id||""}</title>
<style>
    @page { margin: 0; size: 80mm auto; }
    * { margin: 0; padding: 0; box-sizing: border-box; }

    /* ===== RESPONSIVE PARA PANTALLA (preview en iframe) ===== */
    body {
        font-family: 'Courier New', monospace;
        font-size: 12px;
        color: #000;
        background: #fff;
        padding: 4mm;
        /* 100% del iframe, máx 80mm — así se adapta a móvil Y a tablet */
        width: 100%;
        max-width: 80mm;
        margin: 0 auto;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
        /* Rompe palabras largas en vez de desbordar */
        word-break: break-word;
        overflow-wrap: anywhere;
    }

    /* ===== IMPRESIÓN: ancho fijo 80mm real ===== */
    @media print {
        body {
            width: 80mm;
            max-width: 80mm;
            margin: 0;
            padding: 4mm;
        }
    }

    .centro { text-align: center; }
    .header { text-align: center; margin-bottom: 3mm; }
    .negocio { font-size: 16px; font-weight: bold; text-transform: uppercase; word-break: break-word; }
    .info { font-size: 10px; margin-top: 1mm; word-break: break-word; }
    .divisor { border-top: 1px dashed #000; margin: 2mm 0; }
    .divisor-doble { border-top: 2px solid #000; margin: 2mm 0; }

    /* Líneas tipo "Etiqueta ....... Valor": flex con gap y min-width:0 */
    .linea {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 4px;
        margin: 1mm 0;
        font-size: 11px;
    }
    .linea > span { min-width: 0; }
    .linea > span:first-child { word-break: break-word; }
    .linea > span:last-child { text-align: right; white-space: nowrap; }

    .item { margin: 2mm 0; page-break-inside: avoid; }
    .item-nombre { font-weight: bold; font-size: 12px; word-break: break-word; }
    .item-descuento { font-size: 10px; color: #555; word-break: break-word; }

    .item-linea {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 4px;
        font-size: 11px;
    }
    .item-linea > span { min-width: 0; }
    .item-linea > span:last-child { text-align: right; white-space: nowrap; }

    .item-subtotal { font-weight: bold; }

    .total-grande {
        font-size: clamp(14px, 4.5vw, 18px);
        font-weight: bold;
        align-items: center;
    }
    .total-grande > span:last-child { white-space: nowrap; }

    .subtotal-tachado { text-decoration: line-through; color: #555; }
    .mensaje-final { text-align: center; font-size: 10px; margin-top: 3mm; }
    .impuesto { color: #333; }
</style>
</head>
<body>
    <div class="header">
        <div class="negocio">${x(o||"CuentaClara")}</div>
        ${d?`<div class="info">${x(d)}</div>`:""}
        ${p?`<div class="info">Tel: ${x(p)}</div>`:""}
    </div>
    <div class="divisor-doble"></div>
    <div class="linea"><span>Ticket #${e.id||"N/A"}</span><span>${f} ${m}</span></div>
    <div class="linea"><span>Vendedor:</span><span>${x(e.vendedorNombre)}</span></div>
    ${e.clienteNombre?`<div class="linea"><span>Cliente:</span><span>${x(e.clienteNombre)}</span></div>`:""}
    ${e.puntoDeVentaNombre?`<div class="linea"><span>PDV:</span><span>${x(e.puntoDeVentaNombre)}</span></div>`:""}
    <div class="divisor"></div>
    ${I}
    <div class="divisor"></div>
    ${e.descuentoGlobalPorcentaje||h>0?`
        <div class="linea"><span>Subtotal:</span><span class="subtotal-tachado">$${g.toFixed(2)}</span></div>
        <div class="linea"><span>Descuento${e.descuentoGlobalPorcentaje?` (${e.descuentoGlobalPorcentaje}%)`:""}:</span><span>-$${h.toFixed(2)}</span></div>
    `:""}
    ${s?`
        <div class="linea"><span>Base:</span><span>&#36;${b.toFixed(2)}</span></div>
        <div class="linea impuesto"><span>Impuesto (${e.impuestoPorcentaje}%):</span><span>+$${e.impuestoMonto.toFixed(2)}</span></div>
    `:""}
    <div class="divisor-doble"></div>
    <div class="linea total-grande"><span>TOTAL:</span><span>$${c.toFixed(2)} CUP</span></div>
    <div class="divisor-doble"></div>
    <div style="margin-top: 2mm;">
        ${v}
        ${e.vueltoCUP&&e.vueltoCUP>0?`<div class="divisor"></div><div class="linea"><span>VUELTO:</span><span>$${e.vueltoCUP.toFixed(2)}</span></div>`:""}
        ${e.esFiado?`<div class="linea" style="margin-top:2mm;font-weight:bold;"><span>⚠️ VENTA FIADA</span><span>&#36;${N.toFixed(2)}</span></div>`:""}
    </div>
    ${e.notas?`<div class="divisor"></div><div class="info">Notas: ${x(e.notas)}</div>`:""}
    <div class="divisor-doble"></div>
    <div class="mensaje-final">¡Gracias por su compra!<br>Conserve este ticket para cambios o devoluciones.</div>
    <div class="info centro" style="margin-top:3mm;font-size:9px;color:#888;">Generado por CuentaClara</div>
</body>
</html>
    `}function x(a){const e=document.createElement("div");return e.textContent=a,e.innerHTML}function J(a){const e=L(a),o=document.createElement("iframe");o.setAttribute("title","Documento de impresión de ticket"),o.setAttribute("aria-hidden","true"),o.style.position="fixed",o.style.left="-9999px",o.style.top="0",o.style.width="80mm",o.style.height="100vh",o.style.border="none",o.style.visibility="hidden",document.body.appendChild(o);const d=o.contentDocument||o.contentWindow?.document;if(!d){o.remove(),alert("No se pudo generar el ticket. Puedes copiarlo o usar RawBT en Android.");return}d.open(),d.write(e),d.close();let p;const f=()=>{p&&clearTimeout(p),o.remove()},m=()=>{try{const t=o.contentWindow;if(!t)throw new Error("Ventana de impresión no disponible");t.focus(),t.print(),p=setTimeout(f,15e3)}catch(t){console.error("[impresion] Error:",t),f(),alert("No se pudo abrir la impresión del ticket. En Android puedes usar RawBT o copiar el ticket.")}};o.onload=()=>{setTimeout(m,350)},setTimeout(m,700)}function R(a){const{venta:e,nombreNegocio:o,direccionNegocio:d,telefonoNegocio:p}=a,f="--------------------------------",m="================================";let t="";t+="\x1Ba",t+=`${o||"CuentaClara"}
`,d&&(t+=`${d}
`),p&&(t+=`Tel: ${p}
`),t+="\x1Ba\0",t+=`${m}
`,t+=`Ticket #${e.id||"N/A"}     ${A(e.fecha)} ${D(e.fecha)}
`,t+=`Vendedor: ${e.vendedorNombre}
`,e.clienteNombre&&(t+=`Cliente: ${e.clienteNombre}
`),e.puntoDeVentaNombre&&(t+=`PDV: ${e.puntoDeVentaNombre}
`),t+=`${f}
`,(e.items&&e.items.length>0?e.items:[{productoNombre:e.productoNombre||"Producto",cantidad:e.cantidad||1,precioUnitario:e.precioUnitario||e.total,subtotal:e.total,descuentoPorcentaje:0,unidadMedida:void 0,permiteFracciones:!1}]).forEach(s=>{const c=s.unidadMedida&&s.permiteFracciones?` ${s.unidadMedida}`:"";t+=`${s.productoNombre}
`,s.descuentoPorcentaje&&(t+=`  Descuento: -${s.descuentoPorcentaje}%
`),t+=`  ${s.cantidad}${c} x $${s.precioUnitario.toFixed(2)} = $${s.subtotal.toFixed(2)}
`}),t+=`${m}
`;const b=e.total-(e.impuestoMonto??0),g=e.subtotalSinDescuento??b+(e.descuentoGlobalMonto??0),h=e.descuentoGlobalMonto??Math.max(0,g-b),N=e.impuestoMonto&&e.impuestoMonto>0,v=e.totalConImpuesto??e.total;if(h>0&&(t+="Subtotal: $"+g.toFixed(2)+`
`,t+="Descuento: -$"+h.toFixed(2)+`
`),N&&(t+="Base: $"+b.toFixed(2)+`
`,t+="Impuesto ("+e.impuestoPorcentaje+"%): +$"+e.impuestoMonto.toFixed(2)+`
`),t+="\x1BE",t+="TOTAL: $"+v.toFixed(2)+` CUP
`,t+="\x1BE\0",t+=`${m}
`,(e.metodosPago||[]).forEach(s=>{const c=s.tipo==="efectivo"?"Efectivo":s.tipo==="transferencia"?"Transferencia":s.tipo==="tarjeta"?"Tarjeta":"Fiado";t+=`${c} (${s.moneda}): $${s.montoEnCUP.toFixed(2)}
`}),e.vueltoCUP&&e.vueltoCUP>0&&(t+="VUELTO: $"+e.vueltoCUP.toFixed(2)+`
`),e.esFiado){const s=(e.metodosPago||[]).filter(c=>c.tipo==="fiado").reduce((c,i)=>c+i.montoEnCUP,0);t+=`
*** VENTA FIADA: $`+s.toFixed(2)+` ***
`}return t+=`${m}
`,t+="\x1Ba",t+=`¡Gracias por su compra!
`,t+=`Conserve este ticket.



`,t+="V\0",t}function Q(a){const e=R(a),o=btoa(unescape(encodeURIComponent(e)));window.location.href=`rawbt:base64,${o}`}M("BalanzaSerial",{web:()=>O(()=>import("./web-balanza-C6T5BcRF.js"),__vite__mapDeps([0,1]),import.meta.url).then(a=>new a.BalanzaSerialWeb)});const P=M("ThermalPrinter",{web:()=>O(()=>import("./web-LK3h0WGM.js"),__vite__mapDeps([2,1]),import.meta.url).then(a=>new a.ThermalPrinterWeb)});function X(a){let e="";for(let d=0;d<a.length;d+=32768)e+=String.fromCharCode(...a.subarray(d,d+32768));return btoa(e)}const B="todoentalla.impresora-termica.v1";function Z(a){try{localStorage.setItem(B,JSON.stringify(a))}catch{}}function ee(){try{localStorage.removeItem(B)}catch{}}function S(){try{const a=JSON.parse(localStorage.getItem(B)||"null");if(!a||typeof a!="object")return null;const e=a;return e.transport==="bluetooth"&&"address"in e&&e.address||e.transport==="usb"&&"vendorId"in e&&typeof e.vendorId=="number"&&"productId"in e&&typeof e.productId=="number"?e:null}catch{return null}}function C(){if(!E.isNativePlatform())throw new Error("La impresión directa requiere la app nativa. En navegador usa Imprimir ticket del sistema.")}async function te(a){C();const{devices:e}=await P.list({transport:a});return e}async function ae(a){if(C(),a.transport==="usb"){const{granted:e}=await P.requestPermission({transport:"usb",vendorId:a.vendorId,productId:a.productId});if(!e)throw new Error("Android no concedió permiso para esa impresora USB. Revisa el diálogo del sistema.")}else await P.requestPermission({transport:"bluetooth",address:a.address});Z(a)}async function _(a,e){const o=X(new TextEncoder().encode(e));a.transport==="usb"?await P.print({transport:"usb",vendorId:a.vendorId,productId:a.productId,data:o}):await P.print({transport:"bluetooth",address:a.address,data:o})}async function oe(a=S()){if(C(),!a)throw new Error("Primero selecciona una impresora Bluetooth o USB.");const e=["\x1B@","\x1Ba","\x1BE","TODOENTALLA","\x1BE\0",`
PRUEBA DE IMPRESION`,`
Conexion ESC/POS OK`,"\x1Ba\0",`
------------------------------`,`
Si puedes leer este texto,`,`
la impresora esta conectada.`,`


`].join("");await _(a,e)}async function ne(a,e={},o=S()){if(C(),!o)throw new Error("Primero selecciona una impresora Bluetooth o USB.");const d=R({venta:a,nombreNegocio:e.nombreNegocio,direccionNegocio:e.direccionNegocio,telefonoNegocio:e.telefonoNegocio});await _(o,d)}function T(a){switch(a&&typeof a=="object"&&"code"in a?String(a.code):""){case"unavailable":return"Este dispositivo no admite esa conexión de impresora.";case"not_found":return"No se encontró la impresora. Comprueba que esté encendida y emparejada o conectada por OTG.";case"permission_denied":return"Permiso denegado. Acepta el permiso de Bluetooth o USB en Android.";case"connect_failed":return"No se pudo conectar. Comprueba el cable OTG, la alimentación y que la impresora esté encendida.";case"write_failed":return"La impresora se conectó, pero no recibió el ticket completo. Revisa el papel y vuelve a intentarlo.";case"invalid_transport":case"invalid_data":return"La configuración o los datos enviados a la impresora no son válidos.";default:return a instanceof Error?a.message:"Error desconocido al imprimir."}}function le({venta:a,nombreNegocio:e,direccionNegocio:o,telefonoNegocio:d,onCerrar:p}){const[f,m]=$.useState(!1),[t,I]=$.useState(()=>S()),[b,g]=$.useState([]),[h,N]=$.useState(!1),[v,s]=$.useState(!1),[c,i]=$.useState(!1),[w,l]=$.useState(null),j=E.isNativePlatform()&&E.getPlatform()==="android",k={venta:a,nombreNegocio:e,direccionNegocio:o,telefonoNegocio:d},F=L(k),V=()=>J(k),U=async n=>{N(!0),l(null);try{const u=await te(n);g(u),u.length===0&&l(n==="usb"?"No se detecta impresora USB. Conecta una impresora compatible mediante adaptador OTG y vuelve a buscar.":"No hay impresoras Bluetooth emparejadas. Empareja la impresora desde Ajustes de Android y vuelve a buscar.")}catch(u){l(T(u))}finally{N(!1)}},z=async n=>{l(null);try{await ae(n),I(n),l(`Impresora seleccionada: ${n.name}`)}catch(u){l(T(u))}},G=()=>{ee(),I(null),l("Impresora desvinculada de esta app. Puedes buscar y seleccionar otra.")},H=async()=>{if(!t){l("Busca y selecciona una impresora primero.");return}i(!0),l(null);try{await oe(t),l("Prueba enviada. Comprueba que el papel haya salido correctamente.")}catch(n){l(T(n))}finally{i(!1)}},q=async()=>{if(!t){l("Busca y selecciona una impresora primero.");return}s(!0),l(null);try{await ne(a,{nombreNegocio:e,direccionNegocio:o,telefonoNegocio:d},t),l("Ticket enviado a la impresora. Si no sale, comprueba el papel y la conexión.")}catch(n){l(T(n))}finally{s(!1)}},K=()=>{try{Q(k)}catch(n){console.error(n),alert("No se pudo abrir RawBT. ¿Lo tienes instalado?")}},W=async()=>{try{const n=F.replace(/<style[\s\S]*?<\/style>/gi,"").replace(/<[^>]*>/g,"").replace(/\n\s*\n/g,`
`).trim();await navigator.clipboard.writeText(n),m(!0),setTimeout(()=>m(!1),1800)}catch{alert("No se pudo copiar")}};return r.jsx("div",{className:"fixed inset-0 z-50 flex items-end justify-center overflow-y-auto overflow-x-hidden bg-black/60 p-0 sm:items-center sm:p-4",style:{paddingTop:"env(safe-area-inset-top)",paddingBottom:"env(safe-area-inset-bottom)"},children:r.jsxs("div",{className:"relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-slate-900 shadow-xl sm:max-h-[min(90dvh,48rem)] sm:rounded-xl",children:[r.jsxs("div",{className:"flex shrink-0 items-center justify-between bg-gradient-to-r from-slate-700 to-slate-900 px-4 py-3 md:px-6 md:py-4",children:[r.jsx("h2",{className:"text-base font-semibold text-white md:text-lg",children:"🧾 Ticket de venta"}),r.jsx("button",{onClick:p,"aria-label":"Cerrar ventana",className:"flex h-10 w-10 items-center justify-center rounded-md text-2xl leading-none text-slate-300 transition-colors hover:text-white",children:"×"})]}),r.jsxs("div",{className:"min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6",children:[r.jsx("div",{className:"mb-4 rounded-xl border border-white/10 bg-white p-2",children:r.jsx("div",{className:"mx-auto w-full max-w-[340px]",children:r.jsx("iframe",{srcDoc:F,title:"Preview del ticket",className:"block w-full border-0 bg-white",style:{minHeight:"200px"},sandbox:"allow-same-origin",onLoad:n=>{const u=n.currentTarget;try{const y=u.contentDocument;if(y&&y.body){const Y=Math.max(y.documentElement.scrollHeight,y.body.scrollHeight);u.style.height=`${Y}px`}}catch{}}})})}),r.jsxs("div",{className:"space-y-2",children:[r.jsx("button",{onClick:V,className:"w-full rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3 text-base font-bold text-white shadow-md shadow-blue-500/25 transition-transform hover:-translate-y-0.5",children:"🖨️ Imprimir ticket"}),j&&r.jsxs("div",{className:"rounded-xl border border-white/10 bg-slate-800/60 p-3",children:[r.jsx("h3",{className:"mb-2 text-sm font-semibold text-white",children:"Impresora térmica directa"}),r.jsx("p",{className:"mb-3 text-xs text-slate-400",children:"Conecta una ESC/POS Bluetooth emparejada o USB mediante OTG. La app manda el ticket directamente."}),r.jsxs("div",{className:"grid grid-cols-2 gap-2",children:[r.jsx("button",{onClick:()=>U("bluetooth"),disabled:h,className:"rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 disabled:opacity-50",children:"Buscar Bluetooth"}),r.jsx("button",{onClick:()=>U("usb"),disabled:h,className:"rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 disabled:opacity-50",children:"Buscar USB / OTG"})]}),t&&r.jsxs("p",{className:"mt-2 text-xs text-emerald-300",children:["Seleccionada: ",t.name," (",t.transport.toUpperCase(),")"]}),b.length>0&&r.jsx("div",{className:"mt-3 space-y-2",children:b.map(n=>{const u=n.transport==="bluetooth"?n.address:`${n.vendorId}:${n.productId}:${n.deviceId}`,y=t?.transport===n.transport&&(n.transport==="bluetooth"?t.transport==="bluetooth"&&t.address===n.address:t.transport==="usb"&&t.vendorId===n.vendorId&&t.productId===n.productId);return r.jsxs("button",{onClick:()=>z(n),className:`w-full rounded-lg border px-3 py-2 text-left text-xs ${y?"border-emerald-400/40 bg-emerald-500/10 text-emerald-200":"border-white/10 bg-slate-900 text-slate-200"}`,children:[n.name," ",y?"✓":""]},u)})}),t&&r.jsx("button",{onClick:G,disabled:v||c,className:"mt-2 w-full rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 disabled:opacity-50",children:"Olvidar impresora seleccionada"}),r.jsx("button",{onClick:H,disabled:c||v||!t,className:"mt-3 w-full rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-sm font-semibold text-sky-200 disabled:opacity-50",children:c?"Enviando prueba…":"Probar conexión e imprimir prueba"}),r.jsx("button",{onClick:q,disabled:v||c||!t,className:"mt-3 w-full rounded-lg bg-emerald-600 px-3 py-3 text-sm font-bold text-white disabled:opacity-50",children:v?"Enviando ticket…":"Imprimir directamente"}),w&&r.jsx("p",{className:"mt-2 text-xs text-slate-300",role:"status",children:w})]}),j&&r.jsx("button",{onClick:K,className:"w-full rounded-xl border border-emerald-400/30 bg-emerald-500/10 py-3 text-sm font-bold text-emerald-300 transition-colors hover:bg-emerald-500/20",children:"📱 Imprimir con RawBT (Bluetooth, alternativa)"}),r.jsx("button",{onClick:W,className:"w-full rounded-xl border border-white/10 bg-slate-800/60 py-3 text-sm font-bold text-gray-300 transition-colors hover:bg-slate-800",children:f?"✅ ¡Copiado!":"📋 Copiar ticket como texto"})]}),j&&r.jsxs("p",{className:"mt-3 text-center text-[11px] leading-relaxed text-gray-500",children:["💡 Para impresora térmica Bluetooth, instala"," ",r.jsx("strong",{className:"text-gray-300",children:"RawBT"})," desde Play Store y configura tu impresora ahí."]})]})]})})}export{le as T};
