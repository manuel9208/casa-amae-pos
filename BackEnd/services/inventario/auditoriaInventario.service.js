// BackEnd/services/inventario/auditoriaInventario.service.js
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const AuditoriaRepo = require('../../repositories/auditoriaInventario.repository');
const InsumoRepo = require('../../repositories/insumoAdmin.repository');

const NO_ENCONTRADA = 'Auditoría no encontrada o no pertenece a tu negocio.';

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

const AuditoriaInventarioService = {
  obtenerActiva({ empresaId }) {
    return AuditoriaRepo.obtenerActiva({ empresaId });
  },

  solicitar({ empresaId }) {
    return enTransaccion(async (client) => {
      await AuditoriaRepo.bloquearSolicitud({ empresaId, client });
      if (await AuditoriaRepo.obtenerActiva({ empresaId, client })) {
        throw new ErrorNegocio('Ya hay un inventario en curso.', 400);
      }
      return AuditoriaRepo.crear({ empresaId, client });
    });
  },

  async guardarProgreso({ empresaId, id, datos, enviarARevision }) {
    const estado = enviarARevision ? 'revision' : 'en_progreso';
    const auditoria = await AuditoriaRepo.guardarProgreso({ empresaId, id, datos, estado });
    if (!auditoria) throw new ErrorNegocio(NO_ENCONTRADA, 404);
    return auditoria;
  },

  resolver({ empresaId, id, accion }) {
    return enTransaccion(async (client) => {
      const auditoria = await AuditoriaRepo.obtenerParaResolver({ empresaId, client, id });
      if (!auditoria) throw new ErrorNegocio(NO_ENCONTRADA, 404);
      if (auditoria.estado === 'completada') throw new ErrorNegocio('Esta auditoría ya fue cerrada.', 409);

      if (accion === 'rechazar') {
        await AuditoriaRepo.regresarAConteo({ empresaId, client, id });
        return { success: true };
      }

      // aprobar: el conteo reemplaza la existencia (solo IDs y cantidades válidas)
      const datos = typeof auditoria.datos === 'string' ? JSON.parse(auditoria.datos || '{}') : (auditoria.datos || {});
      for (const [clave, valor] of Object.entries(datos)) {
        const insumoId = Number(clave);
        const cantidad = parseFloat(valor);
        if (!Number.isInteger(insumoId) || insumoId <= 0 || !Number.isFinite(cantidad) || cantidad < 0) continue;
        await InsumoRepo.fijarStock({ empresaId, client, id: insumoId, stock: cantidad });
      }
      await AuditoriaRepo.completar({ empresaId, client, id });
      return { success: true };
    });
  }
};

module.exports = AuditoriaInventarioService;