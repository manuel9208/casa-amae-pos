const PedidoConsultaRepository = require('../../repositories/pedidoConsulta.repository');

const PedidoConsultaService = {
    obtenerPedidosHoy({ empresaId }) {
        return PedidoConsultaRepository.obtenerPedidosHoy({ empresaId });
    },
    obtenerHistorialAuditoria({ empresaId, periodo, fecha }) {
        return PedidoConsultaRepository.obtenerHistorialAuditoria({ empresaId, periodo, fecha });
    },
    obtenerPedidosCliente({ empresaId, clienteId }) {
        return PedidoConsultaRepository.obtenerPedidosCliente({ empresaId, clienteId });
    }
};

module.exports = PedidoConsultaService;