// BackEnd/config/migracionRecetas.js
// Migración idempotente del módulo de Recetas. Cada sentencia corre POR SEPARADO:
// si una falla, se registra y se continúa. Nunca lanza error ni tumba el arranque.
const db = require('./db');

const SENTENCIAS = [
  ['tabla sub_recetas', `CREATE TABLE IF NOT EXISTS sub_recetas (
      id SERIAL PRIMARY KEY,
      nombre VARCHAR(255) NOT NULL,
      categoria VARCHAR(100) DEFAULT 'Base',
      rendimiento DECIMAL(10,3) DEFAULT 1,
      unidad_rendimiento VARCHAR(20) DEFAULT 'PZ',
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      empresa_id INTEGER
  )`],
  ['sub_recetas.empresa_id', `ALTER TABLE sub_recetas ADD COLUMN IF NOT EXISTS empresa_id INTEGER`],
  ['recetas.sub_receta_id', `ALTER TABLE recetas ADD COLUMN IF NOT EXISTS sub_receta_id INTEGER`],

  // Estado de aprobación: lo existente nace 'aprobada' para no frenar nada en producción
  ['sub_recetas.estado', `ALTER TABLE sub_recetas ADD COLUMN IF NOT EXISTS estado VARCHAR(20) NOT NULL DEFAULT 'aprobada'`],
  ['sub_recetas.editado_por', `ALTER TABLE sub_recetas ADD COLUMN IF NOT EXISTS editado_por INTEGER`],
  ['sub_recetas.editado_en', `ALTER TABLE sub_recetas ADD COLUMN IF NOT EXISTS editado_en TIMESTAMPTZ`],
  ['sub_recetas.aprobado_por', `ALTER TABLE sub_recetas ADD COLUMN IF NOT EXISTS aprobado_por INTEGER`],
  ['sub_recetas.aprobado_en', `ALTER TABLE sub_recetas ADD COLUMN IF NOT EXISTS aprobado_en TIMESTAMPTZ`],

  ['productos.receta_estado', `ALTER TABLE productos ADD COLUMN IF NOT EXISTS receta_estado VARCHAR(20) NOT NULL DEFAULT 'aprobada'`],
  ['productos.receta_editado_por', `ALTER TABLE productos ADD COLUMN IF NOT EXISTS receta_editado_por INTEGER`],
  ['productos.receta_editado_en', `ALTER TABLE productos ADD COLUMN IF NOT EXISTS receta_editado_en TIMESTAMPTZ`],
  ['productos.receta_aprobado_por', `ALTER TABLE productos ADD COLUMN IF NOT EXISTS receta_aprobado_por INTEGER`],
  ['productos.receta_aprobado_en', `ALTER TABLE productos ADD COLUMN IF NOT EXISTS receta_aprobado_en TIMESTAMPTZ`],

  ['catalogo_ingredientes.receta_estado', `ALTER TABLE catalogo_ingredientes ADD COLUMN IF NOT EXISTS receta_estado VARCHAR(20) NOT NULL DEFAULT 'aprobada'`],
  ['catalogo_ingredientes.receta_editado_por', `ALTER TABLE catalogo_ingredientes ADD COLUMN IF NOT EXISTS receta_editado_por INTEGER`],
  ['catalogo_ingredientes.receta_editado_en', `ALTER TABLE catalogo_ingredientes ADD COLUMN IF NOT EXISTS receta_editado_en TIMESTAMPTZ`],
  ['catalogo_ingredientes.receta_aprobado_por', `ALTER TABLE catalogo_ingredientes ADD COLUMN IF NOT EXISTS receta_aprobado_por INTEGER`],
  ['catalogo_ingredientes.receta_aprobado_en', `ALTER TABLE catalogo_ingredientes ADD COLUMN IF NOT EXISTS receta_aprobado_en TIMESTAMPTZ`],

  // Índices por empresa (el motor de explosión consulta por estas columnas)
  ['idx recetas producto', `CREATE INDEX IF NOT EXISTS idx_recetas_empresa_producto ON recetas (empresa_id, producto_id)`],
  ['idx recetas sub_receta', `CREATE INDEX IF NOT EXISTS idx_recetas_empresa_sub_receta ON recetas (empresa_id, sub_receta_id)`],
  ['idx recetas ingrediente', `CREATE INDEX IF NOT EXISTS idx_recetas_empresa_ingrediente ON recetas (empresa_id, ingrediente_id)`],
  ['idx recetas sub_producto', `CREATE INDEX IF NOT EXISTS idx_recetas_empresa_sub_producto ON recetas (empresa_id, sub_producto_id)`],
  ['idx sub_recetas estado', `CREATE INDEX IF NOT EXISTS idx_sub_recetas_empresa_estado ON sub_recetas (empresa_id, estado)`],
  ['idx productos pendientes', `CREATE INDEX IF NOT EXISTS idx_productos_receta_pendiente ON productos (empresa_id) WHERE receta_estado = 'pendiente'`],
  ['idx ingredientes pendientes', `CREATE INDEX IF NOT EXISTS idx_ingredientes_receta_pendiente ON catalogo_ingredientes (empresa_id) WHERE receta_estado = 'pendiente'`],

  // ---------- Captura de recetas en Caja (Admin solicita → Caja mide → Admin aprueba) ----------
  ['tabla capturas_receta', `CREATE TABLE IF NOT EXISTS capturas_receta (
      id SERIAL PRIMARY KEY,
      empresa_id INTEGER NOT NULL REFERENCES empresas(id),
      estado VARCHAR(20) NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta','cerrada')),
      solicitado_por INTEGER,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      cerrado_en TIMESTAMPTZ,
      UNIQUE (id, empresa_id)
  )`],
  ['ux capturas_receta abierta', `CREATE UNIQUE INDEX IF NOT EXISTS ux_capturas_receta_abierta ON capturas_receta (empresa_id) WHERE estado = 'abierta'`],
  ['tabla capturas_receta_items', `CREATE TABLE IF NOT EXISTS capturas_receta_items (
      id SERIAL PRIMARY KEY,
      empresa_id INTEGER NOT NULL,
      captura_id INTEGER NOT NULL,
      tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('producto','sub_receta','ingrediente')),
      receta_ref_id INTEGER NOT NULL,
      nombre VARCHAR(255) NOT NULL,
      estado VARCHAR(20) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN ('pendiente','en_progreso','enviado','devuelto','aprobado','cancelado')),
      nota_caja VARCHAR(500),
      nota_admin VARCHAR(500),
      capturado_por INTEGER,
      capturado_en TIMESTAMPTZ,
      enviado_en TIMESTAMPTZ,
      revisado_por INTEGER,
      revisado_en TIMESTAMPTZ,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (id, empresa_id),
      UNIQUE (captura_id, tipo, receta_ref_id),
      FOREIGN KEY (captura_id, empresa_id) REFERENCES capturas_receta (id, empresa_id) ON DELETE CASCADE
  )`],
  ['tabla capturas_receta_lineas', `CREATE TABLE IF NOT EXISTS capturas_receta_lineas (
      id SERIAL PRIMARY KEY,
      empresa_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      insumo_id INTEGER NOT NULL,
      cantidad NUMERIC(14,4) NOT NULL CHECK (cantidad > 0),
      unidad VARCHAR(20) NOT NULL,
      orden SMALLINT NOT NULL DEFAULT 0,
      FOREIGN KEY (item_id, empresa_id) REFERENCES capturas_receta_items (id, empresa_id) ON DELETE CASCADE
  )`],
  ['idx capturas items', `CREATE INDEX IF NOT EXISTS idx_capturas_receta_items_empresa_captura ON capturas_receta_items (empresa_id, captura_id)`],
  ['idx capturas lineas', `CREATE INDEX IF NOT EXISTS idx_capturas_receta_lineas_empresa_item ON capturas_receta_lineas (empresa_id, item_id)`],
  ['idx capturas lineas insumo', `CREATE INDEX IF NOT EXISTS idx_capturas_receta_lineas_empresa_insumo ON capturas_receta_lineas (empresa_id, insumo_id)`]
];

const migrarRecetas = async () => {
  let errores = 0;
  for (const [nombre, sql] of SENTENCIAS) {
    try {
      await db.query(sql);
    } catch (e) {
      errores++;
      console.error(`❌ [RECETAS] Falló "${nombre}": ${e.message}`);
    }
  }
  if (errores === 0) console.log('✅ [RECETAS] Migración de recetas verificada.');
  else console.warn(`⚠️ [RECETAS] Migración terminó con ${errores} error(es). Revisa los mensajes de arriba.`);
};

module.exports = { migrarRecetas };