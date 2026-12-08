// BackEnd/utils/socketsEmpresa.js
// ÚNICA forma de avisar por socket: siempre a la sala de la empresa (prohibido io.emit global).
const emitirAEmpresa = (io, empresaId, evento, payload) => {
  if (!io || !empresaId || !evento) return;
  io.to(`empresa_${empresaId}`).emit(evento, payload);
};

module.exports = { emitirAEmpresa };