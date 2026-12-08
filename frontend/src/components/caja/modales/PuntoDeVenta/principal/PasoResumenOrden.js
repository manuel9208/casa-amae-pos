import React from 'react';
import { ShoppingBag, Minus, Plus, Edit, Trash2 } from 'lucide-react';

const BTN = 'w-10 h-10 rounded-xl flex items-center justify-center transition active:scale-95 disabled:opacity-50';

const PasoResumenOrden = ({ carrito, deshabilitado, onCambiarCantidad, onEditar, onQuitar }) => (
    <div className="p-4 md:p-8 max-w-3xl mx-auto animate-in slide-in-from-right-4 duration-300">
        {carrito.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 opacity-50">
                <ShoppingBag size={80} className="mb-6 text-slate-300" />
                <p className="text-2xl font-black text-slate-400">El carrito está vacío</p>
            </div>
        ) : (
            <div className="space-y-4">
                {carrito.map(item => (
                    <div key={item.idTicket} className="bg-white p-5 md:p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all hover:shadow-md hover:border-blue-200">
                        <div className="flex-1">
                            <p className="font-black text-lg md:text-xl text-slate-800 leading-tight">{item.nombre}</p>
                            {item.extras && item.extras.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    {item.extras.map((e, idx) => (
                                        <span key={idx} className="bg-slate-100 text-slate-600 px-2 py-1 rounded-lg text-[10px] font-bold tracking-wide">{e.nombre}</span>
                                    ))}
                                </div>
                            )}
                            <p className="font-black text-blue-600 text-lg mt-2">${(item.precioFinal * (item.cantidad || 1)).toFixed(2)}</p>
                        </div>
                        <div className="flex items-center gap-2 bg-slate-50 p-2 md:p-3 rounded-2xl border border-slate-100 shrink-0 w-fit">
                            <button disabled={deshabilitado} onClick={() => onCambiarCantidad(item.idTicket, -1)} className={`${BTN} bg-white shadow-sm text-slate-500 hover:text-red-500`}><Minus size={20} /></button>
                            <span className="w-10 text-center font-black text-2xl text-slate-800">{item.cantidad || 1}</span>
                            <button disabled={deshabilitado} onClick={() => onCambiarCantidad(item.idTicket, 1)} className={`${BTN} bg-white shadow-sm text-slate-500 hover:text-blue-600`}><Plus size={20} /></button>
                            <div className="w-px h-8 bg-slate-200 mx-1"></div>
                            <button disabled={deshabilitado} onClick={() => onEditar(item)} className={`${BTN} bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white`} title="Editar Platillo"><Edit size={20} /></button>
                            <button disabled={deshabilitado} onClick={() => onQuitar(item.idTicket)} className={`${BTN} bg-red-50 text-red-500 hover:bg-red-500 hover:text-white`} title="Quitar Platillo"><Trash2 size={20} /></button>
                        </div>
                    </div>
                ))}
            </div>
        )}
    </div>
);

export default PasoResumenOrden;