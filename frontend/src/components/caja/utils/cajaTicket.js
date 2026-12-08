// src/components/caja/utils/cajaTicket.js
// Texto plano del ticket térmico (32 columnas). Función pura.
import { normalizarPagosMixtos } from '../../../utils/pagosMixtos';
import { parsearCarrito } from './cajaCalculos';
import { leerContactoPedido } from '../../../utils/pedidoContacto';

const ANCHO = 32;

export const stripEmojis = (str) => String(str || '')
  .replace(/([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF])/g, '')
  .replace(/[⭐🔹🔸📝❌🔄]/g, '')
  .trim();

const formatearLinea = (texto, maxLen = ANCHO, prefijo = '') => {
  if (!texto) return '';
  const words = String(texto).split(' ');
  let result = '';
  let currentLine = prefijo;
  words.forEach((word) => {
    if ((currentLine + word).length > maxLen) {
      if (currentLine.trim() !== '') result += currentLine.trim() + '\n';
      currentLine = prefijo + word + ' ';
    } else {
      currentLine += word + ' ';
    }
  });
  if (currentLine.trim() !== '') result += currentLine.trim() + '\n';
  return result;
};

const center = (text) => {
  const str = String(text || '');
  if (str.length > ANCHO) return formatearLinea(str, ANCHO);
  const pad = Math.floor((ANCHO - str.length) / 2);
  return ' '.repeat(Math.max(0, pad)) + str + '\n';
};

const SEPARADOR = `${'-'.repeat(ANCHO)}\n`;
const DOBLE = `${'='.repeat(ANCHO)}\n`;

// Una fila: texto a la izquierda y valor a la derecha. Si no cabe, el valor baja a la siguiente línea.
const filaTexto = (izq, der) => {
  const a = String(izq || '');
  const b = String(der || '');
  if (a.length + b.length + 1 <= ANCHO) return `${a}${' '.repeat(ANCHO - a.length - b.length)}${b}\n`;
  return formatearLinea(a, ANCHO) + `${' '.repeat(Math.max(0, ANCHO - b.length))}${b}\n`;
};

const dinero = (n) => `$${Number(n || 0).toFixed(2)}`;

// Métodos que en realidad significan "todavía no se cobra"
const METODOS_SIN_COBRO = ['', 'Por Cobrar', 'Pendiente', 'Cuenta Abierta'];

const leerInstruccion = (valor) => {
  if (!valor) return null;
  if (typeof valor === 'string') { try { return JSON.parse(valor); } catch (e) { return null; } }
  return valor;
};

// Función pura: qué debe decir el ticket sobre el pago (la usan el ticket de texto y el de pantalla)
export const resumenPagoTicket = (pedido = {}) => {
  const metodoReal = String(pedido.metodo_pago || '').trim();
  const instruccion = leerInstruccion(pedido.instruccion_pago);
  const cancelado = pedido.estado_pago === 'Cancelado';
  const pagado = pedido.estado_pago === 'Pagado' || (!pedido.estado_pago && !METODOS_SIN_COBRO.includes(metodoReal));
  const total = Number(pedido.total || 0);

  const metodo = pagado ? (metodoReal || 'Efectivo') : (instruccion?.metodo || 'Por definir');
  const desglose = pagado && metodoReal === 'Mixto' ? (normalizarPagosMixtos(pedido.pagos_mixtos) || []) : [];
  const pagaCon = !pagado && !cancelado && instruccion?.metodo === 'Efectivo' ? (Number(instruccion.paga_con) || 0) : 0;

  return {
    estado: cancelado ? 'CANCELADO' : (pagado ? 'PAGADO' : 'PENDIENTE DE PAGO'),
    pagado,
    cancelado,
    metodo: stripEmojis(metodo).toUpperCase(),
    desglose,
    porCobrar: pagado || cancelado ? 0 : total,
    pagaCon,
    cambio: pagaCon > total ? pagaCon - total : 0,
    tieneInstruccion: Boolean(instruccion?.metodo)
  };
};

export const construirTextoTicket = (pedido, configGlobal) => {
  let receipt = '';

  receipt += center(stripEmojis(configGlobal?.nombre_negocio || 'Mi Negocio'));
  if (configGlobal?.ticket_domicilio) receipt += center(stripEmojis(configGlobal.ticket_domicilio));
  if (configGlobal?.whatsapp) receipt += center(`Tel: ${configGlobal.whatsapp}`);
  receipt += SEPARADOR;

  receipt += `TICKET: #${pedido.numero_pedido}\n`;
  receipt += `FECHA: ${new Date().toLocaleString('es-MX')}\n`;
  const contacto = leerContactoPedido(pedido);
  const pago = resumenPagoTicket(pedido);
  receipt += formatearLinea(stripEmojis(contacto.nombre), ANCHO, 'CLIENTE: ');
  if (contacto.telefono) receipt += `TEL: ${contacto.telefono}\n`;
  if (contacto.direccion && contacto.direccion !== 'Pendiente de dirección') receipt += formatearLinea(stripEmojis(contacto.direccion), ANCHO, 'DIR: ');
  // Solo pedidos viejos (sin instruccion_pago) muestran el texto de cobro antiguo
  if (contacto.textoCobro && !pago.pagado && !pago.tieneInstruccion) receipt += formatearLinea(stripEmojis(contacto.textoCobro).toUpperCase(), ANCHO, '>> ');
  receipt += `TIPO: ${stripEmojis(pedido.tipo_consumo)}\n`;
  if (pedido.mesa) receipt += `MESA: ${pedido.mesa}\n`;
  receipt += SEPARADOR;

  parsearCarrito(pedido.carrito).forEach((item) => {
    const cant = item.cantidad || 1;
    const inicio = `${cant}x ${stripEmojis(item.nombre)}`;
    const fin = `$${Number(item.precioFinal || 0).toFixed(2)}`;

    if ((inicio.length + fin.length + 1) <= ANCHO) {
      receipt += `${inicio}${' '.repeat(Math.max(0, ANCHO - (inicio.length + fin.length)))}${fin}\n`;
    } else {
      receipt += formatearLinea(inicio, ANCHO);
      receipt += `${' '.repeat(Math.max(0, ANCHO - fin.length))}${fin}\n`;
    }
    (item.extras || []).forEach((ex) => {
      receipt += formatearLinea(stripEmojis(ex.nombre), ANCHO, '  + ');
    });
  });

  // ── Bloque 1: la cuenta ──
  receipt += SEPARADOR;
  const costoEnvio = Number(pedido.costo_envio || 0);
  if (costoEnvio > 0) {
    receipt += filaTexto('SUBTOTAL', dinero(Number(pedido.total) - costoEnvio));
    receipt += filaTexto('ENVIO', dinero(costoEnvio));
  }
  if (Number(pedido.descuento_puntos) > 0) receipt += filaTexto('PAGO C/ PUNTOS', `-${pedido.descuento_puntos} pts`);
  receipt += filaTexto('TOTAL', dinero(pedido.total));

  // ── Bloque 2: cómo se paga ──
  receipt += DOBLE;
  receipt += filaTexto('METODO DE PAGO', pago.metodo);
  pago.desglose.forEach((pm) => {
    receipt += filaTexto(`  > ${stripEmojis(pm.metodo).toUpperCase()}`, dinero(pm.monto));
  });
  if (pago.porCobrar > 0) receipt += filaTexto('POR COBRAR', dinero(pago.porCobrar));
  if (pago.pagaCon > 0) {
    receipt += filaTexto('PAGA CON', dinero(pago.pagaCon));
    receipt += filaTexto('CAMBIO', dinero(pago.cambio));
  }

  // ── Bloque 3: estado del pago ──
  receipt += SEPARADOR;
  receipt += center(`*** ${pago.estado} ***`);
  receipt += SEPARADOR;

  if (configGlobal?.ticket_mensaje_final) {
    receipt += center(stripEmojis(configGlobal.ticket_mensaje_final));
  }
  receipt += '\n\n\n\n';
  return receipt;
};