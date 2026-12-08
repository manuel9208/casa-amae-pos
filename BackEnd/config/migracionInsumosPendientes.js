// BackEnd/config/migracionInsumosPendientes.js
// Insumos registrados por Caja durante el inventario y que el admin debe completar.
// Cada sentencia corre por separado; nunca tumba el arranque.
const db = require('./db');

const SENTENCIAS = [
  ['insumos.pendiente_completar', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS pendiente_completar BOOLEAN NOT NULL DEFAULT false`],
  ['insumos.registrado_por', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS registrado_por INTEGER`],
  ['insumos.registrado_en', `ALTER TABLE insumos ADD COLUMN IF NOT EXISTS registrado_en TIMESTAMPTZ`],
  ['idx insumos pendientes', `CREATE INDEX IF NOT EXISTS idx_insumos_pendiente_completar ON insumos (empresa_id) WHERE pendiente_completar = true`]
];

const migrarInsumosPendientes = async () => {
  let errores = 0;
  for (const [nombre, sql] of SENTENCIAS) {
    try { await db.query(sql); }
    catch (e) { errores++; console.error(`❌ [INSUMOS PENDIENTES] Falló "${nombre}": ${e.message}`); }
  }
  if (errores === 0) console.log('✅ [INSUMOS PENDIENTES] Migración verificada.');
};

module.exports = { migrarInsumosPendientes };