/**
 * Repositorio de la alerta de cocina de un pedido.
 * Solo SQL. Exige empresaId en cada consulta.
 */
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
};

const PedidoAlertaRepository = {
    async actualizar({ empresaId, pedidoId, alertaCocina }) {
        exigirEmpresa(empresaId);
        const res = await db.query(
            'UPDATE pedidos SET alerta_cocina = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *',
            [alertaCocina, pedidoId, empresaId]
        );
        return res.rows[0] || null;
    },

    async obtenerPorId({ empresaId, pedidoId }) {
        exigirEmpresa(empresaId);
        const res = await db.query(
            'SELECT * FROM pedidos WHERE id = $1 AND empresa_id = $2',
            [pedidoId, empresaId]
        );
        return res.rows[0] || null;
    }
};

module.exports = PedidoAlertaRepository;