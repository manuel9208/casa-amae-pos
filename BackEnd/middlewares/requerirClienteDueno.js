// BackEnd/middlewares/requerirClienteDueno.js
// 🔐 Solo el propio cliente (X-Cliente-Token de ESTA empresa y con su mismo id).
// El personal NO pasa: el consentimiento es decisión exclusiva del titular.
// Va DESPUÉS de resolveTenant.
const { verificarTokenCliente } = require('../utils/sesionTokenCliente');

exports.requerirClienteDueno = ({ campo = 'id' } = {}) => (req, res, next) => {
  const empresaId = Number(req.empresa_id);
  const t = verificarTokenCliente(String(req.headers['x-cliente-token'] || ''));
  const idSolicitado = Number.parseInt((req.params || {})[campo], 10);

  if (!t || t.eid !== empresaId || !Number.isInteger(idSolicitado) || t.cid !== idSolicitado) {
    return res.status(403).json({ error: 'Solo el titular de la cuenta puede cambiar su consentimiento.' });
  }
  req.actorCliente = { id: t.cid, empresa_id: t.eid };
  next();
};