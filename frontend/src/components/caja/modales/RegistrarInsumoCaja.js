import React, { useState } from 'react';
import { X, PackagePlus } from 'lucide-react';
import { apiFetch } from '../../../utils/apiFetch';

const UNIDADES = [
  { valor: 'KL', etiqueta: 'Kilos' }, { valor: 'LT', etiqueta: 'Litros' },
  { valor: 'GR', etiqueta: 'Gramos' }, { valor: 'ML', etiqueta: 'Mililitros' },
  { valor: 'PZ', etiqueta: 'Piezas' }, { valor: 'OZ', etiqueta: 'Onzas' }
];

// Alta rápida durante el inventario: solo nombre y cómo se mide. El admin completa lo demás.
const RegistrarInsumoCaja = ({ apiUrl, nombreInicial = '', onRegistrado, onCerrar }) => {
  const [nombre, setNombre] = useState(nombreInicial);
  const [unidad, setUnidad] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e) => {
    e.preventDefault();
    if (!nombre.trim()) return setError('Escribe el nombre del insumo.');
    if (!unidad) return setError('Elige cómo se mide.');
    setGuardando(true); setError('');
    try {
      const res = await apiFetch(`${apiUrl}/insumos/registro-caja`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: nombre.trim(), unidad_medida: unidad })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'No se pudo registrar.'); return; }
      onRegistrado(data);
    } catch (err) {
      setError('Sin conexión. Intenta de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-end sm:items-center justify-center z-[300] p-0 sm:p-4 animate-in fade-in">
      <form onSubmit={guardar} className="bg-white w-full sm:max-w-md rounded-t-[32px] sm:rounded-[32px] p-6 shadow-2xl animate-in slide-in-from-bottom-4">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <PackagePlus className="text-emerald-500" /> Insumo nuevo
          </h3>
          <button type="button" onClick={onCerrar} className="p-2 rounded-full text-slate-400 hover:bg-slate-100"><X size={22} /></button>
        </div>

        <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-1">¿Cómo se llama?</label>
        <input
          autoFocus value={nombre} maxLength={150} onChange={(e) => setNombre(e.target.value)}
          placeholder="Ej. Servilletas"
          className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:border-emerald-500 font-bold text-lg mb-5"
        />

        <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">¿Cómo se mide?</label>
        <div className="grid grid-cols-3 gap-2 mb-5">
          {UNIDADES.map(u => (
            <button
              key={u.valor} type="button" onClick={() => setUnidad(u.valor)}
              className={`py-3 rounded-2xl font-black text-sm border-2 transition active:scale-95 ${unidad === u.valor ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white border-slate-200 text-slate-600'}`}
            >
              {u.etiqueta}
            </button>
          ))}
        </div>

        <p className="text-xs font-bold text-slate-400 mb-4">El administrador completará el costo y los demás datos.</p>
        {error && <p className="text-sm font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl p-3 mb-4">{error}</p>}

        <button type="submit" disabled={guardando} className="w-full py-4 bg-emerald-500 hover:bg-emerald-600 text-white font-black text-lg rounded-2xl shadow-lg shadow-emerald-500/30 transition active:scale-95 disabled:opacity-50">
          {guardando ? 'Guardando…' : 'Registrar y contar'}
        </button>
      </form>
    </div>
  );
};

export default RegistrarInsumoCaja;