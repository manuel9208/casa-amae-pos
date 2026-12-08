// BackEnd/repositories/auditoriaInventario.repository.js
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('auditoriaInventario.repository: empresaId es obligatorio');
};

const LLAVE_CANDADO = 41001; // espacio de candados de "solicitar auditoría"

const AuditoriaInventarioRepository = {
  // Evita que dos clics simultáneos creen dos auditorías (se libera solo al terminar la transacción)
  async bloquearSolicitud({ empresaId, client }) {
    exigirEmpresa(empresaId);
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [LLAVE_CANDADO, Number(empresaId)]);
  },

  async obtenerActiva({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `SELECT * FROM auditorias_inventario WHERE estado <> 'completada' AND empresa_id = $1 ORDER BY id DESC LIMIT 1`,
      [empresaId]
    );
    return res.rows[0] || null;
  },

  async crear({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `INSERT INTO auditorias_inventario (estado, datos, empresa_id) VALUES ('solicitada', '{}', $1) RETURNING *`,
      [empresaId]
    );
    return res.rows[0];
  },

  async guardarProgreso({ empresaId, id, datos, estado, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `UPDATE auditorias_inventario SET datos = $1, estado = $2 WHERE id = $3 AND empresa_id = $4 RETURNING *`,
      [JSON.stringify(datos), estado, id, empresaId]
    );
    return res.rows[0] || null;
  },

  async obtenerParaResolver({ empresaId, client, id }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      'SELECT id, estado, datos FROM auditorias_inventario WHERE id = $1 AND empresa_id = $2 FOR UPDATE',
      [id, empresaId]
    );
    return res.rows[0] || null;
  },

  async regresarAConteo({ empresaId, client, id }) {
    exigirEmpresa(empresaId);
    await client.query(`UPDATE auditorias_inventario SET estado = 'en_progreso' WHERE id = $1 AND empresa_id = $2`, [id, empresaId]);
  },

  async completar({ empresaId, client, id }) {
    exigirEmpresa(empresaId);
    await client.query(
      `UPDATE auditorias_inventario SET estado = 'completada', fecha_cierre = CURRENT_TIMESTAMP WHERE id = $1 AND empresa_id = $2`,
      [id, empresaId]
    );
  }
};

module.exports = AuditoriaInventarioRepository;