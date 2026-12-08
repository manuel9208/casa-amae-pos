// FrontEnd/src/config/modosReparto.js
// ÚNICA fuente de los modos de reparto en el frontend.
// Debe coincidir con los valores que acepta el backend (configuracion_operativa.modo_reparto).

export const MODOS_REPARTO = [
    {
    id: 'app',
    etiqueta: 'Repartidor con App (Normal)',
    descripcion: 'Caja asigna al repartidor en Entregas (o él toma el pedido desde su app). El repartidor lo marca como entregado en su teléfono.'
    },
  {
    id: 'asistido',
    etiqueta: 'Asistido por Caja',
    descripcion: 'El cajero asigna al repartidor en Entregas y el pedido queda entregado en ese momento. El repartidor no usa la app; si falta cobrar, Caja recibe el efectivo en "Por Liquidar".'
  },
  {
    id: 'externo',
    etiqueta: 'Repartidor Externo',
    descripcion: 'Los envíos los hace un mensajero o plataforma externa. Caja registra el costo del viaje.'
  },
  {
    id: 'sin_domicilio',
    etiqueta: 'Sin Domicilio',
    descripcion: 'El negocio no hace envíos. La opción "Domicilio" se oculta en Caja y Kiosco.'
  }
];

// ⚠️ Debe ser el MISMO valor por defecto que usa el backend
export const MODO_REPARTO_DEFECTO = 'asistido';

export const MODOS_REPARTO_IDS = MODOS_REPARTO.map((m) => m.id);

export const normalizarModoReparto = (valor) =>
  (MODOS_REPARTO_IDS.includes(valor) ? valor : MODO_REPARTO_DEFECTO);

export const permiteDomicilio = (modo) => normalizarModoReparto(modo) !== 'sin_domicilio';