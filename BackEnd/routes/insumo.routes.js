// BackEnd/routes/insumo.routes.js
// Mismas rutas y mismo orden que tenía api.js.
// ⚠️ Pendiente A (requiere tu aprobación): agregar requerirPersonalPOS a todas.
const express = require('express');
const router = express.Router();
const { resolveTenant } = require('../middlewares/resolveTenant');
const { requerirPersonalPOS } = require('../middlewares/requerirPersonalPOS'); // 🔐 exige sesión válida de la misma empresa
const ctrl = require('../controllers/insumo.controller');
const ctrlPendiente = require('../controllers/insumoPendiente.controller');

router.get('/insumos', resolveTenant, ctrl.obtenerInsumos);
router.get('/insumos/compras/hoy', resolveTenant, ctrl.obtenerComprasHoy);
router.get('/insumos/compras/reporte', resolveTenant, ctrl.obtenerReporteCompras);
router.post('/insumos/gasto-caja', resolveTenant, ctrl.registrarGastoCajaLibre);
router.post('/insumos/registro-caja', resolveTenant, requerirPersonalPOS, ctrlPendiente.registrarDesdeCaja); // 🔐 alta rápida en inventario
router.post('/insumos', resolveTenant, ctrl.crearInsumo);
// 🆕 Reinicio masivo: va antes de las rutas /insumos/:id y exige sesión
router.post('/insumos/reiniciar-todo', resolveTenant, requerirPersonalPOS, ctrl.reiniciarTodo);
router.put('/insumos/:id', resolveTenant, ctrl.actualizarInsumo);
router.put('/insumos/:id/comprar', resolveTenant, ctrl.comprarInsumo);
router.put('/insumos/:id/reiniciar', resolveTenant, ctrl.reiniciarStock);
router.delete('/insumos/:id', resolveTenant, ctrl.eliminarInsumo);
router.put('/insumos/:id/stock-exacto', resolveTenant, ctrl.fijarStockExacto);
router.get('/insumos/auditoria/activa', resolveTenant, ctrl.obtenerAuditoriaActiva);
router.post('/insumos/auditoria/solicitar', resolveTenant, ctrl.solicitarAuditoria);
router.put('/insumos/auditoria/:id/guardar', resolveTenant, ctrl.guardarProgresoAuditoria);
router.put('/insumos/auditoria/:id/resolver', resolveTenant, ctrl.resolverAuditoria);
router.put('/insumos/:id/alerta-stock', resolveTenant, ctrl.actualizarAlertaStock);
router.get('/insumos/surtido/borrador', resolveTenant, ctrl.obtenerBorradorSurtido);
router.put('/insumos/surtido/guardar', resolveTenant, ctrl.guardarBorradorSurtido);
router.post('/insumos/surtido/aplicar', resolveTenant, ctrl.aplicarSurtido);

module.exports = router;