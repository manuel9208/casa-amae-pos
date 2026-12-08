/**
 * Lecturas de administración del aviso de privacidad. Solo SQL. Todas exigen empresaId.
 * (Publicar y leer el vigente se reutilizan de avisoPrivacidad.repository.js)
 */
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('empresaId es obligatorio');
};

const AvisoPrivacidadAdminRepository = {
  /** Historial de versiones con quién publicó y cuántos clientes aceptaron cada una. */
  async listarVersiones({ empresaId, limite = 20 }) {
    exigirEmpresa(empresaId);
    const lim = Math.min(Math.max(parseInt(limite, 10) || 20, 1), 100);
    const res = await db.query(
      `SELECT a.version, a.fecha_publicacion, LENGTH(a.texto) AS caracteres,
              u.nombre AS publicado_por_nombre,
              (SELECT COUNT(*)::int FROM clientes_consentimientos cc
                WHERE cc.empresa_id = a.empresa_id AND cc.version = a.version AND cc.accion = 'acepto') AS aceptaciones
       FROM avisos_privacidad a
       LEFT JOIN usuarios u ON u.id = a.publicado_por AND u.empresa_id = a.empresa_id
       WHERE a.empresa_id = $1
       ORDER BY a.version DESC
       LIMIT $2`,
      [empresaId, lim]
    );
    return res.rows;
  },

  /** Texto de una versión puntual (para consultarla o usarla como base). */
  async obtenerVersion({ empresaId, version }) {
    exigirEmpresa(empresaId);
    const res = await db.query(
      `SELECT version, texto, fecha_publicacion
       FROM avisos_privacidad WHERE empresa_id = $1 AND version = $2`,
      [empresaId, version]
    );
    return res.rows[0] || null;
  },

  /** Cuántos clientes tienen el aviso aceptado hoy. */
  async resumenClientes({ empresaId }) {
    exigirEmpresa(empresaId);
    const res = await db.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE aviso_privacidad_aceptado IS TRUE)::int AS aceptados
       FROM clientes WHERE empresa_id = $1`,
      [empresaId]
    );
    return res.rows[0] || { total: 0, aceptados: 0 };
  }
};

module.exports = AvisoPrivacidadAdminRepository;