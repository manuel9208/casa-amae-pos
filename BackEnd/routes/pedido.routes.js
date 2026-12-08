// BackEnd/routes/pedido.routes.js
const express = require('express');
const router = express.Router();

const { resolveTenant } = require('../middlewares/resolveTenant');
const { protegerCreacionPedido } = require('../middlewares/protegerCreacionPedido');
const { requerirPersonalOClienteDueno } = require('../middlewares/requerirPersonalOClienteDueno');
const pedidoCtrl = require('../controllers/pedidoController');
const { identificarUsuarioSesion } = require('../middlewares/identificarUsuarioSesion'); // 🔐 quién cobra (opcional, no bloquea)

router.get('/pedidos/historial', resolveTenant, pedidoCtrl.obtenerHistorialAuditoria);
router.get('/pedidos/hoy', resolveTenant, pedidoCtrl.obtenerPedidosHoy);
router.post('/pedidos', resolveTenant, protegerCreacionPedido, identificarUsuarioSesion, pedidoCtrl.crearPedido);
router.put('/pedidos/:id', resolveTenant, pedidoCtrl.actualizarPedido);
router.put('/pedidos/:id/estado', resolveTenant, identificarUsuarioSesion, pedidoCtrl.actualizarEstado);
router.post('/pedidos/:id/cobrar', resolveTenant, identificarUsuarioSesion, pedidoCtrl.cobrarPedido);
router.put('/pedidos/:id/alerta', resolveTenant, pedidoCtrl.actualizarAlerta);
router.get('/clientes/:cliente_id/pedidos', resolveTenant, requerirPersonalOClienteDueno({ campo: 'cliente_id' }), pedidoCtrl.obtenerPedidosCliente);
router.post('/pedidos/:id/agregar-items', resolveTenant, pedidoCtrl.agregarItemsAPedido);

module.exports = router;