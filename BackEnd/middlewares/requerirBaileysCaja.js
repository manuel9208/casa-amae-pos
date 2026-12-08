// Va DESPUÉS de requerirPersonalPOS. El admin pasa como siempre; el resto, solo si se cumplen los filtros.
const { evaluarElegibilidadBaileys } = require('../utils/elegibilidadBaileys');

exports.requerirBaileysCaja = async (req, res, next) => {
  try {
    if (req.usuario?.rol === 'admin') return next();
    const r = await evaluarElegibilidadBaileys(req.empresa_id);
    if (!r.puede_vincular) {
      return res.status(403).json({ success: false, codigo: 'BAILEYS_NO_DISPONIBLE', error: 'La vinculación de líneas no está disponible. Revisa la Configuración IA.' });
    }
    next();
  } catch (error) {
    console.error('🚨 Error en requerirBaileysCaja:', error.message);
    res.status(500).json({ success: false, error: 'No se pudo validar el acceso a WhatsApp.' });
  }
};