/**
 * Repositorio del aviso de privacidad y de las decisiones del cliente.
 * Solo SQL. Todas las funciones exigen empresaId.
 */
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('empresaId es obligatorio');
};
const ejecutor = (client) => client || db;

const AvisoPrivacidadRepository = {
  async obtenerVigente({ empresaId, client }) {
    exigirEmpresa(empresaId);
    const res = await ejecutor(client).query(
      `SELECT version, texto, fecha_publicacion
       FROM avisos_privacidad WHERE empresa_id = $1
       ORDER BY version DESC LIMIT 1`,
      [empresaId]
    );
    return res.rows[0] || null;
  },

  /** Publica una versión nueva (nunca sobrescribe las anteriores). */
  async publicar({ empresaId, client, texto, usuarioId }) {
    exigirEmpresa(empresaId);
    const res = await ejecutor(client).query(
      `INSERT INTO avisos_privacidad (empresa_id, version, texto, publicado_por)
       SELECT $1, COALESCE(MAX(version), 0) + 1, $2, $3
       FROM avisos_privacidad WHERE empresa_id = $1
       RETURNING version, texto, fecha_publicacion`,
      [empresaId, texto, usuarioId]
    );
    return res.rows[0];
  },

  async obtenerEstadoCliente({ empresaId, clienteId, client }) {
    exigirEmpresa(empresaId);
    const res = await ejecutor(client).query(
      `SELECT COALESCE(aviso_privacidad_aceptado, false) AS aceptado,
              aviso_privacidad_version AS version, aviso_privacidad_fecha AS fecha
       FROM clientes WHERE id = $1 AND empresa_id = $2`,
      [clienteId, empresaId]
    );
    return res.rows[0] || null;
  },

  /** Guarda la decisión en el cliente. */
  async guardarDecision({ empresaId, client, clienteId, acepta, version }) {
    exigirEmpresa(empresaId);
    const res = await ejecutor(client).query(
      `UPDATE clientes
       SET aviso_privacidad_aceptado = $1,
           aviso_privacidad_version = CASE WHEN $1 THEN $2::int ELSE aviso_privacidad_version END,
           aviso_privacidad_fecha = NOW()
       WHERE id = $3 AND empresa_id = $4
       RETURNING id`,
      [acepta, version, clienteId, empresaId]
    );
    return res.rows.length > 0;
  },

  /** Historial de consentimientos (evidencia legal: quién, cuándo, qué versión y desde dónde). */
  async registrarHistorial({ empresaId, client, clienteId, accion, version, ip, userAgent }) {
    exigirEmpresa(empresaId);
    await ejecutor(client).query(
      `INSERT INTO clientes_consentimientos (empresa_id, cliente_id, accion, version, ip, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [empresaId, clienteId, accion, version, ip, userAgent]
    );
  }
};

module.exports = AvisoPrivacidadRepository;