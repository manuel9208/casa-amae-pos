// BackEnd/controllers/capturaReceta.controller.js
// Solo HTTP: valida, llama al service, avisa por socket (solo a la sala de la empresa) y responde.
const Service = require('../services/recetas/capturaReceta.service');
const v = require('../validators/capturaReceta.validator');
const S = require('../serializers/capturaReceta.serializer');
const { responderError } = require('../utils/responderError');
const { emitirAEmpresa } = require('../utils/socketsEmpresa');

const EVENTO = 'capturas_receta_actualizadas';

const avisar = (req, ...extra) => {
  const io = req.app.get('io');
  [EVENTO, ...extra].forEach(evento => emitirAEmpresa(io, req.empresa_id, evento));
};

exports.obtenerActiva = async (req, res) => {
  try { res.json(S.capturaActiva(await Service.obtenerActiva({ empresaId: req.empresa_id }))); }
  catch (e) { responderError(res, e, 'Error al obtener las recetas por capturar.'); }
};

exports.enviarRecetas = async (req, res) => {
  try {
    const recetas = v.validarEnvio(req.body);
    const r = await Service.enviarRecetas({ empresaId: req.empresa_id, usuario: req.usuario, recetas });
    avisar(req);
    res.status(201).json(r);
  } catch (e) { responderError(res, e, 'Error al enviar las recetas a Caja.'); }
};

exports.obtenerDetalle = async (req, res) => {
  try {
    const itemId = v.validarId(req.params.id, 'La receta');
    res.json(S.detalle(await Service.obtenerDetalle({ empresaId: req.empresa_id, usuario: req.usuario, itemId })));
  } catch (e) { responderError(res, e, 'Error al obtener la receta capturada.'); }
};

exports.guardarCaptura = async (req, res) => {
  try {
    const itemId = v.validarId(req.params.id, 'La receta');
    const datos = v.validarCaptura(req.body);
    const r = await Service.guardarCaptura({ empresaId: req.empresa_id, usuario: req.usuario, itemId, ...datos });
    avisar(req);
    res.json(r);
  } catch (e) { responderError(res, e, 'Error al guardar la captura.'); }
};

exports.aprobarItem = async (req, res) => {
  try {
    const itemId = v.validarId(req.params.id, 'La receta');
    const r = await Service.aprobarItem({ empresaId: req.empresa_id, usuario: req.usuario, itemId });
    avisar(req, 'recetas_estado_actualizado');
    res.json(r);
  } catch (e) { responderError(res, e, 'Error al aprobar la receta.'); }
};

exports.devolverItem = async (req, res) => {
  try {
    const itemId = v.validarId(req.params.id, 'La receta');
    const nota = v.validarNotaDevolucion(req.body);
    const r = await Service.devolverItem({ empresaId: req.empresa_id, usuario: req.usuario, itemId, nota });
    avisar(req);
    res.json(r);
  } catch (e) { responderError(res, e, 'Error al devolver la receta.'); }
};

exports.cancelarItem = async (req, res) => {
  try {
    const itemId = v.validarId(req.params.id, 'La receta');
    const r = await Service.cancelarItem({ empresaId: req.empresa_id, usuario: req.usuario, itemId });
    avisar(req);
    res.json(r);
  } catch (e) { responderError(res, e, 'Error al quitar la receta.'); }
};