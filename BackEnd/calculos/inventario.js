// BackEnd/calculos/inventario.js
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

const TIPOS_PARA_LLEVAR = ['Domicilio', 'Recoger en Local', 'Para llevar'];
const esParaLlevar = (tipoConsumo) => TIPOS_PARA_LLEVAR.includes(tipoConsumo);

// Ingredientes que NO se descuentan: "Sin X", cambios (🔄 A x B excluye A) y opciones de grupo no elegidas
const extraerOmitidos = (item) => {
  const omitidos = [];
  const extras = item.extras || [];

  extras.forEach((ex) => {
    const nombre = String(ex.nombre);
    if (ex.tipo === 'base' && nombre.startsWith('Sin ')) {
      omitidos.push(norm(nombre.replace('Sin ', '')));
    } else if (ex.tipo === 'sustitucion' && nombre.includes(' x ')) {
      const partes = nombre.replace('🔄 Cambio: ', '').split(' x ');
      if (partes.length === 2) omitidos.push(norm(partes[0]));
    }
  });

  (item.opciones || [])
    .filter((o) => o.tipo === 'grupo_obligatorio' || o.tipo === 'grupo_opcional')
    .forEach((opt) => {
      const nombreOpcion = String(opt.nombre).trim().toLowerCase();
      const fueSeleccionada = extras.some(
        (ex) =>
          (ex.tipo === 'grupo_obligatorio' || ex.tipo === 'grupo_opcional') &&
          String(ex.nombre).toLowerCase().includes(nombreOpcion)
      );
      if (!fueSeleccionada) omitidos.push(nombreOpcion);
    });

  return omitidos;
};

// Variaciones (sabores) elegidas; [null] = receta sin sabor específico
const extraerVariaciones = (item) => {
  const nombres = (item.extras || [])
    .filter((e) => e.tipo === 'variacion')
    .map((e) => String(e.nombre).trim().toLowerCase());
  return nombres.length > 0 ? nombres : [null];
};

// Nombre del ingrediente real detrás de un extra/sustitución/grupo, o '' si no aplica
const nombreIngredienteDeExtra = (extra) => {
  if (!['grupo_opcional', 'grupo_obligatorio', 'extra', 'sustitucion'].includes(extra.tipo)) return '';
  const nombre = String(extra.nombre || '');
  if (extra.tipo === 'sustitucion') return (nombre.split(' x ')[1] || '').trim();
  if (extra.tipo === 'extra') return nombre.replace(/^(\[Agregado\]\s*|🔸\s*|Extra\s+)+/i, '').trim();
  if (nombre.includes(': ')) return nombre.split(': ')[1].trim();
  return nombre.trim();
};

const lotesPorVenta = (cantidadVendida, rendimiento) =>
  (Number(cantidadVendida) || 1) / (parseFloat(rendimiento) || 1);

// Ej.: 5 cafés / capacidad 4 -> 2 portavasos
const piezasEmpaqueGlobal = (carrito, reglaRaw) => {
  const regla = typeof reglaRaw === 'string' ? JSON.parse(reglaRaw || '{}') : (reglaRaw || {});
  const categorias = regla.categorias_aplicables || [];
  const divisor = Number(regla.regla_divisor) || 1;
  if (categorias.length === 0) return 0;
  const items = (carrito || [])
    .filter((i) => categorias.includes(i.categoria))
    .reduce((s, i) => s + (parseInt(i.cantidad) || 1), 0);
  return items > 0 ? Math.ceil(items / divisor) : 0;
};

module.exports = {
  esParaLlevar, extraerOmitidos, extraerVariaciones,
  nombreIngredienteDeExtra, lotesPorVenta, piezasEmpaqueGlobal
};