import React, { useEffect, useMemo, useState } from 'react';
import { X, Search, Plus, Trash2, Save, Send, AlertCircle, ChefHat } from 'lucide-react';
import EstadoCapturaReceta, { TIPOS_RECETA_ETIQUETA } from '../../shared/EstadoCapturaReceta';
import { unidadesPermitidas, unidadSugerida } from '../../../utils/unidadesReceta';

const ModalCapturaRecetas = ({ items = [], insumosDB = [], onGuardar, onCerrar }) => {
  const [activoId, setActivoId] = useState(items[0]?.id || null);
  const [borradores, setBorradores] = useState({});
  const [busqueda, setBusqueda] = useState('');
  const [insumoSel, setInsumoSel] = useState(null);
  const [cantidad, setCantidad] = useState('');
  const [unidad, setUnidad] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  // Si la receta activa ya se envió, salta a la siguiente
  useEffect(() => {
    if (!items.some(i => i.id === activoId)) setActivoId(items[0]?.id || null);
  }, [items, activoId]);

  const item = items.find(i => i.id === activoId);
  const borrador = borradores[activoId] || (item
    ? { lineas: item.lineas.map(l => ({ insumo_id: l.insumo_id, nombre: l.insumo_nombre, cantidad: l.cantidad, unidad: l.unidad })), nota: item.nota_caja || '' }
    : { lineas: [], nota: '' });

  const actualizarBorrador = (cambios) => setBorradores(prev => ({ ...prev, [activoId]: { ...borrador, ...cambios } }));

  const insumosCaptura = useMemo(() => insumosDB.filter(i => !(i.es_empaque === true || i.es_empaque === 'true')), [insumosDB]);
  const resultados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q || insumoSel) return [];
    return insumosCaptura.filter(i => i.nombre.toLowerCase().includes(q)).slice(0, 8);
  }, [busqueda, insumoSel, insumosCaptura]);

  const limpiarFormulario = () => { setInsumoSel(null); setBusqueda(''); setCantidad(''); setUnidad(''); };

  const elegirInsumo = (ins) => {
    setInsumoSel(ins);
    setBusqueda(ins.nombre);
    setUnidad(unidadSugerida(ins.unidad_medida));
    setError('');
  };

  const agregar = (e) => {
    e.preventDefault();
    const n = Number(cantidad);
    if (!insumoSel || !(n > 0)) { setError('Elige un ingrediente y una cantidad mayor a cero.'); return; }
    actualizarBorrador({ lineas: [...borrador.lineas, { insumo_id: insumoSel.id, nombre: insumoSel.nombre, cantidad: n, unidad }] });
    limpiarFormulario();
    setError('');
  };

  const quitar = (idx) => actualizarBorrador({ lineas: borrador.lineas.filter((_, i) => i !== idx) });

  const guardar = async (enviar) => {
    if (!item || guardando) return;
    if (enviar && borrador.lineas.length === 0) { setError('Agrega al menos un ingrediente antes de enviar.'); return; }
    setGuardando(true);
    setError('');
    try {
      await onGuardar(item.id, {
        lineas: borrador.lineas.map(l => ({ insumo_id: l.insumo_id, cantidad: l.cantidad, unidad: l.unidad })),
        enviar,
        nota_caja: borrador.nota
      });
      setBorradores(prev => { const copia = { ...prev }; delete copia[item.id]; return copia; });
      limpiarFormulario();
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[200] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in">
      <div className="bg-white w-full sm:max-w-3xl rounded-t-[32px] sm:rounded-[32px] shadow-2xl flex flex-col h-[94vh] sm:h-[90vh]">
        <div className="flex items-start justify-between gap-3 p-5 md:p-6 border-b border-slate-100">
          <div>
            <h3 className="text-xl md:text-2xl font-black text-slate-800 flex items-center gap-2"><ChefHat className="text-violet-600" /> Capturar recetas</h3>
            <p className="text-sm font-medium text-slate-500">Anota lo que realmente usas al preparar cada receta.</p>
          </div>
          <button onClick={onCerrar} className="p-2 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition"><X size={22} /></button>
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <p className="font-black text-slate-700 text-lg">No hay recetas por capturar</p>
            <p className="text-sm font-medium text-slate-400 mb-6">Cuando gerencia te mande recetas aparecerán aquí.</p>
            <button onClick={onCerrar} className="px-8 py-3 rounded-2xl bg-slate-100 font-black text-slate-600 active:scale-95 transition">Cerrar</button>
          </div>
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto no-scrollbar px-5 md:px-6 py-3 border-b border-slate-100 shrink-0">
              {items.map(i => (
                <button key={i.id} onClick={() => { setActivoId(i.id); limpiarFormulario(); setError(''); }}
                  className={`shrink-0 px-4 py-2.5 rounded-2xl border font-bold text-sm transition active:scale-95 ${i.id === activoId ? 'bg-violet-600 text-white border-violet-600 shadow-md' : 'bg-white text-slate-600 border-slate-200'}`}>
                  {i.nombre}{i.estado === 'devuelto' ? ' ⚠️' : ''}
                </button>
              ))}
            </div>

            {item && (
              <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{TIPOS_RECETA_ETIQUETA[item.tipo]}</span>
                  <EstadoCapturaReceta estado={item.estado} />
                </div>

                {item.estado === 'devuelto' && item.nota_admin && (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-sm font-bold text-red-700">
                    Gerencia pide corregir: <span className="font-medium">{item.nota_admin}</span>
                  </div>
                )}

                <form onSubmit={agregar} className="bg-slate-50 border border-slate-200 rounded-3xl p-4 space-y-3">
                  <div className="relative">
                    <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={busqueda} onChange={e => { setBusqueda(e.target.value); setInsumoSel(null); }}
                      placeholder="Buscar ingrediente (ej. queso)…"
                      className="w-full pl-11 pr-4 py-3.5 bg-white border border-slate-200 rounded-2xl font-bold text-slate-700 outline-none focus:border-violet-400" />
                    {resultados.length > 0 && (
                      <ul className="absolute z-10 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
                        {resultados.map(ins => (
                          <li key={ins.id}>
                            <button type="button" onClick={() => elegirInsumo(ins)} className="w-full text-left px-4 py-3 hover:bg-violet-50 font-bold text-slate-700 flex justify-between">
                              <span>{ins.nombre}</span><span className="text-xs text-slate-400">{ins.unidad_medida}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input type="number" inputMode="decimal" step="any" min="0" value={cantidad}
                      onChange={e => setCantidad(e.target.value)} onKeyDown={e => { if (e.key === '-') e.preventDefault(); }}
                      placeholder="Cantidad" className="flex-1 min-w-0 p-3.5 bg-white border border-slate-200 rounded-2xl font-black text-lg text-center outline-none focus:border-violet-400" />
                    <select value={unidad} onChange={e => setUnidad(e.target.value)} disabled={!insumoSel}
                      className="w-24 p-3.5 bg-violet-100 text-violet-800 rounded-2xl font-black outline-none disabled:opacity-50">
                      {insumoSel ? unidadesPermitidas(insumoSel.unidad_medida).map(u => <option key={u} value={u}>{u}</option>) : <option>—</option>}
                    </select>
                    <button type="submit" className="px-4 rounded-2xl bg-violet-600 text-white font-black flex items-center gap-1 active:scale-95 transition"><Plus size={18} /><span className="hidden sm:inline">Añadir</span></button>
                  </div>
                </form>

                <div className="space-y-2">
                  {borrador.lineas.length === 0 && <p className="text-center text-sm font-bold text-slate-400 py-6">Aún no agregas ingredientes.</p>}
                  {borrador.lineas.map((l, idx) => (
                    <div key={`${l.insumo_id}-${idx}`} className="flex items-center justify-between gap-3 p-4 bg-white border border-slate-200 rounded-2xl">
                      <span className="font-bold text-slate-800 truncate">{l.nombre}</span>
                      <span className="flex items-center gap-3 shrink-0">
                        <span className="font-black text-violet-700">{l.cantidad} {l.unidad}</span>
                        <button onClick={() => quitar(idx)} className="p-2 rounded-xl text-red-400 hover:bg-red-50 transition"><Trash2 size={18} /></button>
                      </span>
                    </div>
                  ))}
                </div>

                <textarea rows={2} maxLength={500} value={borrador.nota} onChange={e => actualizarBorrador({ nota: e.target.value })}
                  placeholder="Nota para gerencia (opcional)"
                  className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-medium text-slate-700 outline-none focus:border-violet-400 resize-none" />

                {error && <p className="flex items-center gap-2 text-sm font-bold text-red-600"><AlertCircle size={16} /> {error}</p>}
              </div>
            )}

            <div className="p-5 md:p-6 border-t border-slate-100 flex flex-col sm:flex-row gap-3 shrink-0">
              <button onClick={() => guardar(false)} disabled={guardando || !item} className="flex-1 py-4 rounded-2xl bg-slate-100 text-slate-700 font-black flex items-center justify-center gap-2 active:scale-95 transition disabled:opacity-50">
                <Save size={18} /> Pausar y guardar
              </button>
              <button onClick={() => guardar(true)} disabled={guardando || !item} className="flex-[2] py-4 rounded-2xl bg-violet-600 text-white font-black text-lg flex items-center justify-center gap-2 shadow-lg shadow-violet-500/30 active:scale-95 transition disabled:opacity-50">
                <Send size={18} /> {guardando ? 'Guardando…' : 'Enviar a gerencia'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ModalCapturaRecetas;