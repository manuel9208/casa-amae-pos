import { useState, useEffect } from 'react';
import { apiFetch } from '../../../../../utils/apiFetch';

export const useConfigDistribucion = (apiUrl, activo) => {
    const [config, setConfig] = useState({ activa: false, nombre: 'Distribución' });
    useEffect(() => {
        if (!activo) return undefined;
        let cancelado = false;
        apiFetch(`${apiUrl}/distribucion/configuracion`)
            .then(res => res.json())
            .then(data => {
                if (!cancelado && !data.error) setConfig({ activa: data.distribucion_activa === true, nombre: data.distribucion_nombre || 'Distribución' });
            })
            .catch(() => {});
        return () => { cancelado = true; };
    }, [apiUrl, activo]);
    return config;
};