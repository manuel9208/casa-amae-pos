// BackEnd/services/receta.service.js
// Reglas de negocio de recetas, bases y su aprobación. Transacciones aquí.
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const RecetaRepo = require('../../repositories/recetaAdmin.repository');
const SubRecetaRepo = require('../../repositories/subReceta.repository');
const { estadoTrasEdicion, puedeAprobar, duenoDeLinea } = require('../../calculos/recetaEstado');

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

const estadoParaUsuario = async (empresaId, usuarioId) =>
  estadoTrasEdicion(await RecetaRepo.rolUsuario({ empresaId, usuarioId }));

const RecetaService = {
  obtenerReceta({ empresaId, columna, id }) {
    return RecetaRepo.obtenerLineasConCosto({ empresaId, columna, valor: id });
  },

  async agregarLinea({ empresaId, usuarioId, datos }) {
    const { dueno, insumoId, subProductoId, saborNombre, cantidad } = datos;

    if (!(await RecetaRepo.existeDueno({ empresaId, tipo: dueno.tipo, id: dueno.id }))) {
      throw new ErrorNegocio('El platillo, base o extra no existe o no pertenece a tu negocio.', 404);
    }
    if (insumoId && !(await RecetaRepo.existeInsumo({ empresaId, id: insumoId }))) {
      throw new ErrorNegocio('El insumo no existe o no pertenece a tu negocio.', 400);
    }
    if (subProductoId) {
      if (!(await SubRecetaRepo.existe({ empresaId, id: subProductoId }))) {
        throw new ErrorNegocio('La sub-receta indicada no existe o no pertenece a tu negocio.', 400);
      }
      if (dueno.tipo === 'sub_receta') {
        if (dueno.id === subProductoId) throw new ErrorNegocio('Una base no puede ser ingrediente de sí misma.', 400);
        if (await RecetaRepo.generaBucle({ empresaId, basePadreId: dueno.id, baseHijaId: subProductoId })) {
          throw new ErrorNegocio('Bucle detectado: esa base ya contiene (directa o indirectamente) a la base que estás editando.', 400);
        }
      }
    }

    const estado = await estadoParaUsuario(empresaId, usuarioId);
    const linea = await enTransaccion(async (client) => {
      const fila = await RecetaRepo.insertarLinea({
        empresaId, client,
        datos: {
          producto_id: dueno.tipo === 'producto' ? dueno.id : null,
          sub_receta_id: dueno.tipo === 'sub_receta' ? dueno.id : null,
          ingrediente_id: dueno.tipo === 'ingrediente' ? dueno.id : null,
          sabor_nombre: saborNombre,
          insumo_id: insumoId,
          sub_producto_id: subProductoId,
          cantidad_usada: cantidad
        }
      });
      await RecetaRepo.marcarEdicion({ empresaId, client, tipo: dueno.tipo, id: dueno.id, estado, usuarioId });
      return fila;
    });
    return { linea, estado };
  },

  async eliminarLinea({ empresaId, usuarioId, id }) {
    const linea = await RecetaRepo.obtenerLinea({ empresaId, id });
    if (!linea) throw new ErrorNegocio('El elemento no existe o no pertenece a tu negocio.', 404);
    const dueno = duenoDeLinea(linea);
    const estado = await estadoParaUsuario(empresaId, usuarioId);

    await enTransaccion(async (client) => {
      await RecetaRepo.eliminarLinea({ empresaId, client, id });
      if (dueno) await RecetaRepo.marcarEdicion({ empresaId, client, tipo: dueno.tipo, id: dueno.id, estado, usuarioId });
    });
    return { estado };
  },

  async actualizarOpcionesProducto({ empresaId, id, opciones }) {
    const producto = await RecetaRepo.actualizarOpcionesProducto({ empresaId, id, opciones });
    if (!producto) throw new ErrorNegocio('Producto no encontrado o no pertenece a tu negocio.', 404);
    return producto;
  },

  listarSubRecetas({ empresaId }) {
    return SubRecetaRepo.listar({ empresaId });
  },

  async crearSubReceta({ empresaId, usuarioId, datos }) {
    const estado = await estadoParaUsuario(empresaId, usuarioId);
    return SubRecetaRepo.crear({
      empresaId, usuarioId, estado,
      datos: {
        nombre: datos.nombre,
        categoria: datos.categoria || 'Base',
        rendimiento: datos.rendimiento || 1,
        unidad: datos.unidad || 'PZ'
      }
    });
  },

  async actualizarSubReceta({ empresaId, usuarioId, id, datos }) {
    const actual = await SubRecetaRepo.obtener({ empresaId, id });
    if (!actual) throw new ErrorNegocio('La base no existe o no pertenece a tu negocio.', 404);

    // Cambiar rendimiento o unidad cambia la receta; renombrar o mover de clasificación no.
    const cambiaReceta =
      (datos.rendimiento !== null && Number(datos.rendimiento) !== Number(actual.rendimiento)) ||
      (datos.unidad !== null && datos.unidad !== actual.unidad_rendimiento);
    const estado = cambiaReceta ? await estadoParaUsuario(empresaId, usuarioId) : null;

    return enTransaccion(async (client) => {
      let fila = await SubRecetaRepo.actualizar({ empresaId, client, id, datos });
      if (cambiaReceta) {
        await RecetaRepo.marcarEdicion({ empresaId, client, tipo: 'sub_receta', id, estado, usuarioId });
        fila = await SubRecetaRepo.obtener({ empresaId, client, id });
      }
      return fila;
    });
  },

  async eliminarSubReceta({ empresaId, id }) {
    const usos = await SubRecetaRepo.contarUsos({ empresaId, id });
    if (usos > 0) {
      throw new ErrorNegocio(`No se puede eliminar: esta base se usa en ${usos} receta(s). Quítala primero de esas recetas.`, 409);
    }
    const borradas = await enTransaccion((client) => SubRecetaRepo.eliminarConLineas({ empresaId, client, id }));
    if (borradas === 0) throw new ErrorNegocio('La base no existe o no pertenece a tu negocio.', 404);
  },

  listarPendientes({ empresaId }) {
    return RecetaRepo.listarPendientes({ empresaId });
  },

  async obtenerEstado({ empresaId, tipo, id }) {
    const estado = await RecetaRepo.obtenerEstado({ empresaId, tipo, id });
    if (!estado) throw new ErrorNegocio('No encontrado.', 404);
    return estado;
  },

  async aprobar({ empresaId, usuarioId, tipo, id }) {
    const rol = await RecetaRepo.rolUsuario({ empresaId, usuarioId });
    if (!puedeAprobar(rol)) throw new ErrorNegocio('Solo el administrador o el gerente pueden aprobar recetas.', 403);
    const ok = await RecetaRepo.aprobar({ empresaId, tipo, id, usuarioId });
    if (!ok) throw new ErrorNegocio('No encontrado.', 404);
  }
};

module.exports = RecetaService;