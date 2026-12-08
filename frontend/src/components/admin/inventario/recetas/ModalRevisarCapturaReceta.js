import React, { useEffect, useMemo, useState } from 'react';
import { X, CheckCircle2, Undo2, AlertCircle, Layers } from 'lucide-react';
import { TIPOS_RECETA_ETIQUETA } from '../../../shared/EstadoCapturaReceta';
import { formatearCantidad } from '../../../../utils/unidadesReceta';

const ModalRevisarCapturaReceta = ({ item, obtenerDetalle, onAprobar, onDevolver, onCerrar }) => {
  const [detalle, setDetalle] = useState(null);
  const [error, setError] = useState('');
  const [modo, setModo] = useState('ver'); // ver | confirmar | devolver
  const [nota, setNota] = useState('');
  const [procesando, setProcesando] = useState(false);

  useEffect(() => {
    let vivo = true;
    obtenerDetalle(item.id).then(d => vivo && setDetalle(d)).catch(e => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [item.id, obtenerDetalle]);

  // Comparación por insumo: lo que midió Caja (ya convertido) vs la receta actual
  const filas = useMemo(() => {
    if (!detalle) return [];
    const mapa = new Map();
    detalle.lineas.forEach(l => {
      const f = mapa.get(l.insumo_id) || { insumo_id: l.insumo_id, nombre: l.insumo_nombre, unidad: l.insumo_unidad, caja: 0, actual: null, capturas: [] };
      f.caja += Number(l.cantidad_en_unidad_insumo) || 0;
      f.capturas.push(`${l.cantidad} ${l.unidad}`);
      mapa.set(l.insumo_id, f);
    });
    detalle.receta_actual.filter(r => r.insumo_id).forEach(r => {
      const f = mapa.get(r.insumo_id) || { insumo_id: r.insumo_id, nombre: r.insumo_nombre, unidad: r.unidad_medida, caja: null, actual: null, capturas: [] };
      f.actual = (f.actual || 0) + Number(r.cantidad_usada || 0);
      mapa.set(r.insumo_id, f);
    });
    return [...mapa.values()];
  }, [detalle]);

  const subRecetas = detalle ? detalle.receta_actual.filter(r => r.sub_producto_id) : [];

  const ejecutar = async (fn) => {
    setProcesando(true);
    setError('');
    try { await fn(); } catch (e) { setError(e.message); setProcesando(false); }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
      <div className="bg-white w-full sm:max-w-3xl rounded-t-[32px] sm:rounded-[32px] shadow-2xl flex flex-col max-h-[92vh]">
        <div className="flex items-start justify-between gap-3 p-5 md:p-6 border-b border-slate-100">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">{TIPOS_RECETA_ETIQUETA[item.tipo]} · Revisión</p>
            <h3 className="text-xl font-black text-slate-800 truncate">{item.nombre}</h3>
          </div>
          <button onClick={onCerrar} className="p-2 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-4">
          {!detalle && !error && <p className="text-center text-slate-400 font-bold py-10">Cargando…</p>}
          {detalle?.nota_caja && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium text-slate-600">
              <span className="font-black text-slate-800">Nota de Caja:</span> {detalle.nota_caja}
            </div>
          )}

          {detalle && (
            <>
              <div className="hidden sm:grid grid-cols-[1fr_140px_140px] gap-3 px-4 text-[10px] font-black uppercase tracking-widest text-slate-400">
                <span>Ingrediente</span><span className="text-center">Midió Caja</span><span className="text-center">Receta actual</span>
              </div>
              <div className="space-y-2">
                {filas.map(f => {
                  const distinto = f.caja === null || f.actual === null || Math.abs((f.caja || 0) - (f.actual || 0)) > 0.0001;
                  return (
                    <div key={f.insumo_id} className={`grid grid-cols-2 sm:grid-cols-[1fr_140px_140px] gap-2 sm:gap-3 p-4 rounded-2xl border ${distinto ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-white'}`}>
                      <p className="col-span-2 sm:col-span-1 font-bold text-slate-800">{f.nombre}</p>
                      <div className="text-center bg-white rounded-xl p-2 border border-slate-100">
                        <p className="sm:hidden text-[9px] font-black uppercase text-slate-400">Midió Caja</p>
                        <p className="font-black text-indigo-700">{f.caja === null ? '—' : formatearCantidad(f.caja, f.unidad)}</p>
                        {f.capturas.length > 0 && <p className="text-[10px] font-bold text-slate-400">({f.capturas.join(' + ')})</p>}
                      </div>
                      <div className="text-center bg-white rounded-xl p-2 border border-slate-100">
                        <p className="sm:hidden text-[9px] font-black uppercase text-slate-400">Receta actual</p>
                        <p className="font-black text-slate-600">{f.actual === null ? '—' : formatearCantidad(f.actual, f.unidad)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {subRecetas.length > 0 && (
                <div className="p-4 bg-purple-50 border border-purple-200 rounded-2xl">
                  <p className="text-xs font-black text-purple-800 flex items-center gap-2 mb-2"><Layers size={16} /> Sub-recetas que se conservan</p>
                  <ul className="text-sm font-bold text-purple-700 space-y-1">
                    {subRecetas.map(s => <li key={s.id}>{s.sub_producto_nombre} · {formatearCantidad(s.cantidad_usada, s.sub_producto_unidad)}</li>)}
                  </ul>
                </div>
              )}
              <p className="text-xs font-bold text-slate-400">Al aprobar, los insumos base se reemplazan por lo que midió Caja. Sabores y sub-recetas no se tocan.</p>
            </>
          )}

          {modo === 'devolver' && (
            <textarea autoFocus rows={3} value={nota} onChange={e => setNota(e.target.value)} maxLength={500}
              placeholder="Ej. Vuelve a pesar el queso, parece poco."
              className="w-full p-4 bg-slate-50 border border-red-200 rounded-2xl font-medium text-slate-700 outline-none focus:border-red-400 resize-none" />
          )}

          {error && <p className="flex items-center gap-2 text-sm font-bold text-red-600"><AlertCircle size={16} /> {error}</p>}
        </div>

        <div className="p-5 md:p-6 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
          {modo === 'devolver' ? (
            <>
              <button onClick={() => setModo('ver')} className="flex-1 py-4 rounded-2xl bg-slate-100 text-slate-600 font-black active:scale-95 transition">Volver</button>
              <button disabled={!nota.trim() || procesando} onClick={() => ejecutar(() => onDevolver(item, nota.trim()))}
                className="flex-[2] py-4 rounded-2xl bg-red-600 text-white font-black flex items-center justify-center gap-2 active:scale-95 transition disabled:opacity-50">
                <Undo2 size={18} /> {procesando ? 'Enviando…' : 'Devolver a Caja'}
              </button>
            </>
          ) : (
            <>
              <button disabled={!detalle || procesando} onClick={() => setModo('devolver')} className="flex-1 py-4 rounded-2xl bg-red-50 text-red-600 border border-red-200 font-black flex items-center justify-center gap-2 active:scale-95 transition disabled:opacity-50">
                <Undo2 size={18} /> Devolver
              </button>
              <button disabled={!detalle || procesando}
                onClick={() => (modo === 'confirmar' ? ejecutar(() => onAprobar(item)) : setModo('confirmar'))}
                className="flex-[2] py-4 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/30 active:scale-95 transition disabled:opacity-50">
                <CheckCircle2 size={18} /> {procesando ? 'Aplicando…' : modo === 'confirmar' ? 'Toca otra vez para confirmar' : 'Aprobar y actualizar receta'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ModalRevisarCapturaReceta;