// BackEnd/services/recetas/capturaReceta.service.js
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const Repo = require('../../repositories/capturaReceta.repository');
const RecetaRepo = require('../../repositories/recetaAdmin.repository');
const { puedeAprobar, configTipo, ESTADOS: ESTADOS_RECETA } = require('../../calculos/recetaEstado');
const calc = require('../../calculos/capturaReceta');

const { ESTADOS_ITEM } = calc;
const NO_ENCONTRADA = 'La receta solicitada no existe o no pertenece a tu negocio.';

const enTransaccion = async (fn) => {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
};

const exigirAprobador = (usuario) => {
  if (!usuario || !puedeAprobar(usuario.rol)) {
    throw new ErrorNegocio('Solo el administrador o el gerente pueden hacer esto.', 403);
  }
};

const cerrarSiTermino = async ({ empresaId, client, capturaId }) => {
  const abiertos = await Repo.contarItemsAbiertos({ empresaId, client, capturaId });
  if (abiertos === 0) await Repo.cerrarLote({ empresaId, client, capturaId });
  return abiertos === 0;
};

const CapturaRecetaService = {
  async obtenerActiva({ empresaId }) {
    const lote = await Repo.obtenerLoteAbierto({ empresaId });
    if (!lote) return null;
    const items = await Repo.listarItems({ empresaId, capturaId: lote.id });
    const lineas = await Repo.listarLineas({ empresaId, itemIds: items.map(i => i.id) });
    return { lote, items, lineas };
  },

  async enviarRecetas({ empresaId, usuario, recetas }) {
    exigirAprobador(usuario);

    const items = [];
    for (const [tipo, ids] of Object.entries(calc.agruparPorTipo(recetas))) {
      const filas = await Repo.nombresDeRecetas({ empresaId, tipo, ids });
      filas.forEach(f => items.push({ tipo, id: f.id, nombre: f.nombre }));
    }
    if (items.length !== recetas.length) {
      throw new ErrorNegocio('Alguna receta seleccionada no existe o no pertenece a tu negocio.', 400);
    }

    return enTransaccion(async (client) => {
      await Repo.bloquearLote({ empresaId, client });
      const lote = (await Repo.obtenerLoteAbierto({ empresaId, client }))
        || (await Repo.crearLote({ empresaId, client, usuarioId: usuario.id }));
      const agregadas = await Repo.insertarItems({ empresaId, client, capturaId: lote.id, items });
      return { captura_id: lote.id, agregadas, ya_estaban: items.length - agregadas };
    });
  },

  async guardarCaptura({ empresaId, usuario, itemId, lineas, enviar, notaCaja }) {
    return enTransaccion(async (client) => {
      const item = await Repo.obtenerItem({ empresaId, client, id: itemId, bloquear: true });
      if (!item) throw new ErrorNegocio(NO_ENCONTRADA, 404);
      if (!calc.puedeCapturar(item.estado)) {
        throw new ErrorNegocio('Esta receta ya fue enviada a revisión o está cerrada.', 409);
      }

      const insumos = await Repo.insumosDeEmpresa({ empresaId, client, ids: [...new Set(lineas.map(l => l.insumoId))] });
      const mapa = new Map(insumos.map(i => [Number(i.id), i]));

      const limpias = lineas.map((l, orden) => {
        const insumo = mapa.get(l.insumoId);
        if (!insumo) throw new ErrorNegocio('Uno de los ingredientes no existe o no pertenece a tu negocio.', 400);
        const unidad = calc.unidadCanonica(l.unidad, insumo.unidad_medida);
        if (!unidad) throw new ErrorNegocio(`La unidad "${l.unidad}" no aplica para ${insumo.nombre}.`, 400);
        return { insumoId: l.insumoId, cantidad: l.cantidad, unidad, orden };
      });

      await Repo.reemplazarLineas({ empresaId, client, itemId, lineas: limpias });
      const estado = calc.estadoTrasGuardar(enviar);
      await Repo.guardarCaptura({ empresaId, client, id: itemId, estado, notaCaja, usuarioId: usuario?.id });
      return { estado };
    });
  },

  // Solo gerencia: incluye la receta oficial (Caja captura "a ciegas")
  async obtenerDetalle({ empresaId, usuario, itemId }) {
    exigirAprobador(usuario);
    const item = await Repo.obtenerItem({ empresaId, id: itemId });
    if (!item) throw new ErrorNegocio(NO_ENCONTRADA, 404);
    const lineas = await Repo.listarLineas({ empresaId, itemIds: [item.id] });
    const oficial = await RecetaRepo.obtenerLineasConCosto({
      empresaId, columna: configTipo(item.tipo).colLinea, valor: item.receta_ref_id
    });
    return { item, lineas, recetaActual: oficial.filter(r => !r.sabor_nombre) };
  },

  async aprobarItem({ empresaId, usuario, itemId }) {
    exigirAprobador(usuario);
    return enTransaccion(async (client) => {
      const item = await Repo.obtenerItem({ empresaId, client, id: itemId, bloquear: true });
      if (!item) throw new ErrorNegocio(NO_ENCONTRADA, 404);
      if (!calc.puedeRevisar(item.estado)) throw new ErrorNegocio('Solo se pueden aprobar recetas que Caja ya envió.', 409);
      if (!(await RecetaRepo.existeDueno({ empresaId, client, tipo: item.tipo, id: item.receta_ref_id }))) {
        throw new ErrorNegocio('La receta original ya no existe. Quítala de la solicitud.', 404);
      }

      const lineas = await Repo.listarLineas({ empresaId, client, itemIds: [item.id] });
      if (!lineas.length) throw new ErrorNegocio('Caja no capturó ingredientes en esta receta.', 400);

      const convertidas = lineas.map(l => {
        if (!l.insumo_unidad) throw new ErrorNegocio('Un ingrediente capturado ya no existe en el inventario. Devuelve la receta a Caja.', 409);
        const cantidad = calc.convertirAUnidadInsumo(l.cantidad, l.unidad, l.insumo_unidad);
        if (cantidad === null) throw new ErrorNegocio(`La unidad capturada para ${l.insumo_nombre} ya no coincide. Devuelve la receta a Caja.`, 409);
        return { insumoId: Number(l.insumo_id), cantidad };
      });
      const finales = calc.agruparPorInsumo(convertidas);

      await Repo.borrarInsumosBaseDeReceta({ empresaId, client, tipo: item.tipo, recetaId: item.receta_ref_id });
      for (const f of finales) {
        await RecetaRepo.insertarLinea({
          empresaId, client,
          datos: {
            ...calc.columnasDueno(item.tipo, item.receta_ref_id),
            sabor_nombre: null, insumo_id: f.insumoId, sub_producto_id: null, cantidad_usada: f.cantidad
          }
        });
      }
      await RecetaRepo.marcarEdicion({
        empresaId, client, tipo: item.tipo, id: item.receta_ref_id, estado: ESTADOS_RECETA.APROBADA, usuarioId: usuario.id
      });
      await Repo.marcarRevision({ empresaId, client, id: item.id, estado: ESTADOS_ITEM.APROBADO, notaAdmin: null, usuarioId: usuario.id });
      const loteCerrado = await cerrarSiTermino({ empresaId, client, capturaId: item.captura_id });
      return { lineas_aplicadas: finales.length, lote_cerrado: loteCerrado };
    });
  },

  async devolverItem({ empresaId, usuario, itemId, nota }) {
    exigirAprobador(usuario);
    return enTransaccion(async (client) => {
      const item = await Repo.obtenerItem({ empresaId, client, id: itemId, bloquear: true });
      if (!item) throw new ErrorNegocio(NO_ENCONTRADA, 404);
      if (!calc.puedeRevisar(item.estado)) throw new ErrorNegocio('Solo se pueden devolver recetas que Caja ya envió.', 409);
      await Repo.marcarRevision({ empresaId, client, id: item.id, estado: ESTADOS_ITEM.DEVUELTO, notaAdmin: nota, usuarioId: usuario.id });
      return { success: true };
    });
  },

  async cancelarItem({ empresaId, usuario, itemId }) {
    exigirAprobador(usuario);
    return enTransaccion(async (client) => {
      const item = await Repo.obtenerItem({ empresaId, client, id: itemId, bloquear: true });
      if (!item) throw new ErrorNegocio(NO_ENCONTRADA, 404);
      if (calc.estaCerrado(item.estado)) throw new ErrorNegocio('Esta receta ya está cerrada.', 409);
      await Repo.marcarRevision({ empresaId, client, id: item.id, estado: ESTADOS_ITEM.CANCELADO, notaAdmin: null, usuarioId: usuario.id });
      const loteCerrado = await cerrarSiTermino({ empresaId, client, capturaId: item.captura_id });
      return { success: true, lote_cerrado: loteCerrado };
    });
  }
};

module.exports = CapturaRecetaService;