// BackEnd/repositories/subReceta.repository.js
// SQL de bases (sub-recetas). Siempre exige empresaId.
const db = require('../config/db');

const exigir = (empresaId) => {
  if (!empresaId) throw new Error('[subReceta.repository] empresaId es obligatorio');
};
const conn = (client) => client || db;

const SubRecetaRepository = {
  async listar({ empresaId }) {
    exigir(empresaId);
    const res = await db.query('SELECT * FROM sub_recetas WHERE empresa_id = $1 ORDER BY nombre ASC LIMIT 1000', [empresaId]);
    return res.rows;
  },

  async obtener({ empresaId, client, id }) {
    exigir(empresaId);
    const res = await conn(client).query('SELECT * FROM sub_recetas WHERE id = $1 AND empresa_id = $2', [id, empresaId]);
    return res.rows[0] || null;
  },

  async existe({ empresaId, client, id }) {
    return Boolean(await this.obtener({ empresaId, client, id }));
  },

  async crear({ empresaId, datos, estado, usuarioId }) {
    exigir(empresaId);
    const aprobada = estado === 'aprobada';
    const res = await db.query(
      `INSERT INTO sub_recetas (nombre, categoria, rendimiento, unidad_rendimiento, empresa_id,
                                estado, editado_por, editado_en, aprobado_por, aprobado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8, $9) RETURNING *`,
      [datos.nombre, datos.categoria, datos.rendimiento, datos.unidad, empresaId,
       estado, usuarioId, aprobada ? usuarioId : null, aprobada ? new Date() : null]
    );
    return res.rows[0];
  },

  /** Solo cambia lo que llega (null = se conserva). */
  async actualizar({ empresaId, client, id, datos }) {
    exigir(empresaId);
    const res = await conn(client).query(
      `UPDATE sub_recetas SET
         nombre = COALESCE($1, nombre),
         categoria = COALESCE($2, categoria),
         rendimiento = COALESCE($3, rendimiento),
         unidad_rendimiento = COALESCE($4, unidad_rendimiento)
       WHERE id = $5 AND empresa_id = $6 RETURNING *`,
      [datos.nombre, datos.categoria, datos.rendimiento, datos.unidad, id, empresaId]
    );
    return res.rows[0] || null;
  },

  /** Cuántas recetas usan esta base como ingrediente */
  async contarUsos({ empresaId, id }) {
    exigir(empresaId);
    const res = await db.query(
      'SELECT COUNT(*)::int AS total FROM recetas WHERE sub_producto_id = $1 AND empresa_id = $2',
      [id, empresaId]
    );
    return res.rows[0].total;
  },

  async eliminarConLineas({ empresaId, client, id }) {
    exigir(empresaId);
    await conn(client).query('DELETE FROM recetas WHERE sub_receta_id = $1 AND empresa_id = $2', [id, empresaId]);
    const res = await conn(client).query('DELETE FROM sub_recetas WHERE id = $1 AND empresa_id = $2', [id, empresaId]);
    return res.rowCount;
  }
};

module.exports = SubRecetaRepository;