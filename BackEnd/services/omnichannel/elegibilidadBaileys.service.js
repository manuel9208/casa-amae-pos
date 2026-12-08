// BackEnd/services/omnichannel/elegibilidadBaileys.service.js
const Repo = require('../../repositories/omnichannelElegibilidad.repository');
const { evaluarElegibilidadBaileys } = require('../../calculos/elegibilidadBaileys');

const evaluar = async (empresaId) => evaluarElegibilidadBaileys(await Repo.obtenerBanderas({ empresaId }));

module.exports = { evaluar };