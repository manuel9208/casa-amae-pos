// BackEnd/services/pedidos/pedidoItems.service.js
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const PedidoRepository = require('../../repositories/pedido.repository');
const HistoricoCortesRepository = require('../../repositories/historicoCortes.repository');
const ProductoRepository = require('../../repositories/producto.repository');
const InsumoRepository = require('../../repositories/insumo.repository');
const ConfigOperativaRepository = require('../../repositories/configOperativa.repository');
const inventario = require('../../calculos/inventario');
const pagosPedido = require('../../calculos/pagosPedido');

const esTrue = (v) => v === true || String(v) === 'true';

/**
 * Bloqueos de negocio: cancelado/liquidado, finalizado (sin mesa o con mesa ya libre)
 * y pedidos ya incluidos en un corte de caja.
 */
const validarPedidoAgregable = async ({ empresaId, client, pedido, pedidoId }) => {
    if (['Cancelado', 'Liquidado'].includes(pedido.estado_preparacion)) {
        throw new ErrorNegocio('No se puede agregar platillos a una orden cancelada o liquidada.', 400);
    }

    if (pedido.estado_preparacion === 'Finalizado') {
        if (pedido.tipo_consumo !== 'Local') {
            throw new ErrorNegocio('Esta orden ya fue finalizada. Genera un Nuevo Pedido para este cliente.', 400, { requiere_nuevo_pedido: true });
        }
        if (pedido.mesa) {
            const estadoMesa = await PedidoRepository.obtenerEstadoMesa({ empresaId, client, numeroMesa: pedido.mesa });
            if (estadoMesa === null || estadoMesa === 'Libre') {
                throw new ErrorNegocio('Esta mesa ya fue cerrada y liberada. Genera un Nuevo Pedido.', 400, { requiere_nuevo_pedido: true });
            }
        } else {
            throw new ErrorNegocio('Esta orden ya fue finalizada. Genera un Nuevo Pedido.', 400, { requiere_nuevo_pedido: true });
        }
    }

    // Si la verificación del corte falla, NO se bloquea la operación (comportamiento original)
    try {
        const yaAuditado = await HistoricoCortesRepository.pedidoIncluidoEnCorte({ empresaId, client, pedidoId });
        if (yaAuditado) {
            throw new ErrorNegocio('Esta orden ya forma parte de un Corte de Caja y no puede modificarse.', 400);
        }
    } catch (errAudit) {
        if (errAudit instanceof ErrorNegocio) throw errAudit;
        console.error('Aviso: no se pudo verificar auditoría de corte:', errAudit.message);
    }
};

/**
 * Valida que haya stock de los productos con "usa_stock" (solo ítems nuevos).
 */
const validarStock = async ({ empresaId, client, itemsNuevos }) => {
    const cantRequerida = {};
    for (const item of itemsNuevos) {
        const pId = item.producto_id || item.id;
        if (pId && !isNaN(parseInt(pId))) {
            const cleanId = parseInt(pId);
            cantRequerida[cleanId] = (cantRequerida[cleanId] || 0) + (parseInt(item.cantidad) || 1);
        }
    }
    for (const [pId, cant] of Object.entries(cantRequerida)) {
        const row = await ProductoRepository.obtenerStockProducto({ client, empresaId: empresaId, productoId: pId });
        if (row && esTrue(row.usa_stock)) {
            const stockActual = parseInt(row.stock_preparado) || 0;
            if (stockActual < cant) {
                throw new ErrorNegocio(`Stock insuficiente para "${row.nombre}". Solo quedan ${stockActual} unidades.`, 400);
            }
        }
    }
};

/**
 * Motor de explosión de inventario para los ítems nuevos:
 * base + sabores + extras + empaques globales.
 */
const descontarInventario = async ({ empresaId, client, itemsNuevos, tipoConsumo }) => {
    const esParaLlevar = inventario.esParaLlevar(tipoConsumo);

    for (const item of itemsNuevos) {
        const pId = item.producto_id || item.id;
        const cantidadVendida = parseInt(item.cantidad) || 1;
        if (!pId || isNaN(parseInt(pId))) continue;

        const omitidos = inventario.extraerOmitidos(item);
        const variaciones = inventario.extraerVariaciones(item);

        const prod = await ProductoRepository.obtenerDatosParaDescuento({ client, empresaId: empresaId, productoId: pId });
        if (!prod) continue;

        if (esTrue(prod.usa_stock)) {
            await ProductoRepository.descontarStockPreparado({ client, empresaId: empresaId, productoId: pId, cantidad: cantidadVendida });
        } else {
            const lotes = inventario.lotesPorVenta(cantidadVendida, prod.rendimiento);
            if (lotes > 0) {
                await InsumoRepository.descontarPorRecetaProducto({
                    empresaId, client, productoId: pId, lotes, variaciones, esParaLlevar, omitidos
                });
            }
        }

        for (const extra of (item.extras || [])) {
            // En "agregar items" el extra puede traer el prefijo "[Agregado] "
            const extraLimpio = extra.tipo === 'extra'
                ? { ...extra, nombre: String(extra.nombre || '').replace('[Agregado] ', '') }
                : extra;
            const nombreIngrediente = inventario.nombreIngredienteDeExtra(extraLimpio);
            if (!nombreIngrediente) continue;

            if (extra.tipo === 'grupo_obligatorio' || extra.tipo === 'grupo_opcional') {
                const yaEnReceta = await InsumoRepository.productoTieneInsumoEnReceta({
                    empresaId, client, productoId: pId, variaciones, nombreInsumo: nombreIngrediente
                });
                if (yaEnReceta) continue;
            }

            const ingredienteId = await InsumoRepository.buscarIngredienteCatalogo({
                empresaId, client, nombre: nombreIngrediente, categoria: item.categoria
            });
            if (ingredienteId) {
                await InsumoRepository.descontarPorIngrediente({
                    empresaId, client, ingredienteId, cantidad: cantidadVendida, esParaLlevar
                });
            }
        }
    }

    // Empaques globales, evaluados solo sobre los ítems nuevos
    const empaques = await InsumoRepository.obtenerEmpaquesGlobales({ empresaId, client, esParaLlevar });
    for (const empaque of empaques) {
        const piezas = inventario.piezasEmpaqueGlobal(itemsNuevos, empaque.regla_empaque_global);
        if (piezas > 0) {
            let targetId = empaque.id;
            if (empaque.stock_actual <= 0 && empaque.insumos_sustitutos && empaque.insumos_sustitutos.length > 0) {
                targetId = empaque.insumos_sustitutos[0];
            }
            await InsumoRepository.descontarStock({ empresaId, client, insumoId: targetId, cantidad: piezas });
        }
    }
};

const agregarItems = async ({ empresaId, pedidoId, itemsNuevos, metodoPagoDiferencia }) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    if (!itemsNuevos || !Array.isArray(itemsNuevos) || itemsNuevos.length === 0) {
        throw new ErrorNegocio('No se recibieron platillos para agregar.', 400);
    }

    const client = await db.connect();
    let enTransaccion = false;
    try {
        // Lecturas y bloqueos ANTES de abrir la transacción (igual que el original)
        const pedido = await PedidoRepository.obtenerPorId({ empresaId, client, pedidoId });
        if (!pedido) throw new ErrorNegocio('Pedido no encontrado', 404);
        await validarPedidoAgregable({ empresaId, client, pedido, pedidoId });

        await client.query('BEGIN');
        enTransaccion = true;

        await validarStock({ empresaId, client, itemsNuevos });
        await descontarInventario({ empresaId, client, itemsNuevos, tipoConsumo: pedido.tipo_consumo });

        // Fusión de carrito: los viejos no se tocan, los nuevos nacen sin 'estado'
        const carritoViejo = typeof pedido.carrito === 'string' ? JSON.parse(pedido.carrito) : (pedido.carrito || []);
        const carritoFinal = [...carritoViejo, ...itemsNuevos];

        const diferencia = pagosPedido.calcularDiferencia(itemsNuevos);
        const nuevoTotal = Number(pedido.total || 0) + diferencia;

        let usaCocina = true;
        try {
            usaCocina = await ConfigOperativaRepository.usaCocina({ empresaId, client });
        } catch (e) { /* default usaCocina = true */ }

        const estadoFinal = pagosPedido.estadoTrasAgregar(pedido.estado_preparacion, usaCocina);
        const { metodoPago, pagosMixtos } = pagosPedido.resolverPagoDiferencia({
            pedido, metodoDiferencia: metodoPagoDiferencia, diferencia
        });

        const pedidoActualizado = await PedidoRepository.actualizarTrasAgregarItems({
            empresaId, client, pedidoId,
            carrito: JSON.stringify(carritoFinal),
            total: nuevoTotal,
            estado: estadoFinal,
            metodoPago,
            pagosMixtos
        });

        // Reafirma la mesa como Ocupada (defensivo)
        if (pedido.mesa) {
            await PedidoRepository.ocuparMesa({ empresaId, client, pedidoId, numeroMesa: pedido.mesa });
        }

        await client.query('COMMIT');
        enTransaccion = false;

        return { pedido: pedidoActualizado, diferencia, itemsAgregados: itemsNuevos.length };
    } catch (error) {
        if (enTransaccion) await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

module.exports = { agregarItems };