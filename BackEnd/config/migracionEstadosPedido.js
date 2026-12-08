// BackEnd/config/migracionEstadosPedido.js
// Fase 1: columnas nuevas de cobro. No toca estado_preparacion ni metodo_pago.
const db = require('./db');

const existeTabla = async (tabla) => {
  const r = await db.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1`,
    [tabla]
  );
  return r.rows.length > 0;
};

const existeColumna = async (tabla, columna) => {
  const r = await db.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2`,
    [tabla, columna]
  );
  return r.rows.length > 0;
};

// Cada sentencia va por separado: si una falla se registra y se continúa (nunca tumba el arranque)
const ejecutar = async (etiqueta, sql) => {
  try {
    await db.query(sql);
  } catch (e) {
    console.error(`🚨 [ESTADOS PEDIDO] ${etiqueta}:`, e.message);
  }
};

exports.migrarEstadosPedido = async () => {
  try {
    if (!(await existeTabla('pedidos'))) {
      console.log('ℹ️ [ESTADOS PEDIDO] La tabla pedidos aún no existe; se omite.');
      return;
    }

    // 1) estado_pago + relleno de pedidos anteriores, en UNA transacción y SOLO la primera vez
    //    (si se repitiera en cada arranque, convertiría en "Pagado" los pedidos nuevos pendientes).
    if (!(await existeColumna('pedidos', 'estado_pago'))) {
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query(`ALTER TABLE pedidos ADD COLUMN estado_pago VARCHAR(12) NOT NULL DEFAULT 'Pendiente'`);
        await client.query(`
          UPDATE pedidos
          SET estado_pago = CASE WHEN estado_preparacion = 'Cancelado' THEN 'Cancelado' ELSE 'Pagado' END
        `);
        await client.query('COMMIT');
        console.log('✅ [ESTADOS PEDIDO] estado_pago creado y pedidos anteriores migrados.');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('🚨 [ESTADOS PEDIDO] No se pudo crear estado_pago:', e.message);
      } finally {
        client.release();
      }
    }

    // 2) Columnas informativas del cobro
    await ejecutar('tipo_tarjeta', `ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS tipo_tarjeta VARCHAR(10)`);
    await ejecutar('pagado_en', `ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS pagado_en TIMESTAMP`);

    // 3) Valores permitidos
    await ejecutar('check estado_pago', `
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pedidos_estado_pago') THEN
          ALTER TABLE pedidos ADD CONSTRAINT chk_pedidos_estado_pago
            CHECK (estado_pago IN ('Pendiente','Pagado','Cancelado'));
        END IF;
      END $$;
    `);
    await ejecutar('check tipo_tarjeta', `
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pedidos_tipo_tarjeta') THEN
          ALTER TABLE pedidos ADD CONSTRAINT chk_pedidos_tipo_tarjeta
            CHECK (tipo_tarjeta IS NULL OR tipo_tarjeta IN ('Debito','Credito'));
        END IF;
      END $$;
    `);

    // 4) Índice por empresa
    await ejecutar('indice estado_pago',
      `CREATE INDEX IF NOT EXISTS idx_pedidos_empresa_estado_pago ON pedidos(empresa_id, estado_pago)`);

    // 5) Quién cobró y cuándo (se llenan SOLO al cobrar, con el usuario de la sesión)
    //    ON DELETE SET NULL: hoy los usuarios se borran de verdad; sin esto, borrar a un cajero con ventas fallaría.
    await ejecutar('cajero_id',
      `ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cajero_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL`);
    await ejecutar('cobrado_en',
      `ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cobrado_en TIMESTAMPTZ`);
    await ejecutar('indice cajero',
      `CREATE INDEX IF NOT EXISTS idx_pedidos_empresa_cajero ON pedidos(empresa_id, cajero_id, cobrado_en)`);

    // 6) Datos limpios: la dirección ya no lleva nombre, teléfono ni forma de pago
    await ejecutar('cliente_nombre', `ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cliente_nombre VARCHAR(120)`);
    await ejecutar('cliente_telefono', `ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cliente_telefono VARCHAR(20)`);
    await ejecutar('instruccion_pago', `ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS instruccion_pago JSONB`);
  } catch (error) {
    console.error('🚨 [ESTADOS PEDIDO] Error inesperado (el servidor sigue arrancando):', error.message);
  }
};