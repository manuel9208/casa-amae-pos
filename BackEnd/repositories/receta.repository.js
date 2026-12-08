/**
 * BackEnd/repositories/receta.repository.js
 * Descuentos usados por "agregar platillos a un pedido". El SQL vive en ./sql/explosionReceta.js.
 * Regla: empresaId es obligatorio en cada función.
 */
const { SQL_DESCONTAR_PLATILLO, SQL_DESCONTAR_INGREDIENTE } = require('./sql/explosionReceta');

const exigirEmpresa = (empresaId) => {
    if (empresaId === undefined || empresaId === null || empresaId === '') {
        throw new Error('[receta.repository] empresaId es obligatorio');
    }
};

exports.descontarPlatillo = async (client, { empresaId, productoId, lotes, variaciones, esParaLlevar, omitidos }) => {
    exigirEmpresa(empresaId);
    const arrayOmitidos = omitidos && omitidos.length > 0 ? omitidos : [];
    await client.query(SQL_DESCONTAR_PLATILLO, [lotes, productoId, variaciones, esParaLlevar, arrayOmitidos, empresaId]);
};

exports.descontarExtra = async (client, { empresaId, ingredienteId, cantidad, esParaLlevar }) => {
    exigirEmpresa(empresaId);
    await client.query(SQL_DESCONTAR_INGREDIENTE, [cantidad, ingredienteId, esParaLlevar, empresaId]);
};

/** ¿La opción de grupo ya es un insumo de la receta base? (evita doble descuento) */
exports.opcionYaEnRecetaBase = async (client, { empresaId, productoId, variaciones, nombre }) => {
    exigirEmpresa(empresaId);
    const res = await client.query(
        `SELECT 1 FROM recetas r
         JOIN insumos i2 ON r.insumo_id = i2.id AND i2.empresa_id = $4
         WHERE r.producto_id = $1
           AND r.empresa_id = $4
           AND (r.sabor_nombre IS NULL OR LOWER(TRIM(r.sabor_nombre)) = ANY($2::text[]))
           AND LOWER(TRIM(i2.nombre)) = LOWER(TRIM($3))
         LIMIT 1`,
        [productoId, variaciones, nombre, empresaId]
    );
    return res.rows.length > 0;
};

/** Busca el ingrediente del catálogo por nombre + clasificación */
exports.buscarIngredienteCatalogo = async (client, { empresaId, nombre, categoria }) => {
    exigirEmpresa(empresaId);
    const res = await client.query(
        `SELECT ci.id FROM catalogo_ingredientes ci
         JOIN clasificaciones c ON ci.clasificacion_id = c.id AND c.empresa_id = $3
         WHERE LOWER(TRIM(ci.nombre)) = LOWER(TRIM($1))
           AND LOWER(TRIM(c.nombre)) = LOWER(TRIM($2))
           AND ci.empresa_id = $3
         LIMIT 1`,
        [nombre, categoria, empresaId]
    );
    return res.rows[0] || null;
};