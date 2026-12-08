/**
 * Repositorio de configuración operativa (usa_cocina, modo_reparto)
 */
const MODOS_REPARTO = ['app', 'asistido', 'externo', 'sin_domicilio'];

const ConfigOperativaRepository = {
    /** true si el negocio usa cocina. Sin registro = true (comportamiento histórico). */
    async usaCocina({ empresaId, client }) {
        if (!empresaId) throw new Error('empresaId es obligatorio');
        const res = await client.query(
            'SELECT usa_cocina FROM configuracion_operativa WHERE empresa_id = $1',
            [empresaId]
        );
        return res.rows.length === 0 ? true : (res.rows[0].usa_cocina !== false);
    },

    /** Modo de reparto. Sin registro o valor raro = 'app' (comportamiento histórico). */
    async modoReparto({ empresaId, client }) {
        if (!empresaId) throw new Error('empresaId es obligatorio');
        const res = await client.query(
            'SELECT modo_reparto FROM configuracion_operativa WHERE empresa_id = $1',
            [empresaId]
        );
        const modo = res.rows[0]?.modo_reparto;
        return MODOS_REPARTO.includes(modo) ? modo : 'app';
    }
};

module.exports = ConfigOperativaRepository;