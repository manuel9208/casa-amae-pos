// src/components/caja/pedidoEstadoUtils.js
// Única fuente (frontend) para saber si un pedido está PAGADO. Igual que BackEnd/calculos/pedidoEstado.js
export const METODOS_TARJETA = ['Tarjeta', 'Tarjeta de Débito', 'Tarjeta de Crédito'];
export const METODOS_PAGADOS = ['Efectivo', ...METODOS_TARJETA, 'Transferencia', 'Mixto', 'Puntos'];

export const esPedidoPagado = (pedido) => !!pedido && METODOS_PAGADOS.includes(pedido.metodo_pago);

// /cobrar acepta 'Tarjeta' + tipo_tarjeta ('Debito' | 'Credito')
export const metodoParaCobro = (metodo) => {
  if (metodo === 'Tarjeta de Débito') return { metodo: 'Tarjeta', tipoTarjeta: 'Debito' };
  if (metodo === 'Tarjeta de Crédito') return { metodo: 'Tarjeta', tipoTarjeta: 'Credito' };
  return { metodo, tipoTarjeta: null };
};