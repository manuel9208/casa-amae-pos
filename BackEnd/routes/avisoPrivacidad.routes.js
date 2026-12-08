// BackEnd/routes/avisoPrivacidad.routes.js
const express = require('express');
const router = express.Router();
const { resolveTenant } = require('../middlewares/resolveTenant');
const { requerirClienteDueno } = require('../middlewares/requerirClienteDueno');
const ctrl = require('../controllers/avisoPrivacidad.controller');

router.get('/aviso-privacidad', resolveTenant, ctrl.obtenerVigente); // público: el Kiosco lo muestra
// ✏️ Publicar ahora vive en avisoPrivacidadAdmin.routes.js (PUT /admin/aviso-privacidad)
router.get('/clientes/:id/aviso-privacidad', resolveTenant, requerirClienteDueno(), ctrl.estadoCliente);
router.post('/clientes/:id/aviso-privacidad', resolveTenant, requerirClienteDueno(), ctrl.registrarDecision);

module.exports = router;