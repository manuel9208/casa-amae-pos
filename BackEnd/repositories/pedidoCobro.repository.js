// BackEnd/repositories/pedidoCobro.repository.js
const PedidoCobroRepository = {
  // FOR UPDATE: dos cobros simultáneos del mismo pedido se ponen en fila (no se cobra dos veces).
  async obtenerParaCobro({ empresaId, client, pedidoId }) {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    if (!client) throw new Error('client es obligatorio');
    const res = await client.query(
      `SELECT id, numero_pedido, estado_preparacion, estado_pago, metodo_pago, total,
              descuento_puntos, cliente_id, mesa, tipo_consumo
       FROM pedidos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
      [pedidoId, empresaId]
    );
    return res.rows[0] || null;
  }
};

module.exports = PedidoCobroRepository;