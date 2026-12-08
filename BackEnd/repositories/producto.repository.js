// BackEnd/repositories/producto.repository.js
const exigirEmpresa = (empresaId) => {
    if (!empresaId) throw new Error('producto.repository: empresaId es obligatorio');
};

const ProductoRepository = {
    /**
     * Lee nombre/usa_stock/stock_preparado de un producto de ESTA empresa.
     * FOR UPDATE bloquea la fila hasta terminar la transacción.
     */
    async obtenerStockProducto({ client, empresaId, productoId }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            `SELECT nombre, usa_stock, stock_preparado
             FROM productos
             WHERE id = $1 AND empresa_id = $2
             FOR UPDATE`,
            [productoId, empresaId]
        );
        return res.rows[0] || null;
    },

    /** Datos del producto para descontar inventario (con bloqueo de fila) */
    async obtenerDatosParaDescuento({ client, empresaId, productoId }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            'SELECT nombre, rendimiento, stock_preparado, usa_stock FROM productos WHERE id = $1 AND empresa_id = $2 FOR UPDATE',
            [productoId, empresaId]
        );
        return res.rows[0] || null;
    },

    /** Descuenta piezas de un producto con stock preparado (refrescos, postres) */
    async descontarStockPreparado({ client, empresaId, productoId, cantidad }) {
        exigirEmpresa(empresaId);
        await client.query(
            'UPDATE productos SET stock_preparado = stock_preparado - $1 WHERE id = $2 AND empresa_id = $3',
            [cantidad, productoId, empresaId]
        );
    }
};

module.exports = ProductoRepository;