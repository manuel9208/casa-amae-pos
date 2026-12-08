// BackEnd/serializers/capturaReceta.serializer.js
const { convertirAUnidadInsumo } = require('../calculos/capturaReceta');

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

const linea = (l) => ({
  id: l.id,
  item_id: l.item_id,
  insumo_id: l.insumo_id,
  insumo_nombre: l.insumo_nombre || '(Insumo eliminado)',
  insumo_unidad: l.insumo_unidad || null,
  cantidad: num(l.cantidad),
  unidad: l.unidad,
  cantidad_en_unidad_insumo: l.insumo_unidad ? convertirAUnidadInsumo(l.cantidad, l.unidad, l.insumo_unidad) : null
});

const item = (i, lineas = []) => ({
  id: i.id,
  tipo: i.tipo,
  receta_ref_id: i.receta_ref_id,
  nombre: i.nombre,
  estado: i.estado,
  nota_caja: i.nota_caja,
  nota_admin: i.nota_admin,
  capturado_en: i.capturado_en,
  enviado_en: i.enviado_en,
  revisado_en: i.revisado_en,
  lineas
});

const capturaActiva = (r) => (r ? {
  id: r.lote.id,
  creado_en: r.lote.creado_en,
  items: r.items.map(i => item(i, r.lineas.filter(l => l.item_id === i.id).map(linea)))
} : null);

const lineaOficial = (r) => ({
  id: r.id,
  insumo_id: r.insumo_id,
  insumo_nombre: r.insumo_nombre,
  unidad_medida: r.unidad_medida,
  cantidad_usada: num(r.cantidad_usada),
  sub_producto_id: r.sub_producto_id,
  sub_producto_nombre: r.sub_producto_nombre,
  sub_producto_unidad: r.sub_producto_unidad
});

const detalle = (d) => ({ ...item(d.item, d.lineas.map(linea)), receta_actual: d.recetaActual.map(lineaOficial) });

module.exports = { capturaActiva, detalle };