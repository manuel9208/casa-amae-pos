// Fórmulas puras del Punto de Venta (sin React, sin red). Futuro destino: shared/calculos.
const num = (v) => Number(v) || 0;
const cantidadDe = (item) => Number(item.cantidad) || 1;
const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export const importeItem = (item) => num(item.precioFinal) * cantidadDe(item);

export const calcularSubtotal = (carrito = []) =>
    carrito.reduce((total, item) => total + importeItem(item), 0);

const permiteCanje = (registro) =>
    registro ? (registro.permite_canje !== false && String(registro.permite_canje) !== 'false') : true;

const nombreLimpio = (item) =>
    String(item.nombre || '').replace(/^\[.*?\]\s*/, '').split('(')[0].toLowerCase().trim();

const buscarProductoDeItem = (item, productos) => {
    const idItem = item.id || item.producto_id;
    const nombre = nombreLimpio(item);
    return (productos || []).find(p => {
        if (idItem && String(p.id) === String(idItem)) return true;
        return String(p.nombre).toLowerCase().trim() === nombre;
    });
};

const categoriaDeItem = (item, prodDB) => {
    let cat = prodDB?.categoria || item.categoria || item.clasificacion;
    if (!cat && item.nombre && item.nombre.startsWith('[')) {
        const match = item.nombre.match(/\[(.*?)\]/);
        if (match) cat = match[1];
    }
    return cat;
};

export const esItemCanjeable = (item, productos = [], clasificaciones = []) => {
    const prodDB = buscarProductoDeItem(item, productos);
    const cat = String(categoriaDeItem(item, prodDB) || '').trim().toLowerCase();
    const catDB = (clasificaciones || []).find(c => String(c.nombre).trim().toLowerCase() === cat);
    return permiteCanje(prodDB) && permiteCanje(catDB);
};

export const calcularSubtotalCanjeable = (carrito = [], productos = [], clasificaciones = []) =>
    carrito.reduce((acc, item) => (esItemCanjeable(item, productos, clasificaciones) ? acc + importeItem(item) : acc), 0);

export const calcularCostoEnvio = (tipoConsumo, zonaEnvioCosto) =>
    (tipoConsumo === 'Domicilio' && zonaEnvioCosto ? Number(zonaEnvioCosto) : 0);

export const calcularTotalFinal = ({ subtotal, descuentoCupon = 0, descuentoPuntos = 0, costoEnvio = 0 }) =>
    (subtotal - (descuentoCupon + descuentoPuntos)) + costoEnvio;

// Misma regla que tenía el monolito (difiere de esPedidoPagado; ver nota)
export const esOrdenEditadaPagada = (orden) =>
    !!orden &&
    !['Pendiente', 'Por Cobrar', 'Cancelado'].includes(orden.metodo_pago) &&
    orden.estado_preparacion !== 'Pendiente';

const leerDias = (dias) => {
    if (Array.isArray(dias)) return dias;
    try { return JSON.parse(dias || '[]'); } catch (e) { return []; }
};

export const estaEnHorarioPromo = (promo, ahora = new Date()) => {
    if (!leerDias(promo.dias_aplicables).includes(DIAS_SEMANA[ahora.getDay()])) return false;
    const minutosActuales = ahora.getHours() * 60 + ahora.getMinutes();
    const [hI, mI] = (promo.hora_inicio || '00:00').split(':').map(Number);
    const [hF, mF] = (promo.hora_fin || '23:59').split(':').map(Number);
    const inicio = hI * 60 + mI;
    const fin = hF * 60 + mF;
    if (inicio <= fin) return minutosActuales >= inicio && minutosActuales <= fin;
    return !(minutosActuales < inicio && minutosActuales > fin); // horario que cruza medianoche
};

export const calcularPrecioPromo = (precioBase, tipoDescuento, valorDescuento) => {
    const base = num(precioBase);
    const valor = num(valorDescuento);
    let final = base;
    if (tipoDescuento === 'porcentaje') final = base - (base * (valor / 100));
    else if (tipoDescuento === 'descuento_fijo' || tipoDescuento === 'descontar_cantidad') final = base - valor;
    else if (tipoDescuento === 'precio_fijo') final = valor;
    return Math.max(0, final);
};

// Cupón: porcentaje o monto fijo, nunca mayor al subtotal (misma regla del monolito)
export const calcularDescuentoCupon = (cupon, subtotal) => {
    if (!cupon) return 0;
    const bruto = cupon.tipo === 'porcentaje' ? subtotal * (num(cupon.valor) / 100) : num(cupon.valor);
    return Math.min(Math.max(bruto, 0), subtotal);
};

// Diferencia de precio al sustituir un ingrediente (negativa = descuento al cliente)
export const calcularPrecioSustitucion = ({ politicas, catalogoIngredientes = [], nombreBase, nombreNuevo }) => {
    if (!politicas?.activa) return 0;
    if (politicas.modalidad === 'fija') return num(politicas.tarifa_fija);
    const precioDe = (nombre) => {
        const ing = (catalogoIngredientes || []).find(i => i.nombre === nombre);
        return num(ing?.precio_extra || ing?.precioExtra);
    };
    return precioDe(nombreNuevo) - precioDe(nombreBase);
};