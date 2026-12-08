// BackEnd/calculos/capturaReceta.js
// Reglas puras de la captura de recetas en Caja: estados, unidades y conversión.
const ESTADOS_ITEM = Object.freeze({
  PENDIENTE: 'pendiente', EN_PROGRESO: 'en_progreso', ENVIADO: 'enviado',
  DEVUELTO: 'devuelto', APROBADO: 'aprobado', CANCELADO: 'cancelado'
});

const LIMITES = Object.freeze({ RECETAS_POR_ENVIO: 300, LINEAS_POR_RECETA: 80, CANTIDAD_MAX: 1000000 });

// Unidad del insumo -> unidades que el cajero puede usar y su factor hacia la unidad del insumo
const FACTORES = Object.freeze({
  KL: { KL: 1, GR: 0.001 },
  GR: { GR: 1, KL: 1000 },
  LT: { LT: 1, ML: 0.001 },
  ML: { ML: 1, LT: 1000 }
});

const CAPTURABLES = [ESTADOS_ITEM.PENDIENTE, ESTADOS_ITEM.EN_PROGRESO, ESTADOS_ITEM.DEVUELTO];
const CERRADOS = [ESTADOS_ITEM.APROBADO, ESTADOS_ITEM.CANCELADO];

const mayus = (u) => String(u ?? '').trim().toUpperCase();

const redondear = (n, decimales = 6) => {
  const f = 10 ** decimales;
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
};

const unidadesPermitidas = (unidadInsumo) => {
  const tabla = FACTORES[mayus(unidadInsumo)];
  return tabla ? Object.keys(tabla) : [String(unidadInsumo || 'PZ').trim()];
};

// Devuelve la unidad escrita como la conoce el sistema, o null si no aplica a ese insumo
const unidadCanonica = (unidadCaptura, unidadInsumo) =>
  unidadesPermitidas(unidadInsumo).find(u => mayus(u) === mayus(unidadCaptura)) || null;

const convertirAUnidadInsumo = (cantidad, unidadCaptura, unidadInsumo) => {
  const n = Number(cantidad);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unidad = unidadCanonica(unidadCaptura, unidadInsumo);
  if (!unidad) return null;
  const tabla = FACTORES[mayus(unidadInsumo)];
  return redondear(n * (tabla ? tabla[unidad] : 1));
};

// Si el cajero puso el mismo insumo dos veces, se suman
const agruparPorInsumo = (lineas) => {
  const mapa = new Map();
  lineas.forEach(l => mapa.set(l.insumoId, redondear((mapa.get(l.insumoId) || 0) + Number(l.cantidad))));
  return [...mapa.entries()].map(([insumoId, cantidad]) => ({ insumoId, cantidad }));
};

const agruparPorTipo = (recetas) => recetas.reduce((acc, r) => {
  if (!acc[r.tipo]) acc[r.tipo] = [];
  acc[r.tipo].push(r.id);
  return acc;
}, {});

const puedeCapturar = (estado) => CAPTURABLES.includes(estado);
const puedeRevisar = (estado) => estado === ESTADOS_ITEM.ENVIADO;
const estaCerrado = (estado) => CERRADOS.includes(estado);
const estadoTrasGuardar = (enviar) => (enviar ? ESTADOS_ITEM.ENVIADO : ESTADOS_ITEM.EN_PROGRESO);

// Columnas "dueño" de una línea de la tabla recetas
const columnasDueno = (tipo, id) => ({
  producto_id: tipo === 'producto' ? id : null,
  sub_receta_id: tipo === 'sub_receta' ? id : null,
  ingrediente_id: tipo === 'ingrediente' ? id : null
});

module.exports = {
  ESTADOS_ITEM, LIMITES, redondear, unidadesPermitidas, unidadCanonica, convertirAUnidadInsumo,
  agruparPorInsumo, agruparPorTipo, puedeCapturar, puedeRevisar, estaCerrado, estadoTrasGuardar, columnasDueno
};