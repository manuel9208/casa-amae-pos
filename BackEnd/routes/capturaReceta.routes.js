// BackEnd/routes/capturaReceta.routes.js
const express = require('express');
const router = express.Router();
const { resolveTenant } = require('../middlewares/resolveTenant');
const { requerirPersonalPOS } = require('../middlewares/requerirPersonalPOS');
const ctrl = require('../controllers/capturaReceta.controller');

const base = [resolveTenant, requerirPersonalPOS];

router.get('/capturas-receta/activa', ...base, ctrl.obtenerActiva);
router.post('/capturas-receta', ...base, ctrl.enviarRecetas);
router.get('/capturas-receta/items/:id', ...base, ctrl.obtenerDetalle);
router.put('/capturas-receta/items/:id/captura', ...base, ctrl.guardarCaptura);
router.put('/capturas-receta/items/:id/aprobar', ...base, ctrl.aprobarItem);
router.put('/capturas-receta/items/:id/devolver', ...base, ctrl.devolverItem);
router.put('/capturas-receta/items/:id/cancelar', ...base, ctrl.cancelarItem);

module.exports = router;