import React, { useMemo, useState } from 'react';
import { Send, ClipboardList, ChevronDown, ChevronUp, Eye } from 'lucide-react';
import { useCapturaRecetas } from '../../../../hooks/useCapturaRecetas';
import EstadoCapturaReceta, { TIPOS_RECETA_ETIQUETA, ESTADOS_CERRADOS } from '../../../shared/EstadoCapturaReceta';
import ModalEnviarRecetasCaja from './ModalEnviarRecetasCaja';
import ModalRevisarCapturaReceta from './ModalRevisarCapturaReceta';

const PanelCapturaRecetas = ({ apiUrl, showAlert, productos, subRecetasDB, catalogoIngredientes, clasificaciones, onRecetaAprobada }) => {
  const cap = useCapturaRecetas(apiUrl, { intervaloMs: 15000 });
  const [abierto, setAbierto] = useState(false);
  const [modalEnviar, setModalEnviar] = useState(false);
  const [itemRevisar, setItemRevisar] = useState(null);
  const [confirmarQuitar, setConfirmarQuitar] = useState(null);

  const alerta = (titulo, mensaje, tipo) => { if (showAlert) showAlert(titulo, mensaje, tipo); };

  const yaEnviadas = useMemo(() => new Set(
    cap.items.filter(i => !ESTADOS_CERRADOS.includes(i.estado)).map(i => `${i.tipo}:${i.receta_ref_id}`)
  ), [cap.items]);

  const enviar = async (recetas) => {
    try {
      const r = await cap.enviarRecetas(recetas);
      alerta('Enviado a Caja', `${r.agregadas} receta(s) enviadas${r.ya_estaban ? `; ${r.ya_estaban} ya estaban en la lista` : ''}.`, 'success');
      setModalEnviar(false);
      setAbierto(true);
    } catch (e) {
      alerta('No se pudo enviar', e.message, 'error');
    }
  };

  const quitar = async (item) => {
    if (confirmarQuitar !== item.id) { setConfirmarQuitar(item.id); return; }
    try { await cap.cancelarItem(item.id); }
    catch (e) { alerta('No se pudo quitar', e.message, 'error'); }
    finally { setConfirmarQuitar(null); }
  };

  const aprobar = async (item) => {
    await cap.aprobarItem(item.id); // si falla, el modal muestra el error
    setItemRevisar(null);
    window.dispatchEvent(new CustomEvent('receta_estado_cambiado'));
    if (onRecetaAprobada) onRecetaAprobada();
    alerta('Receta actualizada', `"${item.nombre}" ya usa lo que midió Caja.`, 'success');
  };

  const devolver = async (item, nota) => {
    await cap.devolverItem(item.id, nota);
    setItemRevisar(null);
    alerta('Devuelta a Caja', `Caja verá tu nota en "${item.nombre}".`, 'success');
  };

  const activos = cap.items.filter(i => !ESTADOS_CERRADOS.includes(i.estado));

  return (
    <div className="bg-indigo-50 border border-indigo-200 rounded-[28px] p-4 md:p-6 shadow-sm animate-in fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button onClick={() => setAbierto(!abierto)} className="flex items-center gap-3 text-left min-w-0">
          <span className="p-2.5 bg-indigo-100 text-indigo-700 rounded-2xl shrink-0"><ClipboardList size={20} /></span>
          <span className="min-w-0">
            <span className="block font-black text-indigo-900 text-sm md:text-base">Medición de recetas en Caja</span>
            <span className="block text-xs font-bold text-indigo-700">
              {activos.length ? `${activos.length} en curso · ${cap.porRevisar.length} por revisar` : 'Sin solicitudes activas'}
            </span>
          </span>
          {cap.items.length > 0 && (abierto ? <ChevronUp className="text-indigo-700 shrink-0" /> : <ChevronDown className="text-indigo-700 shrink-0" />)}
        </button>
        <button onClick={() => setModalEnviar(true)} className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-indigo-600 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/30 active:scale-95 transition">
          <Send size={16} /> Enviar recetas a Caja
        </button>
      </div>

      {abierto && cap.items.length > 0 && (
        <ul className="mt-4 space-y-2 max-h-96 overflow-y-auto">
          {cap.items.map(item => {
            const cerrado = ESTADOS_CERRADOS.includes(item.estado);
            return (
              <li key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-indigo-100">
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 truncate">{item.nombre}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{TIPOS_RECETA_ETIQUETA[item.tipo]}</span>
                    <EstadoCapturaReceta estado={item.estado} />
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {!cerrado && (
                    <button onClick={() => quitar(item)} className={`px-3 py-2 rounded-xl font-black text-xs active:scale-95 transition ${confirmarQuitar === item.id ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      {confirmarQuitar === item.id ? 'Confirmar' : 'Quitar'}
                    </button>
                  )}
                  {item.estado === 'enviado' && (
                    <button onClick={() => setItemRevisar(item)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-black text-xs flex items-center gap-1 active:scale-95 transition">
                      <Eye size={14} /> Revisar
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {modalEnviar && (
        <ModalEnviarRecetasCaja
          productos={productos} subRecetasDB={subRecetasDB} catalogoIngredientes={catalogoIngredientes}
          clasificaciones={clasificaciones} yaEnviadas={yaEnviadas}
          onEnviar={enviar} onCerrar={() => setModalEnviar(false)}
        />
      )}

      {itemRevisar && (
        <ModalRevisarCapturaReceta
          item={itemRevisar} obtenerDetalle={cap.obtenerDetalle}
          onAprobar={aprobar} onDevolver={devolver} onCerrar={() => setItemRevisar(null)}
        />
      )}
    </div>
  );
};

export default PanelCapturaRecetas;