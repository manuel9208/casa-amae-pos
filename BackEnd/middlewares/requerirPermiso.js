// BackEnd/middlewares/requerirPermiso.js
// 🔐 Guard genérico: exige sesión de ESTA empresa y el permiso indicado.
// El rol 'admin' de la empresa siempre pasa. No conoce los nombres de los módulos.
// Va DESPUÉS de resolveTenant.
const { obtenerUsuarioDeSesion } = require('../utils/sesionUsuario');

const leerPermisos = (p) => {
  if (!p) return {};
  if (typeof p === 'string') { try { return JSON.parse(p) || {}; } catch (e) { return {}; } }
  return p;
};

exports.requerirPermiso = (modulo) => async (req, res, next) => {
  try {
    const r = await obtenerUsuarioDeSesion(req);
    if (r.estado === 'otra_empresa') return res.status(403).json({ error: 'Sesión de otra empresa.' });
    if (r.estado !== 'ok' || !r.usuario) return res.status(401).json({ error: 'Inicia sesión para continuar.' });

    const u = r.usuario;
    const permitido = u.rol === 'admin' || leerPermisos(u.permisos)[modulo] === true;
    if (!permitido) return res.status(403).json({ error: 'No tienes permiso para esta sección.' });

    req.usuario = u;
    next();
  } catch (e) {
    console.error('🚨 [PERMISO] Error al validar:', e.message);
    res.status(500).json({ error: 'No se pudo validar tu acceso.' });
  }
};