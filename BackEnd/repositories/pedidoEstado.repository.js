// BackEnd/repositories/pedidoEstado.repository.js
// SQL del motor de estados: pedido + mesa. Todo exige empresaId y client.

const exigir = (empresaId, client) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    if (!client) throw new Error('client es obligatorio');
};

// Lista blanca de columnas que actualizarEstado puede tocar
const COLUMNAS_ESTADO = ['chef_id', 'repartidor_id', 'carrito', 'metodo_pago', 'total', 'pagos_mixtos', 'costo_envio', 'estado_pago', 'tipo_tarjeta'];

const SELLOS = {
    pagado_en: 'pagado_en = COALESCE(pagado_en, CURRENT_TIMESTAMP)', // 💳 solo la primera vez que se cobra
    tiempo_inicio_preparacion: 'tiempo_inicio_preparacion = COALESCE(tiempo_inicio_preparacion, CURRENT_TIMESTAMP)',
    tiempo_listo: 'tiempo_listo = CURRENT_TIMESTAMP',
    tiempo_salida_reparto: 'tiempo_salida_reparto = CURRENT_TIMESTAMP',
    tiempo_entregado: 'tiempo_entregado = CURRENT_TIMESTAMP'
};

const ESTADOS_MESA = ['Libre', 'Por Pagar', 'Ocupada'];

const PedidoEstadoRepository = {
    async obtenerPrevio({ empresaId, client, pedidoId }) {
        exigir(empresaId, client);
        const res = await client.query(
            `SELECT estado_preparacion, cliente_id, descuento_puntos, total, carrito, mesa, chef_id,
                    tipo_consumo, metodo_pago, estado_pago
             FROM pedidos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
            [pedidoId, empresaId]
        );
        return res.rows[0] || null;
    },

    /**
     * UPDATE dinámico sanitizado.
     * campos: solo columnas de COLUMNAS_ESTADO con valor ya listo.
     * sumarDescuentoPuntos: si viene, se SUMA al descuento_puntos existente.
     * sellos: claves de SELLOS.
     */
    async actualizarEstado({ empresaId, client, pedidoId, estado, campos = {}, sumarDescuentoPuntos, sellos = [] }) {
        exigir(empresaId, client);
        const sets = ['estado_preparacion = $1'];
        const params = [estado];

        if (sumarDescuentoPuntos !== undefined) {
            params.push(sumarDescuentoPuntos);
            sets.push(`descuento_puntos = COALESCE(descuento_puntos, 0) + $${params.length}`);
        }
        for (const col of Object.keys(campos)) {
            if (!COLUMNAS_ESTADO.includes(col)) throw new Error(`Columna no permitida: ${col}`);
            params.push(campos[col]);
            sets.push(`${col} = $${params.length}`);
        }
        for (const s of sellos) {
            if (!SELLOS[s]) throw new Error(`Sello no permitido: ${s}`);
            sets.push(SELLOS[s]);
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
    },

    async actualizarEstadoMesa({ empresaId, client, numeroMesa, estado }) {
        exigir(empresaId, client);
        if (!ESTADOS_MESA.includes(estado)) throw new Error(`Estado de mesa no permitido: ${estado}`);
        if (estado === 'Libre') {
            await client.query(
                "UPDATE mesas SET estado = 'Libre', pedido_actual_id = NULL WHERE numero_mesa = $1 AND empresa_id = $2",
                [numeroMesa, empresaId]
            );
        } else {
            await client.query(
                'UPDATE mesas SET estado = $1 WHERE numero_mesa = $2 AND empresa_id = $3',
                [estado, numeroMesa, empresaId]
            );
        }
    }
};

module.exports = PedidoEstadoRepository;