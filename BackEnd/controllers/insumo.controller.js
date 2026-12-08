// BackEnd/controllers/insumo.controller.js
// Solo HTTP: lee req, valida, llama al service, avisa por socket y responde.
const InsumoService = require('../services/inventario/insumo.service');
const AuditoriaService = require('../services/inventario/auditoriaInventario.service');
const SurtidoService = require('../services/inventario/surtidoInventario.service');
const v = require('../validators/inventario.validator');
const { responderError } = require('../utils/responderError');
const { emitirAEmpresa } = require('../utils/socketsEmpresa');

const avisar = (req, ...eventos) => {
  const io = req.app.get('io');
  eventos.forEach(evento => emitirAEmpresa(io, req.empresa_id, evento));
};

// ---------- Insumos ----------
exports.obtenerInsumos = async (req, res) => {
  try { res.json(await InsumoService.listar({ empresaId: req.empresa_id })); }
  catch (e) { responderError(res, e, 'Error al obtener insumos'); }
};

exports.crearInsumo = async (req, res) => {
  try {
    const body = v.validarCuerpoInsumo(req.body);
    res.status(201).json(await InsumoService.crear({ empresaId: req.empresa_id, body }));
  } catch (e) { responderError(res, e, 'Error al crear el insumo en el servidor.'); }
};

exports.actualizarInsumo = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Insumo');
    const body = v.validarCuerpoInsumo(req.body);
    res.json(await InsumoService.actualizar({ empresaId: req.empresa_id, id, body }));
  } catch (e) { responderError(res, e, 'Error al editar insumo'); }
};

exports.comprarInsumo = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Insumo');
    const compra = v.validarCompra(req.body);
    res.json(await InsumoService.comprar({ empresaId: req.empresa_id, id, compra }));
  } catch (e) { responderError(res, e, 'Error al procesar la compra.'); }
};

exports.registrarGastoCajaLibre = async (req, res) => {
  try {
    const gasto = v.validarGastoLibre(req.body);
    res.status(201).json(await InsumoService.registrarGastoLibre({ empresaId: req.empresa_id, gasto }));
  } catch (e) { responderError(res, e, 'Error al registrar el gasto de caja.'); }
};

exports.fijarStockExacto = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Insumo');
    const stock = v.validarStockExacto(req.body);
    res.json(await InsumoService.fijarStockExacto({ empresaId: req.empresa_id, id, stock }));
  } catch (e) { responderError(res, e, 'Error al actualizar el inventario.'); }
};

exports.reiniciarStock = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Insumo');
    res.json(await InsumoService.reiniciar({ empresaId: req.empresa_id, id }));
  } catch (e) { responderError(res, e, 'Error al reiniciar stock'); }
};

exports.eliminarInsumo = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Insumo');
    res.json(await InsumoService.eliminar({ empresaId: req.empresa_id, id }));
  } catch (e) { responderError(res, e, 'Error al eliminar insumo'); }
};

exports.actualizarAlertaStock = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Insumo');
    const alerta = v.validarAlerta(req.body);
    res.json(await InsumoService.actualizarAlerta({ empresaId: req.empresa_id, id, alerta }));
  } catch (e) { responderError(res, e, 'Error al guardar la alerta de stock.'); }
};

exports.obtenerComprasHoy = async (req, res) => {
  try { res.json(await InsumoService.comprasHoy({ empresaId: req.empresa_id })); }
  catch (e) { responderError(res, e, 'Error al obtener compras de hoy'); }
};

exports.obtenerReporteCompras = async (req, res) => {
  try {
    const { periodo, fecha } = v.validarFiltroReporte(req.query);
    res.json(await InsumoService.reporteCompras({ empresaId: req.empresa_id, periodo, fecha }));
  } catch (e) { responderError(res, e, 'Error al obtener reporte de compras'); }
};

// ---------- Auditoría (Admin solicita → Caja cuenta → Admin aprueba) ----------
exports.obtenerAuditoriaActiva = async (req, res) => {
  try { res.json(await AuditoriaService.obtenerActiva({ empresaId: req.empresa_id })); }
  catch (e) { responderError(res, e, 'Error al obtener auditoría activa'); }
};

exports.solicitarAuditoria = async (req, res) => {
  try {
    const auditoria = await AuditoriaService.solicitar({ empresaId: req.empresa_id });
    avisar(req, 'auditoria_actualizada');
    res.json(auditoria);
  } catch (e) { responderError(res, e, 'Error al solicitar inventario'); }
};

exports.guardarProgresoAuditoria = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Auditoría');
    const datos = v.validarDatosConteo(req.body.datos);
    const auditoria = await AuditoriaService.guardarProgreso({
      empresaId: req.empresa_id, id, datos, enviarARevision: Boolean(req.body.enviar_a_revision)
    });
    avisar(req, 'auditoria_actualizada');
    res.json(auditoria);
  } catch (e) { responderError(res, e, 'Error al guardar progreso'); }
};

exports.resolverAuditoria = async (req, res) => {
  try {
    const id = v.validarId(req.params.id, 'Auditoría');
    const accion = v.validarAccionAuditoria(req.body.accion);
    const resultado = await AuditoriaService.resolver({ empresaId: req.empresa_id, id, accion });
    avisar(req, 'auditoria_actualizada', 'catalogo_actualizado');
    res.json(resultado);
  } catch (e) { responderError(res, e, 'Error al resolver auditoría'); }
};

// ---------- Surtido (bodega → mostrador) ----------
exports.obtenerBorradorSurtido = async (req, res) => {
  try { res.json(await SurtidoService.obtenerBorrador({ empresaId: req.empresa_id })); }
  catch (e) { responderError(res, e, 'Error al obtener el borrador de surtido.'); }
};

exports.guardarBorradorSurtido = async (req, res) => {
  try {
    const datos = v.validarBorradorSurtido(req.body.datos);
    res.json(await SurtidoService.guardarBorrador({ empresaId: req.empresa_id, datos }));
  } catch (e) { responderError(res, e, 'Error al guardar el borrador de surtido.'); }
};

exports.aplicarSurtido = async (req, res) => {
  try {
    const datos = v.validarBorradorSurtido(req.body.datos);
    const resultado = await SurtidoService.aplicar({ empresaId: req.empresa_id, datos });
    avisar(req, 'catalogo_actualizado');
    res.json(resultado);
  } catch (e) { responderError(res, e, 'Error al aplicar el surtido.'); }
};

// 🆕 Reinicio masivo: TODO el stock de la empresa en 0 (solo admin/gerente)
exports.reiniciarTodo = async (req, res) => {
  try {
    const resultado = await InsumoService.reiniciarTodo({ empresaId: req.empresa_id, rol: req.usuario?.rol });
    avisar(req, 'catalogo_actualizado'); // solo a la sala de la empresa
    res.json(resultado);
  } catch (e) { responderError(res, e, 'Error al reiniciar el inventario.'); }
};