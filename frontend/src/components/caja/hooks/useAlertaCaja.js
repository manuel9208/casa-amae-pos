// src/components/caja/hooks/useAlertaCaja.js
import { useState, useRef, useCallback, useEffect } from 'react';

export const useAlertaCaja = (duracionMs = 5000) => {
  const [alertaCaja, setAlertaCaja] = useState(null);
  const timerRef = useRef(null);

  // Un solo temporizador: una alerta vieja ya no cierra a una nueva.
  const mostrarAlertaCaja = useCallback((titulo, mensaje, tipo = 'success') => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setAlertaCaja({ titulo, mensaje, tipo });
    timerRef.current = setTimeout(() => {
      setAlertaCaja(null);
      timerRef.current = null;
    }, duracionMs);
  }, [duracionMs]);

  useEffect(() => {
    const ref = timerRef;
    return () => { if (ref.current) clearTimeout(ref.current); };
  }, []);

  return { alertaCaja, setAlertaCaja, mostrarAlertaCaja };
};