// BackEnd/calculos/elegibilidadBaileys.js
// Regla única: ¿el personal de Caja puede vincular líneas de Baileys?
// Mismos filtros que aplica ConfiguracionIA.js al encender "IA en WhatsApp".
const MOTIVOS = {
  SIN_PREMIUM: 'La vinculación desde Caja requiere el Tier Premium activo.',
  PROVEEDOR: 'El proveedor de WhatsApp elegido no es Baileys.',
  IA_APAGADA: 'La IA de WhatsApp está apagada en el Centro Omnicanal.',
  SIN_LLAVE: 'Falta configurar al menos una llave de IA (Gemini, OpenAI o Claude).'
};

const resultado = (codigo) => ({ puede_vincular: false, codigo, motivo: MOTIVOS[codigo] });

const evaluarElegibilidadBaileys = (b = {}) => {
  if (b.tier_premium !== true) return resultado('SIN_PREMIUM');
  if (b.proveedor !== 'baileys') return resultado('PROVEEDOR');
  if (b.ia_whatsapp !== true) return resultado('IA_APAGADA');
  if (b.tiene_llave_ia !== true) return resultado('SIN_LLAVE');
  return { puede_vincular: true, codigo: 'OK', motivo: null };
};

module.exports = { evaluarElegibilidadBaileys, MOTIVOS };