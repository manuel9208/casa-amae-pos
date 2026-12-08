// BackEnd/validators/inventario.validator.js
// Validación de entrada del módulo de Inventario (insumos, compras, auditoría y surtido).
// Sin dependencias externas. Devuelve datos limpios con los mismos nombres que esperan los services.
const ErrorNegocio = require('../utils/errorNegocio');

const MAX_NUMERO = 100000000;
const MAX_CLAVES_CONTEO = 5000;
const PERIODOS_REPORTE = ['dia', 'semana', 'mes', 'anio'];
const TIPOS_RENDIMIENTO = ['Directo', 'Merma', 'Expansión'];
const ACCIONES_AUDITORIA = ['aprobar', 'rechazar'];

const vacio = (v) => v === undefined || v === null || v === '';
const booleano = (v) => v === true || v === 'true' || v === 1 || v === '1';
const esObjetoPlano = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const validarId = (v, entidad = 'Registro') => {
  const s = String(v ?? '').trim();
  if (!/^\d{1,10}$/.test(s) || Number.parseInt(s, 10) <= 0) {
    throw new ErrorNegocio(`${entidad} no es válido.`, 400);
  }
  return Number.parseInt(s, 10);
};

const idOpcional = (v, entidad) => (vacio(v) ? null : validarId(v, entidad));

const numero = (v, campo, { min = 0, max = MAX_NUMERO, mayorQueCero = false } = {}) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (mayorQueCero && n <= 0)) {
    throw new ErrorNegocio(`${campo} no es un número válido.`, 400);
  }
  return n;
};

const numeroOpcional = (v, campo, opciones) => (vacio(v) ? null : numero(v, campo, opciones));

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

const fechaISO = (v, campo) => {
  const s = String(v ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())) {
    throw new ErrorNegocio(`${campo} debe tener formato AAAA-MM-DD.`, 400);
  }
  return s;
};

// ---------- Insumos ----------
const validarReglaEmpaque = (regla) => {
  if (vacio(regla)) return {};
  const r = typeof regla === 'string' ? (() => { try { return JSON.parse(regla); } catch (e) { return null; } })() : regla;
  if (!esObjetoPlano(r)) throw new ErrorNegocio('La regla de empaque global no es válida.', 400);
  const categorias = Array.isArray(r.categorias_aplicables) ? r.categorias_aplicables : [];
  if (categorias.length > 100) throw new ErrorNegocio('Demasiadas categorías en la regla de empaque.', 400);
  return {
    regla_divisor: vacio(r.regla_divisor) ? 1 : numero(r.regla_divisor, 'El divisor de la regla', { min: 1, max: 10000 }),
    categorias_aplicables: categorias.map(c => texto(c, 'La categoría', { max: 100 })).filter(Boolean)
  };
};

const validarCuerpoInsumo = (body = {}) => {
  const tipo = vacio(body.tipo_rendimiento) ? 'Directo' : String(body.tipo_rendimiento).trim();
  if (!TIPOS_RENDIMIENTO.includes(tipo)) throw new ErrorNegocio('Tipo de rendimiento no válido.', 400);

  const sustitutos = Array.isArray(body.insumos_sustitutos) ? body.insumos_sustitutos : [];
  if (sustitutos.length > 50) throw new ErrorNegocio('Demasiados insumos sustitutos.', 400);

  return {
    nombre: texto(body.nombre, 'El nombre', { requerido: true, max: 150 }),
    unidad_medida: texto(body.unidad_medida, 'La unidad de medida', { requerido: true, max: 20 }),
    cantidad_presentacion: numero(body.cantidad_presentacion, 'La cantidad por presentación', { mayorQueCero: true }),
    costo_presentacion: numero(body.costo_presentacion, 'El costo por presentación'),
    es_empaque: booleano(body.es_empaque),
    tipo_rendimiento: tipo,
    peso_prueba_crudo: numeroOpcional(body.peso_prueba_crudo, 'El peso crudo', { mayorQueCero: true }),
    peso_prueba_limpio: numeroOpcional(body.peso_prueba_limpio, 'El peso limpio', { mayorQueCero: true }),
    insumo_sustituto_id: idOpcional(body.insumo_sustituto_id, 'El insumo sustituto'),
    insumos_sustitutos: sustitutos.map(id => validarId(id, 'El insumo sustituto')),
    descontar_solo_llevando: booleano(body.descontar_solo_llevando),
    es_empaque_global: booleano(body.es_empaque_global),
    regla_empaque_global: validarReglaEmpaque(body.regla_empaque_global),
    alerta_stock_activa: booleano(body.alerta_stock_activa),
    alerta_stock_minimo: vacio(body.alerta_stock_minimo) ? 0 : numero(body.alerta_stock_minimo, 'El mínimo de alerta')
  };
};

// ---------- Compras y gastos ----------
// Acepta los nombres nuevos y los viejos (paquetes / costo_unitario), igual que el controlador original.
const validarCompra = (body = {}) => {
  const paquetes = body.paquetes_comprados !== undefined ? body.paquetes_comprados : body.paquetes;
  const costo = body.nuevo_costo_paquete !== undefined ? body.nuevo_costo_paquete : body.costo_unitario;
  return {
    paquetes: numero(paquetes, 'Los paquetes comprados', { mayorQueCero: true }),
    // undefined = "usa el costo anterior" (mismo comportamiento que el original con NaN)
    costoPaquete: vacio(costo) ? undefined : numero(costo, 'El costo del paquete'),
    origen: texto(body.origen, 'El origen', { max: 30 }) || 'Caja',
    usuarioId: idOpcional(body.usuario_id, 'El usuario') // ⚠️ viene del body (comportamiento actual); ver nota de seguridad
  };
};

const validarGastoLibre = (body = {}) => ({
  concepto: texto(body.concepto, 'El nombre del gasto', { requerido: true, max: 255 }),
  cantidad: numero(body.cantidad, 'La cantidad', { mayorQueCero: true }),
  costo: numero(body.costo, 'El costo', { mayorQueCero: true }),
  usuarioId: idOpcional(body.usuario_id, 'El usuario')
});

const validarStockExacto = (body = {}) => numero(body.stock_real, 'La existencia real');

const validarAlerta = (body = {}) => ({
  activa: booleano(body.alerta_stock_activa),
  minimo: vacio(body.alerta_stock_minimo) ? 0 : numero(body.alerta_stock_minimo, 'El mínimo de alerta')
});

const validarFiltroReporte = (query = {}) => {
  const periodo = vacio(query.periodo) ? 'dia' : String(query.periodo).trim();
  if (!PERIODOS_REPORTE.includes(periodo)) throw new ErrorNegocio('Periodo de reporte no válido.', 400);
  const fecha = vacio(query.fecha) ? new Date().toISOString().split('T')[0] : fechaISO(query.fecha, 'La fecha');
  return { periodo, fecha };
};

// ---------- Auditoría (conteo de Caja) ----------
const validarDatosConteo = (datos) => {
  if (vacio(datos)) return {};
  if (!esObjetoPlano(datos)) throw new ErrorNegocio('El conteo no tiene un formato válido.', 400);
  const entradas = Object.entries(datos);
  if (entradas.length > MAX_CLAVES_CONTEO) throw new ErrorNegocio('El conteo tiene demasiados insumos.', 400);
  const limpio = {};
  for (const [clave, valor] of entradas) {
    const id = validarId(clave, 'Insumo del conteo');
    limpio[id] = numero(valor, 'La cantidad contada');
  }
  return limpio;
};

const validarAccionAuditoria = (accion) => {
  const a = String(accion ?? '').trim();
  if (!ACCIONES_AUDITORIA.includes(a)) throw new ErrorNegocio('Acción no válida. Usa "aprobar" o "rechazar".', 400);
  return a;
};

// ---------- Surtido (bodega → mostrador) ----------
// Borrador tolerante: descarta renglones vacíos mientras el usuario escribe; rechaza negativos.
const validarBorradorSurtido = (datos) => {
  if (vacio(datos)) return {};
  if (!esObjetoPlano(datos)) throw new ErrorNegocio('El borrador de surtido no es válido.', 400);
  const entradas = Object.entries(datos);
  if (entradas.length > MAX_CLAVES_CONTEO) throw new ErrorNegocio('El surtido tiene demasiados insumos.', 400);
  const limpio = {};
  for (const [clave, valor] of entradas) {
    if (vacio(valor)) continue;
    const id = validarId(clave, 'Insumo del surtido');
    const n = Number(valor);
    if (!Number.isFinite(n)) continue;
    if (n < 0) throw new ErrorNegocio('El surtido no puede tener cantidades negativas.', 400);
    limpio[id] = n;
  }
  return limpio;
};

// ---------- Alta rápida desde Caja (solo nombre y cómo se mide) ----------
const UNIDADES_INSUMO = ['KL', 'LT', 'GR', 'ML', 'PZ', 'OZ'];
const validarInsumoCaja = (body = {}) => {
  const unidad = String(body.unidad_medida ?? '').trim().toUpperCase();
  if (!UNIDADES_INSUMO.includes(unidad)) throw new ErrorNegocio('Elige cómo se mide el insumo.', 400);
  return { nombre: texto(body.nombre, 'El nombre', { requerido: true, max: 150 }), unidad };
};

module.exports = {
  validarInsumoCaja,
  validarId,
  validarCuerpoInsumo,
  validarCompra,
  validarGastoLibre,
  validarStockExacto,
  validarAlerta,
  validarFiltroReporte,
  validarDatosConteo,
  validarAccionAuditoria,
  validarBorradorSurtido
};