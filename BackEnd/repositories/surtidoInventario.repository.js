// BackEnd/repositories/surtidoInventario.repository.js
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('surtidoInventario.repository: empresaId es obligatorio');
};

const SurtidoInventarioRepository = {
  async obtener({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query('SELECT datos FROM surtidos_borrador WHERE empresa_id = $1', [empresaId]);
    return res.rows[0] ? (res.rows[0].datos || {}) : {};
  },

  async guardar({ empresaId, datos, client = db }) {
    exigirEmpresa(empresaId);
    await client.query(
      `INSERT INTO surtidos_borrador (empresa_id, datos, fecha_actualizacion) VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (empresa_id) DO UPDATE SET datos = $2, fecha_actualizacion = CURRENT_TIMESTAMP`,
      [empresaId, JSON.stringify(datos || {})]
    );
  },

  async vaciar({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    await client.query(`UPDATE surtidos_borrador SET datos = '{}', fecha_actualizacion = CURRENT_TIMESTAMP WHERE empresa_id = $1`, [empresaId]);
  }
};

module.exports = SurtidoInventarioRepository;