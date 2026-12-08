// Decide en el servidor si la empresa puede vincular líneas Baileys desde Caja.
// Filtros: Premium + proveedor Baileys + IA en WhatsApp + al menos una llave de IA.
const db = require('../config/db');

const tieneTexto = (v) => typeof v === 'string' && v.trim().length > 0;
const no = (motivo) => ({ puede_vincular: false, motivo });

exports.evaluarElegibilidadBaileys = async (empresaId) => {
  if (!empresaId) return no('sin_empresa');
  const [ia, wa] = await Promise.all([
    db.query('SELECT tier_premium, api_key_gemini, api_key_openai, api_key_claude FROM ia_configuracion WHERE empresa_id = $1', [empresaId]),
    db.query('SELECT proveedor, ia_habilitada FROM whatsapp_configuraciones WHERE empresa_id = $1', [empresaId])
  ]);
  const i = ia.rows[0] || {};
  const w = wa.rows[0] || {};
  if (i.tier_premium !== true) return no('premium');
  if (w.proveedor !== 'baileys') return no('proveedor');
  if (w.ia_habilitada !== true) return no('ia_whatsapp');
  if (!(tieneTexto(i.api_key_gemini) || tieneTexto(i.api_key_openai) || tieneTexto(i.api_key_claude))) return no('llaves');
  return { puede_vincular: true, motivo: null };
};