// BackEnd/repositories/mesa.repository.js
const ESTADOS_MESA = ['Libre', 'Ocupada', 'Por Pagar'];

const MesaRepository = {
    /**
     * Cambia el estado de una mesa. Con limpiarPedido=true también desenlaza el pedido actual.
     */
    async cambiarEstado({ empresaId, client, numeroMesa, estado, limpiarPedido = false }) {
        if (!empresaId) throw new Error('empresaId es obligatorio');
        if (!ESTADOS_MESA.includes(estado)) throw new Error(`Estado de mesa no permitido: ${estado}`);
        const sql = limpiarPedido
            ? 'UPDATE mesas SET estado = $1, pedido_actual_id = NULL WHERE numero_mesa = $2 AND empresa_id = $3'
            : 'UPDATE mesas SET estado = $1 WHERE numero_mesa = $2 AND empresa_id = $3';
        await client.query(sql, [estado, numeroMesa, empresaId]);
    }
};

module.exports = MesaRepository;