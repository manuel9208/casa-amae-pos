// BackEnd/utils/sesionUsuario.js
// Identifica al empleado de la sesión a partir del token Bearer. Solo lectura, no bloquea.
const db = require('../config/db');
const { verificarToken } = require('./sesionToken');

const leerTokenBearer = (req) => {
  const cabecera = req.headers.authorization || '';
  return cabecera.startsWith('Bearer ') ? cabecera.slice(7).trim() : '';
};

/**
 * Devuelve { estado: 'ok', usuario } | { estado: 'sin_sesion' } | { estado: 'otra_empresa' }
 * Exige que req.empresa_id ya esté resuelto (va después de resolveTenant).
 */
exports.obtenerUsuarioDeSesion = async (req) => {
  if (!req.empresa_id) throw new Error('empresaId es obligatorio');

  const datos = verificarToken(leerTokenBearer(req));
  if (!datos) return { estado: 'sin_sesion' };
  if (Number(datos.eid) !== Number(req.empresa_id)) return { estado: 'otra_empresa' };

  const r = await db.query(
    'SELECT id, nombre, rol, empresa_id FROM usuarios WHERE id = $1 AND empresa_id = $2',
    [datos.uid, req.empresa_id]
  );
  return r.rows[0] ? { estado: 'ok', usuario: r.rows[0] } : { estado: 'sin_sesion' };
};