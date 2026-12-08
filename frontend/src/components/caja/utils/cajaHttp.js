// src/components/caja/utils/cajaHttp.js
import { apiFetch } from '../../../utils/apiFetch';

const CABECERAS_JSON = { 'Content-Type': 'application/json' };

// JSON solo si la respuesta fue exitosa. Nunca lanza error.
export const leerJsonSeguro = async (res) => {
  if (!res || !res.ok) return null;
  try { return await res.json(); } catch (e) { return null; }
};

// Cuerpo de una respuesta con error (para mostrar el mensaje del servidor). Nunca lanza error.
export const leerErrorSeguro = async (res) => {
  if (!res) return {};
  try {
    const data = await res.json();
    return data && typeof data === 'object' ? data : {};
  } catch (e) { return {}; }
};

// GET que nunca rompe un Promise.all: si cae la red devuelve null.
export const pedirSinRomper = (url) => apiFetch(url).catch(() => null);

// PUT/POST con JSON. Devuelve la respuesta tal cual.
export const enviarJson = (url, method, body) =>
  apiFetch(url, { method, headers: CABECERAS_JSON, body: JSON.stringify(body) });

// true si la petición respondió 2xx; false si falló la red o el servidor.
export const fueExitosa = (promesa) =>
  Promise.resolve(promesa).then((r) => !!r && r.ok).catch(() => false);

// Error "de negocio" (mensaje apto para el cajero), distinto de un fallo de red.
export const errorNegocio = (mensaje) => {
  const e = new Error(mensaje);
  e.esNegocio = true;
  return e;
};