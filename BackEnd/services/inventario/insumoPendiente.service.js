// BackEnd/services/inventario/insumoPendiente.service.js
// Caja registra un insumo que no existía, SOLO durante un inventario en curso.
// Nace "por completar": el administrador llena paquete, costo y merma.
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const AuditoriaRepo = require('../../repositories/auditoriaInventario.repository');
const InsumoRepo = require('../../repositories/insumoAdmin.repository');
const calc = require('../../calculos/inventarioInsumos');

const ESTADOS_CONTEO = ['solicitada', 'en_progreso'];
const LIMITE_PENDIENTES = 50;

const InsumoPendienteService = {
  async registrarDesdeCaja({ empresaId, usuarioId, datos }) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');

      const auditoria = await AuditoriaRepo.obtenerActiva({ empresaId, client });
      if (!auditoria || !ESTADOS_CONTEO.includes(auditoria.estado)) {
        throw new ErrorNegocio('Solo puedes registrar insumos nuevos durante un inventario en curso.', 409);
      }

      await InsumoRepo.bloquearAltaCaja({ empresaId, client });

      const nombre = calc.normalizarNombreInsumo(datos.nombre);
      if (await InsumoRepo.existeNombre({ empresaId, nombre, client })) {
        throw new ErrorNegocio('Ese insumo ya existe. Búscalo en la lista.', 409);
      }
      if ((await InsumoRepo.contarPendientes({ empresaId, client })) >= LIMITE_PENDIENTES) {
        throw new ErrorNegocio('Hay muchos insumos esperando al administrador. Pídele que los complete primero.', 409);
      }

      const insumo = await InsumoRepo.crearPendiente({ empresaId, client, nombre, unidad: datos.unidad, usuarioId });
      await client.query('COMMIT');
      return insumo;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
};

module.exports = InsumoPendienteService;