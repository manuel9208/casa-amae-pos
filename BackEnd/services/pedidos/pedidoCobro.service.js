// BackEnd/services/pedidos/pedidoCobro.service.js
// ÚNICA vía para marcar un pedido como cobrado. El total sale de la BD, nunca del cliente.
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const PedidoCobroRepository = require('../../repositories/pedidoCobro.repository');
const PedidoEstadoRepository = require('../../repositories/pedidoEstado.repository');
const PuntosCuponesRepository = require('../../repositories/puntosCupones.repository');
const ConfigOperativaRepository = require('../../repositories/configOperativa.repository');
const PedidoEstadoService = require('./pedidoEstado.service');
const PedidoCajeroRepository = require('../../repositories/pedidoCajero.repository');
const { sellosDeTiempo, estadoMesaTrasCambio, estaPagado } = require('../../calculos/pedidoEstado');
const { puntosActivos } = require('../../calculos/puntosGanados');
const { ESTADO_PAGO, validarCobro, estadoTrasCobro } = require('../../calculos/pedidoCobro');

const leerUsaCocina = async (empresaId) => {
  try {
    return await ConfigOperativaRepository.usaCocina({ empresaId, client: db });
  } catch (e) {
    console.error('Aviso: no se pudo leer configuracion_operativa, se usa flujo con cocina:', e.message);
    return true;
  }
};

const PedidoCobroService = {
  /**
   * datos: { metodo_pago, tipo_tarjeta?, pagos_mixtos?, monto_recibido?, puntos? }
   * Devuelve { pedido, estadoPrevio, estadoReal, aCobrar, cambio }.
   */
  async cobrar({ empresaId, pedidoId, datos, usuarioId = null }) {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    const id = Number.parseInt(pedidoId, 10);
    if (!Number.isInteger(id)) throw new ErrorNegocio('Pedido no válido.', 400);
    const d = datos || {};
    const usaCocina = await leerUsaCocina(empresaId);

    const client = await db.connect();
    let previo, actualizado, estadoReal, calculo;
    try {
      await client.query('BEGIN');

      previo = await PedidoCobroRepository.obtenerParaCobro({ empresaId, client, pedidoId: id });
      if (!previo) throw new ErrorNegocio('Pedido no encontrado', 404);
      if (previo.estado_preparacion === 'Cancelado' || previo.estado_pago === ESTADO_PAGO.CANCELADO) {
        throw new ErrorNegocio('La orden está cancelada y no se puede cobrar.', 409);
      }
      // La migración dejó 'Pagado' algunos pedidos que siguen 'Por Cobrar': solo cuenta si el método también es de pago
      if (previo.estado_pago === ESTADO_PAGO.PAGADO && estaPagado(previo.metodo_pago)) {
        throw new ErrorNegocio('Esta orden ya fue cobrada.', 409);
      }

      const config = await PuntosCuponesRepository.obtenerConfigPuntos({ empresaId, client });
      calculo = validarCobro({
        total: previo.total,
        metodo: d.metodo_pago,
        tipoTarjeta: d.tipo_tarjeta,
        pagosMixtos: d.pagos_mixtos,
        montoRecibido: d.monto_recibido,
        puntos: d.puntos,
        valorPeso: config ? config.puntos_valor_peso : undefined
      });
      if (!calculo.ok) throw new ErrorNegocio(calculo.error, 400);

      // Canje de puntos: solo del cliente del PEDIDO (nunca del body) y atómico
      if (calculo.puntosCanjeados > 0) {
        if (!previo.cliente_id) throw new ErrorNegocio('Esta orden no tiene cliente para canjear puntos.', 400);
        if (!config || !puntosActivos(config)) throw new ErrorNegocio('El canje de puntos no está activo.', 400);
        const ok = await PuntosCuponesRepository.descontarPuntosSiAlcanza({
          empresaId, clienteId: previo.cliente_id, puntos: calculo.puntosCanjeados, client
        });
        if (!ok) throw new ErrorNegocio('Puntos insuficientes para este canje.', 400);
      }

      estadoReal = estadoTrasCobro({
        estadoActual: previo.estado_preparacion, usaCocina,
        tipoConsumo: previo.tipo_consumo, mesa: previo.mesa,
        esExterno: d.es_externo === true // repartidor externo: se finaliza al cobrar
      });

      // 🛒 Sin cocina: un pedido 'Listo' sin mesa que se cobra se queda en Entregas ('Listo').
      // Solo "Marcar Entregado" (PUT /estado) lo pasa a 'Finalizado'.
      // Repartidor externo y pedidos ya 'Entregado' sí se finalizan al cobrar.
      const mantenerEnEntregas = usaCocina === false
        && previo.estado_preparacion !== 'Entregado'
        && !previo.mesa
        && d.es_externo !== true
        && estadoReal === 'Finalizado';
      if (mantenerEnEntregas) estadoReal = 'Listo';

      // Solo sella tiempos si el estado realmente cambió (no pisa los tiempos originales)
      const sellos = estadoReal !== previo.estado_preparacion ? sellosDeTiempo(estadoReal) : [];
      sellos.push('pagado_en');

      actualizado = await PedidoEstadoRepository.actualizarEstado({
        empresaId, client, pedidoId: id, estado: estadoReal,
        campos: {
          metodo_pago: calculo.metodoPago,
          pagos_mixtos: calculo.pagosMixtos ? JSON.stringify(calculo.pagosMixtos) : null,
          tipo_tarjeta: calculo.tipoTarjeta,
          estado_pago: ESTADO_PAGO.PAGADO
        },
        sumarDescuentoPuntos: calculo.puntosCanjeados > 0 ? calculo.puntosCanjeados : undefined,
        sellos
      });

      // 🔐 Quién cobró y cuándo (solo si aún no tenía cajero)
      if (usuarioId) {
        const sello = await PedidoCajeroRepository.sellarCobro({ empresaId, client, pedidoId: id, cajeroId: usuarioId });
        if (sello) Object.assign(actualizado, sello);
      }

      if (previo.mesa) {
        await PedidoEstadoRepository.actualizarEstadoMesa({
          empresaId, client, numeroMesa: previo.mesa,
          estado: estadoMesaTrasCambio({ estadoReal, pagado: true })
        });
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    // Puntos ganados: después del COMMIT y sin romper el cobro si fallan
    if (actualizado && actualizado.cliente_id) {
      await PedidoEstadoService.acumularPuntosPorPago({ empresaId, pedido: actualizado });
    }

    return {
      pedido: actualizado,
      estadoPrevio: previo.estado_preparacion,
      estadoReal,
      aCobrar: calculo.aCobrar,
      cambio: calculo.cambio
    };
  }
};

module.exports = PedidoCobroService;