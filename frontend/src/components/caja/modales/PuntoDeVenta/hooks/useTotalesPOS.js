import { useMemo } from 'react';
import {
    calcularSubtotal, calcularDescuentoCupon, calcularCostoEnvio, esOrdenEditadaPagada
} from '../utils/calculosPOS';

// Totales base. Los puntos se calculan aparte (usePuntosNipPOS) usando topePuntos.
export const useTotalesPOS = ({ carrito = [], cuponActivo = null, tipoConsumo, zonaEnvioCosto, ordenEditandoRapida }) => {
    const subtotal = useMemo(() => calcularSubtotal(carrito), [carrito]);
    const descuentoCuponDinero = useMemo(() => calcularDescuentoCupon(cuponActivo, subtotal), [cuponActivo, subtotal]);
    const costoEnvio = calcularCostoEnvio(tipoConsumo, zonaEnvioCosto);

    return {
        subtotal,
        descuentoCuponDinero,
        costoEnvio,
        topePuntos: Math.max(0, subtotal - descuentoCuponDinero),
        esEdicion: !!ordenEditandoRapida,
        yaPagado: esOrdenEditadaPagada(ordenEditandoRapida)
    };
};