// BackEnd/routes/receta.routes.js
const express = require('express');
const router = express.Router();

const { resolveTenant } = require('../middlewares/resolveTenant');
const { identificarUsuarioSesion } = require('../middlewares/identificarUsuarioSesion'); // quién edita/aprueba (no bloquea)
const ctrl = require('../controllers/receta.controller');

const base = [resolveTenant, identificarUsuarioSesion];

// ⚠️ Las rutas fijas van ANTES de /recetas/:producto_id
router.get('/recetas/pendientes', ...base, ctrl.listarPendientes);
router.get('/recetas/estado/:tipo/:id', ...base, ctrl.obtenerEstado);
router.put('/recetas/aprobar', ...base, ctrl.aprobar);

router.get('/recetas/:producto_id', ...base, ctrl.obtenerReceta);
router.post('/recetas', ...base, ctrl.agregarLinea);
router.delete('/recetas/:id', ...base, ctrl.eliminarLinea);
router.put('/productos/:id/opciones', ...base, ctrl.actualizarOpcionesProducto);

router.get('/sub-recetas', ...base, ctrl.obtenerSubRecetas);
router.post('/sub-recetas', ...base, ctrl.crearSubReceta);
router.put('/sub-recetas/:id', ...base, ctrl.actualizarSubReceta);
router.delete('/sub-recetas/:id', ...base, ctrl.eliminarSubReceta);

module.exports = router;