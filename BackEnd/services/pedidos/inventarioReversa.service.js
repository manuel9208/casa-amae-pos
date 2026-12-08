// BackEnd/services/pedidos/inventarioReversa.service.js
// Devuelve al inventario lo que un pedido cancelado había descontado.
// Reusa los helpers de calculos/inventario.js para que "qué se omitió" sea igual que al crear.

const {
    extraerOmitidos, extraerVariaciones, nombreIngredienteDeExtra, piezasEmpaqueGlobal
} = require('../../calculos/inventario');
const InventarioReversaRepository = require('../../repositories/inventarioReversa.repository');
const InsumoRepository = require('../../repositories/insumo.repository');

const devolverInventarioDeCarrito = async ({ empresaId, client, carrito, esParaLlevar = null }) => {
    const items = typeof carrito === 'string' ? JSON.parse(carrito) : (carrito || []);

    for (const item of items) {
        const pId = item.producto_id || item.id;
        const cantidadDevuelta = parseInt(item.cantidad) || 1;
        if (!pId || isNaN(parseInt(pId))) continue;

        const variaciones = extraerVariaciones(item);
        const omitidos = extraerOmitidos(item);

        // Platillo base y sabores
        const prod = await InventarioReversaRepository.obtenerProducto({ empresaId, client, productoId: pId });
        if (prod) {
            if (prod.usa_stock === true || String(prod.usa_stock) === 'true') {
                await InventarioReversaRepository.devolverStockPreparado({
                    empresaId, client, productoId: pId, cantidad: cantidadDevuelta
                });
            } else {
                const rendimiento = parseFloat(prod.rendimiento) || 1;
                await InventarioReversaRepository.devolverPorRecetaProducto({
                    empresaId, client, productoId: pId,
                    factor: cantidadDevuelta / rendimiento, variaciones, omitidos, esParaLlevar
                });
            }
        }

        // Extras, sustituciones y opciones de grupo
        for (const extra of (item.extras || [])) {
            const nombre = nombreIngredienteDeExtra(extra);
            if (!nombre) continue;

            // Si la opción ya está en la receta base, nunca se descontó por este motor
            if (extra.tipo === 'grupo_obligatorio' || extra.tipo === 'grupo_opcional') {
                const yaEnReceta = await InsumoRepository.productoTieneInsumoEnReceta({
                    empresaId, client, productoId: pId, variaciones, nombreInsumo: nombre
                });
                if (yaEnReceta) continue;
            }

            const ingredienteId = await InsumoRepository.buscarIngredienteCatalogo({
                empresaId, client, nombre, categoria: item.categoria
            });
            if (ingredienteId) {
                await InventarioReversaRepository.devolverPorIngrediente({
                    empresaId, client, ingredienteId, cantidad: cantidadDevuelta, esParaLlevar
                });
            }
        }
    }

    // Empaques globales (portavasos, bolsas...): misma regla con la que se descontaron al crear
    const empaques = await InsumoRepository.obtenerEmpaquesGlobales({ empresaId, client, esParaLlevar });
    for (const empaque of empaques) {
        const piezas = piezasEmpaqueGlobal(items, empaque.regla_empaque_global);
        if (piezas > 0) {
            await InsumoRepository.devolverStock({ empresaId, client, insumoId: empaque.id, cantidad: piezas });
        }
    }
};

module.exports = { devolverInventarioDeCarrito };