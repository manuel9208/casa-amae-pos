// BackEnd/calculos/pedidoCobro.js
// Reglas puras del cobro (sin BD, sin req/res). Todo en centavos para evitar errores de decimales.
const tieneMesa = (mesa) => mesa !== null && mesa !== undefined && String(mesa).trim() !== '';
const ESTADOS_CERRADOS = ['Cancelado', 'Finalizado', 'Liquidado'];

// ⚠️ Si tu migración del Paso 1 usó otro texto para "sin pagar", cámbialo SOLO aquí.
const ESTADO_PAGO = { PENDIENTE: 'Pendiente', PAGADO: 'Pagado', CANCELADO: 'Cancelado' };
const METODOS_COBRO = ['Efectivo', 'Tarjeta', 'Transferencia', 'Mixto', 'Puntos'];
const METODOS_MIXTO = ['Efectivo', 'Tarjeta', 'Transferencia'];
// ⚠️ Valores que se guardan en pedidos.tipo_tarjeta (ajústalos si el Paso 1 usó otros)
const TIPOS_TARJETA = { debito: 'Debito', credito: 'Credito' };

const aCentavos = (n) => Math.round((Number(n) || 0) * 100);
const deCentavos = (c) => c / 100;
const fallo = (error) => ({ ok: false, error });

// null = no vino; undefined = vino pero es inválido
const normalizarTipoTarjeta = (raw) => {
  if (raw === undefined || raw === null || raw === '') return null;
  const t = String(raw).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  return TIPOS_TARJETA[t] || undefined;
};

/**
 * Valida el cobro contra el total REAL del pedido (el que está en BD).
 * Devuelve { ok:true, metodoPago, tipoTarjeta, pagosMixtos, puntosCanjeados, aCobrar, cambio } o { ok:false, error }.
 */
const validarCobro = ({ total, metodo, tipoTarjeta, pagosMixtos, montoRecibido, puntos, valorPeso }) => {
  const totalC = aCentavos(total);
  if (totalC <= 0) return fallo('El pedido no tiene un total válido para cobrar.');
  if (!METODOS_COBRO.includes(metodo)) return fallo('Método de pago no válido.');

  const pts = Number(puntos) || 0;
  if (!Number.isInteger(pts) || pts < 0) return fallo('Los puntos a canjear deben ser un número entero.');
  const valor = Number(valorPeso) > 0 ? Number(valorPeso) : 1;
  const descuentoC = aCentavos(pts * valor);
  if (descuentoC > totalC) return fallo('Los puntos exceden el total de la orden.');
  const aCobrarC = totalC - descuentoC;

  let metodoPago = metodo;
  if (aCobrarC === 0) metodoPago = 'Puntos';
  else if (metodo === 'Puntos') return fallo('Los puntos no cubren el total; elige cómo pagar el resto.');

  const tipo = normalizarTipoTarjeta(tipoTarjeta);
  if (tipo === undefined) return fallo('Tipo de tarjeta no válido.');

  let pagos = null;
  if (metodoPago === 'Mixto') {
    const acumulado = new Map();
    for (const p of (Array.isArray(pagosMixtos) ? pagosMixtos : [])) {
      const m = String(p?.metodo || '');
      const c = aCentavos(p?.monto);
      if (!METODOS_MIXTO.includes(m) || c <= 0) return fallo('El desglose del pago mixto no es válido.');
      acumulado.set(m, (acumulado.get(m) || 0) + c);
    }
    if (acumulado.size < 2) return fallo('El pago mixto necesita al menos dos métodos.');
    const suma = [...acumulado.values()].reduce((a, b) => a + b, 0);
    if (suma !== aCobrarC) return fallo(`Los montos del pago mixto deben sumar $${deCentavos(aCobrarC).toFixed(2)}.`);
    pagos = [...acumulado].map(([metodoItem, c]) => ({ metodo: metodoItem, monto: deCentavos(c) }));
  }

  let cambioC = 0;
  if (metodoPago === 'Efectivo' && montoRecibido !== undefined && montoRecibido !== null && montoRecibido !== '') {
    const recibidoC = aCentavos(montoRecibido);
    if (recibidoC < aCobrarC) return fallo('El efectivo recibido no alcanza para cubrir la orden.');
    cambioC = recibidoC - aCobrarC;
  }

  const usaTarjeta = metodoPago === 'Tarjeta' || (pagos && pagos.some((p) => p.metodo === 'Tarjeta'));
  return {
    ok: true,
    metodoPago,
    tipoTarjeta: usaTarjeta ? tipo : null,
    pagosMixtos: pagos,
    puntosCanjeados: pts,
    aCobrar: deCentavos(aCobrarC),
    cambio: deCentavos(cambioC)
  };
};

/**
 * Estado de preparación tras cobrar (lo decide el servidor, nunca el cliente).
 *  1. Domicilio: externo -> 'Finalizado'; si no, espera chofer o liquidación.
 *  2. Con mesa: nunca se finaliza al cobrar; la cierra "Liberar Mesa".
 *  3. Mostrador/llevar/recoger: ya despachado (Listo/Entregado) -> 'Finalizado'.
 */
const estadoTrasCobro = ({ estadoActual, usaCocina, tipoConsumo, mesa, esExterno = false }) => {
  if (ESTADOS_CERRADOS.includes(estadoActual)) return estadoActual;
  const recienEntra = estadoActual === 'Pendiente';

  if (tipoConsumo === 'Domicilio') {
    if (esExterno) return 'Finalizado';
    if (recienEntra) return usaCocina ? 'Pagado' : 'Listo';
    return estadoActual; // Listo = espera chofer; En Camino/Entregado los cierra la liquidación
  }

  if (tieneMesa(mesa)) {
    if (recienEntra) return usaCocina ? 'Pagado' : 'Listo'; // 'Listo' -> Entregas -> "Servir Mesa"
    return estadoActual;
  }

  if (recienEntra) return usaCocina ? 'Pagado' : 'Finalizado';
  if (['Listo', 'Entregado'].includes(estadoActual)) return 'Finalizado';
  return estadoActual;
};

module.exports = { ESTADO_PAGO, METODOS_COBRO, METODOS_MIXTO, validarCobro, estadoTrasCobro };