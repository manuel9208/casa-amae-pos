import React from 'react';
import { PackagePlus, ChevronRight } from 'lucide-react';

// Aviso para el admin: insumos que Caja registró en el inventario y faltan por completar.
const PanelInsumosPorCompletar = ({ insumosDB, onCompletar }) => {
  const pendientes = (insumosDB || []).filter(i => i.pendiente_completar === true);
  if (pendientes.length === 0) return null;

  return (
    <div className="bg-amber-50 border-2 border-amber-200 rounded-[28px] p-4 md:p-6 shadow-sm animate-in fade-in">
      <div className="flex items-center gap-3 mb-4">
        <span className="p-2.5 bg-amber-100 text-amber-700 rounded-2xl"><PackagePlus size={22} /></span>
        <div>
          <p className="font-black text-amber-900">Insumos nuevos por completar</p>
          <p className="text-xs font-bold text-amber-700">Caja los registró durante el inventario. Falta costo y presentación.</p>
        </div>
      </div>
      <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {pendientes.map(ins => (
          <li key={ins.id}>
            <button
              onClick={() => onCompletar(ins)}
              className="w-full flex items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-amber-100 hover:border-amber-300 transition active:scale-[0.98] text-left"
            >
              <span className="min-w-0">
                <span className="block font-bold text-slate-800 truncate">{ins.nombre}</span>
                <span className="block text-[10px] font-black uppercase tracking-widest text-slate-400">
                  {ins.unidad_medida}{ins.registrado_en ? ` · ${new Date(ins.registrado_en).toLocaleString()}` : ''}
                </span>
              </span>
              <span className="flex items-center gap-1 text-amber-700 font-black text-xs shrink-0">Completar <ChevronRight size={16} /></span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default PanelInsumosPorCompletar;