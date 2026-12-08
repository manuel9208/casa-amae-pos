import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../utils/apiFetch';
import { ESTADOS_PARA_CAJA } from '../components/shared/EstadoCapturaReceta';

export const EVENTO_CAPTURAS = 'capturas_receta_actualizadas';
export const avisarCambioCapturas = () => window.dispatchEvent(new CustomEvent(EVENTO_CAPTURAS));

const pedir = async (url, opciones) => {
  const res = await apiFetch(url, opciones);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.error) || 'No se pudo completar la operación.');
  return data;
};

export const useCapturaRecetas = (apiUrl, { intervaloMs = 20000 } = {}) => {
  const [captura, setCaptura] = useState(null);
  const [cargado, setCargado] = useState(false);

  const recargar = useCallback(async () => {
    if (!apiUrl) return;
    try {
      const data = await pedir(`${apiUrl}/capturas-receta/activa`);
      setCaptura(data && data.id ? data : null);
    } catch (e) {
      /* silencioso: se reintenta en el siguiente ciclo */
    } finally {
      setCargado(true);
    }
  }, [apiUrl]);

  useEffect(() => {
    recargar();
    const temporizador = intervaloMs ? setInterval(recargar, intervaloMs) : null;
    window.addEventListener(EVENTO_CAPTURAS, recargar);
    return () => {
      if (temporizador) clearInterval(temporizador);
      window.removeEventListener(EVENTO_CAPTURAS, recargar);
    };
  }, [recargar, intervaloMs]);

  const enviarJSON = useCallback(async (ruta, method, body) => {
    const data = await pedir(`${apiUrl}${ruta}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    avisarCambioCapturas();
    return data;
  }, [apiUrl]);

  const obtenerDetalle = useCallback((itemId) => pedir(`${apiUrl}/capturas-receta/items/${itemId}`), [apiUrl]);

  const items = useMemo(() => (captura && captura.items) || [], [captura]);
  const pendientesCaja = useMemo(() => items.filter(i => ESTADOS_PARA_CAJA.includes(i.estado)), [items]);
  const porRevisar = useMemo(() => items.filter(i => i.estado === 'enviado'), [items]);

  return {
    captura, items, pendientesCaja, porRevisar, cargado, recargar, obtenerDetalle,
    enviarRecetas: (recetas) => enviarJSON('/capturas-receta', 'POST', { recetas }),
    guardarCaptura: (itemId, datos) => enviarJSON(`/capturas-receta/items/${itemId}/captura`, 'PUT', datos),
    aprobarItem: (itemId) => enviarJSON(`/capturas-receta/items/${itemId}/aprobar`, 'PUT'),
    devolverItem: (itemId, nota) => enviarJSON(`/capturas-receta/items/${itemId}/devolver`, 'PUT', { nota }),
    cancelarItem: (itemId) => enviarJSON(`/capturas-receta/items/${itemId}/cancelar`, 'PUT')
  };
};