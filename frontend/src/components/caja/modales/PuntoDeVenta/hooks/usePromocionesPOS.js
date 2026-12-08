import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../../../../../utils/apiFetch';
import { estaEnHorarioPromo, calcularPrecioPromo } from '../utils/calculosPOS';

export const usePromocionesPOS = ({ apiUrl }) => {
    const [promocionesActivas, setPromocionesActivas] = useState([]);
    const [promocionVigente, setPromocionVigente] = useState(null);

    useEffect(() => {
        let cancelado = false;
        (async () => {
            try {
                const res = await apiFetch(`${apiUrl}/promociones`);
                if (res.ok) {
                    const data = await res.json();
                    if (!cancelado) setPromocionesActivas(Array.isArray(data) ? data : []);
                }
            } catch (e) {
                console.error('Error al cargar promociones:', e);
            }
        })();
        return () => { cancelado = true; };
    }, [apiUrl]);

    // Solo el Upselling dispara el modal de oferta
    const evaluarUpsell = useCallback((prodId, catName) => promocionesActivas.find(p => {
        if (!p.activo || p.tipo !== 'upselling') return false;
        const esGlobal = !p.producto_trigger_id && !p.categoria_trigger;
        return esGlobal || String(p.producto_trigger_id) === String(prodId) || p.categoria_trigger === catName;
    }), [promocionesActivas]);

    const evaluarHappyHour = useCallback((prodId, catName) => promocionesActivas.find(promo => {
        if (!promo.activo || promo.tipo !== 'happy_hour') return false;
        if (!estaEnHorarioPromo(promo)) return false;
        if (promo.producto_trigger_id && String(promo.producto_trigger_id) === String(prodId)) return true;
        if (promo.categoria_trigger && promo.categoria_trigger === catName) return true;
        return !promo.producto_trigger_id && !promo.categoria_trigger;
    }), [promocionesActivas]);

    // Devuelve el producto con el precio de Happy Hour aplicado (o el mismo si no aplica)
    const aplicarHappyHour = useCallback((producto) => {
        const promo = evaluarHappyHour(producto.id, producto.categoria);
        if (!promo) return producto;
        return {
            ...producto,
            _esPromo: true,
            _nombrePromo: promo.nombre,
            _precioDescontadoAplicado: calcularPrecioPromo(producto.precio_base, promo.tipo_descuento, promo.valor_descuento)
        };
    }, [evaluarHappyHour]);

    const buscarPromoPorNombre = useCallback(
        (nombre) => promocionesActivas.find(p => p.nombre === nombre),
        [promocionesActivas]
    );

    return {
        promocionesActivas,
        promocionVigente,
        setPromocionVigente,
        evaluarUpsell,
        evaluarHappyHour,
        aplicarHappyHour,
        buscarPromoPorNombre
    };
};