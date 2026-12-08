// BackEnd/services/pedidos/pedidoEstado.service.js
// Motor de transiciones de estado. Devuelve { pedido, estadoReal }.
// Núcleo (pedido, puntos canjeados, mesa, cancelación) en UNA transacción.
// Los puntos ganados se otorgan después del COMMIT y nunca rompen la operación (igual que el original).

const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const PedidoEstadoRepository = require('../../repositories/pedidoEstado.repository');
const PuntosCuponesRepository = require('../../repositories/puntosCupones.repository');
const ConfigOperativaRepository = require('../../repositories/configOperativa.repository');
const PedidoCajeroRepository = require('../../repositories/pedidoCajero.repository');
const ClienteRepository = require('../../repositories/cliente.repository');
const { devolverInventarioDeCarrito } = require('./inventarioReversa.service');
const { esParaLlevar: esPedidoParaLlevar } = require('../../calculos/inventario');
const { normalizarCostoEnvio } = require('../../calculos/pedidoDatos');
const { puntosActivos, calcularPuntosGanados } = require('../../calculos/puntosGanados');
const {
    estaPagado, resolverEstadoReal, estadoMesaTrasCambio, sellosDeTiempo, estadoPagoTras
} = require('../../calculos/pedidoEstado');

const parseCarrito = (c) => (typeof c === 'string' ? JSON.parse(c) : (c || []));

// Si no se puede leer la bandera, se asume que SÍ usa cocina (igual que antes)
const leerUsaCocina = async (empresaId) => {
    try {
        return await ConfigOperativaRepository.usaCocina({ empresaId, client: db });
    } catch (e) {
        console.error('Aviso: no se pudo leer configuracion_operativa, se usa flujo con cocina por defecto:', e.message);
        return true;
    }
};

// Puntos ganados: solo cuando el dinero realmente entró. Nunca lanza error.
const acumularPuntosPorPago = async ({ empresaId, pedido }) => {
    try {
        // 🔒 Sin aviso de privacidad aceptado no hay puntos
        if (!(await ClienteRepository.puedeAcumularPuntos({ empresaId, clienteId: pedido.cliente_id }))) return;
        const config = await PuntosCuponesRepository.obtenerConfigPuntos({ empresaId });
        if (!config || !puntosActivos(config)) return;

        const carrito = parseCarrito(pedido.carrito);
        const generaPuntosPorId = new Map();
        for (const item of carrito) {
            if (item.id && !generaPuntosPorId.has(item.id)) {
                const data = await PuntosCuponesRepository.obtenerGeneraPuntos({ empresaId, productoId: item.id });
                if (data) generaPuntosPorId.set(item.id, !(data.p_genera === false || data.c_genera === false));
            }
        }

        const puntos = calcularPuntosGanados({
            carrito, generaPuntosPorId, config, descuentoPuntos: pedido.descuento_puntos
        });
        if (puntos > 0) {
            await PuntosCuponesRepository.ajustarPuntos({ empresaId, clienteId: pedido.cliente_id, delta: puntos });
        }
    } catch (e) {
        console.error('Aviso: no se pudieron acumular puntos:', e.message);
    }
};

const PedidoEstadoService = {
    acumularPuntosPorPago, // 💳 lo reutiliza pedidoCobro.service (después del COMMIT)

    async actualizarEstado({ empresaId, pedidoId, datos, usuarioId = null }) {
        if (!empresaId) throw new Error('empresaId es obligatorio');
        const {
            estado_preparacion, chef_id, carrito, metodo_pago, total,
            costo_envio, pagos_mixtos, repartidor_id, descuento_puntos
        } = datos;

        const client = await db.connect();
        let pedidoPrevio, pedidoActual, estadoReal, pagado;
        try {
            await client.query('BEGIN');

            pedidoPrevio = await PedidoEstadoRepository.obtenerPrevio({ empresaId, client, pedidoId });
            if (!pedidoPrevio) throw new ErrorNegocio('Pedido no encontrado', 404);

            const metodoPagoAct = metodo_pago !== undefined ? metodo_pago : pedidoPrevio.metodo_pago;
            pagado = estaPagado(metodoPagoAct);

            estadoReal = resolverEstadoReal({
                estadoSolicitado: estado_preparacion,
                usaCocina: await leerUsaCocina(empresaId),
                tipoConsumo: pedidoPrevio.tipo_consumo,
                mesa: pedidoPrevio.mesa,
                pagado,
                carrito: carrito !== undefined ? carrito : pedidoPrevio.carrito
            });

            // Canje de puntos al cobrar
            let sumarDescuentoPuntos;
            if (descuento_puntos && Number(descuento_puntos) > 0 && pedidoPrevio.cliente_id) {
                await PuntosCuponesRepository.ajustarPuntos({
                    empresaId, clienteId: pedidoPrevio.cliente_id, delta: -Number(descuento_puntos), client
                });
                sumarDescuentoPuntos = descuento_puntos;
            }

            // Solo los campos que llegaron
            const campos = {};
            if (chef_id !== undefined) campos.chef_id = chef_id;
            if (repartidor_id !== undefined) campos.repartidor_id = repartidor_id;
            if (carrito !== undefined) campos.carrito = typeof carrito === 'string' ? carrito : JSON.stringify(carrito);
            if (metodo_pago !== undefined) campos.metodo_pago = metodo_pago;
            if (total !== undefined) campos.total = total;
            if (pagos_mixtos !== undefined) campos.pagos_mixtos = JSON.stringify(pagos_mixtos);
            if (costo_envio !== undefined) campos.costo_envio = normalizarCostoEnvio(costo_envio);

            // 💳 estado_pago siempre sincronizado con el método de pago y el estado (lo decide el servidor)
            campos.estado_pago = estadoPagoTras({ estadoReal, pagado });
            const sellos = sellosDeTiempo(estadoReal);
            if (campos.estado_pago === 'Pagado') sellos.push('pagado_en');

            pedidoActual = await PedidoEstadoRepository.actualizarEstado({
                empresaId, client, pedidoId, estado: estadoReal,
                campos, sumarDescuentoPuntos, sellos
            });

            // 🔐 Solo al pasar de NO pagado a pagado: el cobro queda a nombre de quien lo hizo
            if (usuarioId && pagado && estadoReal !== 'Cancelado' && !estaPagado(pedidoPrevio.metodo_pago)) {
                const sello = await PedidoCajeroRepository.sellarCobro({ empresaId, client, pedidoId, cajeroId: usuarioId });
                if (sello) Object.assign(pedidoActual, sello);
            }

            // Mesa
            if (pedidoPrevio.mesa) {
                await PedidoEstadoRepository.actualizarEstadoMesa({
                    empresaId, client, numeroMesa: pedidoPrevio.mesa,
                    estado: estadoMesaTrasCambio({ estadoReal, pagado })
                });
            }

            // Cancelación: devuelve puntos canjeados e inventario
            if (estadoReal === 'Cancelado' && pedidoPrevio.estado_preparacion !== 'Cancelado') {
                if (pedidoPrevio.descuento_puntos && Number(pedidoPrevio.descuento_puntos) > 0 && pedidoPrevio.cliente_id) {
                    await PuntosCuponesRepository.ajustarPuntos({
                        empresaId, clienteId: pedidoPrevio.cliente_id,
                        delta: Number(pedidoPrevio.descuento_puntos), client
                    });
                }
                await devolverInventarioDeCarrito({
                    empresaId, client, carrito: pedidoPrevio.carrito,
                    esParaLlevar: esPedidoParaLlevar(pedidoPrevio.tipo_consumo)
                });
            }

            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }

        // Puntos ganados: solo si el pedido pasó de NO pagado a pagado
        if (pedidoActual.cliente_id && estadoReal !== 'Cancelado' && !estaPagado(pedidoPrevio.metodo_pago) && pagado) {
            await acumularPuntosPorPago({ empresaId, pedido: pedidoActual });
        }

        return { pedido: pedidoActual, estadoReal };
    }
};

module.exports = PedidoEstadoService;