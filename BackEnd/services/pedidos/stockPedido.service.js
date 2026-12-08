// BackEnd/services/pedidos/stockPedido.service.js
const productoRepo = require('../../repositories/producto.repository');
const ErrorNegocio = require('../../utils/errorNegocio');

/**
 * Suma la cantidad pedida por producto: { [producto_id]: cantidad }
 */
const calcularCantidadesRequeridas = (items = []) => {
    const cantRequerida = {};
    for (const item of items) {
        const pId = item.producto_id || item.id;
        if (pId && !isNaN(parseInt(pId))) {
            const cleanId = parseInt(pId);
            cantRequerida[cleanId] = (cantRequerida[cleanId] || 0) + (parseInt(item.cantidad) || 1);
        }
    }
    return cantRequerida;
};

/**
 * Valida el stock preparado de los productos que usan stock.
 * Lanza ErrorNegocio(400) si no alcanza. NO hace ROLLBACK: lo hace quien orquesta.
 * Sirve para crearPedido y para agregarItemsAPedido (misma regla, un solo lugar).
 */
const validarStockPreparado = async (client, empresa_id, items) => {
    const cantRequerida = calcularCantidadesRequeridas(items);

    for (const [pId, cant] of Object.entries(cantRequerida)) {
        const row = await productoRepo.obtenerStockProducto({ client, empresaId: empresa_id, productoId: pId });
        if (!row) continue;

        const usaStock = row.usa_stock === true || String(row.usa_stock) === 'true';
        if (!usaStock) continue;

        const stockActual = parseInt(row.stock_preparado) || 0;
        if (stockActual < cant) {
            throw new ErrorNegocio(
                `Stock insuficiente para "${row.nombre}". Solo quedan ${stockActual} unidades.`,
                400
            );
        }
    }
    return cantRequerida;
};

module.exports = { calcularCantidadesRequeridas, validarStockPreparado };