// frontend/src/utils/pedidoEstados.js
// ÚNICA fuente de textos y colores de los estados del pedido en pantalla.
// Tres datos separados: estado del pedido (estado_preparacion), pago (estado_pago) y método (metodo_pago).

// Estados viejos que se siguen leyendo mientras termina la transición
const ALIAS_ANTIGUOS = { Pagado: 'En Cola', Aceptado: 'En Cola', Liquidado: 'Finalizado' };

export const METODOS_REALES = [
  'Efectivo', 'Tarjeta', 'Tarjeta de Débito', 'Tarjeta de Crédito', 'Transferencia', 'Mixto', 'Puntos'
];

const tieneMesa = (mesa) => mesa !== null && mesa !== undefined && String(mesa).trim() !== '';

export const normalizarEstado = (estado) => ALIAS_ANTIGUOS[estado] || estado || 'Pendiente';

// mesa | mostrador (llevar, recoger, barra) | domicilio
export const tipoFlujo = (pedido) => {
  if (pedido?.tipo_consumo === 'Domicilio') return 'domicilio';
  if (tieneMesa(pedido?.mesa)) return 'mesa';
  return 'mostrador';
};

// Colores sólidos y de alto contraste (legibles para personas mayores)
const ESTADOS = {
  'Por Confirmar': { texto: 'Por confirmar', insignia: 'bg-purple-700 text-white', borde: 'border-l-purple-700', punto: 'bg-purple-700' },
  'Pendiente': { texto: 'Pendiente', insignia: 'bg-slate-600 text-white', borde: 'border-l-slate-600', punto: 'bg-slate-600' },
  'En Cola': { texto: 'En cola de cocina', insignia: 'bg-yellow-400 text-slate-900', borde: 'border-l-yellow-400', punto: 'bg-yellow-400' },
  'Preparando': { texto: 'Preparando', insignia: 'bg-blue-700 text-white', borde: 'border-l-blue-700', punto: 'bg-blue-700' },
  'Listo': {
    texto: { mesa: 'Listo para servir', mostrador: 'Listo para entregar', domicilio: 'Listo para repartir' },
    insignia: 'bg-orange-600 text-white', borde: 'border-l-orange-600', punto: 'bg-orange-600'
  },
  'En Camino': { texto: 'En camino con el repartidor', insignia: 'bg-cyan-700 text-white', borde: 'border-l-cyan-700', punto: 'bg-cyan-700' },
  'Entregado': {
    texto: { mesa: 'Servido en mesa', mostrador: 'Entregado', domicilio: 'Entregado por el repartidor' },
    insignia: 'bg-teal-700 text-white', borde: 'border-l-teal-700', punto: 'bg-teal-700'
  },
  'Finalizado': {
    texto: { mesa: 'Mesa liberada', mostrador: 'Finalizado', domicilio: 'Finalizado' },
    insignia: 'bg-slate-800 text-white', borde: 'border-l-slate-800', punto: 'bg-slate-800'
  },
  'Cancelado': { texto: 'Cancelado', insignia: 'bg-white text-red-700 border-2 border-red-700', borde: 'border-l-red-700', punto: 'bg-red-700' }
};

const DESCONOCIDO = { insignia: 'bg-slate-500 text-white', borde: 'border-l-slate-500', punto: 'bg-slate-500' };

export const infoEstado = (pedido) => {
  const clave = normalizarEstado(pedido?.estado_preparacion);
  const def = ESTADOS[clave] || { ...DESCONOCIDO, texto: clave };
  const texto = typeof def.texto === 'string' ? def.texto : def.texto[tipoFlujo(pedido)];
  return { clave, texto, insignia: def.insignia, borde: def.borde };
};

const PAGOS = {
  Pagado: { texto: '✓ Pagado', insignia: 'bg-emerald-700 text-white' },
  Pendiente: { texto: 'Por cobrar', insignia: 'bg-red-600 text-white' },
  Cancelado: { texto: 'Sin cobro', insignia: 'bg-slate-200 text-slate-800 border border-slate-400' }
};

// null si el pedido no trae estado_pago (ej. ventas de distribución)
export const infoPago = (pedido) => (pedido?.estado_pago ? PAGOS[pedido.estado_pago] || null : null);

export const textoMetodo = (pedido) => {
  const m = pedido?.metodo_pago;
  if (!METODOS_REALES.includes(m)) return null;
  let t = m;
  if (m === 'Tarjeta' && pedido.tipo_tarjeta) {
    t = pedido.tipo_tarjeta === 'Credito' ? 'Tarjeta de crédito' : 'Tarjeta de débito';
  }
  const pendiente = pedido.estado_pago && pedido.estado_pago !== 'Pagado';
  return pendiente ? `Pagará con ${t}` : t;
};

export const desgloseMixto = (pedido) => {
  try {
    let pm = typeof pedido.pagos_mixtos === 'string' ? JSON.parse(pedido.pagos_mixtos) : pedido.pagos_mixtos;
    if (typeof pm === 'string') pm = JSON.parse(pm);
    return Array.isArray(pm) ? pm.map((x) => `${x.metodo}: $${Number(x.monto).toFixed(2)}`).join(' | ') : '';
  } catch (e) {
    return '';
  }
};

export const esCancelable = (pedido) =>
  !['Cancelado', 'Finalizado', 'Entregado'].includes(normalizarEstado(pedido?.estado_preparacion));

export const LEYENDA_ESTADOS = [
  { texto: 'En cola', punto: ESTADOS['En Cola'].punto },
  { texto: 'Preparando', punto: ESTADOS.Preparando.punto },
  { texto: 'Listo', punto: ESTADOS.Listo.punto },
  { texto: 'En camino', punto: ESTADOS['En Camino'].punto },
  { texto: 'Entregado', punto: ESTADOS.Entregado.punto },
  { texto: 'Finalizado', punto: ESTADOS.Finalizado.punto }
];