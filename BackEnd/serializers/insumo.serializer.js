// BackEnd/serializers/insumo.serializer.js
// Forma de salida de un insumo (misma que devolvía insumoController.obtenerInsumos).
const num = (v, porDefecto) => {
  const n = parseFloat(v);
  return Number.isNaN(n) ? porDefecto : n;
};

const leerJson = (valor) => {
  if (valor && typeof valor === 'object') return valor;
  try { return JSON.parse(valor || '{}'); } catch (e) { return {}; }
};

const serializarInsumo = (ins) => {
  const cantPres = parseFloat(ins.cantidad_presentacion);
  return {
    ...ins,
    stock_actual: num(ins.stock_actual, 0),
    costo_presentacion: num(ins.costo_presentacion, 0),
    cantidad_presentacion: Number.isNaN(cantPres) || cantPres <= 0 ? 1 : cantPres,
    factor_rendimiento: num(ins.factor_rendimiento, 1),
    es_empaque: ins.es_empaque === true || ins.es_empaque === 'true',
    insumo_sustituto_id: ins.insumo_sustituto_id || '',
    descontar_solo_llevando: ins.descontar_solo_llevando === true,
    es_empaque_global: ins.es_empaque_global === true,
    regla_empaque_global: leerJson(ins.regla_empaque_global),
    alerta_stock_activa: ins.alerta_stock_activa === true,
    alerta_stock_minimo: num(ins.alerta_stock_minimo, 0)
  };
};

module.exports = { serializarInsumo };