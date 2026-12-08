// BackEnd/services/clientes/avisoPrivacidad.service.js
const db = require('../../config/db');
const ErrorNegocio = require('../../utils/errorNegocio');
const AvisoRepo = require('../../repositories/avisoPrivacidad.repository');

const MIN_TEXTO = 50;
const MAX_TEXTO = 30000;

const AvisoPrivacidadService = {
  obtenerVigente: ({ empresaId }) => AvisoRepo.obtenerVigente({ empresaId }),

  async publicar({ empresaId, texto, usuarioId }) {
    const limpio = String(texto || '').trim();
    if (limpio.length < MIN_TEXTO) throw new ErrorNegocio(`El aviso debe tener al menos ${MIN_TEXTO} caracteres.`, 400);
    if (limpio.length > MAX_TEXTO) throw new ErrorNegocio('El aviso es demasiado largo.', 400);
    return AvisoRepo.publicar({ empresaId, texto: limpio, usuarioId });
  },

  async estadoCliente({ empresaId, clienteId }) {
    const estado = await AvisoRepo.obtenerEstadoCliente({ empresaId, clienteId });
    if (!estado) throw new ErrorNegocio('Cliente no encontrado.', 404);
    return estado;
  },

  /** Respuesta 2: si revoca, solo deja de acumular; conserva cuenta y puntos. */
  async registrarDecision({ empresaId, clienteId, acepta, ip, userAgent }) {
    if (typeof acepta !== 'boolean') throw new ErrorNegocio('Respuesta no válida.', 400);

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const vigente = await AvisoRepo.obtenerVigente({ empresaId, client });
      if (acepta && !vigente) throw new ErrorNegocio('El negocio aún no publica su aviso de privacidad.', 409);
      const version = vigente ? vigente.version : null;

      const ok = await AvisoRepo.guardarDecision({ empresaId, client, clienteId, acepta, version });
      if (!ok) throw new ErrorNegocio('Cliente no encontrado.', 404);

      await AvisoRepo.registrarHistorial({
        empresaId, client, clienteId,
        accion: acepta ? 'acepto' : 'revoco',
        version,
        ip: String(ip || '').slice(0, 64) || null,
        userAgent: String(userAgent || '').slice(0, 255) || null
      });
      await client.query('COMMIT');
      return { aceptado: acepta, version };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
};

module.exports = AvisoPrivacidadService;