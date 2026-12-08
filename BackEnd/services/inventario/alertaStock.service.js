// BackEnd/services/inventario/alertaStock.service.js
// Job de alertas de stock bajo: recorre empresa por empresa. Lo llama el cron de api.js cada 60 s.
const InsumoRepo = require('../../repositories/insumoAdmin.repository');
const { evaluarAlertaStock } = require('../../calculos/inventarioInsumos');
const { notificarStaff } = require('../notificaciones/pushStaff.service');
const { emitirAEmpresa } = require('../../utils/socketsEmpresa');

const verificarEmpresa = async (io, empresaId) => {
  const insumos = await InsumoRepo.listarConAlertaActiva({ empresaId });
  for (const ins of insumos) {
    const accion = evaluarAlertaStock({
      stockActual: ins.stock_actual,
      minimo: ins.alerta_stock_minimo,
      yaEnviada: ins.alerta_ya_enviada === true
    });

    if (accion === 'disparar') {
      const stock = parseFloat(ins.stock_actual) || 0;
      const minimo = parseFloat(ins.alerta_stock_minimo) || 0;
      await notificarStaff({
        empresaId,
        titulo: '⚠️ Stock Bajo',
        cuerpo: `${ins.nombre} está en ${stock} ${ins.unidad_medida} (mínimo configurado: ${minimo}).`
      });
      await InsumoRepo.marcarAlertaEnviada({ empresaId, id: ins.id, enviada: true });
      emitirAEmpresa(io, empresaId, 'alerta_stock_insumo', { id: ins.id, nombre: ins.nombre, empresa_id: empresaId });
    } else if (accion === 'rearmar') {
      await InsumoRepo.marcarAlertaEnviada({ empresaId, id: ins.id, enviada: false });
    }
  }
};

const verificarAlertas = async (io) => {
  let empresas = [];
  try {
    empresas = await InsumoRepo.listarEmpresasConAlertaActiva();
  } catch (e) {
    console.error('❌ Error al listar empresas con alertas de stock:', e.message);
    return;
  }
  for (const empresaId of empresas) {
    try {
      await verificarEmpresa(io, empresaId);
    } catch (e) {
      console.error(`❌ Error en alertas de stock (empresa ${empresaId}):`, e.message);
    }
  }
};

module.exports = { verificarAlertas };