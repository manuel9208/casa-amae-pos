// BackEnd/calculos/pedidoDatos.js
// Funciones puras de normalización de datos de pedido (sin BD, sin req/res).

// Acepta número, texto con símbolos ("$25.00") u objeto { costo }. Siempre devuelve número.
const normalizarCostoEnvio = (costoEnvio) => {
    if (typeof costoEnvio === 'object' && costoEnvio !== null && costoEnvio.costo !== undefined) {
        return Number(costoEnvio.costo);
    }
    return Number(String(costoEnvio).replace(/[^0-9.-]+/g, '')) || 0;
};

// Acepta arreglo/objeto/texto JSON (incluso con doble codificación).
// Devuelve { valido, valor }: valor = JSON limpio, o null para limpiar el desglose.
const normalizarPagosMixtos = (pagos) => {
    let pm = pagos;
    for (let i = 0; i < 2 && typeof pm === 'string'; i++) {
        try { pm = JSON.parse(pm); } catch (e) { break; }
    }
    if (pm === null || typeof pm === 'object') {
        return { valido: true, valor: pm === null ? null : JSON.stringify(pm) };
    }
    return { valido: false, valor: undefined };
};

module.exports = { normalizarCostoEnvio, normalizarPagosMixtos };