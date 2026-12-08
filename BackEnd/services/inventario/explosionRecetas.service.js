/**
 * BackEnd/services/inventario/explosionRecetas.service.js
 * Descuento de inventario por ítem del carrito: platillo base, variaciones,
 * grupos, extras y sustituciones. Todo corre dentro de la transacción del orquestador.
 */
const recetaRepo = require('../../repositories/receta.repository');
const productoRepo = require('../../repositories/producto.repository');

const TIPOS_EXTRA_DESCONTABLES = ['grupo_opcional', 'grupo_obligatorio', 'extra', 'sustitucion'];
const TIPOS_CONSUMO_LLEVAR = ['Domicilio', 'Recoger en Local', 'Para llevar'];

const normalizar = (txt) => String(txt).trim().replace(/\s+/g, ' ').toLowerCase();

// ---------- Funciones puras (fáciles de probar) ----------

exports.esParaLlevar = (tipoConsumo) => TIPOS_CONSUMO_LLEVAR.includes(tipoConsumo);

/** Variaciones elegidas (Tamaño/Sabor) en minúsculas; [null] si no hay (así la receta base sin sabor aplica) */
exports.obtenerVariaciones = (item) => {
    const nombres = (item.extras || [])
        .filter(e => e.tipo === 'variacion')
        .map(e => String(e.nombre).trim().toLowerCase());
    return nombres.length > 0 ? nombres : [null];
};

/** Ingredientes que NO deben descontarse: "Sin X", sustituidos, y opciones de grupo no elegidas */
exports.obtenerIngredientesOmitidos = (item) => {
    const omitidos = [];

    (item.extras || []).forEach(ex => {
        if (ex.tipo === 'base' && String(ex.nombre).startsWith('Sin ')) {
            omitidos.push(normalizar(String(ex.nombre).replace('Sin ', '')));
        } else if (ex.tipo === 'sustitucion' && String(ex.nombre).includes(' x ')) {
            const partes = String(ex.nombre).replace('🔄 Cambio: ', '').split(' x ');
            if (partes.length === 2) omitidos.push(normalizar(partes[0]));
        }
    });

    const opcionesGrupo = (item.opciones || []).filter(o => o.tipo === 'grupo_obligatorio' || o.tipo === 'grupo_opcional');
    opcionesGrupo.forEach(opt => {
        const nombreOpcion = String(opt.nombre).trim().toLowerCase();
        const fueSeleccionada = (item.extras || []).some(ex => {
            const esGrupo = ex.tipo === 'grupo_obligatorio' || ex.tipo === 'grupo_opcional';
            return esGrupo && String(ex.nombre).toLowerCase().includes(nombreOpcion);
        });
        if (!fueSeleccionada) omitidos.push(nombreOpcion);
    });

    return omitidos;
};

/** Extrae el nombre real del ingrediente según el formato visual del extra */
exports.limpiarNombreExtra = (extra) => {
    if (extra.tipo === 'sustitucion') return extra.nombre.split(' x ')[1]?.trim() || '';
    if (extra.tipo === 'extra') {
        return extra.nombre.replace('[Agregado] ', '').replace('🔸 ', '').replace('Extra ', '').trim();
    }
    if (extra.nombre.includes(': ')) return extra.nombre.split(': ')[1].trim();
    return extra.nombre.trim();
};

// ---------- Descuento de un ítem ----------

/**
 * @param client  conexión con la transacción abierta
 * @param params  { empresaId, item, tipoConsumo }
 */
exports.descontarItem = async (client, { empresaId, item, tipoConsumo }) => {
    // ⚠️ Deducido (no vi la línea original de definición): id y cantidad del ítem
    const productoId = item.producto_id || item.id;
    const cantidadVendida = Number(item.cantidad) || 1;
    if (!productoId) return;

    const llevar = exports.esParaLlevar(tipoConsumo);
    const variaciones = exports.obtenerVariaciones(item);
    const omitidos = exports.obtenerIngredientesOmitidos(item);

    // 1) Platillo base
    const prod = await productoRepo.obtenerDatosParaDescuento({ client, empresaId: empresaId, productoId: productoId });
    if (prod) {
        const usaStock = prod.usa_stock === true || String(prod.usa_stock) === 'true';
        if (usaStock) {
            await productoRepo.descontarStockPreparado({ client, empresaId: empresaId, productoId: productoId, cantidad: cantidadVendida });
        } else {
            const rendimiento = parseFloat(prod.rendimiento) || 1;
            const lotes = cantidadVendida / rendimiento;
            if (lotes > 0) {
                await recetaRepo.descontarPlatillo(client, {
                    empresaId, productoId, lotes, variaciones, esParaLlevar: llevar, omitidos
                });
            }
        }
    }

    // 2) Extras / grupos / sustituciones
    for (const extra of (item.extras || [])) {
        if (!TIPOS_EXTRA_DESCONTABLES.includes(extra.tipo)) continue;

        const nombreExtra = exports.limpiarNombreExtra(extra);
        if (!nombreExtra) continue;

        // Si la opción de grupo ya es parte de la receta base, ya se descontó arriba
        if (extra.tipo === 'grupo_obligatorio' || extra.tipo === 'grupo_opcional') {
            const yaEnBase = await recetaRepo.opcionYaEnRecetaBase(client, {
                empresaId, productoId, variaciones, nombre: nombreExtra
            });
            if (yaEnBase) continue;
        }

        const ingrediente = await recetaRepo.buscarIngredienteCatalogo(client, {
            empresaId, nombre: nombreExtra, categoria: item.categoria
        });
        if (!ingrediente) continue;

        await recetaRepo.descontarExtra(client, {
            empresaId, ingredienteId: ingrediente.id, cantidad: cantidadVendida, esParaLlevar: llevar
        });
    }
};

/** Recorre todo el carrito dentro de la misma transacción */
exports.descontarCarrito = async (client, { empresaId, carrito, tipoConsumo }) => {
    for (const item of carrito) {
        await exports.descontarItem(client, { empresaId, item, tipoConsumo });
    }
};