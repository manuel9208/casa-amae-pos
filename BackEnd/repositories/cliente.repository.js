/**
 * Repositorio de clientes. Solo SQL. Todas las funciones exigen empresaId.
 */
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('empresaId es obligatorio');
};
const ejecutor = (client) => client || db;
// Escapa % y _ para que el texto del usuario no actúe como comodín
const patron = (t) => `%${String(t).replace(/[\\%_]/g, '\\$&')}%`;

const ClienteRepository = {
  /** Clientes registrados. Cada palabra debe coincidir con nombre+apellido o con el teléfono. */
  async buscarRegistrados({ empresaId, terminos, limite = 8 }) {
    exigirEmpresa(empresaId);
    const params = [empresaId, ...terminos.map(patron)];
    const condiciones = terminos.map((_, i) =>
      `(LOWER(COALESCE(nombre,'') || ' ' || COALESCE(apellido,'')) LIKE $${i + 2} OR COALESCE(telefono::text,'') LIKE $${i + 2})`
    ).join(' AND ');
    params.push(limite);
    const res = await db.query(
      `SELECT id, nombre, apellido, telefono, direccion, puntos,
              COALESCE(aviso_privacidad_aceptado, false) AS aviso_privacidad_aceptado
       FROM clientes
       WHERE empresa_id = $1 AND ${condiciones}
       ORDER BY id DESC
       LIMIT $${params.length}`,
      params
    );
    return res.rows;
  },

  /** Historial de pedidos sin cliente (invitados): sin el carrito, solo datos de contacto. */
  async buscarInvitados({ empresaId, terminos, limite = 30 }) {
    exigirEmpresa(empresaId);
    const params = [empresaId, ...terminos.map(patron)];
    const condiciones = terminos.map((_, i) =>
      `(LOWER(COALESCE(cliente_nombre,'')) LIKE $${i + 2} OR COALESCE(cliente_telefono,'') LIKE $${i + 2} OR LOWER(COALESCE(direccion_entrega,'')) LIKE $${i + 2})`
    ).join(' AND ');
    params.push(limite);
    const res = await db.query(
      `SELECT cliente_nombre, cliente_telefono, direccion_entrega
       FROM pedidos
       WHERE empresa_id = $1 AND cliente_id IS NULL AND ${condiciones}
       ORDER BY id DESC
       LIMIT $${params.length}`,
      params
    );
    return res.rows;
  },

  /**
   * Decisión 1: si el teléfono ya existe en ESTA empresa se enlaza; si no, se crea.
   * Corre dentro de la transacción del pedido con SAVEPOINT: si falla, el pedido sigue sin cliente.
   * Devuelve el id del cliente o null.
   */
  async vincularOCrearPorTelefono({ empresaId, client, nombre, telefono, direccion }) {
    exigirEmpresa(empresaId);
    await client.query('SAVEPOINT sp_cliente_auto');
    try {
      const existe = await client.query(
        'SELECT id FROM clientes WHERE empresa_id = $1 AND telefono = $2::bigint ORDER BY id LIMIT 1 FOR UPDATE',
        [empresaId, telefono]
      );
      let id;
      if (existe.rows[0]) {
        id = existe.rows[0].id;
        if (direccion) {
          await client.query(
            'UPDATE clientes SET direccion = $1 WHERE id = $2 AND empresa_id = $3',
            [direccion, id, empresaId]
          );
        }
      } else {
        // Nace sin aviso aceptado (no acumula puntos) y sin NIP (no puede canjear)
        const ins = await client.query(
          `INSERT INTO clientes (empresa_id, nombre, apellido, telefono, direccion, puntos, nip, aviso_privacidad_aceptado, origen)
           VALUES ($1, $2, '', $3::bigint, $4, 0, NULL, false, 'domicilio_caja')
           RETURNING id`,
          [empresaId, nombre, telefono, direccion]
        );
        id = ins.rows[0].id;
      }
      await client.query('RELEASE SAVEPOINT sp_cliente_auto');
      return id;
    } catch (e) {
      await client.query('ROLLBACK TO SAVEPOINT sp_cliente_auto');
      console.error(`⚠️ [CLIENTES] Alta automática omitida (empresa ${empresaId}):`, e.message);
      return null;
    }
  },

  /** Solo acumula puntos quien aceptó el aviso de privacidad. */
  async puedeAcumularPuntos({ empresaId, clienteId, client }) {
    exigirEmpresa(empresaId);
    if (!clienteId) return false;
    const res = await ejecutor(client).query(
      'SELECT COALESCE(aviso_privacidad_aceptado, false) AS ok FROM clientes WHERE id = $1 AND empresa_id = $2',
      [clienteId, empresaId]
    );
    return res.rows[0]?.ok === true;
  },

  /** El propio cliente acepta (true) o retira (false) su consentimiento. Guarda la fecha como constancia. */
  async actualizarAvisoPrivacidad({ empresaId, clienteId, aceptado }) {
    exigirEmpresa(empresaId);
    const res = await db.query(
      `UPDATE clientes
       SET aviso_privacidad_aceptado = $1, fecha_aviso_privacidad = CURRENT_TIMESTAMP
       WHERE id = $2 AND empresa_id = $3
       RETURNING id, aviso_privacidad_aceptado, fecha_aviso_privacidad`,
      [aceptado, clienteId, empresaId]
    );
    return res.rows[0] || null;
  }
};

module.exports = ClienteRepository;