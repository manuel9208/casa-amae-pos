const db = require('../config/db');

// =========================================================
// AUTO-MIGRACIÓN DE BASE DE DATOS (Sub-Recetas)
// =========================================================
exports.inicializarTablasRecetas = async () => {
  try {
    // 1. Creamos la tabla independiente para las preparaciones base
    await db.query(`
      CREATE TABLE IF NOT EXISTS sub_recetas (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(255) NOT NULL,
        categoria VARCHAR(100) DEFAULT 'Base',
        rendimiento DECIMAL(10,3) DEFAULT 1,
        unidad_rendimiento VARCHAR(20) DEFAULT 'PZ',
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    
    // 2. Preparamos la tabla puente 'recetas' para que apunte a esta nueva tabla
    await db.query(`ALTER TABLE recetas ADD COLUMN IF NOT EXISTS sub_receta_id INTEGER;`).catch(()=>null);
    
    console.log("✅ Tabla de 'sub_recetas' y relaciones verificadas/creadas en la BD.");
  } catch (error) {
    console.error("❌ Error al inicializar sub-recetas:", error);
  }
};

exports.obtenerReceta = async (req, res) => {
    const { producto_id } = req.params; // Puede ser un producto_id, ingrediente_id o sub_receta_id según el modo/origen
    const modo = req.query.modo || 'platillos';

    // Lista blanca: la columna nunca sale de texto libre del cliente
    let colFiltro = modo === 'extras' ? 'ingrediente_id' : 'producto_id';
    if (req.query.origen === 'sub_receta') colFiltro = 'sub_receta_id';

    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        // 🆕 OPCIÓN B: recetas.sub_producto_id apunta a sub_recetas.id.
        // Las bases no llevan empaques (no tienen "opciones"): su costo = solo insumos (incluye bases anidadas).
        const query = `
        WITH RECURSIVE Explosion AS (
            SELECT
                r.sub_receta_id AS root_sub_receta_id,
                r.insumo_id,
                r.sub_producto_id,
                r.cantidad_usada::numeric AS qty_factor
            FROM recetas r
            WHERE r.sub_receta_id IN (
                SELECT sub_producto_id FROM recetas
                WHERE ${colFiltro} = $1 AND sub_producto_id IS NOT NULL AND empresa_id = $2
            )
            AND r.empresa_id = $2
            UNION ALL
            SELECT
                e.root_sub_receta_id,
                r.insumo_id,
                r.sub_producto_id,
                ((e.qty_factor / COALESCE(NULLIF(sr.rendimiento::numeric, 0), 1)) * r.cantidad_usada::numeric)::numeric
            FROM Explosion e
            JOIN sub_recetas sr ON e.sub_producto_id = sr.id AND sr.empresa_id = $2
            JOIN recetas r ON r.sub_receta_id = sr.id AND r.empresa_id = $2
            WHERE e.sub_producto_id IS NOT NULL
        ),
        CostoTotalSubrecetas AS (
            SELECT
                e.root_sub_receta_id AS sub_receta_id,
                COALESCE(SUM(
                    ((i.costo_presentacion::numeric / COALESCE(NULLIF(i.cantidad_presentacion::numeric, 0), 1))
                      / COALESCE(NULLIF(i.factor_rendimiento::numeric, 0), 1)) * e.qty_factor
                ), 0) AS costo_total_bruto
            FROM Explosion e
            JOIN insumos i ON e.insumo_id = i.id AND i.empresa_id = $2
            GROUP BY e.root_sub_receta_id
        )
        SELECT r.id, r.producto_id, r.sub_receta_id, r.cantidad_usada, r.sabor_nombre, r.ingrediente_id,
        r.insumo_id, i.nombre AS insumo_nombre, i.unidad_medida,
        i.costo_presentacion, i.cantidad_presentacion, i.factor_rendimiento, i.tipo_rendimiento,
        r.sub_producto_id, sr.nombre AS sub_producto_nombre, sr.rendimiento AS sub_producto_rendimiento,
        sr.unidad_rendimiento AS sub_producto_unidad,
        ((i.costo_presentacion::numeric / COALESCE(NULLIF(i.cantidad_presentacion::numeric, 0), 1)) / COALESCE(NULLIF(i.factor_rendimiento::numeric, 0), 1)) AS costo_unitario_real,
        (SELECT ca.costo_total_bruto / COALESCE(NULLIF(sr.rendimiento::numeric, 0), 1)
           FROM CostoTotalSubrecetas ca
          WHERE ca.sub_receta_id = r.sub_producto_id) AS costo_subreceta
        FROM recetas r
        LEFT JOIN insumos i ON r.insumo_id = i.id AND i.empresa_id = $2
        LEFT JOIN sub_recetas sr ON r.sub_producto_id = sr.id AND sr.empresa_id = $2
        WHERE r.${colFiltro} = $1 AND r.empresa_id = $2
        `; // 🔒 FILTRO EMPRESA en todos los niveles

        const result = await db.query(query, [producto_id, empresaId]);
        res.json(result.rows);
    } catch (error) {
        console.error("Error al obtener receta:", error);
        res.status(500).json({ error: 'Error al obtener receta', detalle: error.message });
    }
};

exports.agregarInsumoReceta = async (req, res) => {
    // 👇 Recibimos los nuevos campos híbridos + sub_receta_id (dueño = Base/Sub-Receta independiente)
    const { producto_id, sub_receta_id, ingrediente_id, sabor_nombre, insumo_id, sub_producto_id, cantidad_usada } = req.body;
    const empresaId = req.empresa_id; // 🆕 TENANT

    try {
        // 🛡️ OPCIÓN B: sub_producto_id es una BASE (tabla sub_recetas)
        if (sub_producto_id) {
            // 1. La base debe existir y ser de ESTA empresa
            const baseCheck = await db.query('SELECT id FROM sub_recetas WHERE id = $1 AND empresa_id = $2', [sub_producto_id, empresaId]);
            if (baseCheck.rows.length === 0) {
                return res.status(400).json({ error: 'La sub-receta indicada no existe o no pertenece a tu negocio.' });
            }

            // 2. Anti-bucles: solo entre bases (A -> B -> A)
            if (sub_receta_id) {
                if (Number(sub_receta_id) === Number(sub_producto_id)) {
                    return res.status(400).json({ error: 'Una base no puede ser ingrediente de sí misma.' });
                }
                const checkBucleQuery = `
                WITH RECURSIVE Descendientes AS (
                    SELECT sub_producto_id FROM recetas
                    WHERE sub_receta_id = $1 AND sub_producto_id IS NOT NULL AND empresa_id = $3
                    UNION
                    SELECT r.sub_producto_id FROM recetas r
                    INNER JOIN Descendientes d ON r.sub_receta_id = d.sub_producto_id
                    WHERE r.sub_producto_id IS NOT NULL AND r.empresa_id = $3
                )
                SELECT 1 FROM Descendientes WHERE sub_producto_id = $2 LIMIT 1;
                `;
                const bucleCheck = await db.query(checkBucleQuery, [sub_producto_id, sub_receta_id, empresaId]);
                if (bucleCheck.rows.length > 0) {
                    return res.status(400).json({
                        error: 'Bucle detectado: esa base ya contiene (directa o indirectamente) a la base que estás editando.'
                    });
                }
            }
        }

        // 👇 Inserción de alta precisión con soporte para Sabores, Extras y Sub-Recetas (Bases)
        const result = await db.query(
            'INSERT INTO recetas (producto_id, sub_receta_id, ingrediente_id, sabor_nombre, insumo_id, sub_producto_id, cantidad_usada, empresa_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *', // 🆕 TENANT
            [producto_id || null, sub_receta_id || null, ingrediente_id || null, sabor_nombre || null, insumo_id || null, sub_producto_id || null, cantidad_usada, empresaId]
        );
        res.json(result.rows[0]);
    } catch (error) {
        console.error("Error al agregar a receta:", error);
        res.status(500).json({ error: 'Error al agregar el elemento a la receta.' });
    }
};

exports.eliminarInsumoReceta = async (req, res) => {
    const { id } = req.params;
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        await db.query('DELETE FROM recetas WHERE id = $1 AND empresa_id = $2', [id, empresaId]); // 🔒 FILTRO EMPRESA
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Error al eliminar item de receta' });
    }
};

exports.actualizarOpcionesProducto = async (req, res) => {
    const { id } = req.params;
    const { opciones } = req.body;
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const result = await db.query(
            'UPDATE productos SET opciones = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *', // 🔒 FILTRO EMPRESA
            [JSON.stringify(opciones), id, empresaId]
        );

        // 🔧 FIX: faltaba notificar — Caja/Kiosco no se enteraban en vivo de cambios
        // en personalización (igual patrón que crearProducto/actualizarProducto).
        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('catalogo_actualizado'); // 🔒 FILTRO EMPRESA

        res.json(result.rows[0]);
    } catch (error) {
        console.error("Error al actualizar opciones del producto:", error);
        res.status(500).json({ error: 'Error al actualizar especificaciones' });
    }
};

// =========================================================
// CRUD DE SUB-RECETAS (Bases, Masas, Salsas, Preparaciones)
// =========================================================

exports.obtenerSubRecetas = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const result = await db.query("SELECT * FROM sub_recetas WHERE empresa_id = $1 ORDER BY nombre ASC", [empresaId]); // 🔒 FILTRO EMPRESA
        res.json(result.rows);
    } catch (error) {
        console.error("Error al obtener sub-recetas:", error);
        res.status(500).json({ error: 'Error al obtener sub-recetas' });
    }
};

exports.crearSubReceta = async (req, res) => {
    const { nombre, categoria, rendimiento, unidad_rendimiento } = req.body;
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const result = await db.query(
            "INSERT INTO sub_recetas (nombre, categoria, rendimiento, unidad_rendimiento, empresa_id) VALUES ($1, $2, $3, $4, $5) RETURNING *", // 🆕 TENANT
            [nombre, categoria || 'Base', rendimiento || 1, unidad_rendimiento || 'PZ', empresaId]
        );
        
        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('catalogo_actualizado'); // 🔒 FILTRO EMPRESA
        
        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error("Error al crear sub-receta:", error);
        res.status(500).json({ error: 'Error al crear la sub-receta' });
    }
};

exports.actualizarSubReceta = async (req, res) => {
    const { id } = req.params;
    const { nombre, categoria, rendimiento, unidad_rendimiento } = req.body;
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const result = await db.query(
            "UPDATE sub_recetas SET nombre = $1, categoria = $2, rendimiento = $3, unidad_rendimiento = $4 WHERE id = $5 AND empresa_id = $6 RETURNING *", // 🔒 FILTRO EMPRESA
            [nombre, categoria || 'Base', rendimiento || 1, unidad_rendimiento || 'PZ', id, empresaId]
        );
        
        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('catalogo_actualizado'); // 🔒 FILTRO EMPRESA
        
        res.json(result.rows[0]);
    } catch (error) {
        console.error("Error al actualizar sub-receta:", error);
        res.status(500).json({ error: 'Error al actualizar sub-receta' });
    }
};

exports.eliminarSubReceta = async (req, res) => {
    const { id } = req.params;
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        await db.query("DELETE FROM sub_recetas WHERE id = $1 AND empresa_id = $2", [id, empresaId]); // 🔒 FILTRO EMPRESA
        
        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('catalogo_actualizado'); // 🔒 FILTRO EMPRESA
        
        res.json({ success: true });
    } catch (error) {
        console.error("Error al eliminar sub-receta:", error);
        res.status(500).json({ error: 'Error al eliminar la sub-receta' });
    }
};