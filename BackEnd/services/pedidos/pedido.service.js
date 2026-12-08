// BackEnd/services/pedidos/pedido.service.js
const db = require('../../config/db');
const PedidoRepository = require('../../repositories/pedido.repository');
const ProductoRepository = require('../../repositories/producto.repository');
const InsumoRepository = require('../../repositories/insumo.repository');
const ConfigOperativaRepository = require('../../repositories/configOperativa.repository');
const PuntosCuponesRepository = require('../../repositories/puntosCupones.repository');
const PedidoCajeroRepository = require('../../repositories/pedidoCajero.repository');
const inventarioCalc = require('../../calculos/inventario');
const ErrorNegocio = require('../../utils/errorNegocio');
const { estaPagado, estadoInicialPedido, carritoInicialCocina } = require('../../calculos/pedidoEstado');
const contacto = require('../../calculos/pedidoContacto');
const ClienteRepository = require('../../repositories/cliente.repository');


// Solo Domicilio con teléfono de 10 dígitos: enlaza o crea el cliente (decisión 1)
async function vincularClienteDomicilio({ client, empresaId, tipoConsumo, nombre, telefono, direccion }) {
    if (tipoConsumo !== 'Domicilio') return null;
    const tel = contacto.normalizarTelefono(telefono);
    if (!tel || tel.length !== 10) return null;
    const dir = String(direccion || '').trim();
    const nom = contacto.normalizarNombre(nombre);
    return ClienteRepository.vincularOCrearPorTelefono({
        empresaId, client,
        nombre: (nom && nom.toLowerCase() !== 'invitado' ? nom : 'Cliente Domicilio').slice(0, 50),
        telefono: tel,
        direccion: dir && dir !== 'Pendiente de dirección' ? dir : null
    });
}

const esVerdadero = (v) => v === true || String(v) === 'true';

const aArray = (carrito) => {
    if (Array.isArray(carrito)) return carrito;
    if (typeof carrito === 'string') {
        try { const p = JSON.parse(carrito || '[]'); return Array.isArray(p) ? p : []; } catch (e) { return []; }
    }
    return [];
};

const idProducto = (item) => {
    const n = parseInt(item.producto_id || item.id, 10);
    return Number.isNaN(n) ? null : n;
};

const normalizarEnvio = (costo_envio) => {
    if (costo_envio === undefined) return 0;
    if (typeof costo_envio === 'object' && costo_envio !== null && costo_envio.costo !== undefined) {
        return Number(costo_envio.costo);
    }
    return Number(String(costo_envio).replace(/[^0-9.-]+/g, '')) || 0;
};

// 1) Valida stock de productos "preparados" (bloquea la fila hasta el COMMIT)
async function validarStock({ client, empresaId, carritoArray }) {
    const cantRequerida = {};
    for (const item of carritoArray) {
        const id = idProducto(item);
        if (id !== null) cantRequerida[id] = (cantRequerida[id] || 0) + (parseInt(item.cantidad, 10) || 1);
    }
    for (const [pId, cant] of Object.entries(cantRequerida)) {
        const row = await ProductoRepository.obtenerStockProducto({ client, empresaId: empresaId, productoId: pId });
        if (row && esVerdadero(row.usa_stock)) {
            const stockActual = parseInt(row.stock_preparado, 10) || 0;
            if (stockActual < cant) {
                throw new ErrorNegocio(`Stock insuficiente para "${row.nombre}". Solo quedan ${stockActual} unidades.`, 400);
            }
        }
    }
}

// 2) Motor de explosión: base + sabores + extras + empaques globales
async function descontarInventario({ client, empresaId, carritoArray, tipoConsumo }) {
    if (carritoArray.length === 0) return;
    const esLlevar = inventarioCalc.esParaLlevar(tipoConsumo);

    for (const item of carritoArray) {
        const pId = idProducto(item);
        if (pId === null) continue;
        const cantidadVendida = parseInt(item.cantidad, 10) || 1;
        const omitidos = inventarioCalc.extraerOmitidos(item);
        const variaciones = inventarioCalc.extraerVariaciones(item);

        const prod = await ProductoRepository.obtenerDatosParaDescuento({ client, empresaId: empresaId, productoId: pId });
        if (!prod) continue;

        if (esVerdadero(prod.usa_stock)) {
            await ProductoRepository.descontarStockPreparado({ client, empresaId: empresaId, productoId: pId, cantidad: cantidadVendida });
        } else {
            const lotes = inventarioCalc.lotesPorVenta(cantidadVendida, prod.rendimiento);
            if (lotes > 0) {
                await InsumoRepository.descontarPorRecetaProducto({
                    empresaId, client, productoId: pId, lotes, variaciones, esParaLlevar: esLlevar, omitidos
                });
            }
        }

        for (const ex of (item.extras || [])) {
            const nombreLimpio = inventarioCalc.nombreIngredienteDeExtra(ex);
            if (!nombreLimpio) continue;

            if (ex.tipo === 'grupo_obligatorio' || ex.tipo === 'grupo_opcional') {
                const yaEnReceta = await InsumoRepository.productoTieneInsumoEnReceta({
                    empresaId, client, productoId: pId, variaciones, nombreInsumo: nombreLimpio
                });
                if (yaEnReceta) continue; // ya se descontó con la receta base
            }

            const ingId = await InsumoRepository.buscarIngredienteCatalogo({
                empresaId, client, nombre: nombreLimpio, categoria: item.categoria
            });
            if (ingId) {
                await InsumoRepository.descontarPorIngrediente({
                    empresaId, client, ingredienteId: ingId, cantidad: cantidadVendida, esParaLlevar: esLlevar
                });
            }
        }
    }

    const empaques = await InsumoRepository.obtenerEmpaquesGlobales({ empresaId, client, esParaLlevar: esLlevar });
    for (const empG of empaques) {
        const piezas = inventarioCalc.piezasEmpaqueGlobal(carritoArray, empG.regla_empaque_global);
        if (piezas > 0) {
            let targetId = empG.id;
            if (empG.stock_actual <= 0 && Array.isArray(empG.insumos_sustitutos) && empG.insumos_sustitutos.length > 0) {
                targetId = empG.insumos_sustitutos[0];
            }
            await InsumoRepository.descontarStock({ empresaId, client, insumoId: targetId, cantidad: piezas });
        }
    }
}

// 3) Puntos ganados (después del COMMIT, solo si el pedido nació 'Pagado'). Misma fórmula que el original.
async function acumularPuntosGanados({ empresaId, pedido }) {
    if (!pedido.cliente_id || pedido.estado_pago !== 'Pagado') return;
    if (!(await ClienteRepository.puedeAcumularPuntos({ empresaId, clienteId: pedido.cliente_id }))) return;
    const config = await PuntosCuponesRepository.obtenerConfigPuntos({ empresaId });
    if (!config) return;

    const activos = config.puntos_activos === true || config.puntos_activos === 'true' || config.puntos_activos === undefined;
    if (!activos) return;

    const porcentaje = config.puntos_porcentaje !== undefined ? Number(config.puntos_porcentaje) : 10;
    const valorPeso = config.puntos_valor_peso !== undefined ? Number(config.puntos_valor_peso) : 1;

    let totalElegible = 0;
    for (const item of aArray(pedido.carrito)) {
        let genera = true;
        if (item.id) {
            const g = await PuntosCuponesRepository.obtenerGeneraPuntos({ empresaId, productoId: item.id });
            if (g && (g.p_genera === false || g.c_genera === false)) genera = false;
        }
        if (genera) totalElegible += Number(item.precioFinal || 0) * Number(item.cantidad || 1);
    }

    totalElegible -= (Number(pedido.descuento_puntos) || 0) * valorPeso;
    if (totalElegible < 0) totalElegible = 0;

    const puntosAGanar = Math.floor(totalElegible * (porcentaje / 100));
    if (puntosAGanar > 0) {
        await PuntosCuponesRepository.ajustarPuntos({ empresaId, clienteId: pedido.cliente_id, delta: puntosAGanar });
    }
}

const PedidoService = {
    validarStock,
    descontarInventario,

    /**
     * Crea el pedido en una sola transacción.
     * Devuelve { pedido, evento } — el controller emite sockets y notificaciones.
     */
    async crearPedido({ empresaId, datos, usuarioId = null }) {
        if (!empresaId) throw new ErrorNegocio('empresaId es obligatorio', 400);

        const {
            cliente_id, chef_id, tipo_consumo, metodo_pago, total, carrito, origen,
            direccion_entrega, descuento_puntos, costo_envio, pagos_mixtos, mesa,
            cupon_codigo, estado_preparacion, cliente_nombre, cliente_telefono, instruccion_pago
        } = datos;

        const carritoArray = aArray(carrito);

        // 🛵 Candado real: sin servicio a domicilio no se aceptan pedidos a domicilio (antes de abrir la transacción)
        if (tipo_consumo === 'Domicilio') {
            let modoReparto = 'app';
            try {
                modoReparto = await ConfigOperativaRepository.modoReparto({ empresaId, client: db });
            } catch (e) {
                console.error('Aviso: no se pudo leer modo_reparto, se asume "app":', e.message);
            }
            if (modoReparto === 'sin_domicilio') {
                throw new ErrorNegocio('Este negocio no tiene servicio a domicilio.', 400);
            }
        }

        const client = await db.connect();
        let pedido;

        try {
            await client.query('BEGIN');

            await validarStock({ client, empresaId, carritoArray });

            if (cliente_id && Number(descuento_puntos) > 0) {
                const ok = await PuntosCuponesRepository.descontarPuntosSiAlcanza({
                    empresaId, clienteId: cliente_id, puntos: Number(descuento_puntos), client
                });
                if (!ok) throw new ErrorNegocio('Puntos insuficientes para este canje.', 400);
            }

            if (cupon_codigo) {
                await PuntosCuponesRepository.incrementarUsoCupon({ empresaId, codigo: cupon_codigo, client });
            }

            const numeroPedido = await PedidoRepository.siguienteNumeroDiario({ empresaId, client });

            const clienteIdFinal = cliente_id || await vincularClienteDomicilio({
                client, empresaId, tipoConsumo: tipo_consumo,
                nombre: cliente_nombre, telefono: cliente_telefono, direccion: direccion_entrega
            });

            // Si no se puede leer la bandera, se asume flujo con cocina (igual que antes)
            let usaCocina = true;
            try {
                usaCocina = await ConfigOperativaRepository.usaCocina({ empresaId, client });
            } catch (e) {
                console.error('Aviso: no se pudo leer configuracion_operativa, se usa flujo con cocina:', e.message);
            }

            // El pedido nace en cola (Aceptado/Pagado), nunca en 'Preparando'. Solo cocina lo pasa a Preparando.
            const estadoReal = estadoInicialPedido({
                estadoSolicitado: estado_preparacion,
                usaCocina,
                pagado: estaPagado(metodo_pago)
            });
            const carritoGuardar = usaCocina
                ? JSON.stringify(carritoInicialCocina(carritoArray))
                : (typeof carrito === 'string' ? carrito : JSON.stringify(carrito || []));

            pedido = await PedidoRepository.insertar({
                empresaId,
                client,
                datos: {
                    cliente_id: clienteIdFinal || null,
                    numero_pedido: numeroPedido,
                    chef_id,
                    tipo_consumo,
                    metodo_pago,
                    total,
                    carrito: carritoGuardar,
                    origen: origen || 'Kiosco',
                    estado_preparacion: estadoReal,
                    direccion_entrega,
                    descuento_puntos: descuento_puntos || 0,
                    costo_envio: normalizarEnvio(costo_envio),
                    pagos_mixtos: pagos_mixtos ? JSON.stringify(pagos_mixtos) : null,
                    mesa: mesa || null,
                    cupon_codigo: cupon_codigo || null,
                    estado_pago: estaPagado(metodo_pago) ? 'Pagado' : 'Pendiente',
                    cliente_nombre: contacto.normalizarNombre(cliente_nombre),
                    cliente_telefono: contacto.normalizarTelefono(cliente_telefono),
                    instruccion_pago: contacto.normalizarInstruccionPago(instruccion_pago)
                }
            });

            // 🔐 Nació ya cobrado y hay empleado con sesión: queda a su nombre. Cuenta abierta: se queda vacío.
            if (usuarioId && estaPagado(metodo_pago)) {
                const sello = await PedidoCajeroRepository.sellarCobro({ empresaId, client, pedidoId: pedido.id, cajeroId: usuarioId });
                if (sello) Object.assign(pedido, sello);
            }

            if (mesa) {
                await PedidoRepository.ocuparMesa({ empresaId, client, pedidoId: pedido.id, numeroMesa: mesa });
            }

            await descontarInventario({ client, empresaId, carritoArray, tipoConsumo: tipo_consumo });

            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }

        // Fuera de la transacción: si falla, el pedido ya existe y no se debe perder
        try {
            await acumularPuntosGanados({ empresaId, pedido });
        } catch (e) {
            console.error('Aviso: error al acumular puntos:', e.message);
        }

        return {
            pedido,
            evento: pedido.estado_preparacion === 'Pagado' ? 'pedido_directo_cocina' : 'pedido_nuevo'
        };
    }
};

module.exports = PedidoService;