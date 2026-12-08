// BackEnd/controllers/receta.controller.js
// Solo HTTP: lee req, valida, llama al service, serializa y responde.
const Service = require('../services/recetas/receta.service');
const V = require('../validators/receta.validator');
const S = require('../serializers/receta.serializer');
const ErrorNegocio = require('../utils/errorNegocio');

const usuarioId = (req) => req.usuario?.id || null; // lo deja identificarUsuarioSesion (nunca del body)

const emitir = (req, ...eventos) => {
  const io = req.app.get('io');
  if (!io || !req.empresa_id) return;
  eventos.forEach(ev => io.to(`empresa_${req.empresa_id}`).emit(ev)); // 🔒 solo la sala de la empresa
};

const manejar = (mensaje, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof ErrorNegocio) return res.status(e.status).json({ error: e.message, ...(e.extra || {}) });
    console.error(`[recetas] ${mensaje}:`, e);
    res.status(500).json({ error: mensaje });
  }
};

exports.obtenerReceta = manejar('Error al obtener receta', async (req, res) => {
  const { id, columna } = V.validarConsultaReceta(req.params, req.query);
  const filas = await Service.obtenerReceta({ empresaId: req.empresa_id, columna, id });
  res.json(filas.map(S.linea));
});

exports.agregarLinea = manejar('Error al agregar el elemento a la receta.', async (req, res) => {
  const datos = V.validarAgregarLinea(req.body);
  const { linea, estado } = await Service.agregarLinea({ empresaId: req.empresa_id, usuarioId: usuarioId(req), datos });
  emitir(req, 'recetas_estado_actualizado');
  res.json({ ...linea, estado_receta: estado });
});

exports.eliminarLinea = manejar('Error al eliminar item de receta', async (req, res) => {
  const id = V.idValido(req.params.id, 'El elemento');
  const { estado } = await Service.eliminarLinea({ empresaId: req.empresa_id, usuarioId: usuarioId(req), id });
  emitir(req, 'recetas_estado_actualizado');
  res.json({ success: true, estado_receta: estado });
});

exports.actualizarOpcionesProducto = manejar('Error al actualizar especificaciones', async (req, res) => {
  const id = V.idValido(req.params.id, 'El producto');
  const opciones = V.validarOpciones(req.body);
  const producto = await Service.actualizarOpcionesProducto({ empresaId: req.empresa_id, id, opciones });
  emitir(req, 'catalogo_actualizado');
  res.json(producto);
});

exports.obtenerSubRecetas = manejar('Error al obtener sub-recetas', async (req, res) => {
  const filas = await Service.listarSubRecetas({ empresaId: req.empresa_id });
  res.json(filas.map(S.subReceta));
});

exports.crearSubReceta = manejar('Error al crear la sub-receta', async (req, res) => {
  const datos = V.validarSubReceta(req.body);
  const fila = await Service.crearSubReceta({ empresaId: req.empresa_id, usuarioId: usuarioId(req), datos });
  emitir(req, 'catalogo_actualizado', 'recetas_estado_actualizado');
  res.status(201).json(S.subReceta(fila));
});

exports.actualizarSubReceta = manejar('Error al actualizar sub-receta', async (req, res) => {
  const id = V.idValido(req.params.id, 'La base');
  const datos = V.validarSubReceta(req.body, { parcial: true });
  const fila = await Service.actualizarSubReceta({ empresaId: req.empresa_id, usuarioId: usuarioId(req), id, datos });
  emitir(req, 'catalogo_actualizado', 'recetas_estado_actualizado');
  res.json(S.subReceta(fila));
});

exports.eliminarSubReceta = manejar('Error al eliminar la sub-receta', async (req, res) => {
  const id = V.idValido(req.params.id, 'La base');
  await Service.eliminarSubReceta({ empresaId: req.empresa_id, id });
  emitir(req, 'catalogo_actualizado');
  res.json({ success: true });
});

exports.listarPendientes = manejar('Error al obtener recetas pendientes', async (req, res) => {
  const filas = await Service.listarPendientes({ empresaId: req.empresa_id });
  res.json({ items: filas.map(S.pendiente), total: filas.length });
});

exports.obtenerEstado = manejar('Error al obtener el estado de la receta', async (req, res) => {
  const { tipo, id } = V.validarTipoId(req.params.tipo, req.params.id);
  const estado = await Service.obtenerEstado({ empresaId: req.empresa_id, tipo, id });
  res.json(S.estado(tipo, estado));
});

exports.aprobar = manejar('Error al aprobar la receta', async (req, res) => {
  const { tipo, id } = V.validarTipoId(req.body?.tipo, req.body?.id);
  await Service.aprobar({ empresaId: req.empresa_id, usuarioId: usuarioId(req), tipo, id });
  emitir(req, 'recetas_estado_actualizado');
  res.json({ success: true });
});