/**
 * Repositorio de puntos de lealtad y cupones.
 * Solo SQL: las fórmulas (cuántos puntos se ganan) van en el service/calculos.
 * Todas las consultas exigen empresaId. `client` es opcional:
 *  - con client  -> corre dentro de la transacción abierta
 *  - sin client  -> usa el pool (para lo que hoy ocurre después del COMMIT)
 */
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
};
const ejecutor = (client) => client || db;

const PuntosCuponesRepository = {

    /**
     * Canje de puntos al crear pedido. ATÓMICO: solo descuenta si alcanza el saldo.
     * Devuelve true si descontó, false si el saldo no alcanzaba.
     * (misma query de crearPedido)
     */
    async descontarPuntosSiAlcanza({ empresaId, clienteId, puntos, client }) {
        exigirEmpresa(empresaId);
        const res = await ejecutor(client).query(
            'UPDATE clientes SET puntos = puntos - $1 WHERE id = $2 AND empresa_id = $3 AND puntos >= $1 RETURNING id',
            [puntos, clienteId, empresaId]
        );
        return res.rows.length > 0;
    },

    /**
     * Suma (delta > 0) o resta (delta < 0) puntos SIN validar saldo.
     * Sirve para: acumular puntos ganados y para el ajuste de actualizarPedido
     * (allí delta = -(puntosNuevos - puntosAnteriores)).
     */
    async ajustarPuntos({ empresaId, clienteId, delta, client }) {
        exigirEmpresa(empresaId);
        await ejecutor(client).query(
            'UPDATE clientes SET puntos = puntos + $1 WHERE id = $2 AND empresa_id = $3',
            [delta, clienteId, empresaId]
        );
    },

    /**
     * Configuración del programa de puntos (puntos_activos, puntos_porcentaje, puntos_valor_peso).
     * Devuelve la fila o null si la empresa no tiene configuración.
     */
    async obtenerConfigPuntos({ empresaId, client }) {
        exigirEmpresa(empresaId);
        const res = await ejecutor(client).query(
            'SELECT puntos_activos, puntos_porcentaje, puntos_valor_peso FROM configuracion WHERE empresa_id = $1',
            [empresaId]
        );
        return res.rows[0] || null;
    },

    /**
     * Banderas genera_puntos del producto y de su clasificación.
     * Devuelve { p_genera, c_genera } o null si el producto no existe en la empresa.
     */
    async obtenerGeneraPuntos({ empresaId, productoId, client }) {
        exigirEmpresa(empresaId);
        const res = await ejecutor(client).query(
            `SELECT p.genera_puntos AS p_genera, c.genera_puntos AS c_genera
             FROM productos p
             LEFT JOIN clasificaciones c ON p.categoria = c.nombre AND c.empresa_id = $2
             WHERE p.id = $1 AND p.empresa_id = $2`,
            [productoId, empresaId]
        );
        return res.rows[0] || null;
    },

    /**
     * Suma 1 al uso del cupón (crearPedido y actualizarPedido).
     */
    async incrementarUsoCupon({ empresaId, codigo, client }) {
        exigirEmpresa(empresaId);
        await ejecutor(client).query(
            'UPDATE cupones SET usos_actuales = COALESCE(usos_actuales, 0) + 1 WHERE codigo = $1 AND empresa_id = $2',
            [codigo, empresaId]
        );
    }
};

module.exports = PuntosCuponesRepository;