// frontend/src/utils/pedidoContacto.js
// Única fuente para leer nombre, teléfono, dirección y forma de pago de un pedido.
// Pedidos nuevos: campos propios. Pedidos viejos: se separan del texto de direccion_entrega.

const RE_NOMBRE = /A NOMBRE DE:\s*([^|]+)/i;
const RE_TEL = /(?:TEL(?:[ÉE]FONO)?|CONTACTO):\s*([0-9\s-]+)/i;
const RE_COBRO = /[[(]([^\])]*?(?:cambio|pagar|pago)[^\])]*)[\])]/i;

const soloDigitos = (v) => String(v ?? '').replace(/\D/g, '');

const limpiarNombre = (v) => {
  const t = String(v ?? '').replace(/(A NOMBRE DE:\s*)+/gi, '').split('|')[0].trim();
  return t && !['null', 'undefined'].includes(t.toLowerCase()) ? t : '';
};

export const leerInstruccionPago = (valor) => {
  let obj = valor;
  if (typeof obj === 'string') { try { obj = JSON.parse(obj); } catch (e) { return null; } }
  if (!obj || typeof obj !== 'object' || !obj.metodo) return null;
  const pagaCon = Number(obj.paga_con);
  return { metodo: String(obj.metodo), paga_con: Number.isFinite(pagaCon) && pagaCon > 0 ? pagaCon : null };
};

export const textoInstruccionPago = (ins) => {
  if (!ins) return null;
  if (ins.metodo === 'Efectivo') return ins.paga_con ? `Paga con $${ins.paga_con.toFixed(2)} · Llevar cambio` : 'Pagará en efectivo';
  return `Pagará con ${ins.metodo}`;
};

export const limpiarDireccion = (texto) => String(texto || '')
  .replace(new RegExp(RE_COBRO.source, 'gi'), '')
  .replace(/A NOMBRE DE:\s*[^|]+/gi, '')
  .replace(/(?:PEDIDO POR TEL[ÉE]FONO\s*-\s*)?(?:TEL(?:[ÉE]FONO)?|CONTACTO):\s*[0-9\s-]*/gi, '')
  .replace(/(?:📱\s*)?PAGO:\s*[a-zA-ZÁÉÍÓÚáéíóú]+/gi, '')
  .split('|').map((p) => p.trim()).filter(Boolean).join(', ')
  .replace(/^,+|,+$/g, '').trim();

export const leerContactoPedido = (pedido) => {
  const p = pedido || {};
  const dir = String(p.direccion_entrega || '');
  const ins = leerInstruccionPago(p.instruccion_pago);
  const cobroLegado = dir.match(RE_COBRO);

  const nombreCampo = limpiarNombre(p.cliente_nombre);
  const nombre = nombreCampo && nombreCampo !== 'Invitado'
    ? nombreCampo
    : (limpiarNombre(dir.match(RE_NOMBRE)?.[1]) || 'Invitado');

  const telefono = soloDigitos(p.cliente_telefono || p.cliente?.telefono || p.telefono)
    || soloDigitos(dir.match(RE_TEL)?.[1]);

  return {
    nombre,
    telefono,
    direccion: limpiarDireccion(dir),
    instruccionPago: ins,
    textoCobro: ins ? textoInstruccionPago(ins) : (cobroLegado ? cobroLegado[1].trim() : null),
    sugiereTransferencia: ins ? ins.metodo === 'Transferencia' : /TRANSFERENCIA/i.test(dir)
  };
};