// BackEnd/routes/avisoPrivacidadAdmin.routes.js
const express = require('express');
const router = express.Router();
const { resolveTenant } = require('../middlewares/resolveTenant');
const { requerirPermiso } = require('../middlewares/requerirPermiso');
const ctrl = require('../controllers/avisoPrivacidadAdmin.controller');

const guard = [resolveTenant, requerirPermiso('configuracion')];

router.get('/admin/aviso-privacidad', ...guard, ctrl.obtenerPanel);
router.get('/admin/aviso-privacidad/versiones/:version', ...guard, ctrl.obtenerVersion);
router.put('/admin/aviso-privacidad', ...guard, ctrl.publicar);

module.exports = router;