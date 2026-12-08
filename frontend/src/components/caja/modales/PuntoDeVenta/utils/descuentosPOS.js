// Fórmulas puras de descuentos del POS (sin React, sin red).
// ⚠️ Pendiente aprobado: moverlas a shared/calculos cuando el backend recalcule totales.

const esFalso = (v) => v === false || String(v) === 'false';

export const valorPesoPuntos = (configGlobal) => Number(configGlobal?.puntos_valor_peso) || 1;

export const canjePuntosActivo = (configGlobal) =>
  configGlobal?.puntos_canje_activo === undefined ? true : String(configGlobal.puntos_canje_activo) === 'true';

export const calcularSubtotal = (carrito = []) =>
  carrito.reduce((t, i) => t + (Number(i.precioFinal) || 0) * (Number(i.cantidad) || 1), 0);

// ---------- CUPONES ----------
export const motivoCuponInvalido = (cupon, ahora = new Date()) => {
  if (!cupon || cupon.valor === undefined || cupon.valor === null) return 'Cupón no encontrado.';
  if (esFalso(cupon.activo)) return 'El cupón está inactivo.';
  if (cupon.fecha_expiracion && new Date(cupon.fecha_expiracion) < ahora) return 'El cupón ha expirado.';
  if (cupon.limite_usos && Number(cupon.usos_actuales) >= Number(cupon.limite_usos)) return 'Límite de usos alcanzado.';
  return null;
};

export const calcularDescuentoCupon = (cupon, subtotal) => {
  if (!cupon) return 0;
  const descuento = cupon.tipo === 'porcentaje'
    ? subtotal * (Number(cupon.valor) / 100)
    : Number(cupon.valor);
  return Math.min(Math.max(Number(descuento) || 0, 0), subtotal);
};

export const textoCuponAplicado = (cupon) =>
  `¡Aplicado! -${cupon.tipo === 'porcentaje' ? `${cupon.valor}%` : `$${cupon.valor}`}`;

// ---------- PUNTOS ----------
const nombreLimpio = (nombre) =>
  String(nombre || '').replace(/^\[.*?\]\s*/, '').split('(')[0].toLowerCase().trim();

export const esItemCanjeable = (item, productos = [], clasificaciones = []) => {
  const idItem = item.id || item.producto_id;
  const nombreCarrito = nombreLimpio(item.nombre);
  const prodDB = productos.find((p) =>
    (idItem && String(p.id) === String(idItem)) || String(p.nombre).toLowerCase().trim() === nombreCarrito
  );

  let catNombre = prodDB?.categoria || item.categoria || item.clasificacion;
  if (!catNombre && String(item.nombre || '').startsWith('[')) {
    const match = item.nombre.match(/\[(.*?)\]/);
    if (match) catNombre = match[1];
  }

  const canjeProd = prodDB ? !esFalso(prodDB.permite_canje) : true;
  const catDB = clasificaciones.find(
    (c) => String(c.nombre).trim().toLowerCase() === String(catNombre || '').trim().toLowerCase()
  );
  const canjeCat = catDB ? !esFalso(catDB.permite_canje) : true;
  return canjeProd && canjeCat;
};

export const calcularSubtotalCanjeable = (carrito = [], productos = [], clasificaciones = []) =>
  carrito.reduce((acc, item) => (
    esItemCanjeable(item, productos, clasificaciones)
      ? acc + (Number(item.precioFinal) || 0) * (Number(item.cantidad) || 1)
      : acc
  ), 0);

export const calcularDescuentoPuntos = ({
  puntos, puntosDisponibles, valorPeso, subtotal, descuentoCupon, subtotalCanjeable
}) => {
  const pts = Math.min(Number(puntos) || 0, Number(puntosDisponibles) || 0);
  if (pts <= 0) return 0;
  const limite = Math.min(subtotal - descuentoCupon, subtotalCanjeable);
  return Math.max(0, Math.min(pts * valorPeso, limite));
};

export const puntosEquivalentes = (dinero, valorPeso) =>
  dinero > 0 ? Math.ceil(dinero / valorPeso) : 0;