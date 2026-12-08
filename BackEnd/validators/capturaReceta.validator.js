// BackEnd/validators/capturaReceta.validator.js
const ErrorNegocio = require('../utils/errorNegocio');
const { validarId } = require('./inventario.validator');
const { TIPOS_RECETA } = require('../calculos/recetaEstado');
const { LIMITES, redondear } = require('../calculos/capturaReceta');

const notaOpcional = (v, campo = 'La nota', max = 500) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim().replace(/\s+/g, ' ');
  if (s.length > max) throw new ErrorNegocio(`${campo} es demasiado larga (máx. ${max}).`, 400);
  return s || null;
};

const validarEnvio = (body = {}) => {
  const lista = body.recetas;
  if (!Array.isArray(lista) || lista.length === 0) throw new ErrorNegocio('Selecciona al menos una receta.', 400);
  if (lista.length > LIMITES.RECETAS_POR_ENVIO) {
    throw new ErrorNegocio(`Máximo ${LIMITES.RECETAS_POR_ENVIO} recetas por envío.`, 400);
  }
  const vistos = new Set();
  const recetas = [];
  for (const r of lista) {
    const tipo = String(r?.tipo ?? '');
    if (!TIPOS_RECETA.includes(tipo)) throw new ErrorNegocio('Tipo de receta no válido.', 400);
    const id = validarId(r?.id, 'La receta');
    const clave = `${tipo}:${id}`;
    if (!vistos.has(clave)) { vistos.add(clave); recetas.push({ tipo, id }); }
  }
  return recetas;
};

const validarCaptura = (body = {}) => {
  if (!Array.isArray(body.lineas)) throw new ErrorNegocio('Los ingredientes deben venir en una lista.', 400);
  if (body.lineas.length > LIMITES.LINEAS_POR_RECETA) {
    throw new ErrorNegocio(`Máximo ${LIMITES.LINEAS_POR_RECETA} ingredientes por receta.`, 400);
  }
  const lineas = body.lineas.map((l, i) => {
    const renglon = i + 1;
    const cantidad = Number(l?.cantidad);
    if (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > LIMITES.CANTIDAD_MAX) {
      throw new ErrorNegocio(`La cantidad del renglón ${renglon} no es válida.`, 400);
    }
    const unidad = String(l?.unidad ?? '').trim();
    if (!unidad || unidad.length > 20) throw new ErrorNegocio(`La unidad del renglón ${renglon} no es válida.`, 400);
    return { insumoId: validarId(l?.insumo_id, `El ingrediente del renglón ${renglon}`), cantidad: redondear(cantidad, 4), unidad };
  });
  const enviar = body.enviar === true;
  if (enviar && lineas.length === 0) throw new ErrorNegocio('Agrega al menos un ingrediente antes de enviar.', 400);
  return { lineas, enviar, notaCaja: notaOpcional(body.nota_caja) };
};

const validarNotaDevolucion = (body = {}) => {
  const nota = notaOpcional(body.nota);
  if (!nota) throw new ErrorNegocio('Escribe qué debe corregir Caja.', 400);
  return nota;
};

module.exports = { validarId, validarEnvio, validarCaptura, validarNotaDevolucion };