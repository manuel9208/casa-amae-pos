import React from 'react';
import { CheckCircle2, Loader2, AlertCircle, Clock } from 'lucide-react';

const ESTADOS = {
  inactivo:  { Icono: CheckCircle2, texto: 'Los cambios se guardan solos', clase: 'bg-slate-50 text-slate-400' },
  pendiente: { Icono: Clock,        texto: 'Cambios por guardar…',         clase: 'bg-slate-100 text-slate-500' },
  guardando: { Icono: Loader2,      texto: 'Guardando…',                   clase: 'bg-blue-50 text-blue-600', girar: true },
  guardado:  { Icono: CheckCircle2, texto: 'Guardado automáticamente',     clase: 'bg-emerald-50 text-emerald-600' },
  error:     { Icono: AlertCircle,  texto: 'No se pudo guardar',           clase: 'bg-red-50 text-red-600' }
};

const IndicadorGuardado = ({ estado = 'inactivo' }) => {
  const { Icono, texto, clase, girar } = ESTADOS[estado] || ESTADOS.inactivo;
  return (
    <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-black uppercase tracking-widest transition-all ${clase}`}>
      <Icono size={14} className={girar ? 'animate-spin' : ''} /> {texto}
    </span>
  );
};

export default IndicadorGuardado;