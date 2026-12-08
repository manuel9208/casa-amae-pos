// FrontEnd/src/components/kiosco/ModalAvisoPrivacidad.js
import React, { useState } from 'react';
import { ShieldCheck, Award } from 'lucide-react';

const ModalAvisoPrivacidad = ({ abierto, nombreNegocio, textoAviso, guardando, error, onAceptar, onOmitir }) => {
  const [leyendo, setLeyendo] = useState(false);
  if (!abierto) return null;
  const negocio = nombreNegocio || 'este negocio';

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-end sm:items-center justify-center z-[65] p-0 sm:p-4 animate-in fade-in">
      <div className="bg-white w-full sm:max-w-md rounded-t-[32px] sm:rounded-[40px] p-6 sm:p-8 shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 max-h-[90vh] overflow-y-auto">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4 shadow-inner">
          <Award size={32} />
        </div>
        <h2 className="text-2xl font-black text-slate-800 text-center tracking-tight mb-2">Acumula puntos</h2>
        <p className="text-slate-500 font-medium text-center leading-relaxed mb-5">
          Para acumular puntos y canjear recompensas necesitamos tu consentimiento con nuestro Aviso de Privacidad.
        </p>

        {leyendo && (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 mb-5 text-xs text-slate-600 font-medium leading-relaxed max-h-60 overflow-y-auto animate-in fade-in">
            <p className="font-black text-slate-700 mb-2 flex items-center gap-1"><ShieldCheck size={14} className="text-blue-600" /> Aviso de Privacidad</p>
            {textoAviso
              ? <p className="whitespace-pre-line">{textoAviso}</p>
              : <p>{negocio} usa tu nombre, teléfono e historial de compras solo para administrar tu cuenta de puntos y tus pedidos. No vendemos tus datos.</p>}
          </div>
        )}

        {error && <p className="text-red-600 text-sm font-bold bg-red-50 border border-red-100 p-3 rounded-xl mb-4 text-center">{error}</p>}

        <div className="flex flex-col gap-3">
          <button type="button" onClick={onAceptar} disabled={guardando}
            className="w-full py-4 bg-blue-600 hover:bg-blue-700 text-white font-black rounded-2xl shadow-lg shadow-blue-500/30 transition active:scale-95 disabled:opacity-50">
            {guardando ? 'Guardando...' : 'Aceptar y Acumular Puntos'}
          </button>
          <button type="button" onClick={() => setLeyendo(v => !v)} disabled={guardando}
            className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black rounded-2xl transition active:scale-95">
            {leyendo ? 'Ocultar Aviso' : 'Leer Aviso'}
          </button>
          <button type="button" onClick={onOmitir} disabled={guardando}
            className="w-full py-3 text-slate-400 hover:text-slate-600 font-bold text-sm underline transition">
            Continuar sin acumular
          </button>
        </div>
      </div>
    </div>
  );
};

export default ModalAvisoPrivacidad;