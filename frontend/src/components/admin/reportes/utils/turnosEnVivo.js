// Turnos de caja: los cerrados usan su corte congelado; los abiertos suman EN VIVO por cajero_id.
const leerIds = (v) => {
  try {
    const a = typeof v === 'string' ? JSON.parse(v || '[]') : (v || []);
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
};

export const esTurnoCerrado = (v) => v === true || String(v).toLowerCase() === 'true';

// Pedidos que ya quedaron dentro de un corte cerrado (no se vuelven a contar)
export const idsCongelados = (cortes = []) =>
  new Set(cortes.filter((c) => esTurnoCerrado(c.turno_cerrado)).flatMap((c) => leerIds(c.pedidos_incluidos)));

export const pedidosDeTurno = (corte, pedidos = [], congelados = new Set()) => {
  if (esTurnoCerrado(corte.turno_cerrado)) {
    const ids = new Set(leerIds(corte.pedidos_incluidos));
    return pedidos.filter((p) => ids.has(p.id));
  }
  const uid = String(corte.usuario_id ?? '');
  if (!uid) return [];
  return pedidos.filter((p) => !congelados.has(p.id) && String(p.cajero_id ?? '') === uid);
};

/**
 * Une los cortes del día con los cajeros que están cobrando sin turno registrado.
 * Cada turno sale con _pedidos y _enCurso. En los abiertos, total_efectivo se calcula en vivo
 * y lo declarado queda en 0 (todavía no hay arqueo).
 */
export const armarTurnosEnVivo = ({ cortes = [], pedidos = [], usuarios = [], calcular }) => {
  const congelados = idsCongelados(cortes);
  const conTurnoAbierto = new Set(
    cortes.filter((c) => !esTurnoCerrado(c.turno_cerrado)).map((c) => String(c.usuario_id ?? ''))
  );

  const cajerosSinRegistro = [...new Set(
    pedidos
      .filter((p) => p.cajero_id && !congelados.has(p.id) && !conTurnoAbierto.has(String(p.cajero_id)))
      .map((p) => String(p.cajero_id))
  )].map((uid) => ({
    id: `vivo_${uid}`,
    usuario_id: Number(uid),
    usuario_nombre: usuarios.find((u) => String(u.id) === uid)?.nombre || 'Cajero',
    turno_cerrado: false, fondo_inicial: 0, fondo_repartidor: 0, total_gastos: 0
  }));

  return [...cortes, ...cajerosSinRegistro].map((c) => {
    const lista = pedidosDeTurno(c, pedidos, congelados);
    if (esTurnoCerrado(c.turno_cerrado)) return { ...c, _pedidos: lista, _enCurso: false };
    const v = calcular(lista);
    return {
      ...c, _pedidos: lista, _enCurso: true,
      total_efectivo: v.lEfectivo + v.dEfectivo,
      efectivo_cajon: 0, efectivo_entregado: 0, efectivo_en_caja: 0
    };
  });
};