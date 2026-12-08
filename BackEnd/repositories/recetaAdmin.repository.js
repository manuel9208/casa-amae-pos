// BackEnd/repositories/recetaAdmin.repository.js
// SQL de líneas de receta, costeo y estado de aprobación. Siempre exige empresaId.
const db = require('../config/db');
const { PROFUNDIDAD_MAX } = require('./sql/explosionReceta');
const { configTipo, COLUMNAS_LINEA, ESTADOS } = require('../calculos/recetaEstado');

const exigir = (empresaId) => {
  if (!empresaId) throw new Error('[recetaAdmin.repository] empresaId es obligatorio');
};
const conn = (client) => client || db;

const sqlLineasConCosto = (columna) => `
WITH RECURSIVE Explosion AS (
    SELECT r.sub_receta_id AS raiz_id, r.insumo_id, r.sub_producto_id,
           r.cantidad_usada::numeric AS qty_factor, 1 AS nivel
    FROM recetas r
    WHERE r.empresa_id = $2
      AND r.sub_receta_id IN (
          SELECT sub_producto_id FROM recetas
          WHERE ${columna} = $1 AND sub_producto_id IS NOT NULL AND empresa_id = $2
      )
    UNION ALL
    SELECT e.raiz_id, r.insumo_id, r.sub_producto_id,
           ((e.qty_factor / COALESCE(NULLIF(sr.rendimiento::numeric, 0), 1)) * r.cantidad_usada::numeric)::numeric,
           e.nivel + 1
    FROM Explosion e
    JOIN sub_recetas sr ON sr.id = e.sub_producto_id AND sr.empresa_id = $2
    JOIN recetas r ON r.sub_receta_id = sr.id AND r.empresa_id = $2
    WHERE e.nivel < ${PROFUNDIDAD_MAX}
),
CostoBases AS (
    SELECT e.raiz_id,
           SUM(((i.costo_presentacion::numeric / COALESCE(NULLIF(i.cantidad_presentacion::numeric, 0), 1))
                / COALESCE(NULLIF(i.factor_rendimiento::numeric, 0), 1)) * e.qty_factor) AS costo_lote
    FROM Explosion e
    JOIN insumos i ON i.id = e.insumo_id AND i.empresa_id = $2
    GROUP BY e.raiz_id
)
SELECT r.id, r.producto_id, r.sub_receta_id, r.cantidad_usada, r.sabor_nombre, r.ingrediente_id,
       r.insumo_id, i.nombre AS insumo_nombre, i.unidad_medida,
       i.costo_presentacion, i.cantidad_presentacion, i.factor_rendimiento, i.tipo_rendimiento,
       r.sub_producto_id, sr.nombre AS sub_producto_nombre, sr.rendimiento AS sub_producto_rendimiento,
       sr.unidad_rendimiento AS sub_producto_unidad,
       ((i.costo_presentacion::numeric / COALESCE(NULLIF(i.cantidad_presentacion::numeric, 0), 1))
         / COALESCE(NULLIF(i.factor_rendimiento::numeric, 0), 1)) AS costo_unitario_real,
       (cb.costo_lote / COALESCE(NULLIF(sr.rendimiento::numeric, 0), 1)) AS costo_subreceta
FROM recetas r
LEFT JOIN insumos i ON i.id = r.insumo_id AND i.empresa_id = $2
LEFT JOIN sub_recetas sr ON sr.id = r.sub_producto_id AND sr.empresa_id = $2
LEFT JOIN CostoBases cb ON cb.raiz_id = r.sub_producto_id
WHERE r.${columna} = $1 AND r.empresa_id = $2
ORDER BY r.id ASC`;

const RecetaAdminRepository = {
  async obtenerLineasConCosto({ empresaId, columna, valor }) {
    exigir(empresaId);
    if (!COLUMNAS_LINEA.includes(columna)) throw new Error('Columna de receta no permitida');
    const res = await db.query(sqlLineasConCosto(columna), [valor, empresaId]);
    return res.rows;
  },

  async insertarLinea({ empresaId, client, datos }) {
    exigir(empresaId);
    const res = await conn(client).query(
      `INSERT INTO recetas (producto_id, sub_receta_id, ingrediente_id, sabor_nombre, insumo_id, sub_producto_id, cantidad_usada, empresa_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [datos.producto_id, datos.sub_receta_id, datos.ingrediente_id, datos.sabor_nombre,
       datos.insumo_id, datos.sub_producto_id, datos.cantidad_usada, empresaId]
    );
    return res.rows[0];
  },

  async obtenerLinea({ empresaId, client, id }) {
    exigir(empresaId);
    const res = await conn(client).query(
      'SELECT id, producto_id, sub_receta_id, ingrediente_id FROM recetas WHERE id = $1 AND empresa_id = $2',
      [id, empresaId]
    );
    return res.rows[0] || null;
  },

  async eliminarLinea({ empresaId, client, id }) {
    exigir(empresaId);
    const res = await conn(client).query('DELETE FROM recetas WHERE id = $1 AND empresa_id = $2', [id, empresaId]);
    return res.rowCount;
  },

  async existeDueno({ empresaId, client, tipo, id }) {
    exigir(empresaId);
    const cfg = configTipo(tipo);
    const res = await conn(client).query(`SELECT 1 FROM ${cfg.tabla} WHERE id = $1 AND empresa_id = $2`, [id, empresaId]);
    return res.rows.length > 0;
  },

  async existeInsumo({ empresaId, client, id }) {
    exigir(empresaId);
    const res = await conn(client).query('SELECT 1 FROM insumos WHERE id = $1 AND empresa_id = $2', [id, empresaId]);
    return res.rows.length > 0;
  },

  /** ¿La base "hija" ya contiene (directa o indirectamente) a la base "padre"? */
  async generaBucle({ empresaId, client, basePadreId, baseHijaId }) {
    exigir(empresaId);
    const res = await conn(client).query(`
      WITH RECURSIVE Descendientes AS (
          SELECT sub_producto_id, 1 AS nivel FROM recetas
          WHERE sub_receta_id = $1 AND sub_producto_id IS NOT NULL AND empresa_id = $3
          UNION
          SELECT r.sub_producto_id, d.nivel + 1 FROM recetas r
          JOIN Descendientes d ON r.sub_receta_id = d.sub_producto_id
          WHERE r.sub_producto_id IS NOT NULL AND r.empresa_id = $3 AND d.nivel < ${PROFUNDIDAD_MAX}
      )
      SELECT 1 FROM Descendientes WHERE sub_producto_id = $2 LIMIT 1`,
      [baseHijaId, basePadreId, empresaId]
    );
    return res.rows.length > 0;
  },

  async marcarEdicion({ empresaId, client, tipo, id, estado, usuarioId }) {
    exigir(empresaId);
    const c = configTipo(tipo);
    const aprobando = estado === ESTADOS.APROBADA;
    const extra = aprobando ? `, ${c.colAprobadoPor} = $2, ${c.colAprobadoEn} = NOW()` : '';
    await conn(client).query(
      `UPDATE ${c.tabla} SET ${c.colEstado} = $1, ${c.colEditadoPor} = $2, ${c.colEditadoEn} = NOW()${extra}
       WHERE id = $3 AND empresa_id = $4`,
      [estado, usuarioId, id, empresaId]
    );
  },

  async aprobar({ empresaId, tipo, id, usuarioId }) {
    exigir(empresaId);
    const c = configTipo(tipo);
    const res = await db.query(
      `UPDATE ${c.tabla} SET ${c.colEstado} = $1, ${c.colAprobadoPor} = $2, ${c.colAprobadoEn} = NOW()
       WHERE id = $3 AND empresa_id = $4 RETURNING id`,
      [ESTADOS.APROBADA, usuarioId, id, empresaId]
    );
    return res.rows[0] || null;
  },

  async obtenerEstado({ empresaId, tipo, id }) {
    exigir(empresaId);
    const c = configTipo(tipo);
    const res = await db.query(
      `SELECT id, ${c.colEstado} AS estado, ${c.colEditadoEn} AS editado_en, ${c.colAprobadoEn} AS aprobado_en
       FROM ${c.tabla} WHERE id = $1 AND empresa_id = $2`,
      [id, empresaId]
    );
    return res.rows[0] || null;
  },

  async listarPendientes({ empresaId, limite = 200 }) {
    exigir(empresaId);
    const res = await db.query(`
      SELECT 'producto'::text AS tipo, id, nombre, receta_editado_en AS editado_en
        FROM productos WHERE empresa_id = $1 AND receta_estado = 'pendiente'
      UNION ALL
      SELECT 'sub_receta'::text, id, nombre, editado_en
        FROM sub_recetas WHERE empresa_id = $1 AND estado = 'pendiente'
      UNION ALL
      SELECT 'ingrediente'::text, id, nombre, receta_editado_en
        FROM catalogo_ingredientes WHERE empresa_id = $1 AND receta_estado = 'pendiente'
      ORDER BY editado_en DESC NULLS LAST
      LIMIT $2`, [empresaId, limite]);
    return res.rows;
  },

  async rolUsuario({ empresaId, usuarioId }) {
    exigir(empresaId);
    if (!usuarioId) return null;
    const res = await db.query('SELECT rol FROM usuarios WHERE id = $1 AND empresa_id = $2', [usuarioId, empresaId]);
    return res.rows[0]?.rol || null;
  },

  async actualizarOpcionesProducto({ empresaId, id, opciones }) {
    exigir(empresaId);
    const res = await db.query(
      'UPDATE productos SET opciones = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *',
      [JSON.stringify(opciones), id, empresaId]
    );
    return res.rows[0] || null;
  }
};

module.exports = RecetaAdminRepository;