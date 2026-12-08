// BackEnd/repositories/capturaReceta.repository.js
// TODO el SQL de la captura de recetas. Siempre exige empresaId (empresa_id en cada consulta).
const db = require('../config/db');
const { configTipo } = require('../calculos/recetaEstado');

const exigir = (empresaId) => {
  if (!empresaId) throw new Error('[capturaReceta.repository] empresaId es obligatorio');
};
const conn = (client) => client || db;

const LLAVE_CANDADO = 41002; // candado de "enviar recetas a Caja" (por empresa_id)

const COLUMNAS_ITEM = `i.id, i.captura_id, i.tipo, i.receta_ref_id, i.nombre, i.estado, i.nota_caja, i.nota_admin,
  i.capturado_en, i.enviado_en, i.revisado_en, i.creado_en`;

const CapturaRecetaRepository = {
  async bloquearLote({ empresaId, client }) {
    exigir(empresaId);
    await client.query('SELECT pg_advisory_xact_lock($1, $2) /* empresa_id */', [LLAVE_CANDADO, Number(empresaId)]);
  },

  async obtenerLoteAbierto({ empresaId, client }) {
    exigir(empresaId);
    const res = await conn(client).query(
      `SELECT id, estado, solicitado_por, creado_en FROM capturas_receta
       WHERE empresa_id = $1 AND estado = 'abierta' LIMIT 1`,
      [empresaId]
    );
    return res.rows[0] || null;
  },

  async crearLote({ empresaId, client, usuarioId }) {
    exigir(empresaId);
    const res = await conn(client).query(
      `INSERT INTO capturas_receta (empresa_id, solicitado_por) VALUES ($1, $2)
       RETURNING id, estado, solicitado_por, creado_en`,
      [empresaId, usuarioId || null]
    );
    return res.rows[0];
  },

  async insertarItems({ empresaId, client, capturaId, items }) {
    exigir(empresaId);
    if (!items.length) return 0;
    const res = await conn(client).query(
      `INSERT INTO capturas_receta_items (empresa_id, captura_id, tipo, receta_ref_id, nombre)
       SELECT $1, $2, t.tipo, t.ref_id, t.nombre
       FROM unnest($3::text[], $4::int[], $5::text[]) AS t(tipo, ref_id, nombre)
       ON CONFLICT (captura_id, tipo, receta_ref_id) DO NOTHING`,
      [empresaId, capturaId, items.map(i => i.tipo), items.map(i => i.id), items.map(i => i.nombre)]
    );
    return res.rowCount;
  },

  async listarItems({ empresaId, client, capturaId }) {
    exigir(empresaId);
    const res = await conn(client).query(
      `SELECT ${COLUMNAS_ITEM} FROM capturas_receta_items i
       WHERE i.empresa_id = $1 AND i.captura_id = $2
       ORDER BY CASE i.estado WHEN 'enviado' THEN 0 WHEN 'devuelto' THEN 1 WHEN 'en_progreso' THEN 2
                              WHEN 'pendiente' THEN 3 ELSE 4 END, i.nombre ASC
       LIMIT 500`,
      [empresaId, capturaId]
    );
    return res.rows;
  },

  async obtenerItem({ empresaId, client, id, bloquear = false }) {
    exigir(empresaId);
    const res = await conn(client).query(
      `SELECT ${COLUMNAS_ITEM} FROM capturas_receta_items i
       WHERE i.id = $1 AND i.empresa_id = $2${bloquear ? ' FOR UPDATE' : ''}`,
      [id, empresaId]
    );
    return res.rows[0] || null;
  },

  async listarLineas({ empresaId, client, itemIds }) {
    exigir(empresaId);
    if (!itemIds.length) return [];
    const res = await conn(client).query(
      `SELECT l.id, l.item_id, l.insumo_id, l.cantidad, l.unidad, l.orden,
              ins.nombre AS insumo_nombre, ins.unidad_medida AS insumo_unidad
       FROM capturas_receta_lineas l
       LEFT JOIN insumos ins ON ins.id = l.insumo_id AND ins.empresa_id = l.empresa_id
       WHERE l.empresa_id = $1 AND l.item_id = ANY($2::int[])
       ORDER BY l.item_id, l.orden, l.id`,
      [empresaId, itemIds]
    );
    return res.rows;
  },

  async reemplazarLineas({ empresaId, client, itemId, lineas }) {
    exigir(empresaId);
    await client.query('DELETE FROM capturas_receta_lineas WHERE item_id = $1 AND empresa_id = $2', [itemId, empresaId]);
    if (!lineas.length) return;
    await client.query(
      `INSERT INTO capturas_receta_lineas (empresa_id, item_id, insumo_id, cantidad, unidad, orden)
       SELECT $1, $2, t.insumo_id, t.cantidad, t.unidad, t.orden
       FROM unnest($3::int[], $4::numeric[], $5::text[], $6::int[]) AS t(insumo_id, cantidad, unidad, orden)`,
      [empresaId, itemId, lineas.map(l => l.insumoId), lineas.map(l => l.cantidad), lineas.map(l => l.unidad), lineas.map(l => l.orden)]
    );
  },

  async guardarCaptura({ empresaId, client, id, estado, notaCaja, usuarioId }) {
    exigir(empresaId);
    await client.query(
      `UPDATE capturas_receta_items
       SET estado = $1::varchar, nota_caja = $2, capturado_por = $3, capturado_en = NOW(),
           enviado_en = CASE WHEN $1::varchar = 'enviado' THEN NOW() ELSE enviado_en END
       WHERE id = $4 AND empresa_id = $5`,
      [estado, notaCaja, usuarioId || null, id, empresaId]
    );
  },

  async marcarRevision({ empresaId, client, id, estado, notaAdmin, usuarioId }) {
    exigir(empresaId);
    await client.query(
      `UPDATE capturas_receta_items
       SET estado = $1, nota_admin = $2, revisado_por = $3, revisado_en = NOW()
       WHERE id = $4 AND empresa_id = $5`,
      [estado, notaAdmin, usuarioId || null, id, empresaId]
    );
  },

  async contarItemsAbiertos({ empresaId, client, capturaId }) {
    exigir(empresaId);
    const res = await client.query(
      `SELECT COUNT(*)::int AS total FROM capturas_receta_items
       WHERE empresa_id = $1 AND captura_id = $2 AND estado NOT IN ('aprobado','cancelado')`,
      [empresaId, capturaId]
    );
    return res.rows[0].total;
  },

  async cerrarLote({ empresaId, client, capturaId }) {
    exigir(empresaId);
    await client.query(
      `UPDATE capturas_receta SET estado = 'cerrada', cerrado_en = NOW()
       WHERE id = $1 AND empresa_id = $2 AND estado = 'abierta'`,
      [capturaId, empresaId]
    );
  },

  // Nombres de las recetas a enviar (la tabla sale de la lista blanca de recetaEstado)
  async nombresDeRecetas({ empresaId, tipo, ids }) {
    exigir(empresaId);
    const cfg = configTipo(tipo);
    const res = await db.query(`SELECT id, nombre FROM ${cfg.tabla} WHERE empresa_id = $1 AND id = ANY($2::int[])`, [empresaId, ids]);
    return res.rows;
  },

  async insumosDeEmpresa({ empresaId, client, ids }) {
    exigir(empresaId);
    if (!ids.length) return [];
    const res = await conn(client).query(
      'SELECT id, nombre, unidad_medida FROM insumos WHERE empresa_id = $1 AND id = ANY($2::int[])',
      [empresaId, ids]
    );
    return res.rows;
  },

  // Solo insumos base: conserva sub-recetas (sub_producto_id) y líneas por sabor
  async borrarInsumosBaseDeReceta({ empresaId, client, tipo, recetaId }) {
    exigir(empresaId);
    const col = configTipo(tipo).colLinea;
    const res = await client.query(
      `DELETE FROM recetas WHERE empresa_id = $1 AND ${col} = $2 AND sabor_nombre IS NULL AND insumo_id IS NOT NULL`,
      [empresaId, recetaId]
    );
    return res.rowCount;
  }
};

module.exports = CapturaRecetaRepository;