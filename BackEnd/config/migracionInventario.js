// BackEnd/config/migracionInventario.js
// Migración idempotente del inventario. Cada sentencia se ejecuta POR SEPARADO:
// si una falla se registra con claridad y se continúa. Nunca tumba el arranque.
const db = require('./db');

const SENTENCIAS = [
  ['insumos.insumos_sustitutos', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS insumos_sustitutos JSONB DEFAULT '[]'::jsonb`],
  ['insumos.insumo_sustituto_id', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS insumo_sustituto_id INTEGER`],
  ['insumos.descontar_solo_llevando', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS descontar_solo_llevando BOOLEAN DEFAULT false`],
  ['insumos.es_empaque_global', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS es_empaque_global BOOLEAN DEFAULT false`],
  ['insumos.regla_empaque_global', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS regla_empaque_global JSONB DEFAULT '{}'::jsonb`],
  ['insumos.alerta_stock_activa', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS alerta_stock_activa BOOLEAN DEFAULT false`],
  ['insumos.alerta_stock_minimo', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS alerta_stock_minimo NUMERIC DEFAULT 0`],
  ['insumos.alerta_ya_enviada', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS alerta_ya_enviada BOOLEAN DEFAULT false`],
  ['compras_insumos.concepto_gasto', `ALTER TABLE compras_insumos ADD COLUMN IF NOT EXISTS concepto_gasto VARCHAR(255)`],
  ['compras_insumos.usuario_id', `ALTER TABLE compras_insumos ADD COLUMN IF NOT EXISTS usuario_id INTEGER`],
  ['auditorias_inventario (tabla)', `CREATE TABLE IF NOT EXISTS auditorias_inventario (
      id SERIAL PRIMARY KEY,
      empresa_id INTEGER REFERENCES empresas(id),
      estado VARCHAR(50) DEFAULT 'solicitada',
      datos JSONB DEFAULT '{}',
      fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      fecha_cierre TIMESTAMP)`],
  ['auditorias_inventario.empresa_id', `ALTER TABLE auditorias_inventario ADD COLUMN IF NOT EXISTS empresa_id INTEGER`],
  ['surtidos_borrador (tabla)', `CREATE TABLE IF NOT EXISTS surtidos_borrador (
      id SERIAL PRIMARY KEY,
      empresa_id INTEGER REFERENCES empresas(id),
      datos JSONB DEFAULT '{}',
      fecha_actualizacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`],
  ['surtidos_borrador.empresa_id', `ALTER TABLE surtidos_borrador ADD COLUMN IF NOT EXISTS empresa_id INTEGER`],
  ['idx_insumos_empresa', `CREATE INDEX IF NOT EXISTS idx_insumos_empresa ON insumos (empresa_id)`],
  ['idx_compras_insumos_empresa_fecha', `CREATE INDEX IF NOT EXISTS idx_compras_insumos_empresa_fecha ON compras_insumos (empresa_id, fecha_compra)`],
  ['idx_auditorias_inventario_empresa_estado', `CREATE INDEX IF NOT EXISTS idx_auditorias_inventario_empresa_estado ON auditorias_inventario (empresa_id, estado)`]
];

// Insumos "ancla" que el sistema necesita en cada empresa activa
const ANCLAS = [
  { nombre: 'Repartidor Externo', unidad: 'Viaje' },
  { nombre: 'GASTO DE CAJA', unidad: 'Unidad' }
];

const SQL_SEMBRAR_ANCLA = `
  INSERT INTO insumos (nombre, unidad_medida, cantidad_presentacion, costo_presentacion, stock_actual,
                       es_empaque, tipo_rendimiento, factor_rendimiento, empresa_id)
  SELECT $1, $2, 1, 0, 0, false, 'Directo', 1, e.id
  FROM empresas e
  WHERE e.activo = true
    AND NOT EXISTS (SELECT 1 FROM insumos i WHERE i.empresa_id = e.id AND LOWER(i.nombre) = LOWER($3))
`;

async function migrarInventario() {
  let errores = 0;
  for (const [etiqueta, sql] of SENTENCIAS) {
    try {
      await db.query(sql);
    } catch (e) {
      errores++;
      console.error(`⚠️ [INVENTARIO] Falló "${etiqueta}": ${e.message}`);
    }
  }
  for (const ancla of ANCLAS) {
    try {
      const r = await db.query(SQL_SEMBRAR_ANCLA, [ancla.nombre, ancla.unidad, ancla.nombre]);
      if (r.rowCount > 0) console.log(`✅ [INVENTARIO] Insumo ancla "${ancla.nombre}" creado en ${r.rowCount} empresa(s).`);
    } catch (e) {
      errores++;
      console.error(`⚠️ [INVENTARIO] No se pudo sembrar "${ancla.nombre}": ${e.message}`);
    }
  }
  console.log(errores === 0
    ? '✅ [INVENTARIO] Migración verificada.'
    : `⚠️ [INVENTARIO] Migración terminada con ${errores} aviso(s). Revisa los mensajes de arriba.`);
}

module.exports = { migrarInventario };