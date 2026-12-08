// FrontEnd/src/services/avisoPrivacidadAdmin.service.js
import { apiFetch } from '../utils/apiFetch';

const leer = async (res) => {
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || 'No se pudo completar la operación.');
  return d;
};

export const obtenerPanelAviso = (apiUrl) =>
  apiFetch(`${apiUrl}/admin/aviso-privacidad`).then(leer);

export const obtenerVersionAviso = (apiUrl, version) =>
  apiFetch(`${apiUrl}/admin/aviso-privacidad/versiones/${version}`).then(leer);

export const publicarAviso = (apiUrl, texto) =>
  apiFetch(`${apiUrl}/admin/aviso-privacidad`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texto })
  }).then(leer);