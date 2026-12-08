// BackEnd/services/notificaciones/pushStaff.service.js
// Push al personal de UNA empresa. Las llaves VAPID viajan en cada envío (sin estado global entre empresas).
const webpush = require('web-push');
const { resolverVariables } = require('../../utils/envResolver');
const SuscripcionPushRepository = require('../../repositories/suscripcionPush.repository');

const obtenerVapid = async (empresaId) => {
  if (!(await SuscripcionPushRepository.pushHabilitado({ empresaId }))) return null;
  const vars = await resolverVariables(empresaId, ['VAPID_EMAIL', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']);
  const email = String(vars.VAPID_EMAIL || 'soporte@pos.com').trim();
  const publicKey = String(vars.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(vars.VAPID_PRIVATE_KEY || '').trim();
  if (!publicKey || !privateKey) return null;
  const subject = /^(mailto:|https?:\/\/)/i.test(email) ? email : `mailto:${email}`;
  return { subject, publicKey, privateKey };
};

const enviarSeguro = async ({ empresaId, sub, payload, vapidDetails }) => {
  try {
    await webpush.sendNotification(sub, payload, { vapidDetails });
  } catch (e) {
    console.log(`Push no entregado (staff, empresa ${empresaId}): status=${e.statusCode || '-'}`);
    if ((e.statusCode === 404 || e.statusCode === 410) && sub && sub.endpoint) {
      await SuscripcionPushRepository.eliminarPorEndpoint({ empresaId, endpoint: sub.endpoint }).catch(() => {});
    }
  }
};

// Nunca lanza error: un push fallido no debe romper la operación que lo disparó
const notificarStaff = async ({ empresaId, roles = [], titulo, cuerpo }) => {
  try {
    const vapidDetails = await obtenerVapid(empresaId);
    if (!vapidDetails) return;
    const suscripciones = await SuscripcionPushRepository.listarStaff({ empresaId, roles });
    const payload = JSON.stringify({ title: titulo, body: cuerpo });
    for (const sub of suscripciones) {
      await enviarSeguro({ empresaId, sub, payload, vapidDetails });
    }
  } catch (e) {
    console.error(`Error al notificar staff (empresa ${empresaId}):`, e.message);
  }
};

module.exports = { notificarStaff };