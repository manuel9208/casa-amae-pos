// src/components/caja/hooks/useAgregarPlatillo.js
import { useState } from 'react';
import { esPedidoPagado } from '../pedidoEstadoUtils';
import { enviarJson, leerJsonSeguro, leerErrorSeguro } from '../utils/cajaHttp';

export const useAgregarPlatillo = ({ apiUrl, pedidosAuditados, mostrarAlertaCaja, cargarDataDinamica, isSubmitting, setIsSubmitting }) => {
  const [modalAgregarPlatillo, setModalAgregarPlatillo] = useState(null);
  const [modalCobrarDiferencia, setModalCobrarDiferencia] = useState(null);

  // Bloqueo: auditado / Cancelado / Liquidado / Finalizado sin mesa (ese caso exige "Nuevo Pedido").
  const puedeAgregarPlatillo = (pedido) => {
    if (!pedido) return false;
    if (pedidosAuditados && pedidosAuditados.has(pedido.id)) return false;
    if (['Cancelado', 'Liquidado'].includes(pedido.estado_preparacion)) return false;
    if (pedido.estado_preparacion === 'Finalizado' && pedido.tipo_consumo !== 'Local') return false;
    return true;
  };

  const abrirModalAgregarPlatillo = (pedido) => {
    if (!puedeAgregarPlatillo(pedido)) {
      mostrarAlertaCaja('No disponible', 'Esta orden ya fue cerrada. Si el cliente quiere más productos, levanta un Nuevo Pedido.', 'error');
      return;
    }
    setModalAgregarPlatillo(pedido);
  };

  const agregarPlatilloAPedido = async (pedidoId, itemsNuevos, metodoPagoDiferencia = null) => {
    if (isSubmitting || !pedidoId || !Array.isArray(itemsNuevos) || itemsNuevos.length === 0) return;
    setIsSubmitting(true);
    try {
      const payload = { items: itemsNuevos };
      if (metodoPagoDiferencia) payload.metodo_pago_diferencia = metodoPagoDiferencia;

      const res = await enviarJson(`${apiUrl}/pedidos/${pedidoId}/agregar-items`, 'POST', payload);
      if (res.ok) {
        const data = (await leerJsonSeguro(res)) || {};
        await cargarDataDinamica(); // el servidor recalcula total, inventario y estado
        const cantidad = Array.isArray(data.items_agregados)
          ? data.items_agregados.length
          : (Number(data.items_agregados) || itemsNuevos.length);
        mostrarAlertaCaja('Platillo Agregado', `Se agregó${cantidad > 1 ? 'n' : ''} ${cantidad} platillo(s) a la orden #${data.pedido?.numero_pedido || ''}.`, 'success');
      } else {
        const errData = await leerErrorSeguro(res);
        mostrarAlertaCaja(errData.requiere_nuevo_pedido ? 'Orden Cerrada' : 'Error', errData.error || 'No se pudo agregar el platillo a la orden.', 'error');
      }
    } catch (error) {
      mostrarAlertaCaja('Sin Conexión', 'No se pudo conectar con el servidor para agregar el platillo. Verifica tu conexión.', 'error');
    }
    setTimeout(() => setIsSubmitting(false), 200);
  };

  const confirmarItemsAgregarPlatillo = (itemsNuevos) => {
    const pedidoObjetivo = modalAgregarPlatillo;
    if (!pedidoObjetivo || !Array.isArray(itemsNuevos) || itemsNuevos.length === 0) return;
    setModalAgregarPlatillo(null);
    if (esPedidoPagado(pedidoObjetivo)) setModalCobrarDiferencia({ pedido: pedidoObjetivo, itemsNuevos });
    else agregarPlatilloAPedido(pedidoObjetivo.id, itemsNuevos, null);
  };

  const confirmarCobroDiferenciaPlatillo = (metodoPagoDiferencia) => {
    if (!modalCobrarDiferencia) return;
    const { pedido, itemsNuevos } = modalCobrarDiferencia;
    setModalCobrarDiferencia(null);
    agregarPlatilloAPedido(pedido.id, itemsNuevos, metodoPagoDiferencia);
  };

  return {
    modalAgregarPlatillo, setModalAgregarPlatillo, modalCobrarDiferencia, setModalCobrarDiferencia,
    abrirModalAgregarPlatillo, confirmarItemsAgregarPlatillo, confirmarCobroDiferenciaPlatillo,
    agregarPlatilloAPedido, puedeAgregarPlatillo
  };
};