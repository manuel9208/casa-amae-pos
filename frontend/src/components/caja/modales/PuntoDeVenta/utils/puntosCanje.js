// frontend/src/utils/puntosCanje.js
// Reglas puras del canje de puntos (sin estado ni red). Montos en centavos para evitar decimales.

const aCentavos = (n) => Math.round((Number(n) || 0) * 100);

const permiteCanje = (valor) => valor !== false && String(valor) !== 'false' && valor !== 0;

const parsearCarrito = (carrito) => {
  if (Array.isArray(carrito)) return carrito;
  try { const c = JSON.parse(carrito || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; }
};

/** Separa el carrito en platillos que sí/no participan en el canje (misma regla que ModalPago). */
export const calcularCanjeCarrito = (carrito, productos = [], clasificaciones = []) => {
  const canjeables = [];
  const noCanjeables = [];
  let totalC = 0;

  parsearCarrito(carrito).forEach((item) => {
    const pId = item.producto_id || item.id;
    const nombreLimpio = String(item.nombre).replace(/\[.*?\]\s*/, '').trim().toLowerCase();
    const prodDB = (productos || []).find((p) =>
      (pId && String(p.id) === String(pId)) || String(p.nombre).trim().toLowerCase() === nombreLimpio
    );
    const catNombre = String(prodDB?.categoria || item.categoria || '').trim().toLowerCase();
    const catDB = (clasificaciones || []).find((c) => String(c.nombre).trim().toLowerCase() === catNombre);

    const catPermite = catDB ? permiteCanje(catDB.permite_canje) : true;
    const prodPermite = prodDB ? permiteCanje(prodDB.permite_canje) : true;

    if (!catPermite || !prodPermite) {
      noCanjeables.push(item);
    } else {
      const precio = Number(item.precioFinal || item.precio_base || item.precio || 0);
      totalC += aCentavos(precio) * (Number(item.cantidad) || 1);
      canjeables.push(item);
    }
  });

  return { subtotalCanjeable: totalC / 100, itemsCanjeables: canjeables, itemsNoCanjeables: noCanjeables };
};

/** Dinero que cubren los puntos, sin pasar del tope permitido. */
export const calcularDescuentoPuntos = ({ puntos, valorPeso, tope }) => {
  const valor = Number(valorPeso) > 0 ? Number(valorPeso) : 1;
  const saldoC = aCentavos((Number(puntos) || 0) * valor);
  const topeC = Math.max(0, aCentavos(tope));
  return Math.min(saldoC, topeC) / 100;
};

/** Puntos que se descuentan realmente para cubrir ese dinero (redondeo hacia arriba, como el POS actual). */
export const puntosParaDescuento = (descuentoDinero, valorPeso) => {
  const valor = Number(valorPeso) > 0 ? Number(valorPeso) : 1;
  return Math.ceil(aCentavos(descuentoDinero) / aCentavos(valor));
};