// BackEnd/utils/errores.js
// Error de regla de negocio: el orquestador lo convierte en respuesta HTTP limpia.
class ErrorNegocio extends Error {
    constructor(mensaje, status = 400) {
        super(mensaje);
        this.name = 'ErrorNegocio';
        this.status = status;
    }
}

module.exports = { ErrorNegocio };