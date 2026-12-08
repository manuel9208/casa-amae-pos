// BackEnd/repositories/historicoCortes.repository.js
const exigirEmpresa = (empresaId) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
};

const HistoricoCortesRepository = {
    /**
     * ¿El pedido ya forma parte de algún corte de caja de esta empresa?
     */
    async pedidoIncluidoEnCorte({ empresaId, client, pedidoId }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            'SELECT pedidos_incluidos FROM historico_cortes WHERE empresa_id = $1',
            [empresaId]
        );
        return res.rows.some((row) => {
            try {
                const inc = typeof row.pedidos_incluidos === 'string'
                    ? JSON.parse(row.pedidos_incluidos)
                    : row.pedidos_incluidos;
                return Array.isArray(inc) && inc.map(String).includes(String(pedidoId));
            } catch (e) { return false; }
        });
    }
};

module.exports = HistoricoCortesRepository;