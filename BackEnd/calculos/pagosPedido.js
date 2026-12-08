// BackEnd/calculos/pagosPedido.js
const METODOS_PAGADOS = ['Efectivo', 'Tarjeta', 'Transferencia', 'Puntos', 'Mixto'];

// Suma de los platillos nuevos (mismo cálculo que tenía el controller)
const calcularDiferencia = (itemsNuevos) =>
  (itemsNuevos || []).reduce(
    (sum, i) => sum + (Number(i.precioFinal || 0) * (Number(i.cantidad) || 1)),
    0
  );

// Con cocina: si el pedido ya avanzó, se reabre a 'Preparando' para que el platillo nuevo entre al KDS.
// Sin cocina: vive en 'Listo' (salvo que siga 'Pendiente').
const estadoTrasAgregar = (estadoActual, usaCocina) => {
  if (usaCocina) {
    return ['Listo', 'Entregado', 'Finalizado'].includes(estadoActual) ? 'Preparando' : estadoActual;
  }
  return estadoActual === 'Pendiente' ? 'Pendiente' : 'Listo';
};

// Matriz de pagos: si ya estaba pagado y llega un método para la diferencia
//  - pedido Mixto            -> se suma al método existente o se agrega al desglose
//  - método distinto         -> pasa a Mixto con ambos montos
//  - mismo método / no pagado -> no se toca método ni desglose (solo sube el total)
const resolverPagoDiferencia = ({ pedido, metodoDiferencia, diferencia }) => {
  let metodoPago = pedido.metodo_pago;
  let pagosMixtos = pedido.pagos_mixtos;
  const yaEstabaPagado = METODOS_PAGADOS.includes(pedido.metodo_pago);

  if (yaEstabaPagado && metodoDiferencia) {
    if (pedido.metodo_pago === 'Mixto') {
      let desglose = [];
      try {
        desglose = typeof pedido.pagos_mixtos === 'string'
          ? JSON.parse(pedido.pagos_mixtos)
          : (pedido.pagos_mixtos || []);
      } catch (e) { desglose = []; }
      desglose = desglose.map((p) => ({ ...p }));

      const idx = desglose.findIndex((p) => p.metodo === metodoDiferencia);
      if (idx >= 0) {
        desglose[idx].monto = Number(desglose[idx].monto) + diferencia;
      } else {
        desglose.push({ metodo: metodoDiferencia, monto: diferencia });
      }
      pagosMixtos = JSON.stringify(desglose);
      metodoPago = 'Mixto';
    } else if (metodoDiferencia !== pedido.metodo_pago) {
      pagosMixtos = JSON.stringify([
        { metodo: pedido.metodo_pago, monto: Number(pedido.total || 0) },
        { metodo: metodoDiferencia, monto: diferencia }
      ]);
      metodoPago = 'Mixto';
    }
  }
  return { metodoPago, pagosMixtos };
};

module.exports = { METODOS_PAGADOS, calcularDiferencia, estadoTrasAgregar, resolverPagoDiferencia };