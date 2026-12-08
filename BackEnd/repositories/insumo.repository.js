/**
 * Repositorio de insumos y explosión de recetas.
 * El SQL de explosión vive en ./sql/explosionReceta.js (una sola fuente).
 * Todos los métodos exigen empresaId y client (transacción abierta por el service).
 */
const {
    SQL_DESCONTAR_PLATILLO, SQL_DESCONTAR_INGREDIENTE,
    SQL_DEVOLVER_PLATILLO, SQL_DEVOLVER_INGREDIENTE
} = require('./sql/explosionReceta');

const exigir = (empresaId, client) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    if (!client) throw new Error('client es obligatorio');
};

const InsumoRepository = {
    /** Resta stock de un insumo puntual (empaques globales). */
    async descontarStock({ empresaId, client, insumoId, cantidad }) {
        exigir(empresaId, client);
        const res = await client.query(
            'UPDATE insumos SET stock_actual = stock_actual - $1 WHERE id = $2 AND empresa_id = $3',
            [cantidad, insumoId, empresaId]
        );
        return res.rowCount;
    },

    /** Suma stock a un insumo puntual (devolución de empaques globales al cancelar). */
    async devolverStock({ empresaId, client, insumoId, cantidad }) {
        exigir(empresaId, client);
        const res = await client.query(
            'UPDATE insumos SET stock_actual = stock_actual + $1 WHERE id = $2 AND empresa_id = $3',
            [cantidad, insumoId, empresaId]
        );
        return res.rowCount;
    },

    /** Empaques globales aplicables. Si el pedido es local, excluye los "solo llevando". */
    async obtenerEmpaquesGlobales({ empresaId, client, esParaLlevar }) {
        exigir(empresaId, client);
        const res = await client.query(`
            SELECT id, regla_empaque_global, stock_actual, insumos_sustitutos
            FROM insumos
            WHERE es_empaque_global = true AND empresa_id = $2
            AND (descontar_solo_llevando = false OR (descontar_solo_llevando = true AND $1 = true))
        `, [esParaLlevar, empresaId]);
        return res.rows;
    },

    /** Explota la receta del platillo (bases multinivel desde sub_recetas) y descuenta. */
    async descontarPorRecetaProducto({ empresaId, client, productoId, lotes, variaciones, esParaLlevar, omitidos }) {
        exigir(empresaId, client);
        const arrayOmitidos = omitidos && omitidos.length > 0 ? omitidos : [];
        await client.query(SQL_DESCONTAR_PLATILLO, [lotes, productoId, variaciones, esParaLlevar, arrayOmitidos, empresaId]);
    },

    /** ¿El insumo (por nombre) ya está en la receta base/variación? Evita doble descuento. */
    async productoTieneInsumoEnReceta({ empresaId, client, productoId, variaciones, nombreInsumo }) {
        exigir(empresaId, client);
        const res = await client.query(
            `SELECT 1 FROM recetas r
             JOIN insumos i2 ON r.insumo_id = i2.id AND i2.empresa_id = $4
             WHERE r.producto_id = $1
             AND r.empresa_id = $4
             AND (r.sabor_nombre IS NULL OR LOWER(TRIM(r.sabor_nombre)) = ANY($2::text[]))
             AND LOWER(TRIM(i2.nombre)) = LOWER(TRIM($3))
             LIMIT 1`,
            [productoId, variaciones, nombreInsumo, empresaId]
        );
        return res.rows.length > 0;
    },

    /** Busca un ingrediente del catálogo por nombre dentro de la clasificación del platillo. */
    async buscarIngredienteCatalogo({ empresaId, client, nombre, categoria }) {
        exigir(empresaId, client);
        const res = await client.query(
            `SELECT ci.id FROM catalogo_ingredientes ci
             JOIN clasificaciones c ON ci.clasificacion_id = c.id AND c.empresa_id = $3
             WHERE LOWER(TRIM(ci.nombre)) = LOWER(TRIM($1))
             AND LOWER(TRIM(c.nombre)) = LOWER(TRIM($2))
             AND ci.empresa_id = $3
             LIMIT 1`,
            [nombre, categoria, empresaId]
        );
        return res.rows.length > 0 ? res.rows[0].id : null;
    },

    /** Explota la receta de un extra y descuenta. */
    async descontarPorIngrediente({ empresaId, client, ingredienteId, cantidad, esParaLlevar }) {
        exigir(empresaId, client);
        await client.query(SQL_DESCONTAR_INGREDIENTE, [cantidad, ingredienteId, esParaLlevar, empresaId]);
    },

    /** REVERSA de descontarPorRecetaProducto (cancelación). */
    async devolverPorRecetaProducto({ empresaId, client, productoId, lotes, variaciones, omitidos, esParaLlevar = null }) {
        exigir(empresaId, client);
        const arrayOmitidos = omitidos && omitidos.length > 0 ? omitidos : [];
        await client.query(SQL_DEVOLVER_PLATILLO, [lotes, productoId, variaciones, arrayOmitidos, empresaId, esParaLlevar]);
    },

    /** REVERSA de descontarPorIngrediente (cancelación de extras). */
    async devolverPorIngrediente({ empresaId, client, ingredienteId, cantidad, esParaLlevar = null }) {
        exigir(empresaId, client);
        await client.query(SQL_DEVOLVER_INGREDIENTE, [cantidad, ingredienteId, empresaId, esParaLlevar]);
    }
};

module.exports = InsumoRepository;