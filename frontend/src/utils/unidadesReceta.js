// FrontEnd/src/utils/unidadesReceta.js
// Espejo de BackEnd/calculos/capturaReceta.js (solo para mostrar; el servidor siempre recalcula).
const FACTORES = {
  KL: { KL: 1, GR: 0.001 },
  GR: { GR: 1, KL: 1000 },
  LT: { LT: 1, ML: 0.001 },
  ML: { ML: 1, LT: 1000 }
};

const mayus = (u) => String(u ?? '').trim().toUpperCase();

export const unidadesPermitidas = (unidadInsumo) => {
  const tabla = FACTORES[mayus(unidadInsumo)];
  return tabla ? Object.keys(tabla) : [String(unidadInsumo || 'PZ').trim()];
};

// Lo más cómodo para medir en cocina: gramos y mililitros
export const unidadSugerida = (unidadInsumo) => {
  const k = mayus(unidadInsumo);
  if (k === 'KL') return 'GR';
  if (k === 'LT') return 'ML';
  return unidadesPermitidas(unidadInsumo)[0];
};

export const formatearCantidad = (cantidad, unidad) => {
  const n = Number(cantidad);
  if (!Number.isFinite(n)) return '—';
  const k = mayus(unidad);
  if (k === 'KL' && n < 1) return `${+(n * 1000).toFixed(2)} GR`;
  if (k === 'LT' && n < 1) return `${+(n * 1000).toFixed(2)} ML`;
  return `${+n.toFixed(3)} ${unidad || ''}`.trim();
};