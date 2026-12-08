// BackEnd/services/clientes/avisoPrivacidadAdmin.service.js
const ErrorNegocio = require('../../utils/errorNegocio');
const AvisoRepo = require('../../repositories/avisoPrivacidad.repository');
const AdminRepo = require('../../repositories/avisoPrivacidadAdmin.repository');
const AvisoService = require('./avisoPrivacidad.service'); // reutiliza las validaciones de largo

const AvisoPrivacidadAdminService = {
  async obtenerPanel({ empresaId }) {
    const [vigente, versiones, clientes] = await Promise.all([
      AvisoRepo.obtenerVigente({ empresaId }),
      AdminRepo.listarVersiones({ empresaId }),
      AdminRepo.resumenClientes({ empresaId })
    ]);
    return { vigente, versiones, clientes };
  },

  async obtenerVersion({ empresaId, version }) {
    const v = Number.parseInt(version, 10);
    if (!Number.isInteger(v) || v < 1) throw new ErrorNegocio('Versión no válida.', 400);
    const aviso = await AdminRepo.obtenerVersion({ empresaId, version: v });
    if (!aviso) throw new ErrorNegocio('Esa versión no existe.', 404);
    return aviso;
  },

  /** Publica una versión NUEVA. Las anteriores se conservan como evidencia legal. */
  async publicar({ empresaId, texto, usuarioId }) {
    const vigente = await AvisoRepo.obtenerVigente({ empresaId });
    if (vigente && String(texto || '').trim() === String(vigente.texto || '').trim()) {
      throw new ErrorNegocio('El texto es igual al aviso vigente; no hay cambios que publicar.', 409);
    }
    return AvisoService.publicar({ empresaId, texto, usuarioId });
  }
};

module.exports = AvisoPrivacidadAdminService;