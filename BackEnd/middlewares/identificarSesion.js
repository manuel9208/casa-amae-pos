// BackEnd/middlewares/identificarSesion.js
// =========================================================================
// 🔐 Identificación OPCIONAL del empleado. Se usa DESPUÉS de resolveTenant.
// - Token válido y de la misma empresa  -> req.usuario = { id, nombre, rol, empresa_id }
// - Sin token / inválido / otra empresa -> sigue SIN usuario (no bloquea: Kiosco)
// Sirve para sellar quién cobró (cajero_id) sin confiar en el body.
// =========================================================================
const db = require('../config/db');
const { verificarToken } = require('../utils/sesionToken');

exports.identificarSesion = async (req, res, next) => {
  try {
    const cabecera = req.headers.authorization || '';
    const token = cabecera.startsWith('Bearer ') ? cabecera.slice(7).trim() : '';
    if (!token || !req.empresa_id) return next();

    const datos = verificarToken(token);
    if (!datos || Number(datos.eid) !== Number(req.empresa_id)) return next();

    const r = await db.query(
      'SELECT id, nombre, rol, empresa_id FROM usuarios WHERE id = $1 AND empresa_id = $2',
      [datos.uid, req.empresa_id]
    );
    if (r.rows[0]) req.usuario = r.rows[0];
    return next();
  } catch (error) {
    console.error('Aviso: no se pudo identificar la sesión:', error.message);
    return next(); // nunca rompe la operación
  }
};