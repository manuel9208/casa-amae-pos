// Formateador canónico de tickets (función pura, sin React ni red).
// Convierte CUALQUIER pedido —mostrador, kiosco, domicilio, mayoreo, pagado o por cobrar—
// en un solo objeto estándar. De él salen la vista HTML, RawBT, el puente de PC y la impresora IP.

export const ANCHOS_PAPEL = {
  '58mm': { mm: 58, columnas: 32, puntos: 384 },
  '80mm': { mm: 80, columnas: 48, puntos: 576 }
};

const METODOS_PAGADOS = ['Efectivo', 'Tarjeta', 'Tarjeta de Débito', 'Tarjeta de Crédito', 'Transferencia', 'Mixto', 'Puntos'];
const DIRECCIONES_VACIAS = ['pendiente de dirección', 'local / mostrador'];

const num = (v) => {
  const n = Number(String(v ?? '').replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

const leerJSON = (valor, porDefecto) => {
  if (valor === null || valor === undefined || valor === '') return porDefecto;
  if (typeof valor !== 'string') return valor;
  try {
    const r = JSON.parse(valor);
    return typeof r === 'string' ? leerJSON(r, porDefecto) : r;
  } catch (e) { return porDefecto; }
};

// Quita emojis (las térmicas no los imprimen) y espacios dobles. Respeta acentos y ñ.
export const limpiarTexto = (valor) => String(valor ?? '')
  .replace(/\p{Extended_Pictographic}/gu, '')
  .replace(/[\u200D\uFE0F\u20E3]/g, '')
  .replace(/[ \t]+/g, ' ')
  .trim();

const capitalizar = (t) => {
  const s = String(t || '').trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};

export const formatearTelefono = (t) => {
  const d = String(t || '').replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d;
};

// ---------- Pedidos viejos: separa lo que antes se metía dentro de la dirección ----------
const RX_CAMBIO = /\[\s*LLEVAR CAMBIO DE:\s*\$?\s*([\d.,]+)\s*\]/i;
const RX_PENDIENTE = /\[\s*PAGO PENDIENTE CON:\s*([^\]]+)\]/i;
const RX_NOMBRE = /A NOMBRE DE:\s*([^|]+)/i;
const RX_TEL = /(?:TEL|TELÉFONO|CONTACTO):\s*([\d\s-]+)/i;
const RX_RECOGER = /PASA A RECOGER A LAS:\s*(.+)/i;

export const desarmarDireccionLegada = (texto) => {
  const original = limpiarTexto(texto);
  const cambio = original.match(RX_CAMBIO);
  const pendiente = original.match(RX_PENDIENTE);
  const nombre = original.match(RX_NOMBRE);
  const tel = original.match(RX_TEL);
  const recoger = original.match(RX_RECOGER);

  let direccion = original
    .replace(RX_CAMBIO, '').replace(RX_PENDIENTE, '').replace(RX_NOMBRE, '')
    .replace(RX_TEL, '').replace(RX_RECOGER, '')
    .split('|').map((s) => s.trim()).filter(Boolean).join(', ').trim();
  if (DIRECCIONES_VACIAS.includes(direccion.toLowerCase())) direccion = '';

  let instruccion = null;
  if (cambio) instruccion = { metodo: 'Efectivo', pagaCon: num(cambio[1]) };
  else if (pendiente) instruccion = { metodo: capitalizar(pendiente[1]), pagaCon: null };

  return {
    direccion,
    nombre: nombre ? nombre[1].trim() : '',
    telefono: tel ? tel[1].replace(/\D/g, '') : '',
    horaRecoger: recoger ? recoger[1].trim() : '',
    instruccion
  };
};

// ---------- Productos ----------
const nombreProducto = (n) => limpiarTexto(n).replace(/^\[[^\]]*\]\s*/, ''); // quita "[PIZZAS] "

const armarPartidas = (carrito) => {
  const agrupadas = new Map();
  leerJSON(carrito, []).filter(Boolean).forEach((item) => {
    const extras = [];
    const notas = [];
    (Array.isArray(item.extras) ? item.extras : []).forEach((e) => {
      const nombre = limpiarTexto(e?.nombre);
      if (!nombre || /^regla aplicada:/i.test(nombre)) return;
      if (e?.tipo === 'nota' || /^nota:/i.test(nombre)) notas.push(nombre.replace(/^nota:\s*/i, ''));
      else extras.push(nombre);
    });
    const cantidad = num(item.cantidad) || 1;
    const precioUnitario = num(item.precioFinal ?? item.precio_unitario ?? item.precio);
    const nombre = nombreProducto(item.nombre) || 'Producto';
    // El POS expande cada pieza en su propio renglón: aquí se vuelven a juntar las idénticas
    const llave = JSON.stringify([nombre, extras, notas, precioUnitario]);
    const previa = agrupadas.get(llave);
    if (previa) previa.cantidad += cantidad;
    else agrupadas.set(llave, { cantidad, nombre, extras, notas, precioUnitario });
  });
  return [...agrupadas.values()].map((p) => ({ ...p, importe: redondear(p.precioUnitario * p.cantidad) }));
};

// ---------- Pago ----------
const etiquetaMetodo = (metodo, tipoTarjeta) => {
  if (metodo === 'Tarjeta' && tipoTarjeta) return tipoTarjeta === 'Credito' ? 'Tarjeta crédito' : 'Tarjeta débito';
  return limpiarTexto(metodo);
};

const resolverPago = (pedido, total, instruccion, esMayoreo) => {
  const metodo = pedido.metodo_pago;
  const pagado = METODOS_PAGADOS.includes(metodo) && (!pedido.estado_pago || pedido.estado_pago === 'Pagado');

  if (pagado) {
    const desglose = metodo === 'Mixto'
      ? leerJSON(pedido.pagos_mixtos, [])
        .filter((x) => x && num(x.monto) > 0)
        .map((x) => ({ metodo: limpiarTexto(x.metodo), monto: redondear(num(x.monto)) }))
      : [];
    const recibido = num(pedido.monto_recibido);
    const cambio = num(pedido.cambio);
    return {
      estado: 'pagado',
      metodo: etiquetaMetodo(metodo, pedido.tipo_tarjeta),
      desglose,
      recibido: recibido > 0 ? redondear(recibido) : null,
      cambio: cambio > 0 ? redondear(cambio) : null
    };
  }

  const pagaCon = instruccion?.pagaCon ? redondear(instruccion.pagaCon) : null;
  const cambioALlevar = pagaCon && pagaCon > total ? redondear(pagaCon - total) : null;
  return {
    estado: 'pendiente',
    metodo: instruccion?.metodo || (esMayoreo ? 'Crédito' : ''),
    pagaCon,
    cambioALlevar
  };
};

// ---------- Logo: las térmicas necesitan PNG (Cloudinary guarda en webp) ----------
const urlLogo = (logo, baseUrl) => {
  if (!logo) return '';
  const url = /^https?:\/\//i.test(logo)
    ? logo
    : `${String(baseUrl || '').replace(/\/$/, '')}/${String(logo).replace(/^\//, '')}`;
  return url.includes('res.cloudinary.com') && url.includes('/upload/') && !url.includes('/upload/f_png')
    ? url.replace('/upload/', '/upload/f_png/')
    : url;
};

const formatearFecha = (valor, zonaHoraria) => {
  const fecha = valor ? new Date(valor) : new Date();
  const segura = Number.isNaN(fecha.getTime()) ? new Date() : fecha;
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: zonaHoraria || undefined, // sin zona configurada usa la del dispositivo
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true
  }).format(segura);
};

/**
 * @param pedido   fila de pedidos (o venta de mayoreo)
 * @param config   configGlobal de la empresa
 * @param opciones { anchoPapel?, baseUrl?, esReimpresion?, cajeroNombre? }
 */
export const formatearTicket = (pedido, config = {}, opciones = {}) => {
  if (!pedido) return null;

  const papel = ANCHOS_PAPEL[opciones.anchoPapel || config.ticket_ancho_papel] || ANCHOS_PAPEL['58mm'];
  const esMayoreo = pedido._esB2B === true || pedido.origen === 'Distribución B2B';
  const legado = desarmarDireccionLegada(pedido.direccion_entrega);

  const guardada = leerJSON(pedido.instruccion_pago, null);
  const instruccion = guardada?.metodo
    ? { metodo: limpiarTexto(guardada.metodo), pagaCon: num(guardada.paga_con) || null }
    : legado.instruccion;

  const partidas = armarPartidas(pedido.carrito);
  const subtotal = redondear(partidas.reduce((s, p) => s + p.importe, 0));
  const envio = redondear(num(pedido.costo_envio));
  const total = redondear(num(pedido.total));
  const valorPeso = num(config.puntos_valor_peso) || 1;
  const descuentoPuntos = redondear(num(pedido.descuento_puntos) * valorPeso);
  const resto = redondear(subtotal + envio - descuentoPuntos - total);

  return {
    papel,
    negocio: {
      nombre: limpiarTexto(config.nombre_negocio),
      direccionLineas: String(config.ticket_domicilio || '').split('\n').map(limpiarTexto).filter(Boolean),
      telefono: formatearTelefono(config.whatsapp),
      logoUrl: urlLogo(config.logo_url, opciones.baseUrl),
      mensajeFinal: limpiarTexto(config.ticket_mensaje_final || '¡Gracias por su compra!'),
      firma: limpiarTexto(config.ticket_firma_sistema)
    },
    encabezado: {
      folio: `#${pedido.numero_pedido ?? ''}`,
      tipo: limpiarTexto(pedido.tipo_consumo),
      fecha: formatearFecha(pedido.fecha_creacion, config.zona_horaria),
      mesa: pedido.mesa ? limpiarTexto(pedido.mesa) : '',
      cajero: limpiarTexto(opciones.cajeroNombre || pedido.cajero_nombre),
      esReimpresion: opciones.esReimpresion === true,
      esMayoreo
    },
    cliente: {
      nombre: limpiarTexto(pedido.cliente_nombre) || legado.nombre || 'Público en general',
      telefono: formatearTelefono(pedido.cliente_telefono || legado.telefono),
      direccion: legado.direccion,
      horaRecoger: legado.horaRecoger
    },
    partidas,
    totales: {
      subtotal,
      envio,
      descuentoPuntos,
      descuentoOtros: resto > 0.009 ? resto : 0, // cupones, promociones, etc.
      total
    },
    pago: resolverPago(pedido, total, instruccion, esMayoreo)
  };
};