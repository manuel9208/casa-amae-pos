// BackEnd/controllers/avisoPrivacidadAdmin.controller.js — solo HTTP
const ErrorNegocio = require('../utils/errorNegocio');
const Service = require('../services/clientes/avisoPrivacidadAdmin.service');

const responderError = (res, error, contexto) => {
  if (error instanceof ErrorNegocio) return res.status(error.status).json({ error: error.message });
  console.error(`🚨 [AVISO-ADMIN] ${contexto}:`, error.message);
  return res.status(500).json({ error: 'No se pudo completar la operación.' });
};

exports.obtenerPanel = async (req, res) => {
  try { res.json(await Service.obtenerPanel({ empresaId: req.empresa_id })); }
  catch (e) { responderError(res, e, 'obtenerPanel'); }
};

exports.obtenerVersion = async (req, res) => {
  try { res.json(await Service.obtenerVersion({ empresaId: req.empresa_id, version: req.params.version })); }
  catch (e) { responderError(res, e, 'obtenerVersion'); }
};

exports.publicar = async (req, res) => {
  try {
    const aviso = await Service.publicar({
      empresaId: req.empresa_id,
      texto: req.body?.texto,
      usuarioId: req.usuario?.id || null // sale de la sesión, nunca del body
    });
    res.json(aviso);
  } catch (e) { responderError(res, e, 'publicar'); }
};