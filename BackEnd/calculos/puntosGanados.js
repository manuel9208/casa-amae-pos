// BackEnd/calculos/puntosGanados.js
// Fórmula de puntos de lealtad ganados (pura). Reutilizable por crearPedido más adelante.

const puntosActivos = (config) =>
    config.puntos_activos === true || config.puntos_activos === 'true' || config.puntos_activos === undefined;

/**
 * @param {Array}  carrito
 * @param {Map}    generaPuntosPorId  id de producto -> false si NO genera puntos (ausente = sí genera)
 * @param {Object} config             fila de configuracion
 * @param {number} descuentoPuntos    puntos ya canjeados en el pedido
 */
const calcularPuntosGanados = ({ carrito, generaPuntosPorId, config, descuentoPuntos }) => {
    const porcentaje = config.puntos_porcentaje !== undefined ? Number(config.puntos_porcentaje) : 10;
    const valorPeso = config.puntos_valor_peso !== undefined ? Number(config.puntos_valor_peso) : 1;

    let totalElegible = 0;
    for (const item of (carrito || [])) {
        const genera = !(item.id && generaPuntosPorId.get(item.id) === false);
        if (genera) totalElegible += Number(item.precioFinal || 0) * Number(item.cantidad || 1);
    }

    // Lo pagado con puntos no genera puntos nuevos
    totalElegible -= (Number(descuentoPuntos) || 0) * valorPeso;
    if (totalElegible < 0) totalElegible = 0;

    return Math.floor(totalElegible * (porcentaje / 100));
};

module.exports = { puntosActivos, calcularPuntosGanados };