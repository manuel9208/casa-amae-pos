// src/components/caja/hooks/useBloqueoCaja.js
import { useState, useEffect } from 'react';
import { esVerdadero } from '../utils/cajaCalculos';

const EVENTOS_ACTIVIDAD = ['mousemove', 'keydown', 'touchstart', 'click'];

export const useBloqueoCaja = ({ configGlobal, fondoCaja, hayModalAbierto }) => {
  const [isCajaBloqueada, setIsCajaBloqueada] = useState(true);
  const bloqueoActivo = esVerdadero(configGlobal?.bloqueo_caja_activo);

  // Si la empresa no usa bloqueo, la caja arranca desbloqueada.
  useEffect(() => {
    if (configGlobal && !bloqueoActivo) setIsCajaBloqueada(false);
  }, [configGlobal, bloqueoActivo]);

  // Bloqueo por inactividad (pausado mientras haya un modal abierto).
  useEffect(() => {
    if (!configGlobal || !bloqueoActivo || hayModalAbierto) return undefined;
    if (isCajaBloqueada || fondoCaja === null) return undefined;

    const segundos = Number(configGlobal.bloqueo_caja_segundos) || 30;
    let timeout;
    const reiniciar = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => setIsCajaBloqueada(true), segundos * 1000);
    };

    EVENTOS_ACTIVIDAD.forEach((ev) => window.addEventListener(ev, reiniciar, { passive: true }));
    reiniciar();

    return () => {
      clearTimeout(timeout);
      EVENTOS_ACTIVIDAD.forEach((ev) => window.removeEventListener(ev, reiniciar));
    };
  }, [configGlobal, bloqueoActivo, hayModalAbierto, isCajaBloqueada, fondoCaja]);

  return { isCajaBloqueada, setIsCajaBloqueada };
};