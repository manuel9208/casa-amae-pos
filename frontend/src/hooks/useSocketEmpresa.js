// src/hooks/useSocketEmpresa.js
// Conexión en tiempo real autenticada con la empresa (el servidor rechaza sockets sin empresa_slug).
import { useEffect, useRef } from 'react';
import io from 'socket.io-client';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:4000/api';
const EMPRESA_SLUG = process.env.REACT_APP_EMPRESA_SLUG || '';

export const useSocketEmpresa = ({ apiUrl = API_URL, eventos = [], alRecibir, activo = true, esperaMs = 400 }) => {
  const callbackRef = useRef(alRecibir);
  useEffect(() => { callbackRef.current = alRecibir; }, [alRecibir]);
  const clave = eventos.join('|');

  useEffect(() => {
    if (!activo || !EMPRESA_SLUG || !clave || !apiUrl) return undefined;
    const socket = io(String(apiUrl).replace(/\/api\/?$/, ''), {
      transports: ['websocket', 'polling'],
      auth: { empresa_slug: EMPRESA_SLUG }
    });
    let timer = null;
    const disparar = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (callbackRef.current) callbackRef.current(); }, esperaMs);
    };
    clave.split('|').forEach((ev) => socket.on(ev, disparar));
    socket.io.on('reconnect', disparar); // si se cayó la red, recupera lo que se perdió
    socket.on('connect_error', (e) => console.warn('[tiempo real] sin conexión:', e.message));
    return () => { clearTimeout(timer); socket.disconnect(); };
  }, [activo, clave, esperaMs, apiUrl]);
};