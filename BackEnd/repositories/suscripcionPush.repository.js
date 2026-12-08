// BackEnd/repositories/suscripcionPush.repository.js
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('suscripcionPush.repository: empresaId es obligatorio');
};

const SuscripcionPushRepository = {
  // Candado comercial del Admin Global (por defecto: encendido)
  async pushHabilitado({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query('SELECT notificaciones_push FROM empresas WHERE id = $1', [empresaId]);
    return !(res.rows[0] && res.rows[0].notificaciones_push === false);
  },

  // roles vacío = todo el personal de la empresa
  async listarStaff({ empresaId, roles = [], client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `SELECT s.suscripcion
       FROM suscripciones_push s
       JOIN usuarios u ON s.usuario_id = u.id
       WHERE u.empresa_id = $1 AND s.empresa_id = $1
         AND (cardinality($2::text[]) = 0 OR u.rol = ANY($2::text[]))`,
      [empresaId, roles]
    );
    return res.rows.map(r => (typeof r.suscripcion === 'string' ? JSON.parse(r.suscripcion) : r.suscripcion));
  },

  async eliminarPorEndpoint({ empresaId, endpoint, client = db }) {
    exigirEmpresa(empresaId);
    await client.query(`DELETE FROM suscripciones_push WHERE suscripcion->>'endpoint' = $1 AND empresa_id = $2`, [endpoint, empresaId]);
  }
};

module.exports = SuscripcionPushRepository;