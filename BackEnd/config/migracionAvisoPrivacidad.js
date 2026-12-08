// BackEnd/config/migracionAvisoPrivacidad.js
// ÚNICA migración del aviso de privacidad: columnas, tablas, índices de búsqueda,
// marcado ÚNICO de clientes existentes y siembra del aviso v1 por empresa.
// Cada sentencia se ejecuta por separado. Nunca lanza error (no tumba el arranque).
const db = require('./db');

const SENTENCIAS = [
  // --- Columnas en clientes ---
  `ALTER TABLE clientes ADD COLUMN IF NOT EXISTS aviso_privacidad_aceptado BOOLEAN DEFAULT false`,
  `ALTER TABLE clientes ADD COLUMN IF NOT EXISTS aviso_privacidad_fecha TIMESTAMPTZ`,
  `ALTER TABLE clientes ADD COLUMN IF NOT EXISTS aviso_privacidad_version INTEGER`,
  `ALTER TABLE clientes ADD COLUMN IF NOT EXISTS origen VARCHAR(30)`,

  // --- Avisos publicados (versionados, nunca se sobrescriben) ---
  `CREATE TABLE IF NOT EXISTS avisos_privacidad (
     id SERIAL PRIMARY KEY,
     empresa_id INTEGER NOT NULL REFERENCES empresas(id),
     version INTEGER NOT NULL,
     texto TEXT NOT NULL,
     publicado_por INTEGER,
     fecha_publicacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     UNIQUE (empresa_id, version)
   )`,
  `CREATE INDEX IF NOT EXISTS idx_avisos_privacidad_empresa ON avisos_privacidad(empresa_id, version DESC)`,

  // --- Historial de consentimientos (evidencia legal) ---
  `CREATE TABLE IF NOT EXISTS clientes_consentimientos (
     id SERIAL PRIMARY KEY,
     empresa_id INTEGER NOT NULL REFERENCES empresas(id),
     cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
     accion VARCHAR(10) NOT NULL CHECK (accion IN ('acepto', 'revoco', 'heredado')),
     version INTEGER,
     ip VARCHAR(64),
     user_agent VARCHAR(255),
     fecha TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
  `CREATE INDEX IF NOT EXISTS idx_consentimientos_empresa_cliente ON clientes_consentimientos(empresa_id, cliente_id)`,

  // --- Control de tareas de una sola vez ---
  `CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
     clave VARCHAR(100) PRIMARY KEY,
     fecha TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  // --- Índices de búsqueda rápida (traídos de migracionClientesAviso.js) ---
  `CREATE INDEX IF NOT EXISTS idx_clientes_empresa_telefono ON clientes (empresa_id, telefono)`,
  `CREATE INDEX IF NOT EXISTS idx_pedidos_empresa_fecha ON pedidos (empresa_id, fecha_creacion DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_pedidos_empresa_cliente ON pedidos (empresa_id, cliente_id)`,
  `CREATE EXTENSION IF NOT EXISTS pg_trgm`,
  `CREATE INDEX IF NOT EXISTS idx_clientes_nombre_trgm ON clientes USING gin ((LOWER(COALESCE(nombre,'') || ' ' || COALESCE(apellido,''))) gin_trgm_ops)`,
  `CREATE INDEX IF NOT EXISTS idx_clientes_telefono_trgm ON clientes USING gin ((COALESCE(telefono::text,'')) gin_trgm_ops)`
];

const CLAVE_HEREDADOS = 'aviso_privacidad_heredado_v1';

// Plantilla base. {{negocio}} se reemplaza con empresas.nombre (nunca se hardcodea el negocio).
// ⚠️ Es una plantilla general: cada negocio debe revisarla con su asesor legal y publicar su versión desde el panel.
const AVISO_BASE = `AVISO DE PRIVACIDAD

Responsable: {{negocio}} es responsable del tratamiento de los datos personales que nos proporcionas, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares.

Datos que recabamos: nombre, apellido, número de celular, correo electrónico (opcional), fecha de nacimiento (opcional), dirección de entrega (cuando pides a domicilio) e historial de compras.

Finalidades principales: (1) identificarte y administrar tu cuenta; (2) registrar, preparar y entregar tus pedidos; (3) administrar tu programa de puntos y recompensas; (4) contactarte sobre el estado de tus pedidos.

Finalidades secundarias: enviarte promociones y beneficios. Si no deseas recibirlas, solicítalo al personal o en tu perfil; esto no afecta tus pedidos.

Transferencias: no vendemos ni compartimos tus datos con terceros, salvo los proveedores tecnológicos necesarios para operar el servicio o cuando lo exija una autoridad.

Derechos ARCO: puedes acceder, rectificar, cancelar u oponerte al uso de tus datos, así como revocar tu consentimiento, desde "Mi Perfil" o solicitándolo directamente al personal de {{negocio}}. Si revocas tu consentimiento, tu cuenta y tus puntos se conservan, pero dejarás de acumular puntos nuevos.

Cambios: cualquier cambio a este aviso se publicará en esta misma aplicación y se te pedirá aceptarlo de nuevo.`;

// Los clientes que ya existían se marcan como aceptados UNA sola vez.
async function marcarClientesExistentes() {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const nueva = await client.query(
      'INSERT INTO migraciones_aplicadas (clave) VALUES ($1) ON CONFLICT DO NOTHING RETURNING clave',
      [CLAVE_HEREDADOS]
    );
    if (nueva.rows.length === 0) { await client.query('ROLLBACK'); return; }

    const r = await client.query(
      `WITH marcados AS (
         UPDATE clientes
         SET aviso_privacidad_aceptado = true,
             aviso_privacidad_fecha = COALESCE(aviso_privacidad_fecha, NOW())
         WHERE COALESCE(origen, '') <> 'domicilio_caja'
           AND aviso_privacidad_aceptado IS NOT TRUE
         RETURNING id, empresa_id
       )
       INSERT INTO clientes_consentimientos (empresa_id, cliente_id, accion)
       SELECT empresa_id, id, 'heredado' FROM marcados`
    );
    await client.query('COMMIT');
    console.log(`✅ [AVISO] Clientes existentes marcados como aceptados: ${r.rowCount}`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('🚨 [AVISO] No se pudo marcar a los clientes existentes:', e.message);
  } finally {
    client.release();
  }
}

// Siembra la versión 1 SOLO en empresas que aún no tienen ningún aviso. Idempotente.
async function sembrarAvisoBase() {
  try {
    const r = await db.query(
      `INSERT INTO avisos_privacidad (empresa_id, version, texto)
       SELECT e.id, 1, REPLACE($1::text, '{{negocio}}', COALESCE(NULLIF(TRIM(e.nombre), ''), 'este negocio'))
       FROM empresas e
       WHERE NOT EXISTS (SELECT 1 FROM avisos_privacidad a WHERE a.empresa_id = e.id)
       ON CONFLICT (empresa_id, version) DO NOTHING`,
      [AVISO_BASE]
    );
    if (r.rowCount > 0) console.log(`✅ [AVISO] Aviso base sembrado en ${r.rowCount} empresa(s).`);
  } catch (e) {
    console.error('🚨 [AVISO] No se pudo sembrar el aviso base:', e.message);
  }
}

async function migrarAvisoPrivacidad() {
  for (const sql of SENTENCIAS) {
    try {
      await db.query(sql);
    } catch (e) {
      console.error(`🚨 [AVISO] Falló: ${sql.split('\n')[0].slice(0, 90)}… →`, e.message);
    }
  }
  await marcarClientesExistentes();
  await sembrarAvisoBase();
}

module.exports = { migrarAvisoPrivacidad, sembrarAvisoBase, AVISO_BASE };