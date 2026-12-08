// BackEnd/repositories/pedidoAgregarItems.repository.js
const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('empresaId es obligatorio');
};

const PedidoAgregarItemsRepository = {
  // FOR UPDATE: dos "agregar" simultáneos al mismo pedido se ponen en fila.
  async obtenerPedidoBloqueado({ empresaId, client, pedidoId }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      'SELECT * FROM pedidos WHERE id = $1 AND empresa_id = $2 FOR UPDATE',
      [pedidoId, empresaId]
    );
    return res.rows[0] || null;
  },

  async obtenerEstadoMesa({ empresaId, client, numeroMesa }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      'SELECT estado FROM mesas WHERE numero_mesa = $1 AND empresa_id = $2',
      [numeroMesa, empresaId]
    );
    return res.rows.length === 0 ? null : res.rows[0].estado;
  },

  async obtenerPedidosIncluidosEnCortes({ empresaId, client }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      'SELECT pedidos_incluidos FROM historico_cortes WHERE empresa_id = $1',
      [empresaId]
    );
    return res.rows;
  },

  async actualizarCarritoYCobro({ empresaId, client, pedidoId, carrito, total, estado, metodoPago, pagosMixtos }) {
    exigirEmpresa(empresaId);
    const res = await client.query(
      `UPDATE pedidos
       SET carrito = $1, total = $2, estado_preparacion = $3, metodo_pago = $4, pagos_mixtos = $5
       WHERE id = $6 AND empresa_id = $7
       RETURNING *`,
      [JSON.stringify(carrito), total, estado, metodoPago, pagosMixtos, pedidoId, empresaId]
    );
    return res.rows[0];
  }
};

module.exports = PedidoAgregarItemsRepository;