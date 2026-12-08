// BackEnd/services/inventario/insumo.service.js
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const InsumoRepo = require('../../repositories/insumoAdmin.repository');
const calc = require('../../calculos/inventarioInsumos');
const { serializarInsumo } = require('../../serializers/insumo.serializer');

const NO_ENCONTRADO = 'Insumo no encontrado o no pertenece a tu negocio.';
const NOMBRE_ANCLA_GASTO = 'gasto de caja';
const ROLES_REINICIO_MASIVO = ['admin', 'gerente'];

const armarDatos = (body) => {
  const tipo = body.tipo_rendimiento || 'Directo';
  const esEmpaque = Boolean(body.es_empaque);
  return {
    nombre: calc.normalizarNombreInsumo(body.nombre),
    unidad_medida: body.unidad_medida,
    cantidad_presentacion: parseFloat(body.cantidad_presentacion),
    costo_presentacion: parseFloat(body.costo_presentacion),
    es_empaque: esEmpaque,
    tipo_rendimiento: tipo,
    peso_prueba_crudo: body.peso_prueba_crudo || null,
    peso_prueba_limpio: body.peso_prueba_limpio || null,
    factor_rendimiento: calc.calcularFactorRendimiento({ tipo, crudo: body.peso_prueba_crudo, limpio: body.peso_prueba_limpio }),
    insumo_sustituto_id: esEmpaque && body.insumo_sustituto_id ? parseInt(body.insumo_sustituto_id, 10) : null,
    descontar_solo_llevando: Boolean(body.descontar_solo_llevando),
    es_empaque_global: Boolean(body.es_empaque_global),
    regla_empaque_global: JSON.stringify(body.regla_empaque_global || {}),
    alerta_stock_activa: Boolean(body.alerta_stock_activa),
    alerta_stock_minimo: parseFloat(body.alerta_stock_minimo) || 0
  };
};

const validarSustituto = async ({ empresaId, datos }) => {
  if (datos.insumo_sustituto_id && !(await InsumoRepo.existe({ empresaId, id: datos.insumo_sustituto_id }))) {
    throw new ErrorNegocio('El insumo sustituto no existe o no pertenece a tu negocio.', 400);
  }
};

const InsumoService = {
  async listar({ empresaId }) {
    const filas = await InsumoRepo.listar({ empresaId });
    return filas.map(serializarInsumo);
  },

  async crear({ empresaId, body }) {
    const datos = armarDatos(body);
    if (await InsumoRepo.existeNombre({ empresaId, nombre: datos.nombre })) {
      throw new ErrorNegocio('Ya existe un insumo o empaque con ese nombre exacto.', 400);
    }
    await validarSustituto({ empresaId, datos });
    return InsumoRepo.crear({ empresaId, datos });
  },

  async actualizar({ empresaId, id, body }) {
    const datos = armarDatos(body);
    if (await InsumoRepo.existeNombre({ empresaId, nombre: datos.nombre, excluirId: id })) {
      throw new ErrorNegocio('Ya existe OTRO insumo con ese nombre.', 400);
    }
    await validarSustituto({ empresaId, datos });
    const insumo = await InsumoRepo.actualizar({ empresaId, id, datos });
    if (!insumo) throw new ErrorNegocio(NO_ENCONTRADO, 404);
    return insumo;
  },

  // Compra en UNA transacción real (una sola conexión + fila bloqueada)
  async comprar({ empresaId, id, compra }) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const actual = await InsumoRepo.obtenerParaCompra({ empresaId, client, id });
      if (!actual) throw new ErrorNegocio(NO_ENCONTRADO, 404);

      const r = calc.calcularCompra({
        cantidadPresentacion: actual.cantidad_presentacion,
        factorRendimiento: actual.factor_rendimiento,
        paquetes: compra.paquetes,
        costoPaquete: compra.costoPaquete,
        costoAnterior: actual.costo_presentacion,
        stockActual: actual.stock_actual
      });

      const insumo = await InsumoRepo.guardarCompra({ empresaId, client, id, nuevoStock: r.nuevoStock, costoUnitario: r.costoUnitario });
      await InsumoRepo.registrarMovimientoCompra({
        empresaId, client, insumoId: id, paquetes: r.paquetes, costoUnitario: r.costoUnitario,
        costoTotal: r.costoTotal, origen: compra.origen, usuarioId: compra.usuarioId
      });

      await client.query('COMMIT');
      return insumo;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  },

  // Gasto libre: nunca toca stock ni costo, solo registra el movimiento contra el insumo ancla
  async registrarGastoLibre({ empresaId, gasto }) {
    const concepto = calc.normalizarNombreInsumo(gasto.concepto);
    const r = calc.calcularGastoLibre({ cantidad: gasto.cantidad, costo: gasto.costo });
    if (!r.valido) throw new ErrorNegocio('Cantidad y costo deben ser mayores a cero.', 400);

    const anclaId = await InsumoRepo.buscarIdPorNombre({ empresaId, nombre: NOMBRE_ANCLA_GASTO });
    if (!anclaId) throw new ErrorNegocio('No se encontró el insumo de anclaje "Gasto de Caja". Reinicia el backend.', 500);

    const movimiento = await InsumoRepo.registrarMovimientoCompra({
      empresaId, insumoId: anclaId, paquetes: r.cantidad, costoUnitario: r.costoUnitario,
      costoTotal: r.costoTotal, origen: 'Caja', usuarioId: gasto.usuarioId, conceptoGasto: concepto
    });
    return { success: true, gasto: movimiento };
  },

  async fijarStockExacto({ empresaId, id, stock }) {
    const insumo = await InsumoRepo.fijarStock({ empresaId, id, stock });
    if (!insumo) throw new ErrorNegocio(NO_ENCONTRADO, 404);
    return insumo;
  },

  async reiniciar({ empresaId, id }) {
    return InsumoService.fijarStockExacto({ empresaId, id, stock: 0 });
  },

  // 🆕 Reinicio masivo: el permiso se decide aquí, nunca en la pantalla
  async reiniciarTodo({ empresaId, rol }) {
    if (!ROLES_REINICIO_MASIVO.includes(String(rol || '').toLowerCase())) {
      throw new ErrorNegocio('Solo el administrador o el gerente pueden poner todo el inventario en 0.', 403);
    }
    const insumosReiniciados = await InsumoRepo.reiniciarTodo({ empresaId });
    return { success: true, insumosReiniciados };
  },

  async eliminar({ empresaId, id }) {
    try {
      const borrados = await InsumoRepo.eliminar({ empresaId, id });
      if (borrados === 0) throw new ErrorNegocio(NO_ENCONTRADO, 404);
      return { success: true };
    } catch (e) {
      if (e.code === '23503') throw new ErrorNegocio('No se puede eliminar: este insumo se usa en recetas o en el historial.', 409);
      throw e;
    }
  },

  async actualizarAlerta({ empresaId, id, alerta }) {
    const insumo = await InsumoRepo.actualizarAlerta({ empresaId, id, activa: alerta.activa, minimo: alerta.minimo });
    if (!insumo) throw new ErrorNegocio(NO_ENCONTRADO, 404);
    return insumo;
  },

  comprasHoy({ empresaId }) {
    return InsumoRepo.comprasHoy({ empresaId });
  },

  reporteCompras({ empresaId, periodo, fecha }) {
    return InsumoRepo.reporteCompras({ empresaId, periodo, fecha });
  }
};

module.exports = InsumoService;