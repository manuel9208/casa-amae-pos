// BackEnd/controllers/insumoPendiente.controller.js
const Service = require('../services/inventario/insumoPendiente.service');
const v = require('../validators/inventario.validator');
const { responderError } = require('../utils/responderError');
const { emitirAEmpresa } = require('../utils/socketsEmpresa');
const { serializarInsumo } = require('../serializers/insumo.serializer');

exports.registrarDesdeCaja = async (req, res) => {
  try {
    const datos = v.validarInsumoCaja(req.body);
    // 🔐 quién registra sale de la sesión (requerirPersonalPOS), nunca del body
    const insumo = await Service.registrarDesdeCaja({ empresaId: req.empresa_id, usuarioId: req.usuario.id, datos });

    const io = req.app.get('io');
    emitirAEmpresa(io, req.empresa_id, 'insumo_pendiente_registrado', { id: insumo.id, nombre: insumo.nombre });
    emitirAEmpresa(io, req.empresa_id, 'catalogo_actualizado');

    res.status(201).json(serializarInsumo(insumo));
  } catch (e) { responderError(res, e, 'No se pudo registrar el insumo.'); }
};