/**
 * Repositorio de pedidos (SQL de la tabla pedidos y ocupación de mesa).
 * Todas las funciones exigen empresaId y reciben el `client` de la transacción.
 * No normaliza datos: el servicio le entrega los valores ya listos.
 */
const exigirEmpresa = (empresaId) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
};

// Columnas que actualizarCampos puede modificar (lista blanca)
const COLUMNAS_EDITABLES = [
    'cliente_id', 'tipo_consumo', 'metodo_pago', 'direccion_entrega', 'total', 'carrito',
    'estado_preparacion', 'mesa', 'costo_envio', 'cupon_codigo', 'pagos_mixtos', 'descuento_puntos', 'estado_pago',
    'cliente_nombre', 'cliente_telefono', 'instruccion_pago'
];

// Columnas que actualizarEstado puede tocar (lista blanca)
const COLUMNAS_ESTADO = [
    'chef_id', 'repartidor_id', 'carrito', 'metodo_pago', 'total', 'pagos_mixtos', 'costo_envio',
    'tipo_tarjeta', 'estado_pago'
];

// 🛡️ Mismas claves que devuelve calculos/pedidoEstado.sellosDeTiempo() (+ pagado_en del cobro)
const SELLOS_TIEMPO = {
    tiempo_inicio_preparacion: 'tiempo_inicio_preparacion = COALESCE(tiempo_inicio_preparacion, CURRENT_TIMESTAMP)',
    tiempo_listo: 'tiempo_listo = CURRENT_TIMESTAMP',
    tiempo_salida_reparto: 'tiempo_salida_reparto = CURRENT_TIMESTAMP',
    tiempo_entregado: 'tiempo_entregado = CURRENT_TIMESTAMP',
    pagado_en: 'pagado_en = COALESCE(pagado_en, CURRENT_TIMESTAMP)'
};

// Llave fija del candado de numeración (el segundo número es la empresa)
const LLAVE_NUMERACION = 7001;

const PedidoRepository = {
    /**
     * Siguiente número de pedido del día, por empresa.
     * 🛡️ Debe llamarse DENTRO de una transacción: el candado se libera solo en el COMMIT/ROLLBACK,
     * así dos pedidos simultáneos de la misma empresa nunca reciben el mismo número.
     */
    async siguienteNumeroDiario({ empresaId, client, zonaHoraria = 'America/Mazatlan' }) {
        exigirEmpresa(empresaId);
        await client.query('SELECT pg_advisory_xact_lock($1, $2)', [LLAVE_NUMERACION, Number(empresaId)]);
        const res = await client.query(
            `SELECT COALESCE(MAX(numero_pedido), 0) + 1 AS num
             FROM pedidos
             WHERE (fecha_creacion AT TIME ZONE $2::text)::DATE = (CURRENT_TIMESTAMP AT TIME ZONE $2::text)::DATE
               AND empresa_id = $1`,
            [empresaId, zonaHoraria]
        );
        return res.rows[0].num;
    },

    /**
     * Inserta el pedido. Devuelve la fila completa (RETURNING *).
     */
    async insertar({ empresaId, client, datos }) {
        exigirEmpresa(empresaId);
        const d = datos;
        const res = await client.query(
            `INSERT INTO pedidos (
                cliente_id, numero_pedido, chef_id, tipo_consumo, metodo_pago, total, carrito,
                origen, estado_preparacion, direccion_entrega, descuento_puntos,
                costo_envio, pagos_mixtos, mesa, cupon_codigo, empresa_id, estado_pago, pagado_en,
                cliente_nombre, cliente_telefono, instruccion_pago
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::text,
                CASE WHEN $17::text = 'Pagado' THEN CURRENT_TIMESTAMP ELSE NULL END,
                $18, $19, $20::jsonb)
            RETURNING *`,
            [
                d.cliente_id, d.numero_pedido, d.chef_id, d.tipo_consumo, d.metodo_pago, d.total, d.carrito,
                d.origen, d.estado_preparacion, d.direccion_entrega, d.descuento_puntos,
                d.costo_envio, d.pagos_mixtos, d.mesa, d.cupon_codigo, empresaId, d.estado_pago || 'Pendiente',
                d.cliente_nombre ?? null, d.cliente_telefono ?? null, d.instruccion_pago ?? null
            ]
        );
        return res.rows[0];
    },

    /** Marca la mesa como Ocupada y la enlaza con el pedido. */
    async ocuparMesa({ empresaId, client, pedidoId, numeroMesa }) {
        exigirEmpresa(empresaId);
        await client.query(
            "UPDATE mesas SET estado = 'Ocupada', pedido_actual_id = $1 WHERE numero_mesa = $2 AND empresa_id = $3",
            [pedidoId, numeroMesa, empresaId]
        );
    },

    /** Datos previos que necesita la edición. FOR UPDATE: dos ediciones simultáneas no se pisan. */
    async obtenerPrevioParaEdicion({ empresaId, client, pedidoId }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            `SELECT cupon_codigo, descuento_puntos, cliente_id, metodo_pago, estado_preparacion, estado_pago
             FROM pedidos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
            [pedidoId, empresaId]
        );
        return res.rows[0] || null;
    },

    /**
     * UPDATE dinámico: solo toca las columnas recibidas (lista blanca).
     */
    async actualizarCampos({ empresaId, client, pedidoId, campos }) {
        exigirEmpresa(empresaId);
        const columnas = Object.keys(campos);
        if (columnas.length === 0) return null;

        const invalida = columnas.find((c) => !COLUMNAS_EDITABLES.includes(c));
        if (invalida) throw new Error(`Columna no permitida en pedidos: ${invalida}`);

        const sets = columnas.map((c, i) => `${c} = $${i + 1}`);
        const params = columnas.map((c) => campos[c]);

        // 💳 Fecha de cobro: se fija la primera vez que queda 'Pagado'
        if (campos.estado_pago !== undefined) {
            params.push(campos.estado_pago);
            sets.push(`pagado_en = CASE WHEN $${params.length}::text = 'Pagado' THEN COALESCE(pagado_en, CURRENT_TIMESTAMP) ELSE pagado_en END`);
        }

        params.push(pedidoId);
        const idxId = params.length;
        params.push(empresaId);
        const idxEmpresa = params.length;

        const res = await client.query(
            `UPDATE pedidos SET ${sets.join(', ')}
             WHERE id = $${idxId} AND empresa_id = $${idxEmpresa}
             RETURNING *`,
            params
        );
        return res.rows[0] || null;
    },

    /** Pedido completo por id (solo de esta empresa). */
    async obtenerPorId({ empresaId, client, pedidoId }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            'SELECT * FROM pedidos WHERE id = $1 AND empresa_id = $2',
            [pedidoId, empresaId]
        );
        return res.rows[0] || null;
    },

    /** Estado actual de una mesa. Devuelve null si no existe. */
    async obtenerEstadoMesa({ empresaId, client, numeroMesa }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            'SELECT estado FROM mesas WHERE numero_mesa = $1 AND empresa_id = $2',
            [numeroMesa, empresaId]
        );
        return res.rows.length > 0 ? res.rows[0].estado : null;
    },

    /** Guarda el pedido después de agregar platillos. */
    async actualizarTrasAgregarItems({ empresaId, client, pedidoId, carrito, total, estado, metodoPago, pagosMixtos }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            `UPDATE pedidos
             SET carrito = $1, total = $2, estado_preparacion = $3, metodo_pago = $4, pagos_mixtos = $5
             WHERE id = $6 AND empresa_id = $7
             RETURNING *`,
            [carrito, total, estado, metodoPago, pagosMixtos, pedidoId, empresaId]
        );
        return res.rows[0];
    },

    /** Datos previos para cambiar de estado. FOR UPDATE: evita doble cancelación/doble puntos. */
    async obtenerPrevioParaEstado({ empresaId, client, pedidoId }) {
        exigirEmpresa(empresaId);
        const res = await client.query(
            `SELECT estado_preparacion, cliente_id, descuento_puntos, total, carrito, mesa, chef_id,
                    tipo_consumo, metodo_pago, estado_pago
             FROM pedidos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
            [pedidoId, empresaId]
        );
        return res.rows[0] || null;
    },

    /** UPDATE dinámico del estado (lista blanca de columnas y sellos). */
    async actualizarEstado({ empresaId, client, pedidoId, estado, campos = {}, sumarDescuentoPuntos, sellos = [] }) {
        exigirEmpresa(empresaId);
        const sets = ['estado_preparacion = $1'];
        const params = [estado];

        if (sumarDescuentoPuntos !== undefined) {
            params.push(sumarDescuentoPuntos);
            sets.push(`descuento_puntos = COALESCE(descuento_puntos, 0) + $${params.length}`);
        }
        for (const [col, valor] of Object.entries(campos)) {
            if (!COLUMNAS_ESTADO.includes(col)) throw new Error(`Columna no permitida: ${col}`);
            params.push(valor);
            sets.push(`${col} = $${params.length}`);
        }
        for (const sello of [...new Set(sellos)]) {
            if (!SELLOS_TIEMPO[sello]) throw new Error(`Sello de tiempo no permitido: ${sello}`);
            sets.push(SELLOS_TIEMPO[sello]);
        }

        params.push(pedidoId);
        const idxId = params.length;
        params.push(empresaId);
        const idxEmpresa = params.length;

        const res = await client.query(
            `UPDATE pedidos SET ${sets.join(', ')} WHERE id = $${idxId} AND empresa_id = $${idxEmpresa} RETURNING *`,
            params
        );
        return res.rows[0] || null;
    }
};

module.exports = PedidoRepository;