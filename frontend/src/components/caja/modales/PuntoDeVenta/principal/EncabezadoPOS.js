import React from 'react';
import { ShoppingBag, Edit, Package, XCircle } from 'lucide-react';

const SUBTITULOS = {
    1: 'Selecciona los platillos para el cliente.',
    2: 'Verifica las cantidades y extras.',
    3: 'Configura el envío y finaliza la venta.'
};

const EncabezadoPOS = ({ paso, esEdicion, configDist, modoVenta, onCambiarModo, onCerrar }) => {
    const titulo = paso === 1 ? (esEdicion ? 'Editando Platillos' : '¿Qué se te antoja?') : (paso === 2 ? 'Resumen de Orden' : 'Detalles de Entrega');
    const claseModo = (activo, colorActivo) =>
        `px-3 md:px-5 py-2 rounded-lg text-[10px] md:text-xs font-black uppercase tracking-widest transition-all flex items-center gap-1.5 ${activo ? colorActivo : 'text-slate-400 hover:text-slate-600'}`;

    return (
        <div className="p-4 md:p-6 bg-white border-b border-slate-200 shrink-0 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 z-10 shadow-sm">
            <div className="flex items-center gap-3">
                <div className={`p-2 md:p-3 rounded-2xl ${esEdicion ? 'bg-orange-100 text-orange-600' : 'bg-blue-100 text-blue-600'}`}>
                    {esEdicion ? <Edit size={24} /> : <ShoppingBag size={24} />}
                </div>
                <div>
                    <h3 className="text-xl md:text-3xl font-black text-slate-800 tracking-tight">{titulo}</h3>
                    <p className="text-xs md:text-sm font-bold text-slate-500 mt-0.5">{SUBTITULOS[paso]}</p>
                </div>
            </div>
            <div className="flex items-center justify-between w-full md:w-auto gap-4">
                {paso === 1 && configDist.activa && (
                    <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-inner">
                        <button onClick={() => onCambiarModo('menu')} className={claseModo(modoVenta === 'menu', 'bg-white text-blue-600 shadow-sm')}>☕ Menú</button>
                        <button onClick={() => onCambiarModo('mayoreo')} className={claseModo(modoVenta === 'mayoreo', 'bg-indigo-600 text-white shadow-sm')}>
                            <Package size={14} /> {configDist.nombre}
                        </button>
                    </div>
                )}
                <button onClick={onCerrar} className="bg-slate-100 hover:bg-red-100 text-slate-500 hover:text-red-500 p-2 md:p-3 rounded-full transition shadow-sm shrink-0">
                    <XCircle size={24} className="md:w-6 md:h-6" />
                </button>
            </div>
        </div>
    );
};

export default EncabezadoPOS;