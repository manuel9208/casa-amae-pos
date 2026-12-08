// BackEnd/services/pedidos/pedidoAgregarItems.service.js
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const Repo = require('../../repositories/pedidoAgregarItems.repository');
const PedidoRepository = require('../../repositories/pedido.repository');
const ProductoRepository = require('../../repositories/producto.repository');
const InsumoRepository = require('../../repositories/insumo.repository');
const RecetaRepository = require('../../repositories/receta.repository');
const ConfigOperativaRepository = require('../../repositories/configOperativa.repository');
const inventario = require('../../calculos/inventario');
const calculos = require('../../calculos/pedidoAgregarItems');

const TIPOS_GRUPO = ['grupo_obligatorio', 'grupo_opcional'];
const usaStock = (v) => v === true || String(v) === 'true';
const idProducto = (item) => {
  const bruto = item.producto_id || item.id;
  return bruto && !isNaN(parseInt(bruto)) ? parseInt(bruto) : null;
};

// Ejecuta un paso "opcional" sin romper la transacción si falla (Postgres aborta la tx en cualquier error).
const intentarSinRomper = async (client, fn, valorPorDefecto, etiqueta) => {
  await client.query('SAVEPOINT intento_opcional');
  try {
    const resultado = await fn();
    await client.query('RELEASE SAVEPOINT intento_opcional');
    return resultado;
  } catch (e) {
    await client.query('ROLLBACK TO SAVEPOINT intento_opcional');
    console.error(`Aviso: no se pudo ${etiqueta}, se usa el valor por defecto:`, e.message);
    return valorPorDefecto;
  }
};

const validarBloqueos = async ({ pedido, empresaId, client }) => {
  if (['Cancelado', 'Liquidado'].includes(pedido.estado_preparacion)) {
    throw new ErrorNegocio('No se puede agregar platillos a una orden cancelada o liquidada.', 400);
  }
  if (pedido.estado_preparacion !== 'Finalizado') return;

  const nuevoPedido = (mensaje) => new ErrorNegocio(mensaje, 400, { requiere_nuevo_pedido: true });
  if (pedido.tipo_consumo !== 'Local') {
    throw nuevoPedido('Esta orden ya fue finalizada. Genera un Nuevo Pedido para este cliente.');
  }
  if (!pedido.mesa) throw nuevoPedido('Esta orden ya fue finalizada. Genera un Nuevo Pedido.');

  const estadoMesa = await Repo.obtenerEstadoMesa({ empresaId, client, numeroMesa: pedido.mesa });
  if (estadoMesa === null || estadoMesa === 'Libre') {
    throw nuevoPedido('Esta mesa ya fue cerrada y liberada. Genera un Nuevo Pedido.');
  }
};

// Verifica stock con FOR UPDATE (ids ordenados para evitar bloqueos cruzados entre pedidos).
const verificarStock = async ({ client, empresaId, itemsNuevos }) => {
  const requerida = new Map();
  for (const item of itemsNuevos) {
    const pId = idProducto(item);
    if (pId) requerida.set(pId, (requerida.get(pId) || 0) + (parseInt(item.cantidad) || 1));
  }
  const ids = [...requerida.keys()].sort((a, b) => a - b);
  for (const pId of ids) {
    const row = await ProductoRepository.obtenerStockProducto({ client, empresaId: empresaId, productoId: pId });
    if (!row || !usaStock(row.usa_stock)) continue;
    const stockActual = parseInt(row.stock_preparado) || 0;
    if (stockActual < requerida.get(pId)) {
      throw new ErrorNegocio(`Stock insuficiente para "${row.nombre}". Solo quedan ${stockActual} unidades.`, 400);
    }
  }
};

const descontarExtras = async ({ client, empresaId, item, pId, cantidad, variaciones, paraLlevar }) => {
  for (const extra of item.extras || []) {
    // En este flujo el extra puede traer el prefijo "[Agregado] ".
    const normalizado = extra.tipo === 'extra'
      ? { ...extra, nombre: String(extra.nombre).replace('[Agregado] ', '') }
      : extra;
    const nombre = inventario.nombreIngredienteDeExtra(normalizado);
    if (!nombre) continue;

    if (TIPOS_GRUPO.includes(extra.tipo)) {
      const yaEnReceta = await RecetaRepository.opcionYaEnRecetaBase(client, { empresaId, productoId: pId, variaciones, nombre });
      if (yaEnReceta) continue;
    }
    const ing = await RecetaRepository.buscarIngredienteCatalogo(client, { empresaId, nombre, categoria: item.categoria });
    if (ing) {
      await RecetaRepository.descontarExtra(client, { empresaId, ingredienteId: ing.id, cantidad, esParaLlevar: paraLlevar });
    }
  }
};

const descontarInventarioItems = async ({ client, empresaId, itemsNuevos, tipoConsumo }) => {
  const paraLlevar = inventario.esParaLlevar(tipoConsumo);

  for (const item of itemsNuevos) {
    const pId = idProducto(item);
    if (!pId) continue;

    const cantidad = parseInt(item.cantidad) || 1;
    const omitidos = inventario.extraerOmitidos(item);
    const variaciones = inventario.extraerVariaciones(item);

    const producto = await ProductoRepository.obtenerDatosParaDescuento({ client, empresaId: empresaId, productoId: pId });
    if (!producto) continue;

    if (usaStock(producto.usa_stock)) {
      await ProductoRepository.descontarStockPreparado({ client, empresaId: empresaId, productoId: pId, cantidad: cantidad });
    } else {
      const lotes = inventario.lotesPorVenta(cantidad, producto.rendimiento);
      if (lotes > 0) {
        await RecetaRepository.descontarPlatillo(client, { empresaId, productoId: pId, lotes, variaciones, esParaLlevar: paraLlevar, omitidos });
      }
    }
    await descontarExtras({ client, empresaId, item, pId, cantidad, variaciones, paraLlevar });
  }

  // Empaques globales, solo sobre los ítems nuevos
  const empaques = await InsumoRepository.obtenerEmpaquesGlobales({ empresaId, client, esParaLlevar: paraLlevar });
  for (const emp of empaques) {
    const piezas = inventario.piezasEmpaqueGlobal(itemsNuevos, emp.regla_empaque_global);
    if (piezas <= 0) continue;
    let insumoId = emp.id;
    if (emp.stock_actual <= 0 && emp.insumos_sustitutos && emp.insumos_sustitutos.length > 0) {
      insumoId = emp.insumos_sustitutos[0];
    }
    await InsumoRepository.descontarStock({ empresaId, client, insumoId, cantidad: piezas });
  }
};

const PedidoAgregarItemsService = {
  async agregarItems({ empresaId, pedidoId, itemsNuevos, metodoPagoDiferencia }) {
    if (!empresaId) throw new Error('empresaId es obligatorio');
    if (!Array.isArray(itemsNuevos) || itemsNuevos.length === 0) {
      throw new ErrorNegocio('No se recibieron platillos para agregar.', 400);
    }

    const client = await db.connect();
    try {
      await client.query('BEGIN');

      const pedido = await Repo.obtenerPedidoBloqueado({ empresaId, client, pedidoId });
      if (!pedido) throw new ErrorNegocio('Pedido no encontrado', 404);

      await validarBloqueos({ pedido, empresaId, client });

      // Corte de caja: si la verificación falla, no se bloquea la operación (comportamiento actual).
      const cortes = await intentarSinRomper(
        client,
        () => Repo.obtenerPedidosIncluidosEnCortes({ empresaId, client }),
        [],
        'verificar auditoría de corte'
      );
      if (calculos.pedidoEnCorte(cortes, pedidoId)) {
        throw new ErrorNegocio('Esta orden ya forma parte de un Corte de Caja y no puede modificarse.', 400);
      }

      await verificarStock({ client, empresaId, itemsNuevos });
      await descontarInventarioItems({ client, empresaId, itemsNuevos, tipoConsumo: pedido.tipo_consumo });

      const diferencia = calculos.calcularDiferencia(itemsNuevos);
      const nuevoTotal = Number(pedido.total || 0) + diferencia;
      const carritoFinal = calculos.fusionarCarrito(pedido.carrito, itemsNuevos);

      const usaCocina = await intentarSinRomper(
        client,
        () => ConfigOperativaRepository.usaCocina({ empresaId, client }),
        true,
        'leer configuracion_operativa'
      );
      const estado = calculos.estadoTrasAgregar({ estadoActual: pedido.estado_preparacion, usaCocina });
      const { metodoPago, pagosMixtos } = calculos.calcularPagoDiferencia({ pedido, diferencia, metodoDiferencia: metodoPagoDiferencia });

      const actualizado = await Repo.actualizarCarritoYCobro({
        empresaId, client, pedidoId, carrito: carritoFinal, total: nuevoTotal, estado, metodoPago, pagosMixtos
      });

      if (pedido.mesa) {
        await PedidoRepository.ocuparMesa({ empresaId, client, pedidoId, numeroMesa: pedido.mesa });
      }

      await client.query('COMMIT');
      return { pedido: actualizado, diferencia, itemsAgregados: itemsNuevos.length };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
};

module.exports = PedidoAgregarItemsService;