// Reglas puras para validar y armar el pedido (copia fiel del monolito).
const tel10 = (t) => String(t || '').length === 10;
const telParcial = (t) => { const n = String(t || '').length; return n > 0 && n < 10; };

export const formularioOrdenIncompleto = ({
    carrito, isSubmitting, nombreOrden, tipoConsumo, notaOpcional, zonaEnvioCosto,
    telefonoCliente, telefonoOrdenRapida, mesaObligatoria, mesaSeleccionada
}) =>
    carrito.length === 0 || isSubmitting || !nombreOrden.trim() ||
    (tipoConsumo === 'Domicilio' && (!notaOpcional.trim() || zonaEnvioCosto === '' || (!tel10(telefonoCliente) && !tel10(telefonoOrdenRapida)))) ||
    (tipoConsumo === 'Recoger' && !tel10(telefonoCliente) && !tel10(telefonoOrdenRapida)) ||
    (tipoConsumo === 'Para llevar' && (telParcial(telefonoCliente) || telParcial(telefonoOrdenRapida))) ||
    (tipoConsumo === 'Local' && mesaObligatoria && !mesaSeleccionada);

export const avisoOrdenInvalida = ({ nombreOrden, tipoConsumo, zonaEnvioCosto, notaOpcional, telefono, mesaObligatoria, mesaSeleccionada }) => {
    if (!nombreOrden.trim()) return { titulo: 'Dato Requerido', mensaje: 'El nombre del cliente para la orden es obligatorio.', tipo: 'info' };
    if (tipoConsumo === 'Domicilio') {
        if (zonaEnvioCosto === '' || zonaEnvioCosto === null || Number(zonaEnvioCosto) === 0) return { titulo: 'Zona Requerida', mensaje: 'Debes seleccionar una Zona de Envío obligatoria.', tipo: 'error' };
        if (!notaOpcional.trim()) return { titulo: 'Dirección Requerida', mensaje: 'Debes ingresar la dirección de entrega.', tipo: 'error' };
        if (!telefono) return { titulo: 'Teléfono Requerido', mensaje: 'Se requiere un número de contacto para envíos a domicilio.', tipo: 'error' };
    }
    if (tipoConsumo === 'Local' && mesaObligatoria && !mesaSeleccionada) {
        return { titulo: 'Mesa Requerida', mensaje: 'La configuración del negocio exige asignar una mesa para órdenes de consumo Local.', tipo: 'error' };
    }
    return null;
};

export const expandirCarrito = (carrito = []) => carrito.flatMap((item) =>
    Array.from({ length: item.cantidad || 1 }, (_, i) => ({ ...item, cantidad: 1, idTicket: `${item.idTicket}_${i}` })));

// Solo la dirección: el nombre, el teléfono y la forma de pago viajan en sus propios campos
export const armarDireccionEntrega = ({ notaOpcional, tipoConsumo }) => {
    const dir = String(notaOpcional || '').trim();
    if (tipoConsumo === 'Domicilio' && !dir) return 'Pendiente de dirección';
    return dir;
};

// Cómo pagará al recibir (cuenta abierta). null = no se manda y no se toca lo ya guardado
export const armarInstruccionPago = (detallesCuentaAbierta) => {
    if (!detallesCuentaAbierta?.metodo) return null;
    const pagaCon = detallesCuentaAbierta.metodo === 'Efectivo' ? (Number(detallesCuentaAbierta.monto) || null) : null;
    return { metodo: detallesCuentaAbierta.metodo, paga_con: pagaCon };
};

// Al editar se respeta SIEMPRE el estado real; sin cocina, va directo a 'Listo'
export const estadoInicialPedido = ({ ordenEditando, metodoAcelerado, usaCocina }) => {
    if (ordenEditando) return ordenEditando.estado_preparacion;
    if (metodoAcelerado === 'Mandar a Cocina' || metodoAcelerado === 'Cuenta Abierta') return usaCocina ? 'Preparando' : 'Listo';
    return 'Pendiente';
};