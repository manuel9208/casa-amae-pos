// BackEnd/calculos/pedidoEstado.js
// Reglas puras del motor de estados (sin BD, sin req/res).

// ⚠️ Deducido de agregarPlatillos: debe ser IGUAL al METODOS_PAGADOS que tenías en el controller.
// 'Tarjeta' se conserva para que los pedidos históricos sigan contando.
const METODOS_TARJETA = ['Tarjeta', 'Tarjeta de Débito', 'Tarjeta de Crédito'];
const METODOS_PAGADOS = ['Efectivo', ...METODOS_TARJETA, 'Transferencia', 'Mixto', 'Puntos'];

// Domicilio queda fuera a propósito: su cierre depende de la liquidación del repartidor.
const TIPOS_AUTOFINALIZABLES = ['Local', 'Para llevar', 'Recoger en Local', 'Recoger'];

const estaPagado = (metodoPago) => METODOS_PAGADOS.includes(metodoPago);

// Cocina "ya inició" si algún platillo está Preparando, Listo o Finalizado
const ITEM_INICIADO = ['Preparando', 'Listo', 'Finalizado'];
const cocinaYaInicio = (carrito) => {
    let arr = carrito;
    if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch (e) { arr = []; } }
    return Array.isArray(arr) && arr.some((i) => ITEM_INICIADO.includes(i && i.estado));
};

// 💳 estado_pago que le corresponde al pedido (misma regla que la migración inicial)
const estadoPagoTras = ({ estadoReal, pagado }) => {
    if (estadoReal === 'Cancelado') return 'Cancelado';
    return pagado ? 'Pagado' : 'Pendiente';
};

// 🆕 Estado con el que NACE un pedido: cocina aún no ha tocado nada.
//  - Sin cocina: lo que abriría comanda pasa directo a 'Listo'
//  - Con cocina: 'Preparando' se convierte en cola ('Pagado' si ya se cobró, si no 'Aceptado')
const estadoInicialPedido = ({ estadoSolicitado, usaCocina, pagado }) => {
    const estado = estadoSolicitado || 'Pendiente';
    if (!usaCocina) return ['Preparando', 'Pagado', 'Aceptado'].includes(estado) ? 'Listo' : estado;
    if (estado === 'Preparando') return pagado ? 'Pagado' : 'Aceptado';
    return estado;
};

// 🆕 Platillos de un pedido nuevo: ninguno puede nacer "en preparación".
// Se conservan los que ya vengan 'Listo'/'Finalizado'; el resto queda 'Pendiente' sin cronómetro ni chef.
const carritoInicialCocina = (carrito) => (Array.isArray(carrito) ? carrito : []).map((item) => {
    if (!item || typeof item !== 'object' || ['Listo', 'Finalizado'].includes(item.estado)) return item;
    const { tiempo_inicio, chef_id, ...resto } = item;
    return { ...resto, estado: 'Pendiente' };
});

/**
 * Estado que realmente se guarda:
 *  - sin cocina, 'Preparando' se reescribe a 'Listo'
 *  - 'Entregado' + pagado + sin mesa + tipo auto-finalizable => 'Finalizado'
 */
const resolverEstadoReal = ({ estadoSolicitado, usaCocina, tipoConsumo, mesa, pagado, carrito }) => {
    let estado = estadoSolicitado;
    if (!usaCocina && estado === 'Preparando') estado = 'Listo';
    // Pagado pero cocina no ha empezado ningún platillo: queda En cola
    if (usaCocina && estado === 'Preparando' && pagado && carrito !== undefined && !cocinaYaInicio(carrito)) {
        estado = 'Pagado';
    }
    if (estado === 'Entregado' && TIPOS_AUTOFINALIZABLES.includes(tipoConsumo) && !mesa && pagado) {
        estado = 'Finalizado';
    }
    return estado;
};

/** Estado en que queda la mesa tras el cambio de estado del pedido. */
const estadoMesaTrasCambio = ({ estadoReal, pagado }) => {
    if (estadoReal === 'Cancelado' || estadoReal === 'Finalizado') return 'Libre';
    if (estadoReal === 'Entregado' && !pagado) return 'Por Pagar';
    return 'Ocupada';
};

/** Marcas de tiempo operativas que corresponden a cada estado. */
const sellosDeTiempo = (estadoReal) => {
    const sellos = [];
    if (estadoReal === 'Preparando') sellos.push('tiempo_inicio_preparacion');
    if (estadoReal === 'Listo') sellos.push('tiempo_listo');
    if (estadoReal === 'En Camino') sellos.push('tiempo_salida_reparto');
    if (estadoReal === 'Entregado' || estadoReal === 'Finalizado') sellos.push('tiempo_entregado');
    return sellos;
};

const EVENTO_POR_ESTADO = {
    'Pagado': 'pedido_confirmado_cocina',
    'Por Confirmar': 'pedido_confirmado_cocina',
    'Preparando': 'en_preparacion',
    'Listo': 'pedido_listo',
    'En Camino': 'repartidor_en_camino',
    'Cancelado': 'cancelado'
};

const eventoNotificacionPorEstado = (estadoReal) =>
    Object.prototype.hasOwnProperty.call(EVENTO_POR_ESTADO, estadoReal) ? EVENTO_POR_ESTADO[estadoReal] : null;

module.exports = {
    METODOS_TARJETA, METODOS_PAGADOS, TIPOS_AUTOFINALIZABLES, estaPagado, cocinaYaInicio, estadoPagoTras,
    estadoInicialPedido, carritoInicialCocina,
    resolverEstadoReal, estadoMesaTrasCambio, sellosDeTiempo, eventoNotificacionPorEstado
};