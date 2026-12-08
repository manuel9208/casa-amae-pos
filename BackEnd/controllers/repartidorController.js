const db = require('../config/db');
const { dispararEvento } = require('./pedidoController'); // 🆕 FASE 3: reutiliza notificarStaff/notificarCliente/enviarPlantillaWhatsApp sin duplicar código

// 1. Obtener pedidos listos en cocina (Inyectando Contexto GPS para Google Maps)
exports.obtenerPedidosDisponiblesParaReparto = async (req, res) => {
  const { empresa_id } = req;
  try {
    const query = `
      SELECT p.*,
             COALESCE(NULLIF(TRIM(p.cliente_nombre), ''), c.nombre) as cliente_nombre,
             COALESCE(NULLIF(p.cliente_telefono, ''), c.telefono::text) as cliente_telefono,
             conf.gps_ciudad_estado, conf.gps_direccion_local
      FROM pedidos p
      LEFT JOIN clientes c ON p.cliente_id = c.id AND c.empresa_id = p.empresa_id
      CROSS JOIN (SELECT gps_ciudad_estado, gps_direccion_local FROM configuracion WHERE empresa_id = $1) AS conf
      WHERE p.estado_preparacion = 'Listo'
      AND p.tipo_consumo = 'Domicilio'
      AND p.repartidor_id IS NULL
      AND p.empresa_id = $1
      ORDER BY p.fecha_creacion ASC
    `;
    const result = await db.query(query, [empresa_id]);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al obtener pool de reparto:", error.message);
    res.status(500).json({ error: 'Error al obtener pedidos disponibles para reparto' });
  }
};

// 2. Acción de auto-asignación con transmisión en tiempo real integrada
exports.tomarPedidoRepartidor = async (req, res) => {
  const { id } = req.params;
  const { empresa_id } = req;
  const { repartidor_id } = req.body;
  
  if (!repartidor_id) {
    return res.status(400).json({ error: 'El ID del repartidor es obligatorio para la auto-asignación.' });
  }
  
  try {
    // Bloqueo de concurrencia: Validar que otro conductor no haya tomado la orden hace milisegundos
    const validoRes = await db.query('SELECT estado_preparacion, repartidor_id, numero_pedido FROM pedidos WHERE id = $1 AND empresa_id = $2', [id, empresa_id]);
    if (validoRes.rows.length === 0) return res.status(404).json({ error: 'Pedido no encontrado o no pertenece a tu negocio.' });
    
    const pedido = validoRes.rows[0];
    if (pedido.repartidor_id) {
      return res.status(400).json({ error: 'Esta orden ya fue tomada por otro repartidor.' });
    }
    
    // Consultamos el nombre del conductor para enriquecer la alerta visual de la Caja
    const repRes = await db.query('SELECT nombre FROM usuarios WHERE id = $1 AND empresa_id = $2', [repartidor_id, empresa_id]);
    if (repRes.rows.length === 0) {
      return res.status(404).json({ error: 'Repartidor no encontrado o no pertenece a tu negocio.' });
    }
    const nombreRepartidor = repRes.rows[0]?.nombre || 'Repartidor';
    
    const query = `
      UPDATE pedidos
      SET estado_preparacion = 'En Camino',
      repartidor_id = $1,
      tiempo_salida_reparto = CURRENT_TIMESTAMP
      WHERE id = $2 AND empresa_id = $3
      RETURNING *
    `;
    const result = await db.query(query, [repartidor_id, id, empresa_id]);
    const pedidoActualizado = result.rows[0];

    // 📡 EMISIÓN DEL EVENTO EN TIEMPO REAL HACIA LA CAJA
    const io = req.app.get('io');
    if (io) {
      io.to(`empresa_${empresa_id}`).emit('reparto:pedido_tomado', { // 🔒 FILTRO EMPRESA
        pedido_id: id,
        numero_pedido: pedido.numero_pedido,
        repartidor_id,
        repartidor_nombre: nombreRepartidor,
        pedido: pedidoActualizado
      });
    }

    // 🆕 FASE 3: catálogo de notificaciones — evento "asignado_repartidor"
    dispararEvento(empresa_id, 'asignado_repartidor', { numero_pedido: pedido.numero_pedido, pedido: pedidoActualizado });

    res.json(pedidoActualizado);
  } catch (error) {
    console.error("Error al auto-asignar pedido:", error.message);
    res.status(500).json({ error: 'Error interno al tomar el pedido.' });
  }
};

// 3. Finalizar entrega física (Preparado para Fase 2: Recibir y guardar kilómetros reales)
exports.entregarPedidoRepartidor = async (req, res) => {
  const { id } = req.params;
  const { empresa_id } = req;
  const { distancia_km } = req.body;
  
  try {
    await db.query(`ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS distancia_km NUMERIC DEFAULT 0;`).catch(() => {});

    const query = `
      UPDATE pedidos
      SET estado_preparacion = 'Entregado',
      tiempo_entregado = CURRENT_TIMESTAMP,
      distancia_km = $2
      WHERE id = $1 AND empresa_id = $3
      RETURNING *
    `;
    const result = await db.query(query, [id, distancia_km || 0, empresa_id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Pedido no encontrado o no pertenece a tu negocio.' });
    
    const pedidoActualizado = result.rows[0];

    // 📡 EMISIÓN DEL EVENTO EN TIEMPO REAL HACIA LA CAJA (Habilita flujo de liquidación)
    const io = req.app.get('io');
    if (io) {
      io.to(`empresa_${empresa_id}`).emit('reparto:pedido_entregado', { // 🔒 FILTRO EMPRESA
        pedido_id: id,
        numero_pedido: pedidoActualizado.numero_pedido,
        pedido: pedidoActualizado
      });
    }

    // 🆕 FASE 3: catálogo de notificaciones — evento "entregado"
    dispararEvento(empresa_id, 'entregado', { numero_pedido: pedidoActualizado.numero_pedido, pedido: pedidoActualizado });

    res.json(pedidoActualizado);
  } catch (error) {
    console.error("Error al finalizar entrega:", error.message);
    res.status(500).json({ error: 'Error interno al entregar el pedido.' });
  }
};

// 4. Obtener los viajes activos (Inyectando Contexto GPS)
exports.obtenerMisViajesActivos = async (req, res) => {
  const { repartidor_id } = req.params;
  const { empresa_id } = req;
  try {
    const query = `
      SELECT p.*,
             COALESCE(NULLIF(TRIM(p.cliente_nombre), ''), c.nombre) as cliente_nombre,
             COALESCE(NULLIF(p.cliente_telefono, ''), c.telefono::text) as cliente_telefono,
             conf.gps_ciudad_estado, conf.gps_direccion_local
      FROM pedidos p
      LEFT JOIN clientes c ON p.cliente_id = c.id AND c.empresa_id = p.empresa_id
      CROSS JOIN (SELECT gps_ciudad_estado, gps_direccion_local FROM configuracion WHERE empresa_id = $2) AS conf
      WHERE p.repartidor_id = $1
      AND p.estado_preparacion = 'En Camino'
      AND p.empresa_id = $2
      ORDER BY p.tiempo_salida_reparto DESC
    `;
    const result = await db.query(query, [repartidor_id, empresa_id]);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al obtener ruta activa:", error.message);
    res.status(500).json({ error: 'Error al obtener viajes activos.' });
  }
};

// =========================================================================
// 🛡️ LÓGICA DE AUDITORÍA Y LIQUIDACIÓN FINANCIERA
// =========================================================================

exports.obtenerRepartidoresAuditoria = async (req, res) => {
  const { empresa_id } = req;
  try {
    const query = `
      SELECT
      u.id,
      u.nombre,
      COUNT(p.id) as pedidos_pendientes,
      COALESCE(SUM(p.total), 0) as efectivo_acumulado
      FROM usuarios u
      INNER JOIN pedidos p ON u.id = p.repartidor_id AND p.empresa_id = u.empresa_id
      WHERE p.estado_preparacion = 'Entregado'
      AND p.metodo_pago = 'Efectivo'
      AND u.empresa_id = $1
      GROUP BY u.id, u.nombre
      HAVING COUNT(p.id) > 0
      ORDER BY efectivo_acumulado DESC
    `;
    const result = await db.query(query, [empresa_id]);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al obtener auditoría de repartidores:", error.message);
    res.status(500).json({ error: 'Error al obtener pool de repartidores para auditoría.' });
  }
};

exports.obtenerPedidosAuditoria = async (req, res) => {
  const { repartidor_id } = req.params;
  const { empresa_id } = req;
  try {
    const query = `
      SELECT id, numero_pedido, total, metodo_pago, tiempo_entregado
      FROM pedidos
      WHERE repartidor_id = $1
      AND estado_preparacion = 'Entregado'
      AND metodo_pago = 'Efectivo'
      AND empresa_id = $2
      ORDER BY tiempo_entregado ASC
    `;
    const result = await db.query(query, [repartidor_id, empresa_id]);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al obtener pedidos para auditoría:", error.message);
    res.status(500).json({ error: 'Error al obtener desglose de órdenes.' });
  }
};

exports.liquidarAuditoria = async (req, res) => {
  const { empresa_id } = req;
  const { repartidor_id, pedido_ids, monto_liquidado } = req.body;
  
  if (!repartidor_id || !pedido_ids || pedido_ids.length === 0) {
    return res.status(400).json({ error: 'Faltan datos requeridos para la liquidación.' });
  }
  
  try {
    await db.query('BEGIN');
    
    // 🔒 Patrón 9 (variante masiva) corregido: AND empresa_id = $3 evita liquidar
    // pedidos de efectivo de otro negocio aunque los IDs coincidan tras la migración.
    const updateQuery = `
      UPDATE pedidos
      SET estado_preparacion = 'Liquidado'
      WHERE repartidor_id = $1
      AND id = ANY($2::int[])
      AND estado_preparacion = 'Entregado'
      AND empresa_id = $3
      RETURNING id
    `;
    
    const result = await db.query(updateQuery, [repartidor_id, pedido_ids, empresa_id]);
    
    await db.query('COMMIT');
    
    res.json({
      mensaje: 'Liquidación procesada con éxito',
      pedidos_procesados: result.rows.length,
      monto_asentado: monto_liquidado
    });
  } catch (error) {
    await db.query('ROLLBACK');
    console.error("Error crítico en liquidación:", error.message);
    res.status(500).json({ error: 'Error al procesar la conciliación financiera.' });
  }
};

// 8. 👇 HISTORIAL CON CONTEXTO GPS INYECTADO
exports.obtenerHistorialRepartidor = async (req, res) => {
  const { repartidor_id } = req.params;
  const { empresa_id } = req;
  try {
    const query = `
      SELECT p.*,
             COALESCE(NULLIF(TRIM(p.cliente_nombre), ''), c.nombre) as cliente_nombre,
             COALESCE(NULLIF(p.cliente_telefono, ''), c.telefono::text) as cliente_telefono,
             conf.gps_ciudad_estado
      FROM pedidos p
      LEFT JOIN clientes c ON p.cliente_id = c.id AND c.empresa_id = p.empresa_id
      CROSS JOIN (SELECT gps_ciudad_estado FROM configuracion WHERE empresa_id = $2) AS conf
      WHERE p.repartidor_id = $1
      AND p.estado_preparacion IN ('Entregado', 'Liquidado')
      AND DATE(p.tiempo_entregado) = CURRENT_DATE
      AND p.empresa_id = $2
      ORDER BY p.tiempo_entregado DESC
    `;
    const result = await db.query(query, [repartidor_id, empresa_id]);
    res.json(result.rows);
  } catch (error) {
    console.error("Error al obtener historial del repartidor:", error.message);
    res.status(500).json({ error: 'Error al obtener historial.' });
  }
};