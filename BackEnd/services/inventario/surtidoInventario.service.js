// BackEnd/services/inventario/surtidoInventario.service.js
const db = require('../../config/db');
const SurtidoRepo = require('../../repositories/surtidoInventario.repository');
const InsumoRepo = require('../../repositories/insumoAdmin.repository');

const SurtidoInventarioService = {
  async obtenerBorrador({ empresaId }) {
    return { success: true, datos: await SurtidoRepo.obtener({ empresaId }) };
  },

  async guardarBorrador({ empresaId, datos }) {
    await SurtidoRepo.guardar({ empresaId, datos });
    return { success: true };
  },

  // Suma de golpe todo lo capturado (> 0) y vacía el borrador, en una sola transacción
  async aplicar({ empresaId, datos }) {
    const entradas = Object.entries(datos || {})
      .map(([id, cantidad]) => [Number(id), parseFloat(cantidad)])
      .filter(([id, cantidad]) => Number.isInteger(id) && id > 0 && Number.isFinite(cantidad) && cantidad > 0);

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      for (const [id, cantidad] of entradas) {
        await InsumoRepo.sumarStock({ empresaId, client, id, cantidad });
      }
      await SurtidoRepo.vaciar({ empresaId, client });
      await client.query('COMMIT');
      return { success: true, insumosActualizados: entradas.length };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
};

module.exports = SurtidoInventarioService;