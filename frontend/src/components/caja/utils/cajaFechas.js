// src/components/caja/utils/cajaFechas.js
// Fechas y horarios SIEMPRE en la zona del negocio, nunca la del dispositivo.
export const ZONA_HORARIA_DEFECTO = 'America/Mazatlan';

const DIA_ISO = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

const partesEnZona = (fecha, zona, opciones) => {
  const partes = {};
  new Intl.DateTimeFormat('en-US', { timeZone: zona, ...opciones })
    .formatToParts(fecha)
    .forEach((p) => { partes[p.type] = p.value; });
  return partes;
};

// 'YYYY-MM-DD' del día del negocio.
export const fechaNegocioStr = (zona = ZONA_HORARIA_DEFECTO, fecha = new Date()) => {
  try {
    const p = partesEnZona(fecha, zona, { year: 'numeric', month: '2-digit', day: '2-digit' });
    return `${p.year}-${p.month}-${p.day}`;
  } catch (e) {
    const m = String(fecha.getMonth() + 1).padStart(2, '0');
    const d = String(fecha.getDate()).padStart(2, '0');
    return `${fecha.getFullYear()}-${m}-${d}`;
  }
};

// Día (1=lunes … 7=domingo) y minutos del día en la zona del negocio.
export const momentoNegocio = (zona = ZONA_HORARIA_DEFECTO, fecha = new Date()) => {
  const p = partesEnZona(fecha, zona, { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return { dia: DIA_ISO[p.weekday], minutos: (Number(p.hour) % 24) * 60 + Number(p.minute) };
};

// Misma regla que el original, pero con la hora del negocio.
export const estaDisponiblePorHorario = (item, zona = ZONA_HORARIA_DEFECTO) => {
  if (!item) return false;
  if (item.disponible === false || item.disponible === 'false' || item.disponible === 0) return false;
  if (item.usa_horario !== true && item.usa_horario !== 'true') return true;

  try {
    let dias = item.dias_disponibles;
    if (typeof dias === 'string') dias = JSON.parse(dias);
    if (!Array.isArray(dias)) return true;

    const { dia, minutos } = momentoNegocio(zona);
    if (!dias.map(Number).includes(dia)) return false;

    const [hIni, mIni] = (item.hora_inicio || '00:00').split(':').map(Number);
    const [hFin, mFin] = (item.hora_fin || '23:59').split(':').map(Number);
    const minIni = hIni * 60 + mIni;
    const minFin = hFin * 60 + mFin;

    if (minIni <= minFin) return !(minutos < minIni || minutos > minFin);
    return !(minutos < minIni && minutos > minFin); // horario que cruza medianoche
  } catch (e) {
    return true;
  }
};