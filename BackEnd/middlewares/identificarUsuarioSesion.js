// BackEnd/middlewares/identificarUsuarioSesion.js
// 👤 Identifica (sin exigir) al empleado de la sesión y lo deja en req.usuario.
// - Sin sesión: la operación sigue igual que antes (cajero_id queda NULL).
// - Token de OTRA empresa: 403 (anti-cruce entre negocios).
// Va SIEMPRE después de resolveTenant.
const { obtenerUsuarioDeSesion } = require('../utils/sesionUsuario');

exports.identificarUsuarioSesion = async (req, res, next) => {
  try {
    const r = await obtenerUsuarioDeSesion(req);
    if (r.estado === 'otra_empresa') {
      return res.status(403).json({ error: 'Sesión de otra empresa.' });
    }
    if (r.estado === 'ok') req.usuario = r.usuario;
  } catch (e) {
    console.error('⚠️ [SESION] No se pudo identificar al usuario:', e.message);
  }
  next();
};