// BackEnd/repositories/inventarioReversa.repository.js
// Devolución de inventario (cancelaciones). Espejo de los descuentos; SQL en ./sql/explosionReceta.js.

const { SQL_DEVOLVER_PLATILLO, SQL_DEVOLVER_INGREDIENTE } = require('./sql/explosionReceta');

const exigir = (empresaId, client) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    if (!client) throw new Error('client es obligatorio');
};

const InventarioReversaRepository = {
    async obtenerProducto({ empresaId, client, productoId }) {
        exigir(empresaId, client);
        const res = await client.query(
            'SELECT usa_stock, rendimiento FROM productos WHERE id = $1 AND empresa_id = $2',
            [productoId, empresaId]
        );
        return res.rows[0] || null;
    },

    async devolverStockPreparado({ empresaId, client, productoId, cantidad }) {
        exigir(empresaId, client);
        await client.query(
            'UPDATE productos SET stock_preparado = stock_preparado + $1, disponible = true WHERE id = $2 AND empresa_id = $3',
            [cantidad, productoId, empresaId]
        );
    },

    async devolverPorRecetaProducto({ empresaId, client, productoId, factor, variaciones, omitidos, esParaLlevar = null }) {
        exigir(empresaId, client);
        const arrayOmitidos = Array.isArray(omitidos) ? omitidos : [];
        await client.query(SQL_DEVOLVER_PLATILLO, [factor, productoId, variaciones, arrayOmitidos, empresaId, esParaLlevar]);
    },

    async devolverPorIngrediente({ empresaId, client, ingredienteId, cantidad, esParaLlevar = null }) {
        exigir(empresaId, client);
        await client.query(SQL_DEVOLVER_INGREDIENTE, [cantidad, ingredienteId, empresaId, esParaLlevar]);
    }
};

module.exports = InventarioReversaRepository;