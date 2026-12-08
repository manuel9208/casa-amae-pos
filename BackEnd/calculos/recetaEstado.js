// BackEnd/calculos/recetaEstado.js
// Reglas puras del estado de aprobación de recetas + listas blancas de tablas/columnas.

const ESTADOS = Object.freeze({ PENDIENTE: 'pendiente', APROBADA: 'aprobada' });

// Quién aprueba (y por lo tanto auto-aprueba lo que edita). Cambiar aquí si el negocio decide otra cosa.
const ROLES_APROBADORES = ['admin', 'gerente'];

const UNIDADES_RENDIMIENTO = ['PZ', 'GR', 'KL', 'ML', 'LT'];

// Lista blanca: el nombre de tabla/columna NUNCA sale del cliente
const CONFIG_TIPOS = Object.freeze({
  producto: {
    tabla: 'productos', colLinea: 'producto_id', colEstado: 'receta_estado',
    colEditadoPor: 'receta_editado_por', colEditadoEn: 'receta_editado_en',
    colAprobadoPor: 'receta_aprobado_por', colAprobadoEn: 'receta_aprobado_en'
  },
  sub_receta: {
    tabla: 'sub_recetas', colLinea: 'sub_receta_id', colEstado: 'estado',
    colEditadoPor: 'editado_por', colEditadoEn: 'editado_en',
    colAprobadoPor: 'aprobado_por', colAprobadoEn: 'aprobado_en'
  },
  ingrediente: {
    tabla: 'catalogo_ingredientes', colLinea: 'ingrediente_id', colEstado: 'receta_estado',
    colEditadoPor: 'receta_editado_por', colEditadoEn: 'receta_editado_en',
    colAprobadoPor: 'receta_aprobado_por', colAprobadoEn: 'receta_aprobado_en'
  }
});

const TIPOS_RECETA = Object.keys(CONFIG_TIPOS);
const COLUMNAS_LINEA = TIPOS_RECETA.map(t => CONFIG_TIPOS[t].colLinea);

const configTipo = (tipo) => {
  const cfg = CONFIG_TIPOS[tipo];
  if (!cfg) throw new Error(`Tipo de receta no válido: ${tipo}`);
  return cfg;
};

const puedeAprobar = (rol) => ROLES_APROBADORES.includes(String(rol || '').toLowerCase());

const estadoTrasEdicion = (rol) => (puedeAprobar(rol) ? ESTADOS.APROBADA : ESTADOS.PENDIENTE);

// GET /recetas/:id?modo=&origen= -> qué columna filtra
const columnaLineaPorConsulta = ({ modo, origen }) => {
  if (origen === 'sub_receta') return 'sub_receta_id';
  if (modo === 'extras') return 'ingrediente_id';
  return 'producto_id';
};

// A quién pertenece una línea de receta
const duenoDeLinea = (linea) => {
  if (!linea) return null;
  if (linea.sub_receta_id) return { tipo: 'sub_receta', id: linea.sub_receta_id };
  if (linea.ingrediente_id) return { tipo: 'ingrediente', id: linea.ingrediente_id };
  if (linea.producto_id) return { tipo: 'producto', id: linea.producto_id };
  return null;
};

module.exports = {
  ESTADOS, ROLES_APROBADORES, UNIDADES_RENDIMIENTO, TIPOS_RECETA, COLUMNAS_LINEA,
  configTipo, puedeAprobar, estadoTrasEdicion, columnaLineaPorConsulta, duenoDeLinea
};