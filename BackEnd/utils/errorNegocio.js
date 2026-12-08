// BackEnd/utils/errorNegocio.js
class ErrorNegocio extends Error {
    constructor(mensaje, status = 400, extra = {}) {
        super(mensaje);
        this.name = 'ErrorNegocio';
        this.status = status;
        this.extra = extra;
    }
}

module.exports = ErrorNegocio;