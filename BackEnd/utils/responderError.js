// BackEnd/utils/responderError.js
// Respuesta limpia al usuario. El detalle técnico va solo al log.
const ErrorNegocio = require('./errorNegocio');

const responderError = (res, error, mensajeGenerico) => {
  if (error instanceof ErrorNegocio) {
    return res.status(error.status).json({ error: error.message, ...(error.extra || {}) });
  }
  console.error(`🚨 ${mensajeGenerico}:`, error);
  return res.status(500).json({ error: mensajeGenerico });
};

module.exports = { responderError };