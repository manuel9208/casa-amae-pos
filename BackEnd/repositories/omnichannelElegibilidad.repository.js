// BackEnd/repositories/omnichannelElegibilidad.repository.js
// Solo SQL. Las llaves de IA NUNCA salen de la BD: se convierten en un booleano dentro de la consulta.
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
  if (!empresaId) throw new Error('empresaId es obligatorio');
};

const OmnichannelElegibilidadRepository = {
  async obtenerBanderas({ empresaId }) {
    exigirEmpresa(empresaId);
    const res = await db.query(
      `SELECT
         COALESCE(ia.tier_premium, false) AS tier_premium,
         (COALESCE(TRIM(ia.api_key_gemini), '') <> ''
           OR COALESCE(TRIM(ia.api_key_openai), '') <> ''
           OR COALESCE(TRIM(ia.api_key_claude), '') <> '') AS tiene_llave_ia,
         wa.proveedor,
         COALESCE(wa.ia_habilitada, false) AS ia_whatsapp
       FROM (SELECT $1::int AS empresa_id) base
       LEFT JOIN ia_configuracion ia ON ia.empresa_id = base.empresa_id
       LEFT JOIN whatsapp_configuraciones wa ON wa.empresa_id = base.empresa_id
       LIMIT 1`,
      [empresaId]
    );
    return res.rows[0] || {};
  }
};

module.exports = OmnichannelElegibilidadRepository;