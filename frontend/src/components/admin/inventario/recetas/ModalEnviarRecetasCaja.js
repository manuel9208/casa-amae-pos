import React, { useMemo, useState } from 'react';
import { X, Search, Send, CheckSquare, Square } from 'lucide-react';
import { TIPOS_RECETA_ETIQUETA } from '../../../shared/EstadoCapturaReceta';

const ORDEN_TIPOS = ['producto', 'sub_receta', 'ingrediente'];

const ModalEnviarRecetasCaja = ({ productos = [], subRecetasDB = [], catalogoIngredientes = [], clasificaciones = [], yaEnviadas, onEnviar, onCerrar }) => {
  const [clasificacion, setClasificacion] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [seleccion, setSeleccion] = useState(() => new Set());
  const [enviando, setEnviando] = useState(false);

  const opciones = useMemo(() => {
    const todas = [
      ...productos.map(p => ({ tipo: 'producto', id: p.id, nombre: p.nombre, categoria: p.categoria })),
      ...subRecetasDB.map(s => ({ tipo: 'sub_receta', id: s.id, nombre: s.nombre, categoria: s.categoria })),
      ...catalogoIngredientes.map(i => ({ tipo: 'ingrediente', id: i.id, nombre: i.nombre, categoria: i.clasificacion_nombre }))
    ];
    const q = busqueda.trim().toLowerCase();
    return todas
      .filter(o => (!clasificacion || String(o.categoria) === clasificacion) && (!q || String(o.nombre).toLowerCase().includes(q)))
      .map(o => ({ ...o, clave: `${o.tipo}:${o.id}` }))
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  }, [productos, subRecetasDB, catalogoIngredientes, clasificacion, busqueda]);

  const disponibles = opciones.filter(o => !yaEnviadas.has(o.clave));
  const todasMarcadas = disponibles.length > 0 && disponibles.every(o => seleccion.has(o.clave));

  const alternar = (clave) => setSeleccion(prev => {
    const n = new Set(prev);
    if (n.has(clave)) n.delete(clave); else n.add(clave);
    return n;
  });

  const alternarTodas = () => setSeleccion(prev => {
    const n = new Set(prev);
    disponibles.forEach(o => (todasMarcadas ? n.delete(o.clave) : n.add(o.clave)));
    return n;
  });

  const enviar = async () => {
    if (!seleccion.size || enviando) return;
    setEnviando(true);
    const recetas = [...seleccion].map(clave => {
      const [tipo, id] = clave.split(':');
      return { tipo, id: Number(id) };
    });
    try { await onEnviar(recetas); } finally { setEnviando(false); }
  };

  const clasificacionesOrdenadas = [...clasificaciones].sort((a, b) => a.nombre.localeCompare(b.nombre));

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
      <div className="bg-white w-full sm:max-w-2xl rounded-t-[32px] sm:rounded-[32px] shadow-2xl flex flex-col max-h-[92vh]">
        <div className="flex items-start justify-between gap-3 p-5 md:p-6 border-b border-slate-100">
          <div>
            <h3 className="text-xl font-black text-slate-800">Enviar recetas a Caja</h3>
            <p className="text-sm font-medium text-slate-500">Caja medirá los ingredientes reales sin ver la receta actual.</p>
          </div>
          <button onClick={onCerrar} className="p-2 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition"><X size={20} /></button>
        </div>

        <div className="p-5 md:p-6 space-y-3 border-b border-slate-100">
          <select value={clasificacion} onChange={e => setClasificacion(e.target.value)} className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-indigo-400">
            <option value="">Todas las clasificaciones</option>
            {clasificacionesOrdenadas.map(c => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
          </select>
          <div className="relative">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar receta..." className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-indigo-400" />
          </div>
          <button onClick={alternarTodas} disabled={!disponibles.length} className="flex items-center gap-2 text-sm font-black text-indigo-600 disabled:opacity-40">
            {todasMarcadas ? <CheckSquare size={18} /> : <Square size={18} />}
            {todasMarcadas ? 'Quitar selección' : `Seleccionar todo lo visible (${disponibles.length})`}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-5">
          {opciones.length === 0 && <p className="text-center text-slate-400 font-bold py-10">No hay recetas con ese filtro.</p>}
          {ORDEN_TIPOS.map(tipo => {
            const grupo = opciones.filter(o => o.tipo === tipo);
            if (!grupo.length) return null;
            return (
              <div key={tipo}>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">{TIPOS_RECETA_ETIQUETA[tipo]}s</p>
                <div className="space-y-2">
                  {grupo.map(o => {
                    const enviada = yaEnviadas.has(o.clave);
                    const marcada = seleccion.has(o.clave);
                    return (
                      <button key={o.clave} disabled={enviada} onClick={() => alternar(o.clave)}
                        className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition active:scale-[0.99] ${marcada ? 'bg-indigo-50 border-indigo-300' : 'bg-white border-slate-200 hover:border-slate-300'} disabled:opacity-50 disabled:active:scale-100`}>
                        <span className="flex items-center gap-3 min-w-0">
                          {marcada ? <CheckSquare size={20} className="text-indigo-600 shrink-0" /> : <Square size={20} className="text-slate-300 shrink-0" />}
                          <span className="font-bold text-slate-800 truncate">{o.nombre}</span>
                        </span>
                        {enviada && <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 shrink-0">Ya en Caja</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-5 md:p-6 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
          <button onClick={onCerrar} className="flex-1 py-4 rounded-2xl bg-slate-100 text-slate-600 font-black active:scale-95 transition">Cancelar</button>
          <button onClick={enviar} disabled={!seleccion.size || enviando} className="flex-[2] py-4 rounded-2xl bg-indigo-600 text-white font-black flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/30 active:scale-95 transition disabled:opacity-50">
            <Send size={18} /> {enviando ? 'Enviando…' : `Enviar ${seleccion.size || ''} a Caja`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ModalEnviarRecetasCaja;