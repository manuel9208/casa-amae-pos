// src/components/caja/hooks/useListasCaja.js
// Listas derivadas (mismos filtros que el original, memorizados).
import { useMemo } from 'react';
import { esPedidoPagado } from '../pedidoEstadoUtils';

export const useListasCaja = (pedidos) => useMemo(() => {
  const lista = Array.isArray(pedidos) ? pedidos : [];

  const pedidosPorConfirmar = lista.filter((p) => p.estado_preparacion === 'Pendiente' && p.origen !== 'Caja');

  const pendientesDePago = lista.filter((p) => {
    if (p.estado_preparacion === 'Cancelado') return false;
    if (p.estado_preparacion === 'Pendiente' && p.origen !== 'Caja') return false;
    return !esPedidoPagado(p);
  });

  const listosParaEntregar = lista.filter((p) => p.estado_preparacion === 'Listo');

  const mesasPagadas = lista.filter((p) =>
    p.tipo_consumo === 'Local' &&
    p.metodo_pago !== 'Comida Personal' &&
    p.estado_preparacion === 'Entregado'
  );

  const pedidosPorLiquidar = lista.filter((p) =>
    p.tipo_consumo === 'Domicilio' && (
      (p.estado_preparacion === 'En Camino' && ['Pendiente', 'Por Cobrar'].includes(p.metodo_pago)) ||
      (p.estado_preparacion === 'Entregado' && ['Pendiente', 'Por Cobrar', 'Efectivo', 'Mixto'].includes(p.metodo_pago))
    )
  );

  const pedidosConAlerta = lista.filter((p) => p.alerta_cocina && !['Entregado', 'Cancelado'].includes(p.estado_preparacion));

  return { pedidosPorConfirmar, pendientesDePago, listosParaEntregar, mesasPagadas, pedidosPorLiquidar, pedidosConAlerta };
}, [pedidos]);