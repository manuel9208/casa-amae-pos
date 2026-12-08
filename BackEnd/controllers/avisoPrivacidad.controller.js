// BackEnd/controllers/avisoPrivacidad.controller.js — solo HTTP
const ErrorNegocio = require('../utils/errorNegocio');
const AvisoService = require('../services/clientes/avisoPrivacidad.service');

const responderError = (res, error, contexto) => {
  if (error instanceof ErrorNegocio) return res.status(error.status).json({ error: error.message });
  console.error(`🚨 [AVISO] ${contexto}:`, error.message);
  return res.status(500).json({ error: 'No se pudo completar la operación.' });
};

exports.obtenerVigente = async (req, res) => {
  try {
    const aviso = await AvisoService.obtenerVigente({ empresaId: req.empresa_id });
    res.json(aviso || { version: null, texto: '', fecha_publicacion: null });
  } catch (e) { responderError(res, e, 'obtenerVigente'); }
};

exports.publicar = async (req, res) => {
  try {
    const aviso = await AvisoService.publicar({
      empresaId: req.empresa_id, texto: req.body?.texto, usuarioId: req.usuario?.id || null
    });
    res.json(aviso);
  } catch (e) { responderError(res, e, 'publicar'); }
};

exports.estadoCliente = async (req, res) => {
  try {
    res.json(await AvisoService.estadoCliente({ empresaId: req.empresa_id, clienteId: req.actorCliente.id }));
  } catch (e) { responderError(res, e, 'estadoCliente'); }
};

exports.registrarDecision = async (req, res) => {
  try {
    const r = await AvisoService.registrarDecision({
      empresaId: req.empresa_id,
      clienteId: req.actorCliente.id, // sale del token, nunca del body
      acepta: req.body?.acepta,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
    res.json(r);
  } catch (e) { responderError(res, e, 'registrarDecision'); }
};