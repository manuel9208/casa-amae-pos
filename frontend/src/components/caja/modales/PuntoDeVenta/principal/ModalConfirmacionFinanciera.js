import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

const textoAjuste = ({ isPagado, tipo }) => {
    if (isPagado) {
        return tipo === 'cobro'
            ? 'El nuevo total supera lo que el cliente había pagado originalmente. Debes cobrar al cliente una diferencia de'
            : 'El nuevo total es menor a lo que el cliente había pagado. Debes devolver al cliente la cantidad de';
    }
    return tipo === 'cobro' ? 'El total de esta cuenta pendiente de cobro aumentará en' : 'El total de esta cuenta pendiente de cobro disminuirá en';
};

const ModalConfirmacionFinanciera = ({ confirmacion, onProceder, onCancelar }) => {
    if (!confirmacion) return null;
    const esCobro = confirmacion.tipo === 'cobro';
    return (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[300] flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-[40px] p-8 max-w-sm w-full shadow-2xl text-center border border-slate-100 animate-in zoom-in-95">
                <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner ${esCobro ? 'bg-blue-100 text-blue-600' : 'bg-orange-100 text-orange-600'}`}>
                    <AlertTriangle size={40} />
                </div>
                <h3 className="text-2xl font-black text-slate-800 mb-2">{esCobro ? 'Ajuste de Cuenta' : 'Ajuste a Favor'}</h3>
                <p className="text-slate-500 font-medium mb-8 leading-relaxed">
                    {textoAjuste(confirmacion)}
                    <strong className="text-slate-800 text-xl block mt-2">${confirmacion.monto.toFixed(2)} MXN</strong>
                </p>
                <div className="flex flex-col gap-3">
                    <button type="button" onClick={onProceder} className={`w-full py-4 text-white font-black rounded-2xl shadow-lg transition active:scale-95 flex items-center justify-center gap-2 ${esCobro ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/30' : 'bg-orange-500 hover:bg-orange-600 shadow-orange-500/30'}`}>
                        <CheckCircle2 size={20} /> Entendido, proceder
                    </button>
                    <button type="button" onClick={onCancelar} className="w-full py-4 bg-slate-100 text-slate-600 font-black rounded-2xl hover:bg-slate-200 transition active:scale-95">Cancelar Edición</button>
                </div>
            </div>
        </div>
    );
};

export default ModalConfirmacionFinanciera;