// Pregunta al servidor si Caja puede vincular líneas de WhatsApp.
// El servidor revisa los filtros de Configuración IA; aquí nunca llegan llaves ni ajustes.
import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../../../utils/apiFetch';

export const useLineasWhatsAppCaja = (apiUrl) => {
  const [puedeVincular, setPuedeVincular] = useState(false);

  const consultar = useCallback(async () => {
    if (!apiUrl) return;
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/baileys/elegibilidad`);
      if (!res.ok) { setPuedeVincular(false); return; }
      const data = await res.json();
      setPuedeVincular(data?.success === true && data?.puede_vincular === true);
    } catch (e) { /* sin red: se conserva el último estado */ }
  }, [apiUrl]);

  useEffect(() => {
    consultar();
    // Caja.js ya reenvía el socket 'omnichannel_actualizado' como evento de ventana
    window.addEventListener('omnichannel_actualizado', consultar);
    return () => window.removeEventListener('omnichannel_actualizado', consultar);
  }, [consultar]);

  return { puedeVincular };
};