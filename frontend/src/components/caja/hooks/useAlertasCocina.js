// src/components/caja/hooks/useAlertasCocina.js
import { useState } from 'react';
import { enviarJson, fueExitosa } from '../utils/cajaHttp';
import { parsearCarrito, agregarExtraAItem, redondear2 } from '../utils/cajaCalculos';

export const useAlertasCocina = ({
  apiUrl, mesas, setPedidos, setMesas, mostrarAlertaCaja, cargarDataDinamica, isSubmitting, setIsSubmitting
}) => {
  const [modalResolver, setModalResolver] = useState(null);
  const [itemAfectadoIdx, setItemAfectadoIdx] = useState(null);
  const [accionAlerta, setAccionAlerta] = useState('');
  const [ingredienteReemplazo, setIngredienteReemplazo] = useState('');
  const [modalAgregarExtra, setModalAgregarExtra] = useState(null);
  const [alertaCobroExtra, setAlertaCobroExtra] = useState(null);

  const limpiarAlerta = async (id) => {
    setPedidos((prev) => prev.map((p) => (p.id === id ? { ...p, alerta_cocina: null } : p)));
    const ok = await fueExitosa(enviarJson(`${apiUrl}/pedidos/${id}/alerta`, 'PUT', { alerta_cocina: null }));
    if (!ok) await cargarDataDinamica();
  };

  const abrirModalResolver = (pedido) => {
    setModalResolver(pedido);
    // El mensaje de Cocina trae el índice incrustado: "[IDX:2] 🚨 FALTANTE: ..."
    const match = String(pedido?.alerta_cocina || '').match(/\[IDX:(\d+)\]/);
    setItemAfectadoIdx(match ? match[1] : '');
    setAccionAlerta('');
    setIngredienteReemplazo('');
  };

  const enviarRespuestaCocina = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!modalResolver) return;

    const items = parsearCarrito(modalResolver.carrito); // copia: no se muta el estado
    const idx = Number.parseInt(itemAfectadoIdx, 10);
    const requierePlatillo = accionAlerta === 'quitar' || accionAlerta === 'cambiar';

    if (requierePlatillo && (!Number.isInteger(idx) || !items[idx])) {
      mostrarAlertaCaja('Falta el platillo', 'Selecciona el platillo afectado antes de responder a Cocina.', 'error');
      return;
    }
    if (accionAlerta === 'cambiar' && !String(ingredienteReemplazo || '').trim()) {
      mostrarAlertaCaja('Falta el reemplazo', 'Elige el ingrediente de reemplazo.', 'error');
      return;
    }

    let estadoNuevo = modalResolver.estado_preparacion;
    let textoRespuesta = 'CAJA RESPONDE: Revisado.';

    if (accionAlerta === 'cancelar') {
      estadoNuevo = 'Cancelado';
      textoRespuesta = 'CAJA RESPONDE: Se canceló todo el pedido.';
    } else if (accionAlerta === 'quitar') {
      items[idx] = { ...items[idx], extras: [...(items[idx].extras || []), { nombre: '❌ SIN ingrediente faltante', precioExtra: 0 }] };
      textoRespuesta = 'CAJA RESPONDE: El cliente aceptó quitarlo.';
    } else if (accionAlerta === 'cambiar') {
      items[idx] = { ...items[idx], extras: [...(items[idx].extras || []), { nombre: `🔄 Cambiar por: ${ingredienteReemplazo}`, precioExtra: 0 }] };
      textoRespuesta = `CAJA RESPONDE: Cambiar por ${ingredienteReemplazo}.`;
    } else if (accionAlerta === 'aceptar') {
      textoRespuesta = 'CAJA RESPONDE: El cliente aceptó tu propuesta.';
    }

    const pedidoId = modalResolver.id;
    const numeroPedido = modalResolver.numero_pedido;
    const esCancelacion = accionAlerta === 'cancelar';
    const mesaPedido = modalResolver.mesa;
    const mesaIdParaLiberar = esCancelacion && mesaPedido
      ? mesas.find((m) => String(m.numero_mesa) === String(mesaPedido))?.id
      : null;

    // 1. Cambio visual inmediato
    setPedidos((prev) => prev.map((p) => (p.id === pedidoId
      ? { ...p, estado_preparacion: estadoNuevo, alerta_cocina: textoRespuesta, carrito: items }
      : p)));
    if (esCancelacion && mesaPedido) {
      setMesas((prev) => prev.map((m) => (String(m.numero_mesa) === String(mesaPedido) ? { ...m, estado: 'Libre' } : m)));
    }
    setModalResolver(null); setItemAfectadoIdx(''); setAccionAlerta(''); setIngredienteReemplazo('');

    // 2. Sincronización con verificación
    const peticiones = [
      fueExitosa(enviarJson(`${apiUrl}/pedidos/${pedidoId}/estado`, 'PUT', { carrito: items, estado_preparacion: estadoNuevo })),
      fueExitosa(enviarJson(`${apiUrl}/pedidos/${pedidoId}/alerta`, 'PUT', { alerta_cocina: textoRespuesta }))
    ];
    if (mesaIdParaLiberar) {
      peticiones.push(fueExitosa(enviarJson(`${apiUrl}/mesas/${mesaIdParaLiberar}/estado`, 'PUT', { estado: 'Libre' })));
    }
    const resultados = await Promise.all(peticiones);
    if (resultados.some((ok) => !ok)) {
      mostrarAlertaCaja('Sin Conexión con el Servidor', `La respuesta a Cocina de la orden #${numeroPedido} no se guardó completa. Verifica tu conexión.`, 'error');
      await cargarDataDinamica();
    }
  };

  const confirmarAgregarExtra = async (pedidoOriginal, idxItem, extraObj) => {
    if (isSubmitting || !pedidoOriginal || !extraObj) return;
    const items = parsearCarrito(pedidoOriginal.carrito);
    const idx = Number(idxItem);
    if (!items[idx]) {
      mostrarAlertaCaja('Error', 'No se encontró el platillo en la orden.', 'error');
      return;
    }
    setIsSubmitting(true);

    const { item, montoACobrar } = agregarExtraAItem(items[idx], extraObj);
    items[idx] = item;
    const nuevoTotal = redondear2(Number(pedidoOriginal.total || 0) + montoACobrar);

    setPedidos((prev) => prev.map((p) => (p.id === pedidoOriginal.id ? { ...p, carrito: items, total: nuevoTotal } : p)));
    setModalAgregarExtra(null);
    setAlertaCobroExtra({ orden: pedidoOriginal.numero_pedido, platillo: item.nombre, extra: extraObj.nombre, monto: montoACobrar });

    const ok = await fueExitosa(enviarJson(`${apiUrl}/pedidos/${pedidoOriginal.id}/estado`, 'PUT', {
      carrito: items, total: nuevoTotal, estado_preparacion: pedidoOriginal.estado_preparacion
    }));
    if (!ok) {
      setAlertaCobroExtra(null);
      mostrarAlertaCaja('Sin Conexión con el Servidor', `El extra de la orden #${pedidoOriginal.numero_pedido} no se guardó. No lo cobres; verifica tu conexión.`, 'error');
      await cargarDataDinamica();
    }
    setTimeout(() => setIsSubmitting(false), 200);
  };

  return {
    modalResolver, setModalResolver, itemAfectadoIdx, setItemAfectadoIdx,
    accionAlerta, setAccionAlerta, ingredienteReemplazo, setIngredienteReemplazo,
    modalAgregarExtra, setModalAgregarExtra, alertaCobroExtra, setAlertaCobroExtra,
    limpiarAlerta, abrirModalResolver, enviarRespuestaCocina, confirmarAgregarExtra
  };
};