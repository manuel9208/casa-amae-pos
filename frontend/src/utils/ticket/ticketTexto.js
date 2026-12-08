// Convierte el ticket estándar (formateadorTicket) en texto por columnas (32 en 58 mm, 48 en 80 mm).
const dinero = (n) => `$${(Number(n) || 0).toFixed(2)}`;

const envolver = (texto, ancho, sangria = '') => {
  const max = Math.max(ancho, sangria.length + 1);
  const espacio = max - sangria.length;
  const lineas = [];
  let actual = sangria;
  String(texto || '').split(/\s+/).filter(Boolean).forEach((palabraOriginal) => {
    let palabra = palabraOriginal;
    while (palabra.length > espacio) {
      if (actual.trim()) { lineas.push(actual.trimEnd()); actual = sangria; }
      lineas.push(sangria + palabra.slice(0, espacio));
      palabra = palabra.slice(espacio);
    }
    if (!palabra) return;
    const candidata = actual.trim() ? `${actual} ${palabra}` : `${actual}${palabra}`;
    if (candidata.length > max) { lineas.push(actual.trimEnd()); actual = sangria + palabra; }
    else actual = candidata;
  });
  if (actual.trim()) lineas.push(actual.trimEnd());
  return lineas;
};

const centrar = (texto, ancho) =>
  envolver(texto, ancho).map((l) => ' '.repeat(Math.max(0, Math.floor((ancho - l.length) / 2))) + l);

const dosColumnas = (izquierda, derecha, ancho) => {
  const der = String(derecha || '');
  const lineas = envolver(izquierda, Math.max(8, ancho - der.length - 1));
  const ultima = lineas.pop() || '';
  return [...lineas, ultima + ' '.repeat(Math.max(1, ancho - ultima.length - der.length)) + der];
};

export const ticketATexto = (t) => {
  if (!t) return '';
  const W = t.papel.columnas;
  const L = [];
  const add = (arr) => L.push(...arr);
  const sep = (c = '-') => L.push(c.repeat(W));

  add(centrar(t.negocio.nombre.toUpperCase(), W));
  t.negocio.direccionLineas.forEach((l) => add(centrar(l, W)));
  if (t.negocio.telefono) add(centrar(`Tel: ${t.negocio.telefono}`, W));
  if (t.encabezado.esMayoreo) add(centrar('DISTRIBUCIÓN / MAYOREO', W));
  sep('=');
  if (t.encabezado.esReimpresion) add(centrar('*** REIMPRESIÓN ***', W));
  add(dosColumnas(`ORDEN ${t.encabezado.folio}`, t.encabezado.tipo.toUpperCase(), W));
  add(dosColumnas(t.encabezado.fecha, t.encabezado.cajero ? `Caja: ${t.encabezado.cajero}` : '', W));
  if (t.encabezado.mesa) L.push(`MESA: ${t.encabezado.mesa}`);
  sep();

  add(envolver(`CLIENTE: ${t.cliente.nombre}`, W));
  if (t.cliente.telefono) L.push(`TEL: ${t.cliente.telefono}`);
  if (t.cliente.direccion) { L.push('DIRECCIÓN:'); add(envolver(t.cliente.direccion, W, '  ')); }
  if (t.cliente.horaRecoger) L.push(`RECOGE: ${t.cliente.horaRecoger}`);
  sep();

  add(dosColumnas('CANT DESCRIPCIÓN', 'IMPORTE', W));
  t.partidas.forEach((p) => {
    add(dosColumnas(`${String(p.cantidad).padEnd(4)} ${p.nombre}`, dinero(p.importe), W));
    p.extras.forEach((e) => add(envolver(`+ ${e}`, W, '     ')));
    p.notas.forEach((n) => add(envolver(`* ${n}`, W, '     ')));
  });
  sep();

  add(dosColumnas('Subtotal', dinero(t.totales.subtotal), W));
  if (t.totales.envio > 0) add(dosColumnas('Envío', `+${dinero(t.totales.envio)}`, W));
  if (t.totales.descuentoPuntos > 0) add(dosColumnas('Desc. puntos', `-${dinero(t.totales.descuentoPuntos)}`, W));
  if (t.totales.descuentoOtros > 0) add(dosColumnas('Descuento', `-${dinero(t.totales.descuentoOtros)}`, W));
  sep('=');
  add(dosColumnas('TOTAL', dinero(t.totales.total), W));
  sep('=');

  if (t.pago.estado === 'pagado') {
    add(dosColumnas('PAGADO', t.pago.metodo.toUpperCase(), W));
    t.pago.desglose.forEach((d) => add(dosColumnas(`  ${d.metodo}`, dinero(d.monto), W)));
    if (t.pago.recibido) add(dosColumnas('Recibido', dinero(t.pago.recibido), W));
    if (t.pago.cambio) add(dosColumnas('Cambio', dinero(t.pago.cambio), W));
  } else {
    add(centrar('*** PENDIENTE DE PAGO ***', W));
    if (t.pago.metodo) add(dosColumnas('Paga con', t.pago.metodo, W));
    if (t.pago.pagaCon) add(dosColumnas('Billete', dinero(t.pago.pagaCon), W));
    if (t.pago.cambioALlevar) add(dosColumnas('Llevar cambio', dinero(t.pago.cambioALlevar), W));
  }
  sep();
  add(centrar(t.negocio.mensajeFinal, W));
  if (t.negocio.firma) add(centrar(t.negocio.firma, W));
  return `${L.join('\n')}\n\n\n`;
};