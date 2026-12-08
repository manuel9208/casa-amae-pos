// BackEnd/services/pedidos/pedidoActualizar.service.js
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const PedidoRepository = require('../../repositories/pedido.repository');
const PuntosCuponesRepository = require('../../repositories/puntosCupones.repository');
const { normalizarCostoEnvio, normalizarPagosMixtos } = require('../../calculos/pedidoDatos');
const { estaPagado, estadoPagoTras } = require('../../calculos/pedidoEstado');
const contacto = require('../../calculos/pedidoContacto');

// Equivale a limpiarNulos del controlador: descarta las claves undefined
const quitarUndefined = (obj) =>
    Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v !== undefined));

/**
 * Devuelve { sinCambios: true } o { pedido }.
 */
const actualizarPedido = async ({ empresaId, pedidoId, datos }) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    if (!pedidoId) throw new ErrorNegocio('ID de pedido no proporcionado', 400);

    const d = quitarUndefined(datos);

    // Armado de columnas a modificar (solo las que vinieron en la petición)
    const campos = {};
    if (d.cliente_id !== undefined) campos.cliente_id = d.cliente_id;
    if (d.tipo_consumo !== undefined) campos.tipo_consumo = d.tipo_consumo;
    if (d.metodo_pago !== undefined) campos.metodo_pago = d.metodo_pago;
    if (d.direccion_entrega !== undefined) campos.direccion_entrega = d.direccion_entrega;
    if (d.total !== undefined) campos.total = d.total;
    if (d.carrito !== undefined) {
        campos.carrito = typeof d.carrito === 'string' ? d.carrito : JSON.stringify(d.carrito || []);
    }
    if (d.estado_preparacion !== undefined) campos.estado_preparacion = d.estado_preparacion;
    if (d.mesa !== undefined) campos.mesa = d.mesa;
    if (d.costo_envio !== undefined) campos.costo_envio = normalizarCostoEnvio(d.costo_envio);
    if (d.cupon_codigo !== undefined) campos.cupon_codigo = d.cupon_codigo;
    if (d.cliente_nombre !== undefined) campos.cliente_nombre = contacto.normalizarNombre(d.cliente_nombre);
    if (d.cliente_telefono !== undefined) campos.cliente_telefono = contacto.normalizarTelefono(d.cliente_telefono);
    if (d.instruccion_pago !== undefined) campos.instruccion_pago = contacto.normalizarInstruccionPago(d.instruccion_pago);

    if (d.pagos_mixtos !== undefined) {
        const pm = normalizarPagosMixtos(d.pagos_mixtos);
        if (pm.valido) campos.pagos_mixtos = pm.valor;
    }

    const client = await db.connect();
    let enTransaccion = false;
    try {
        await client.query('BEGIN');
        enTransaccion = true;

        const previo = await PedidoRepository.obtenerPrevioParaEdicion({ empresaId, client, pedidoId });
        if (!previo) throw new ErrorNegocio('Pedido no encontrado', 404);

        // 💳 Editar NUNCA cobra: el método solo se corrige en órdenes ya cobradas
        const yaPagado = estaPagado(previo.metodo_pago);
        if (campos.metodo_pago !== undefined && campos.metodo_pago !== previo.metodo_pago) {
            if (!yaPagado) throw new ErrorNegocio('Esta cuenta aún no se cobra. El método de pago se elige al cobrar en Caja.', 409);
            if (!estaPagado(campos.metodo_pago)) throw new ErrorNegocio('Método de pago no válido para una orden ya cobrada.', 400);
        }
        if (!yaPagado) delete campos.pagos_mixtos; // sin cobro no hay desglose que guardar

        // 💳 Si cambia el método de pago o el estado, estado_pago se recalcula en el servidor
        if (campos.metodo_pago !== undefined || campos.estado_preparacion !== undefined) {
            const metodo = campos.metodo_pago !== undefined ? campos.metodo_pago : previo.metodo_pago;
            const estado = campos.estado_preparacion !== undefined ? campos.estado_preparacion : previo.estado_preparacion;
            campos.estado_pago = estadoPagoTras({ estadoReal: estado, pagado: estaPagado(metodo) });
        }

        // Ajuste de puntos: si cambió el descuento por puntos, se cobra o devuelve solo la diferencia
        if (d.descuento_puntos !== undefined) {
            const puntosAnteriores = Number(previo.descuento_puntos || 0);
            const puntosNuevos = Number(d.descuento_puntos);
            const clienteObjetivo = d.cliente_id || previo.cliente_id;
            if (clienteObjetivo && puntosNuevos !== puntosAnteriores) {
                await PuntosCuponesRepository.ajustarPuntos({
                    empresaId,
                    clienteId: clienteObjetivo,
                    delta: -(puntosNuevos - puntosAnteriores),
                    client
                });
            }
            campos.descuento_puntos = puntosNuevos;
        }

        if (Object.keys(campos).length === 0) {
            await client.query('ROLLBACK');
            enTransaccion = false;
            return { sinCambios: true };
        }

        const pedido = await PedidoRepository.actualizarCampos({ empresaId, client, pedidoId, campos });

        // Cupón nuevo o distinto: suma un uso
        if (d.cupon_codigo && d.cupon_codigo !== previo.cupon_codigo) {
            await PuntosCuponesRepository.incrementarUsoCupon({ empresaId, codigo: d.cupon_codigo, client });
        }

        await client.query('COMMIT');
        enTransaccion = false;
        return { pedido };
    } catch (error) {
        if (enTransaccion) await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

module.exports = { actualizarPedido };