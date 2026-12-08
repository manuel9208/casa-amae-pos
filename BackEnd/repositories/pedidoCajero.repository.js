// BackEnd/repositories/pedidoCajero.repository.js
// Sella QUIÉN cobró y CUÁNDO. Solo la primera vez (cajero_id IS NULL): nadie puede reasignarlo.
// El cajero debe pertenecer a la MISMA empresa del pedido.

const sellarCobro = async ({ empresaId, client, pedidoId, cajeroId }) => {
  if (!empresaId) throw new Error('empresaId es obligatorio');
  if (!client) throw new Error('client (transacción) es obligatorio');

  const id = Number.parseInt(pedidoId, 10);
  const cajero = Number.parseInt(cajeroId, 10);
  if (!Number.isInteger(id) || !Number.isInteger(cajero)) return null;

  const r = await client.query(
    `UPDATE pedidos
        SET cajero_id = $1, cobrado_en = CURRENT_TIMESTAMP
      WHERE id = $2 AND empresa_id = $3
        AND cajero_id IS NULL
        AND EXISTS (SELECT 1 FROM usuarios u WHERE u.id = $1 AND u.empresa_id = $3)
      RETURNING cajero_id, cobrado_en`,
    [cajero, id, empresaId]
  );
  return r.rows[0] || null;
};

module.exports = { sellarCobro };