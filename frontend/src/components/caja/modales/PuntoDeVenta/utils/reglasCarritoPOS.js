// Reglas puras para cambiar cantidades en el carrito (copia fiel del original).
const sumarCantidades = (carrito, filtro) =>
  carrito.filter(filtro).reduce((s, p) => s + (Number(p.cantidad) || 1), 0);

export const validarCambioCantidad = ({ carrito = [], idTicket, delta, promocionesActivas = [] }) => {
  const item = carrito.find((i) => i.idTicket === idTicket);
  if (!item) return { ok: false };

  const nuevaCantidad = (Number(item.cantidad) || 1) + delta;
  if (nuevaCantidad <= 0) return { ok: false }; // Regla 1: no baja de 1

  // Regla 2: stock
  const usaStock = item.usa_stock === true || String(item.usa_stock) === 'true';
  const stock = Number(item.stock_preparado) || 0;
  if (usaStock && delta > 0 && nuevaCantidad > stock) {
    return { ok: false, aviso: { titulo: 'Stock Insuficiente', mensaje: `¡Límite de stock! Solo quedan ${stock} disponibles en el sistema.`, tipo: 'error' } };
  }

  // Regla 3: una promo por cada platillo principal
  if (item._esPromo && delta > 0) {
    const promosActuales = sumarCantidades(carrito, (p) => p._esPromo && p._nombrePromo === item._nombrePromo);
    const promoDef = promocionesActivas.find((p) => p.nombre === item._nombrePromo);

    if (promoDef) {
      const padres = sumarCantidades(carrito, (p) => !p._esPromo && (
        String(p.id || p.producto_id) === String(promoDef.producto_trigger_id) ||
        (promoDef.categoria_trigger && String(p.categoria) === String(promoDef.categoria_trigger))
      ));
      if (promosActuales + delta > padres) {
        return { ok: false, aviso: { titulo: 'Límite de Promoción', mensaje: `Solo puedes llevar ${padres} promoción(es) porque equivale a la cantidad de platillos principales que compraste.`, tipo: 'info' } };
      }
    } else {
      const padres = sumarCantidades(carrito, (p) => !p._esPromo);
      if (promosActuales + delta > padres) {
        return { ok: false, aviso: { titulo: 'Límite', mensaje: 'Has alcanzado el máximo de artículos promocionales.', tipo: 'info' } };
      }
    }
  }

  return { ok: true, cantidad: nuevaCantidad };
};

// Suma al renglón existente si es el mismo platillo con los mismos extras; si no, agrega uno nuevo.
const firmaExtras = (extras) => (extras || []).map((e) => e.nombre).sort().join('|');

export const fusionarItemCarrito = (carrito = [], nuevoItem, cantidad = 1) => {
  const firma = firmaExtras(nuevoItem.extras);
  const idx = carrito.findIndex((i) =>
    (i.id === nuevoItem.id || i.producto_id === nuevoItem.producto_id) &&
    firmaExtras(i.extras) === firma &&
    i.precioFinal === nuevoItem.precioFinal &&
    i._isCustomizedChild === nuevoItem._isCustomizedChild &&
    i._comboGroupId === nuevoItem._comboGroupId
  );
  if (idx < 0 || nuevoItem._isCustomizedChild) return [...carrito, nuevoItem];
  return carrito.map((i, n) => (n === idx ? { ...i, cantidad: (i.cantidad || 1) + cantidad } : i));
};