// BackEnd/repositories/sql/explosionReceta.js
// ÚNICA fuente del SQL que "explota" recetas multinivel hasta los insumos base.
// Modelo: recetas.sub_producto_id -> sub_recetas.id
//         las líneas de una base son recetas.sub_receta_id = <id de la base>
// Los fragmentos son fijos (nunca texto del cliente). Todo filtra por empresa.

const PROFUNDIDAD_MAX = 10; // tope anti-bucles (base dentro de base...)

const cteExplosion = ({ pFactor, pEmpresa, joinsAncla = '', filtroAncla }) => `
WITH RECURSIVE Explosion AS (
    SELECT r.insumo_id, r.sub_producto_id,
           (r.cantidad_usada::numeric * $${pFactor}::numeric) AS qty_factor,
           1 AS nivel
    FROM recetas r
    ${joinsAncla}
    WHERE r.empresa_id = $${pEmpresa}
      AND ${filtroAncla}
    UNION ALL
    SELECT r.insumo_id, r.sub_producto_id,
           ((e.qty_factor / COALESCE(NULLIF(sr.rendimiento::numeric, 0), 1)) * r.cantidad_usada::numeric)::numeric,
           e.nivel + 1
    FROM Explosion e
    JOIN sub_recetas sr ON sr.id = e.sub_producto_id AND sr.empresa_id = $${pEmpresa}
    JOIN recetas r ON r.sub_receta_id = sr.id AND r.empresa_id = $${pEmpresa}
    WHERE e.nivel < ${PROFUNDIDAD_MAX}
)`;

// Ancla de platillo: respeta sabores (variaciones) y omitidos ("Sin X"), ahora también para bases
const anclaPlatillo = ({ pProducto, pVariaciones, pOmitidos, pEmpresa }) => ({
  joinsAncla: `
    LEFT JOIN insumos ibase ON ibase.id = r.insumo_id AND ibase.empresa_id = $${pEmpresa}
    LEFT JOIN sub_recetas sbase ON sbase.id = r.sub_producto_id AND sbase.empresa_id = $${pEmpresa}`,
  filtroAncla: `r.producto_id = $${pProducto}
      AND (r.sabor_nombre IS NULL OR LOWER(TRIM(r.sabor_nombre)) = ANY($${pVariaciones}::text[]))
      AND (
          array_length($${pOmitidos}::text[], 1) IS NULL
          OR NOT (REGEXP_REPLACE(LOWER(TRIM(COALESCE(ibase.nombre, sbase.nombre, ''))), '\\s+', ' ', 'g') = ANY($${pOmitidos}::text[]))
      )`
});

// Descuento con reglas de "solo llevando" y sustitutos (ventas)
const tramoDescontar = (pLlevar, pEmpresa) => `
Requeridos AS (
    SELECT e.insumo_id, SUM(e.qty_factor) AS total_descontar
    FROM Explosion e
    LEFT JOIN insumos i_check ON e.insumo_id = i_check.id AND i_check.empresa_id = $${pEmpresa}
    WHERE e.insumo_id IS NOT NULL
      AND (i_check.descontar_solo_llevando = false OR (i_check.descontar_solo_llevando = true AND $${pLlevar} = true))
    GROUP BY e.insumo_id
),
MapeoSustitutos AS (
    SELECT
        CASE
            WHEN i.stock_actual <= 0 AND i.insumos_sustitutos IS NOT NULL AND jsonb_array_length(i.insumos_sustitutos) > 0
                THEN i.insumos_sustitutos
            ELSE jsonb_build_array(i.id)
        END AS array_ids,
        r.total_descontar
    FROM Requeridos r
    JOIN insumos i ON r.insumo_id = i.id AND i.empresa_id = $${pEmpresa}
),
TotalesFinales AS (
    SELECT CAST(jsonb_array_elements_text(array_ids) AS INTEGER) AS final_insumo_id, SUM(total_descontar) AS qty
    FROM MapeoSustitutos GROUP BY final_insumo_id
)
UPDATE insumos i SET stock_actual = i.stock_actual - t.qty
FROM TotalesFinales t WHERE i.id = t.final_insumo_id AND i.empresa_id = $${pEmpresa};`;

// Devolución (cancelaciones). esParaLlevar null = sin filtro. No usa sustitutos (igual que antes).
const tramoDevolver = (pLlevar, pEmpresa) => `
UPDATE insumos i SET stock_actual = i.stock_actual + calc.total_devolver
FROM (
    SELECT e.insumo_id, SUM(e.qty_factor) AS total_devolver
    FROM Explosion e
    LEFT JOIN insumos i_check ON e.insumo_id = i_check.id AND i_check.empresa_id = $${pEmpresa}
    WHERE e.insumo_id IS NOT NULL
      AND (
          $${pLlevar}::boolean IS NULL
          OR i_check.descontar_solo_llevando = false
          OR (i_check.descontar_solo_llevando = true AND $${pLlevar}::boolean = true)
      )
    GROUP BY e.insumo_id
) calc
WHERE i.id = calc.insumo_id AND i.empresa_id = $${pEmpresa};`;

// Resta directa (mermas: sin sustitutos ni filtro de llevar, igual que antes)
const tramoRestar = (pEmpresa) => `
UPDATE insumos i SET stock_actual = i.stock_actual - calc.total
FROM (
    SELECT insumo_id, SUM(qty_factor) AS total FROM Explosion WHERE insumo_id IS NOT NULL GROUP BY insumo_id
) calc
WHERE i.id = calc.insumo_id AND i.empresa_id = $${pEmpresa};`;

// $1 lotes, $2 producto, $3 variaciones, $4 esParaLlevar, $5 omitidos, $6 empresa
const SQL_DESCONTAR_PLATILLO = `${cteExplosion({ pFactor: 1, pEmpresa: 6, ...anclaPlatillo({ pProducto: 2, pVariaciones: 3, pOmitidos: 5, pEmpresa: 6 }) })},
${tramoDescontar(4, 6)}`;

// $1 cantidad, $2 ingrediente, $3 esParaLlevar, $4 empresa
const SQL_DESCONTAR_INGREDIENTE = `${cteExplosion({ pFactor: 1, pEmpresa: 4, filtroAncla: 'r.ingrediente_id = $2' })},
${tramoDescontar(3, 4)}`;

// $1 factor, $2 producto, $3 variaciones, $4 omitidos, $5 empresa, $6 esParaLlevar
const SQL_DEVOLVER_PLATILLO = `${cteExplosion({ pFactor: 1, pEmpresa: 5, ...anclaPlatillo({ pProducto: 2, pVariaciones: 3, pOmitidos: 4, pEmpresa: 5 }) })}
${tramoDevolver(6, 5)}`;

// $1 cantidad, $2 ingrediente, $3 empresa, $4 esParaLlevar
const SQL_DEVOLVER_INGREDIENTE = `${cteExplosion({ pFactor: 1, pEmpresa: 3, filtroAncla: 'r.ingrediente_id = $2' })}
${tramoDevolver(4, 3)}`;

// $1 lotes, $2 producto, $3 empresa (merma de platillo: todas sus líneas, como antes)
const SQL_MERMA_PLATILLO = `${cteExplosion({ pFactor: 1, pEmpresa: 3, filtroAncla: 'r.producto_id = $2' })}
${tramoRestar(3)}`;

// $1 lotes, $2 sub_receta, $3 empresa
const SQL_MERMA_SUBRECETA = `${cteExplosion({ pFactor: 1, pEmpresa: 3, filtroAncla: 'r.sub_receta_id = $2' })}
${tramoRestar(3)}`;

module.exports = {
  PROFUNDIDAD_MAX,
  SQL_DESCONTAR_PLATILLO, SQL_DESCONTAR_INGREDIENTE,
  SQL_DEVOLVER_PLATILLO, SQL_DEVOLVER_INGREDIENTE,
  SQL_MERMA_PLATILLO, SQL_MERMA_SUBRECETA
};