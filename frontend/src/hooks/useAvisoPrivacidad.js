// FrontEnd/src/hooks/useAvisoPrivacidad.js
// Lee el aviso vigente y si ESTE cliente ya lo aceptó. Solo el titular puede decidir (X-Cliente-Token).
import { useState, useEffect, useCallback } from 'react';
import { apiFetch, asegurarTokenCliente } from '../utils/apiFetch';

export const useAvisoPrivacidad = ({ apiUrl, cliente, habilitado = true }) => {
  const [vigente, setVigente] = useState(null);
  const [aceptado, setAceptado] = useState(false);
  const [versionAceptada, setVersionAceptada] = useState(null);
  const [cargado, setCargado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const clienteId = cliente?.id;

  useEffect(() => {
    let cancelado = false;
    setCargado(false);
    if (!habilitado || !clienteId) return undefined;

    (async () => {
      try {
        const rAviso = await apiFetch(`${apiUrl}/aviso-privacidad`);
        const dAviso = rAviso.ok ? await rAviso.json() : null;

        await asegurarTokenCliente(apiUrl, cliente); // la sesión restaurada puede no traer token
        const rEstado = await apiFetch(`${apiUrl}/clientes/${clienteId}/aviso-privacidad`);
        const dEstado = rEstado.ok ? await rEstado.json() : null;
        if (cancelado) return;

        setVigente(dAviso && dAviso.version ? dAviso : null);
        if (dEstado) {
          setAceptado(dEstado.aceptado === true);
          setVersionAceptada(dEstado.version ?? null);
          setCargado(true);
        }
      } catch (e) { /* sin red: no se muestra nada */ }
    })();

    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiUrl, clienteId, cliente?.telefono, habilitado]);

  const cambiar = useCallback(async (acepta) => {
    if (!clienteId) return { ok: false, error: 'No hay sesión de cliente.' };
    setGuardando(true);
    try {
      const res = await apiFetch(`${apiUrl}/clientes/${clienteId}/aviso-privacidad`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acepta: acepta === true })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: d.error || 'No se pudo guardar tu decisión.' };
      setAceptado(d.aceptado === true);
      if (d.aceptado) setVersionAceptada(d.version ?? null);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'Sin conexión. Inténtalo de nuevo.' };
    } finally {
      setGuardando(false);
    }
  }, [apiUrl, clienteId]);

  const hayAviso = Boolean(vigente);
  const requiereAceptar = habilitado && cargado && hayAviso && !aceptado;

  return { vigente, aceptado, versionAceptada, cargado, guardando, hayAviso, requiereAceptar, cambiar };
};