// BackEnd/serializers/receta.serializer.js
// Qué campos salen al frontend (mismos nombres que ya consume GestorRecetas/TablaIngredientes).
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

const linea = (r) => ({
  id: r.id,
  producto_id: r.producto_id,
  sub_receta_id: r.sub_receta_id,
  ingrediente_id: r.ingrediente_id,
  sabor_nombre: r.sabor_nombre,
  cantidad_usada: num(r.cantidad_usada),
  insumo_id: r.insumo_id,
  insumo_nombre: r.insumo_nombre,
  unidad_medida: r.unidad_medida,
  costo_presentacion: num(r.costo_presentacion),
  cantidad_presentacion: num(r.cantidad_presentacion),
  factor_rendimiento: num(r.factor_rendimiento),
  tipo_rendimiento: r.tipo_rendimiento,
  sub_producto_id: r.sub_producto_id,
  sub_producto_nombre: r.sub_producto_nombre,
  sub_producto_rendimiento: num(r.sub_producto_rendimiento),
  sub_producto_unidad: r.sub_producto_unidad,
  costo_unitario_real: num(r.costo_unitario_real),
  costo_subreceta: num(r.costo_subreceta)
});

const subReceta = (s) => (s ? {
  id: s.id,
  nombre: s.nombre,
  categoria: s.categoria,
  rendimiento: num(s.rendimiento),
  unidad_rendimiento: s.unidad_rendimiento,
  estado: s.estado,
  creado_en: s.creado_en,
  editado_en: s.editado_en,
  aprobado_en: s.aprobado_en
} : null);

const estado = (tipo, e) => ({ tipo, id: e.id, estado: e.estado, editado_en: e.editado_en, aprobado_en: e.aprobado_en });

const pendiente = (p) => ({ tipo: p.tipo, id: p.id, nombre: p.nombre, editado_en: p.editado_en });

module.exports = { linea, subReceta, estado, pendiente };