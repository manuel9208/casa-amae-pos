import React from 'react';

export const ESTADOS_CAPTURA = {
  pendiente: { etiqueta: 'Por capturar', clases: 'bg-slate-100 text-slate-600 border-slate-200' },
  en_progreso: { etiqueta: 'En captura', clases: 'bg-amber-50 text-amber-700 border-amber-200' },
  enviado: { etiqueta: 'Por revisar', clases: 'bg-blue-50 text-blue-700 border-blue-200' },
  devuelto: { etiqueta: 'Devuelta a Caja', clases: 'bg-red-50 text-red-700 border-red-200' },
  aprobado: { etiqueta: 'Aprobada', clases: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cancelado: { etiqueta: 'Quitada', clases: 'bg-slate-50 text-slate-400 border-slate-200' }
};

export const ESTADOS_PARA_CAJA = ['pendiente', 'en_progreso', 'devuelto'];
export const ESTADOS_CERRADOS = ['aprobado', 'cancelado'];
export const TIPOS_RECETA_ETIQUETA = { producto: 'Platillo', sub_receta: 'Base', ingrediente: 'Extra' };

const EstadoCapturaReceta = ({ estado }) => {
  const cfg = ESTADOS_CAPTURA[estado] || { etiqueta: estado, clases: 'bg-slate-100 text-slate-500 border-slate-200' };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-widest whitespace-nowrap ${cfg.clases}`}>
      {cfg.etiqueta}
    </span>
  );
};

export default EstadoCapturaReceta;