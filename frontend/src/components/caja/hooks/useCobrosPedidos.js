// src/components/caja/hooks/useCobrosPedidos.js
import { useState } from 'react';
import { apiFetch } from '../../../utils/apiFetch';
import { esPedidoPagado, metodoParaCobro } from '../pedidoEstadoUtils';
import { enviarJson, fueExitosa } from '../utils/cajaHttp';
import { esVerdadero, metodoLiquidacion } from '../utils/cajaCalculos';

const TIPOS_AUTOFINALIZABLES = ['Local', 'Para llevar', 'Recoger en Local', 'Recoger'];
const MOTIVOS_TICKET_WA = {
  sin_telefono: 'el pedido no tiene un teléfono válido',
  canal_no_configurado: 'el canal de WhatsApp no está configurado',
  envio_fallido: 'WhatsApp no aceptó el mensaje (revisa que el canal esté conectado)'
};

export const useCobrosPedidos = ({
  apiUrl, operadorActual, usaCocina, configGlobal, setConfigGlobal,
  pedidos, setPedidos, setMesas, pedidosPorConfirmar, lanzarImpresion,
  mostrarAlertaCaja, cargarDataDinamica, isSubmitting, setIsSubmitting
}) => {
  const [modalPago, setModalPago] = useState(null);
  const [montoRecibido, setMontoRecibido] = useState('');
  const [modalZonaEnvio, setModalZonaEnvio] = useState(null);
  const [confirmacionTicket, setConfirmacionTicket] = useState(null);

  const cajeroId = operadorActual?.id;
  const liberarEnvio = () => setTimeout(() => setIsSubmitting(false), 200);

  const toggleEstadoNegocio = async () => {
    if (!configGlobal) return;
    const nuevoEstado = !esVerdadero(configGlobal.negocio_abierto);
    try {
      const formData = new FormData();
      formData.append('negocio_abierto', nuevoEstado ? 'true' : 'false');
      const res = await apiFetch(`${apiUrl}/configuracion`, { method: 'PUT', body: formData });
      if (res.ok) setConfigGlobal((prev) => ({ ...prev, negocio_abierto: nuevoEstado }));
      else mostrarAlertaCaja('Error', 'No se pudo cambiar el estado del negocio.', 'error');
    } catch (e) {
      mostrarAlertaCaja('Sin Conexión', 'No se pudo cambiar el estado del negocio. Verifica tu conexión.', 'error');
    }
  };

  // 💳 Cobrar = POST /cobrar (el servidor recalcula total, puntos, cambio y estado). Anular sigue por /estado.
  const procesarPago = async (estadoRechazo = null, pagosMixtos = null, puntosUsados = 0) => {
    if (isSubmitting || !modalPago) return;
    setIsSubmitting(true);
    const ordenCobrada = { ...modalPago };

    // 1) Anulación (interfaz optimista)
    if (estadoRechazo === 'Cancelado') {
      setPedidos((prev) => prev.map((p) => (p.id === ordenCobrada.id ? { ...p, estado_preparacion: 'Cancelado' } : p)));
      setModalPago(null);
      setMontoRecibido('');
      const ok = await fueExitosa(enviarJson(`${apiUrl}/pedidos/${ordenCobrada.id}/estado`, 'PUT', { estado_preparacion: 'Cancelado', cajero_id: cajeroId }));
      if (!ok) {
        mostrarAlertaCaja('Sin Conexión con el Servidor', `No se pudo confirmar la anulación de la orden #${ordenCobrada.numero_pedido}. Revísala en "Todas las Comandas".`, 'error');
        await cargarDataDinamica();
      }
      liberarEnvio();
      return;
    }

    // 2) Cobro real: se espera la respuesta del servidor (no se adivina el estado)
    const { metodo, tipoTarjeta } = metodoParaCobro(pagosMixtos ? 'Mixto' : ordenCobrada.metodo_pago);
    const puntos = Number(puntosUsados) > 0 ? Number(puntosUsados) : 0;
    let res = null;
    let data = null;
    try {
      res = await enviarJson(`${apiUrl}/pedidos/${ordenCobrada.id}/cobrar`, 'POST', {
        metodo_pago: metodo,
        tipo_tarjeta: tipoTarjeta || undefined,
        pagos_mixtos: pagosMixtos || undefined,
        monto_recibido: metodo === 'Efectivo' && montoRecibido !== '' ? montoRecibido : undefined,
        puntos,
        es_externo: ordenCobrada._esExterno === true,
        cobro_directo: ordenCobrada._esCobroDirecto === true // POS "Cobrar Ahora": sin cocina pasa por Entregas
      });
      data = await res.json().catch(() => null);
    } catch (e) {
      res = null;
    }

    if (!res || !res.ok || !data?.pedido) {
      mostrarAlertaCaja('No se pudo cobrar', data?.error || `Sin conexión con el servidor. La orden #${ordenCobrada.numero_pedido} sigue pendiente de cobro.`, 'error');
      if (!res) await cargarDataDinamica();
      liberarEnvio();
      return; // el modal sigue abierto para corregir (ej. efectivo insuficiente)
    }

    const pedidoCobrado = { ...ordenCobrada, ...data.pedido };
    setPedidos((prev) => prev.map((p) => (p.id === ordenCobrada.id ? { ...p, ...data.pedido } : p)));
    setModalPago(null);
    setMontoRecibido('');

    const yaCocinada = !['Pendiente', 'Por Confirmar'].includes(ordenCobrada.estado_preparacion);
    if ((ordenCobrada._esCobroDirecto || !yaCocinada) && configGlobal?.ticket_impresion_activa) {
      lanzarImpresion(pedidoCobrado);
    }

    const avisos = [];
    if (Number(data.cambio) > 0) avisos.push(`Cambio: $${Number(data.cambio).toFixed(2)}`);
    if (puntos > 0) avisos.push(`Se descontaron ${puntos} puntos.`);
    if (avisos.length) mostrarAlertaCaja('Cobro Exitoso', avisos.join(' · '), 'success');
    liberarEnvio();
  };

  const liquidarPedidoRepartidor = async (pedidoIds) => {
    if (isSubmitting) return;
    const ids = Array.isArray(pedidoIds) ? pedidoIds : [pedidoIds];
    if (ids.length === 0) return;
    setIsSubmitting(true);

    const metodos = new Map(ids.map((id) => [id, metodoLiquidacion(pedidos.find((p) => p.id === id))]));

    setPedidos((prev) => prev.map((p) => (
      metodos.has(p.id) ? { ...p, estado_preparacion: 'Liquidado', metodo_pago: metodos.get(p.id) } : p
    )));

    const resultados = await Promise.all(ids.map((id) => fueExitosa(
      enviarJson(`${apiUrl}/pedidos/${id}/estado`, 'PUT', {
        estado_preparacion: 'Liquidado', metodo_pago: metodos.get(id), cajero_id: cajeroId
      })
    )));
    const fallidos = resultados.filter((ok) => !ok).length;

    if (fallidos === 0) {
      mostrarAlertaCaja('Liquidación Exitosa', 'Se ha asentado el pago en caja.', 'success');
    } else {
      mostrarAlertaCaja('Liquidación incompleta', `${fallidos} de ${ids.length} pedido(s) no se pudieron liquidar. Revisa tu conexión e inténtalo de nuevo.`, 'error');
      await cargarDataDinamica();
    }
    liberarEnvio();
  };

  const actualizarEstadoPedido = async (pedidoOId, nuevoEstado, extraData = {}) => {
    const extra = extraData || {};
    const esObjeto = typeof pedidoOId === 'object' && pedidoOId !== null;
    const idReal = esObjeto ? pedidoOId.id : pedidoOId;
    const pedidoFull = esObjeto ? pedidoOId : pedidos.find((p) => p.id === idReal);

    let estadoSeguro = nuevoEstado;
    const pagadoYa = esPedidoPagado({ metodo_pago: extra.metodo_pago || pedidoFull?.metodo_pago });
    if (estadoSeguro === 'Entregado' && TIPOS_AUTOFINALIZABLES.includes(pedidoFull?.tipo_consumo) && !pedidoFull?.mesa) {
      estadoSeguro = pagadoYa ? 'Finalizado' : 'Entregado';
    }

    setPedidos((prev) => prev.map((p) => (p.id === idReal ? { ...p, estado_preparacion: estadoSeguro, ...extra } : p)));

    const payload = { estado_preparacion: estadoSeguro, ...extra };
    if (estadoSeguro === 'Finalizado' && pedidoFull?.metodo_pago === 'Por Cobrar') payload.metodo_pago = 'Por Cobrar';

    const ok = await fueExitosa(enviarJson(`${apiUrl}/pedidos/${idReal}/estado`, 'PUT', payload));
    if (!ok) {
      mostrarAlertaCaja('Sin Conexión con el Servidor', `El cambio de estado a "${estadoSeguro}" no se guardó en el servidor. Verifica tu conexión.`, 'error');
      await cargarDataDinamica();
    }
    return ok;
  };

  // ¿Enviar ticket por WhatsApp? (modal propio, sin confirm())
  const confirmarPedidoRecoger = (id) => {
    const pedido = pedidos.find((p) => p.id === id) || { id };
    setConfirmacionTicket({ tipo: 'recoger', id, pedido });
  };

  const confirmarPedidoDomicilio = (pedidoModificado) => {
    setConfirmacionTicket({ tipo: 'domicilio', pedido: pedidoModificado, zona: modalZonaEnvio });
  };

  const avisarResultadoTicketWA = async (res, numeroPedido) => {
    try {
      const data = await res.json();
      if (data?.ticket_whatsapp?.ok) {
        mostrarAlertaCaja('Ticket enviado', `El ticket de la orden #${numeroPedido} salió por WhatsApp.`, 'success');
      } else {
        const motivo = MOTIVOS_TICKET_WA[data?.ticket_whatsapp?.motivo] || 'no se pudo enviar el ticket por WhatsApp';
        mostrarAlertaCaja('Ticket no enviado', `La orden se confirmó, pero ${motivo}.`, 'error');
      }
    } catch (e) {
      mostrarAlertaCaja('Ticket no enviado', 'La orden se confirmó, pero no se pudo verificar el envío del ticket por WhatsApp.', 'error');
    }
  };

  const ejecutarConfirmarPedidoRecoger = async (id, enviarTicketWA = false) => {
    const estadoDestino = usaCocina ? 'Preparando' : 'Listo';
    const pedidoConfirmado = pedidosPorConfirmar.find((p) => p.id === id);
    const pedidoRecoger = pedidos.find((p) => p.id === id);
    let metodoPagoAjustado = pedidoRecoger?.metodo_pago;
    if (metodoPagoAjustado === 'Efectivo') metodoPagoAjustado = 'Por Cobrar';

    setPedidos((prev) => prev.map((p) => (p.id === id ? { ...p, estado_preparacion: estadoDestino, metodo_pago: metodoPagoAjustado } : p)));

    if (pedidoConfirmado && configGlobal?.ticket_impresion_activa) {
      lanzarImpresion({ ...pedidoConfirmado, estado_preparacion: estadoDestino, metodo_pago: metodoPagoAjustado });
    }

    try {
      const res = await enviarJson(`${apiUrl}/pedidos/${id}/estado`, 'PUT', {
        estado_preparacion: estadoDestino, metodo_pago: metodoPagoAjustado,
        cajero_id: cajeroId, enviar_ticket_whatsapp: enviarTicketWA === true
      });
      if (!res.ok) throw new Error('Respuesta no exitosa');
      if (enviarTicketWA) avisarResultadoTicketWA(res, pedidoConfirmado?.numero_pedido ?? id);
    } catch (e) {
      mostrarAlertaCaja('Sin Conexión con el Servidor', `No se pudo confirmar la orden #${pedidoConfirmado?.numero_pedido ?? id}. Cocina podría no recibir el aviso. Verifica tu conexión.`, 'error');
      await cargarDataDinamica();
    }
  };

  const ejecutarConfirmarPedidoDomicilio = async (pedidoModificado, enviarTicketWA = false, zonaSnapshot = modalZonaEnvio) => {
    const estadoDestino = usaCocina ? 'Preparando' : 'Listo';
    const { costo_envio } = pedidoModificado;
    const total = Number(pedidoModificado.total) + Number(costo_envio);
    let metodoPagoAjustado = pedidoModificado.metodo_pago;
    if (metodoPagoAjustado === 'Efectivo') metodoPagoAjustado = 'Por Cobrar';

    setPedidos((prev) => prev.map((p) => (p.id === pedidoModificado.id
      ? { ...p, estado_preparacion: estadoDestino, metodo_pago: metodoPagoAjustado, costo_envio, total }
      : p)));

    if (zonaSnapshot && configGlobal?.ticket_impresion_activa) {
      lanzarImpresion({ ...zonaSnapshot, estado_preparacion: estadoDestino, metodo_pago: metodoPagoAjustado, costo_envio, total });
    }
    setModalZonaEnvio(null);

    try {
      const res = await enviarJson(`${apiUrl}/pedidos/${pedidoModificado.id}/estado`, 'PUT', {
        estado_preparacion: estadoDestino, metodo_pago: metodoPagoAjustado, costo_envio, total,
        cajero_id: cajeroId, enviar_ticket_whatsapp: enviarTicketWA === true
      });
      if (!res.ok) throw new Error('Respuesta no exitosa');
      if (enviarTicketWA) avisarResultadoTicketWA(res, pedidoModificado.numero_pedido);
    } catch (e) {
      mostrarAlertaCaja('Sin Conexión con el Servidor', `No se pudo asignar la zona de envío de la orden #${pedidoModificado.numero_pedido}. Verifica tu conexión.`, 'error');
      await cargarDataDinamica();
    }
  };

  const resolverConfirmacionTicket = (enviar) => {
    const pendiente = confirmacionTicket;
    if (!pendiente) return;
    setConfirmacionTicket(null);
    if (pendiente.tipo === 'recoger') ejecutarConfirmarPedidoRecoger(pendiente.id, enviar);
    else ejecutarConfirmarPedidoDomicilio(pendiente.pedido, enviar, pendiente.zona);
  };

  const forzarLiberacionMesas = async (arrayMesasOcupadas) => {
    const lista = Array.isArray(arrayMesasOcupadas) ? arrayMesasOcupadas : [];
    if (lista.length === 0) return;
    const ids = lista.map((m) => m.id);
    setMesas((prev) => prev.map((m) => (ids.includes(m.id) ? { ...m, estado: 'Libre', pedido_actual_id: null } : m)));

    const resultados = await Promise.all(lista.map((m) => fueExitosa(
      enviarJson(`${apiUrl}/mesas/${m.id}/estado`, 'PUT', { estado: 'Libre' })
    )));
    if (resultados.some((ok) => !ok)) {
      mostrarAlertaCaja('Sin Conexión con el Servidor', 'Algunas mesas no se pudieron liberar. Verifica tu conexión.', 'error');
      await cargarDataDinamica();
    }
  };

  return {
    modalPago, setModalPago, montoRecibido, setMontoRecibido,
    modalZonaEnvio, setModalZonaEnvio,
    confirmacionTicket, setConfirmacionTicket, resolverConfirmacionTicket,
    toggleEstadoNegocio, procesarPago, liquidarPedidoRepartidor, actualizarEstadoPedido,
    confirmarPedidoRecoger, confirmarPedidoDomicilio, forzarLiberacionMesas
  };
};