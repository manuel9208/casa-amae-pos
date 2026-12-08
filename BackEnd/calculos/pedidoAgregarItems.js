// BackEnd/calculos/pedidoAgregarItems.js
// Funciones puras de "agregar platillos a un pedido existente". Sin SQL ni req/res.
const { estaPagado } = require('./pedidoEstado');

const calcularDiferencia = (items) =>
  items.reduce((sum, i) => sum + (Number(i.precioFinal || 0) * (Number(i.cantidad) || 1)), 0);

// Se mantiene JSON.parse sin protección: un carrito corrupto debe fallar, no borrarse.
const fusionarCarrito = (carritoActual, itemsNuevos) => {
  const viejo = typeof carritoActual === 'string' ? JSON.parse(carritoActual) : (carritoActual || []);
  return [...viejo, ...itemsNuevos];
};

// ¿El pedido ya está incluido en algún corte de caja?
const pedidoEnCorte = (filas, pedidoId) =>
  filas.some((row) => {
    try {
      const inc = typeof row.pedidos_incluidos === 'string' ? JSON.parse(row.pedidos_incluidos) : row.pedidos_incluidos;
      return Array.isArray(inc) && inc.map(String).includes(String(pedidoId));
    } catch (e) { return false; }
  });

// Con cocina: lo ya avanzado se reabre a 'Preparando'. Sin cocina: vive en 'Listo' (salvo 'Pendiente').
const estadoTrasAgregar = ({ estadoActual, usaCocina }) => {
  if (usaCocina) {
    return ['Listo', 'Entregado', 'Finalizado'].includes(estadoActual) ? 'Preparando' : estadoActual;
  }
  return estadoActual === 'Pendiente' ? 'Pendiente' : 'Listo';
};

// Matriz de pagos: si ya estaba pagado, la diferencia se suma o convierte el pedido en Mixto.
const calcularPagoDiferencia = ({ pedido, diferencia, metodoDiferencia }) => {
  let metodoPago = pedido.metodo_pago;
  let pagosMixtos = pedido.pagos_mixtos;

  if (!(estaPagado(pedido.metodo_pago) && metodoDiferencia)) return { metodoPago, pagosMixtos };

  if (pedido.metodo_pago === 'Mixto') {
    let desglose = [];
    try {
      desglose = typeof pedido.pagos_mixtos === 'string' ? JSON.parse(pedido.pagos_mixtos) : (pedido.pagos_mixtos || []);
    } catch (e) { desglose = []; }
    const idx = desglose.findIndex((p) => p.metodo === metodoDiferencia);
    if (idx >= 0) desglose[idx].monto = Number(desglose[idx].monto) + diferencia;
    else desglose.push({ metodo: metodoDiferencia, monto: diferencia });
    pagosMixtos = JSON.stringify(desglose);
    metodoPago = 'Mixto';
  } else if (metodoDiferencia !== pedido.metodo_pago) {
    pagosMixtos = JSON.stringify([
      { metodo: pedido.metodo_pago, monto: Number(pedido.total || 0) },
      { metodo: metodoDiferencia, monto: diferencia }
    ]);
    metodoPago = 'Mixto';
  }
  // Mismo método: solo sube el total.
  return { metodoPago, pagosMixtos };
};

module.exports = { calcularDiferencia, fusionarCarrito, pedidoEnCorte, estadoTrasAgregar, calcularPagoDiferencia };