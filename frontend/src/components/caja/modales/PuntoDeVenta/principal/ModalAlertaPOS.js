import React from 'react';
import { AlertTriangle, Info } from 'lucide-react';

const ModalAlertaPOS = ({ alerta, onCerrar }) => {
    if (!alerta) return null;
    const esError = alerta.tipo === 'error';
    return (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white rounded-[32px] p-8 max-w-sm w-full shadow-2xl text-center border border-slate-100 animate-in zoom-in-95">
                <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner ${esError ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
                    {esError ? <AlertTriangle size={40} /> : <Info size={40} />}
                </div>
                <h3 className="text-2xl font-black text-slate-800 mb-2">{alerta.titulo}</h3>
                <p className="text-slate-500 font-medium mb-8 leading-relaxed">{alerta.mensaje}</p>
                <button onClick={onCerrar} className={`w-full text-white font-black py-4 rounded-xl shadow-lg active:scale-95 transition ${esError ? 'bg-red-500 hover:bg-red-600 shadow-red-500/30' : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/30'}`}>
                    Entendido
                </button>
            </div>
        </div>
    );
};

export default ModalAlertaPOS;