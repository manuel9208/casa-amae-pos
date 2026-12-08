// BackEnd/calculos/pedidoContacto.js
// Limpieza de los datos de contacto y de la forma de pago acordada. Funciones puras.
const METODOS_PERMITIDOS = ['Efectivo', 'Tarjeta', 'Transferencia'];

const normalizarNombre = (valor) => {
  const t = String(valor ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return t || null;
};

const normalizarTelefono = (valor) => {
  const d = String(valor ?? '').replace(/\D/g, '').slice(0, 15);
  return d.length >= 7 ? d : null;
};

/** Devuelve el JSON listo para guardar, o null. Solo el efectivo lleva "paga con". */
const normalizarInstruccionPago = (valor) => {
  if (valor === null || valor === undefined || valor === '') return null;
  let obj = valor;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch (e) { return null; }
  }
  if (!obj || typeof obj !== 'object') return null;

  const metodo = METODOS_PERMITIDOS.find((m) => m.toLowerCase() === String(obj.metodo || '').trim().toLowerCase());
  if (!metodo) return null;

  let pagaCon = null;
  const n = Number(obj.paga_con);
  if (metodo === 'Efectivo' && Number.isFinite(n) && n > 0 && n <= 1000000) pagaCon = Math.round(n * 100) / 100;

  return JSON.stringify({ metodo, paga_con: pagaCon });
};

module.exports = { normalizarNombre, normalizarTelefono, normalizarInstruccionPago, METODOS_PERMITIDOS };