// BackEnd/repositories/insumoAdmin.repository.js
// TODO el SQL de administración de insumos. Siempre exige empresaId.
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('insumoAdmin.repository: empresaId es obligatorio');
};

// Lista blanca de periodos para el reporte de compras ($1 = fecha)
const FILTROS_PERIODO = {
  dia: `AND ci.fecha_compra::DATE = $1::DATE`,
  semana: `AND ci.fecha_compra >= DATE_TRUNC('week', $1::TIMESTAMP) AND ci.fecha_compra < DATE_TRUNC('week', $1::TIMESTAMP) + INTERVAL '1 week'`,
  mes: `AND DATE_TRUNC('month', ci.fecha_compra::TIMESTAMP) = DATE_TRUNC('month', $1::TIMESTAMP)`,
  anio: `AND DATE_TRUNC('year', ci.fecha_compra::TIMESTAMP) = DATE_TRUNC('year', $1::TIMESTAMP)`
};

const InsumoAdminRepository = {
  async listar({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query('SELECT * FROM insumos WHERE empresa_id = $1 ORDER BY nombre ASC', [empresaId]);
    return res.rows;
  },

  async existe({ empresaId, id, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query('SELECT 1 FROM insumos WHERE id = $1 AND empresa_id = $2', [id, empresaId]);
    return res.rows.length > 0;
  },

  async existeNombre({ empresaId, nombre, excluirId = null, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `SELECT 1 FROM insumos
       WHERE LOWER(nombre) = LOWER($1) AND empresa_id = $2 AND ($3::int IS NULL OR id <> $3::int)
       LIMIT 1`,
      [nombre, empresaId, excluirId]
    );
    return res.rows.length > 0;
  },

  async crear({ empresaId, datos: d, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `INSERT INTO insumos
       (nombre, unidad_medida, cantidad_presentacion, costo_presentacion, stock_actual, es_empaque, tipo_rendimiento,
        peso_prueba_crudo, peso_prueba_limpio, factor_rendimiento, insumo_sustituto_id, descontar_solo_llevando,
        es_empaque_global, regla_empaque_global, alerta_stock_activa, alerta_stock_minimo, empresa_id)
       VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING *`,
      [d.nombre, d.unidad_medida, d.cantidad_presentacion, d.costo_presentacion, d.es_empaque, d.tipo_rendimiento,
       d.peso_prueba_crudo, d.peso_prueba_limpio, d.factor_rendimiento, d.insumo_sustituto_id, d.descontar_solo_llevando,
       d.es_empaque_global, d.regla_empaque_global, d.alerta_stock_activa, d.alerta_stock_minimo, empresaId]
    );
    return res.rows[0];
  },

  async actualizar({ empresaId, id, datos: d, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `UPDATE insumos SET
         nombre=$1, unidad_medida=$2, cantidad_presentacion=$3, costo_presentacion=$4, es_empaque=$5,
         tipo_rendimiento=$6, peso_prueba_crudo=$7, peso_prueba_limpio=$8, factor_rendimiento=$9, insumo_sustituto_id=$10,
         descontar_solo_llevando=$11, es_empaque_global=$12, regla_empaque_global=$13, alerta_stock_activa=$14, alerta_stock_minimo=$15,
         pendiente_completar = false
       WHERE id=$16 AND empresa_id=$17 RETURNING *`,
      [d.nombre, d.unidad_medida, d.cantidad_presentacion, d.costo_presentacion, d.es_empaque, d.tipo_rendimiento,
       d.peso_prueba_crudo, d.peso_prueba_limpio, d.factor_rendimiento, d.insumo_sustituto_id, d.descontar_solo_llevando,
       d.es_empaque_global, d.regla_empaque_global, d.alerta_stock_activa, d.alerta_stock_minimo, id, empresaId]
    );
    return res.rows[0] || null;
  },

  async obtenerParaCompra({ empresaId, client, id }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `SELECT cantidad_presentacion, costo_presentacion, stock_actual, factor_rendimiento
       FROM insumos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
      [id, empresaId]
    );
    return res.rows[0] || null;
  },

  async guardarCompra({ empresaId, client, id, nuevoStock, costoUnitario }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      'UPDATE insumos SET stock_actual = $1, costo_presentacion = $2 WHERE id = $3 AND empresa_id = $4 RETURNING *',
      [nuevoStock, costoUnitario, id, empresaId]
    );
    return res.rows[0] || null;
  },

  async registrarMovimientoCompra({ empresaId, client = db, insumoId, paquetes, costoUnitario, costoTotal, origen, usuarioId, conceptoGasto = null }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `INSERT INTO compras_insumos (insumo_id, paquetes, costo_unitario, costo_total, origen, usuario_id, empresa_id, concepto_gasto)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [insumoId, paquetes, costoUnitario, costoTotal, origen, usuarioId, empresaId, conceptoGasto]
    );
    return res.rows[0];
  },

  async buscarIdPorNombre({ empresaId, nombre, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query('SELECT id FROM insumos WHERE LOWER(nombre) = LOWER($1) AND empresa_id = $2 LIMIT 1', [nombre, empresaId]);
    return res.rows[0] ? res.rows[0].id : null;
  },

  async fijarStock({ empresaId, client = db, id, stock }) {
    exigirEmpresa(empresaId);
    const res = await client.query('UPDATE insumos SET stock_actual = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *', [stock, id, empresaId]);
    return res.rows[0] || null;
  },

  async sumarStock({ empresaId, client = db, id, cantidad }) {
    exigirEmpresa(empresaId);
    const res = await client.query('UPDATE insumos SET stock_actual = stock_actual + $1 WHERE id = $2 AND empresa_id = $3', [cantidad, id, empresaId]);
    return res.rowCount;
  },

  // Reinicio masivo: pone en 0 TODOS los insumos de ESTA empresa.
  // Solo cuenta los que de verdad cambiaron (los que ya estaban en 0 no se tocan).
  async reiniciarTodo({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      'UPDATE insumos SET stock_actual = 0 WHERE empresa_id = $1 AND stock_actual IS DISTINCT FROM 0',
      [empresaId]
    );
    return res.rowCount;
  },

  async eliminar({ empresaId, id, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query('DELETE FROM insumos WHERE id = $1 AND empresa_id = $2', [id, empresaId]);
    return res.rowCount;
  },

  async actualizarAlerta({ empresaId, id, activa, minimo, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `UPDATE insumos SET alerta_stock_activa = $1, alerta_stock_minimo = $2, alerta_ya_enviada = false
       WHERE id = $3 AND empresa_id = $4 RETURNING *`,
      [activa, minimo, id, empresaId]
    );
    return res.rows[0] || null;
  },

  async comprasHoy({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `SELECT ci.id, ci.costo_total, COALESCE(ci.concepto_gasto, i.nombre) AS nombre, ci.concepto_gasto, ci.usuario_id, ci.fecha_compra AS created_at
       FROM compras_insumos ci
       JOIN insumos i ON ci.insumo_id = i.id AND i.empresa_id = ci.empresa_id
       WHERE DATE(ci.fecha_compra) = CURRENT_DATE AND ci.origen = 'Caja' AND ci.empresa_id = $1`,
      [empresaId]
    );
    return res.rows;
  },

  async reporteCompras({ empresaId, periodo, fecha, client = db }) {
    exigirEmpresa(empresaId);
    const filtro = FILTROS_PERIODO[periodo];
    if (!filtro) throw new Error('insumoAdmin.repository: periodo fuera de la lista blanca');
    const res = await client.query(
      `SELECT ci.id, ci.costo_total, ci.costo_unitario, ci.paquetes, ci.fecha_compra, ci.origen,
              COALESCE(ci.concepto_gasto, i.nombre) AS insumo_nombre, i.unidad_medida
       FROM compras_insumos ci
       JOIN insumos i ON ci.insumo_id = i.id AND i.empresa_id = ci.empresa_id
       WHERE ci.empresa_id = $2 ${filtro}
       ORDER BY ci.fecha_compra DESC`,
      [fecha, empresaId]
    );
    return res.rows;
  },

  // ---------- Alta rápida desde Caja (durante el inventario) ----------
  // Evita duplicados por doble clic o dos cajas a la vez (se libera al terminar la transacción)
  async bloquearAltaCaja({ empresaId, client }) {
    exigirEmpresa(empresaId);
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [41002, Number(empresaId)]);
  },

  async contarPendientes({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      'SELECT COUNT(*)::int AS total FROM insumos WHERE empresa_id = $1 AND pendiente_completar = true',
      [empresaId]
    );
    return res.rows[0].total;
  },

  async crearPendiente({ empresaId, client = db, nombre, unidad, usuarioId }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `INSERT INTO insumos
       (nombre, unidad_medida, cantidad_presentacion, costo_presentacion, stock_actual, es_empaque,
        tipo_rendimiento, factor_rendimiento, pendiente_completar, registrado_por, registrado_en, empresa_id)
       VALUES ($1, $2, 1, 0, 0, false, 'Directo', 1, true, $3, NOW(), $4) RETURNING *`,
      [nombre, unidad, usuarioId, empresaId]
    );
    return res.rows[0];
  },

  // ⚠️ Única excepción documentada: la usa SOLO el job de alertas para saber qué empresas recorrer.
  // Devuelve únicamente IDs de empresa, nunca datos de insumos.
  async listarEmpresasConAlertaActiva({ client = db } = {}) {
    const res = await client.query('SELECT DISTINCT empresa_id FROM insumos WHERE alerta_stock_activa = true AND empresa_id IS NOT NULL');
    return res.rows.map(r => r.empresa_id);
  },

  async listarConAlertaActiva({ empresaId, client = db }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `SELECT id, nombre, stock_actual, unidad_medida, alerta_stock_minimo, alerta_ya_enviada
       FROM insumos WHERE alerta_stock_activa = true AND empresa_id = $1`,
      [empresaId]
    );
    return res.rows;
  },

  async marcarAlertaEnviada({ empresaId, id, enviada, client = db }) {
    exigirEmpresa(empresaId);
    await client.query('UPDATE insumos SET alerta_ya_enviada = $1 WHERE id = $2 AND empresa_id = $3', [enviada, id, empresaId]);
  }
};

module.exports = InsumoAdminRepository;