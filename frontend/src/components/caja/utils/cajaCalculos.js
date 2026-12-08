// src/components/caja/utils/cajaCalculos.js
// Funciones puras de Caja (sin React, sin red). Solo para MOSTRAR; el servidor decide.

export const esVerdadero = (v) => v === true || v === 'true';

export const redondear2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Devuelve SIEMPRE una copia nueva del carrito: nunca se muta el estado de React.
export const parsearCarrito = (carrito) => {
  try {
    const arr = typeof carrito === 'string' ? JSON.parse(carrito || '[]') : carrito;
    return Array.isArray(arr) ? JSON.parse(JSON.stringify(arr)) : [];
  } catch (e) {
    return [];
  }
};

export const METODOS_LIQUIDABLES = ['Efectivo', 'Mixto', 'Transferencia'];

export const metodoLiquidacion = (pedido) =>
  (pedido && METODOS_LIQUIDABLES.includes(pedido.metodo_pago) ? pedido.metodo_pago : 'Efectivo');

// Misma regla que tenía procesarPago (sin cambios de negocio).
export const estadoTrasCobroCaja = (pedido, usaCocina) => {
  const estadoActual = pedido.estado_preparacion;

  // Domicilio cobrado antes de asignar repartidor: sigue pendiente de despacho.
  if (pedido.tipo_consumo === 'Domicilio' && estadoActual === 'Listo') return 'Listo';

  if (['Entregado', 'Listo', 'En Camino'].includes(estadoActual)) {
    return (pedido.tipo_consumo === 'Local' && pedido.mesa) ? 'Entregado' : 'Finalizado';
  }
  if (!usaCocina && ['Pendiente', 'Por Confirmar'].includes(estadoActual)) {
    return pedido.tipo_consumo === 'Domicilio' ? 'Listo' : 'Finalizado';
  }
  if (['Pendiente', 'Por Confirmar'].includes(estadoActual)) return 'Pagado';
  return estadoActual;
};

export const precioDeExtra = (extraObj) =>
  Number(extraObj?.precio_extra || extraObj?.precioExtra || 0) || 0;

// precioFinal es POR UNIDAD: el total sube extra × cantidad.
export const agregarExtraAItem = (item, extraObj) => {
  const precioExtra = precioDeExtra(extraObj);
  const cantidad = Number(item?.cantidad) || 1;
  return {
    item: {
      ...item,
      extras: [...(item.extras || []), { nombre: extraObj.nombre, precioExtra, tipo: 'extra' }],
      precioFinal: redondear2(Number(item.precioFinal || 0) + precioExtra)
    },
    montoACobrar: redondear2(precioExtra * cantidad)
  };
};