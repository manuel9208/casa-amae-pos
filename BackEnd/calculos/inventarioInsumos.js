// BackEnd/calculos/inventarioInsumos.js
// Fórmulas puras del módulo de insumos (sin BD). Si una regla cambia, se cambia SOLO aquí.

const aNumero = (valor, porDefecto = 0) => {
  const n = parseFloat(valor);
  return Number.isFinite(n) ? n : porDefecto;
};

const normalizarNombreInsumo = (nombre) =>
  String(nombre || '').trim().replace(/\s+/g, ' ').toUpperCase();

const TIPOS_CON_PRUEBA = ['Merma', 'Expansión'];

// Merma/Expansión: limpio ÷ crudo. Directo o prueba sin crudo: 1.
const calcularFactorRendimiento = ({ tipo, crudo, limpio }) => {
  if (!TIPOS_CON_PRUEBA.includes(tipo)) return 1;
  const c = aNumero(crudo);
  return c > 0 ? aNumero(limpio) / c : 1;
};

// Compra: suma presentación × paquetes × factor. Sin costo nuevo, se conserva el anterior.
const calcularCompra = ({ cantidadPresentacion, factorRendimiento, paquetes, costoPaquete, costoAnterior, stockActual }) => {
  const cantPaquete = aNumero(cantidadPresentacion) || 1;
  const factor = aNumero(factorRendimiento) || 1;
  const numPaquetes = aNumero(paquetes);
  const costoNuevo = parseFloat(costoPaquete);
  const costoUnitario = Number.isFinite(costoNuevo) ? costoNuevo : aNumero(costoAnterior);
  const stockAgregado = cantPaquete * numPaquetes * factor;
  return {
    paquetes: numPaquetes,
    costoUnitario,
    costoTotal: numPaquetes * costoUnitario,
    stockAgregado,
    nuevoStock: aNumero(stockActual) + stockAgregado
  };
};

const calcularGastoLibre = ({ cantidad, costo }) => {
  const cant = aNumero(cantidad);
  const costoUnitario = aNumero(costo);
  return { cantidad: cant, costoUnitario, costoTotal: cant * costoUnitario, valido: cant > 0 && costoUnitario > 0 };
};

// 'disparar' = bajó del mínimo y no se ha avisado | 'rearmar' = se reabasteció | null = nada
const evaluarAlertaStock = ({ stockActual, minimo, yaEnviada }) => {
  const stock = aNumero(stockActual);
  const min = aNumero(minimo);
  if (stock <= min && !yaEnviada) return 'disparar';
  if (stock > min && yaEnviada) return 'rearmar';
  return null;
};

module.exports = {
  aNumero, normalizarNombreInsumo, calcularFactorRendimiento,
  calcularCompra, calcularGastoLibre, evaluarAlertaStock
};