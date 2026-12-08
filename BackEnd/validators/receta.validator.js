// BackEnd/validators/receta.validator.js
// Validación de entrada del módulo de recetas (sin dependencias externas).
const ErrorNegocio = require('../utils/errorNegocio');
const { TIPOS_RECETA, UNIDADES_RENDIMIENTO, columnaLineaPorConsulta } = require('../calculos/recetaEstado');

const vacio = (v) => v === undefined || v === null || v === '';

const idValido = (v, campo) => {
  const s = String(v ?? '').trim();
  if (!/^\d{1,10}$/.test(s) || Number.parseInt(s, 10) <= 0) throw new ErrorNegocio(`${campo} no es válido.`, 400);
  return Number.parseInt(s, 10);
};
const idOpcional = (v, campo) => (vacio(v) ? null : idValido(v, campo));

const numeroPositivo = (v, campo, max = 10000000) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > max) throw new ErrorNegocio(`${campo} debe ser un número mayor a cero.`, 400);
  return n;
};

const texto = (v, campo, { max = 255, requerido = false } = {}) => {
  if (vacio(v)) {
    if (requerido) throw new ErrorNegocio(`${campo} es obligatorio.`, 400);
    return null;
  }
  const s = String(v).trim().replace(/\s+/g, ' ');
  if (requerido && !s) throw new ErrorNegocio(`${campo} es obligatorio.`, 400);
  if (s.length > max) throw new ErrorNegocio(`${campo} es demasiado largo (máx. ${max}).`, 400);
  return s || null;
};

const validarAgregarLinea = (body = {}) => {
  const duenos = [
    ['producto', idOpcional(body.producto_id, 'El platillo')],
    ['sub_receta', idOpcional(body.sub_receta_id, 'La base')],
    ['ingrediente', idOpcional(body.ingrediente_id, 'El extra')]
  ].filter(([, id]) => id);
  if (duenos.length !== 1) throw new ErrorNegocio('Indica a qué platillo, base o extra pertenece este elemento.', 400);

  const insumoId = idOpcional(body.insumo_id, 'El insumo');
  const subProductoId = idOpcional(body.sub_producto_id, 'La sub-receta');
  if (Boolean(insumoId) === Boolean(subProductoId)) throw new ErrorNegocio('Elige un insumo o una sub-receta (solo uno).', 400);

  const [tipo, id] = duenos[0];
  const saborNombre = tipo === 'producto' ? texto(body.sabor_nombre, 'El sabor', { max: 100 }) : null;

  return {
    dueno: { tipo, id },
    insumoId,
    subProductoId,
    saborNombre,
    cantidad: numeroPositivo(body.cantidad_usada, 'La cantidad')
  };
};

const validarSubReceta = (body = {}, { parcial = false } = {}) => {
  const unidad = vacio(body.unidad_rendimiento) ? null : String(body.unidad_rendimiento).trim().toUpperCase();
  if (unidad && !UNIDADES_RENDIMIENTO.includes(unidad)) throw new ErrorNegocio('Unidad de rendimiento no válida.', 400);
  return {
    nombre: texto(body.nombre, 'El nombre', { requerido: !parcial }),
    categoria: texto(body.categoria, 'La clasificación', { max: 100 }),
    rendimiento: vacio(body.rendimiento) ? null : numeroPositivo(body.rendimiento, 'El rendimiento'),
    unidad
  };
};

const validarTipoId = (tipo, id) => {
  if (!TIPOS_RECETA.includes(tipo)) throw new ErrorNegocio('Tipo de receta no válido.', 400);
  return { tipo, id: idValido(id, 'El identificador') };
};

const validarConsultaReceta = (params = {}, query = {}) => ({
  id: idValido(params.producto_id, 'El identificador'),
  columna: columnaLineaPorConsulta({ modo: query.modo, origen: query.origen })
});

const validarOpciones = (body = {}) => {
  if (!Array.isArray(body.opciones)) throw new ErrorNegocio('Las opciones deben ser una lista.', 400);
  return body.opciones;
};

module.exports = {
  idValido, validarAgregarLinea, validarSubReceta, validarTipoId, validarConsultaReceta, validarOpciones
};