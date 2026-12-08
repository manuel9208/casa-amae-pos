/**
 * Si llega alerta_cocina la actualiza; si no, solo consulta el pedido.
 * Devuelve el pedido o null si no existe en la empresa.
 */
const PedidoAlertaRepository = require('../../repositories/pedidoAlerta.repository');

const PedidoAlertaService = {
    async actualizarAlerta({ empresaId, pedidoId, alertaCocina }) {
        if (alertaCocina !== undefined) {
            return PedidoAlertaRepository.actualizar({ empresaId, pedidoId, alertaCocina });
        }
        return PedidoAlertaRepository.obtenerPorId({ empresaId, pedidoId });
    }
};

module.exports = PedidoAlertaService;