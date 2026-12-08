/**
 * Repositorio de lecturas de pedidos.
 * Solo SQL. Todas las funciones exigen empresaId.
 */
const db = require('../config/db');

const exigirEmpresa = (empresaId) => {
    if (!empresaId) throw new Error('empresaId es obligatorio');
};

const ZONA_HORARIA_DEFECTO = 'America/Mazatlan';

const PedidoConsultaRepository = {
    async obtenerPedidosHoy({ empresaId, zonaHoraria = ZONA_HORARIA_DEFECTO }) {
        exigirEmpresa(empresaId);
        const res = await db.query(
            `SELECT p.*,
                    COALESCE(NULLIF(TRIM(p.cliente_nombre), ''),
                             NULLIF(TRIM(COALESCE(c.nombre, '') || ' ' || COALESCE(c.apellido, '')), '')) AS cliente_nombre,
                    COALESCE(NULLIF(p.cliente_telefono, ''), c.telefono::text) AS cliente_telefono
             FROM pedidos p
             LEFT JOIN clientes c ON p.cliente_id = c.id AND c.empresa_id = p.empresa_id
             WHERE p.empresa_id = $1
               AND (p.fecha_creacion AT TIME ZONE $2::text)::DATE = (CURRENT_TIMESTAMP AT TIME ZONE $2::text)::DATE
             ORDER BY p.fecha_creacion DESC`,
            [empresaId, zonaHoraria]
        );
        return res.rows;
    },

    async obtenerHistorialAuditoria({ empresaId, periodo, fecha, limite = 3000, zonaHoraria = ZONA_HORARIA_DEFECTO }) {
        exigirEmpresa(empresaId);

        let filtroFecha = '';
        const params = [empresaId, zonaHoraria];
        let idx = 3;

        if (periodo === 'dia' && fecha) {
            filtroFecha = `AND (p.fecha_creacion AT TIME ZONE $2::text)::DATE = $${idx}::DATE`;
            params.push(fecha); idx++;
        } else if (periodo === 'mes' && fecha) {
            filtroFecha = `AND TO_CHAR((p.fecha_creacion AT TIME ZONE $2::text), 'YYYY-MM') = $${idx}`;
            params.push(fecha.substring(0, 7)); idx++;
        } else if (periodo === 'anio' && fecha) {
            filtroFecha = `AND TO_CHAR((p.fecha_creacion AT TIME ZONE $2::text), 'YYYY') = $${idx}`;
            params.push(fecha.substring(0, 4)); idx++;
        }

        params.push(limite);
        const res = await db.query(
            `SELECT p.*,
                    COALESCE(NULLIF(TRIM(p.cliente_nombre), ''),
                             NULLIF(TRIM(COALESCE(c.nombre, '') || ' ' || COALESCE(c.apellido, '')), '')) AS cliente_nombre,
                    COALESCE(NULLIF(p.cliente_telefono, ''), c.telefono::text) AS cliente_telefono
             FROM pedidos p
             LEFT JOIN clientes c ON p.cliente_id = c.id AND c.empresa_id = p.empresa_id
             WHERE p.empresa_id = $1 ${filtroFecha}
             ORDER BY p.id DESC
             LIMIT $${idx}`,
            params
        );
        return res.rows;
    },

    async obtenerPedidosCliente({ empresaId, clienteId, limite = 50 }) {
        exigirEmpresa(empresaId);
        const res = await db.query(
            'SELECT * FROM pedidos WHERE cliente_id = $1 AND empresa_id = $2 ORDER BY id DESC LIMIT $3',
            [clienteId, empresaId, limite]
        );
        return res.rows;
    }
};

module.exports = PedidoConsultaRepository;