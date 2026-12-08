import React from 'react';
import { AlertTriangle, Lock, Tag } from 'lucide-react';

const SeccionDescuentosPOS = ({ clienteAsignado, carrito, puntos, cupones, deshabilitado }) => {
    const { puntosCanjeActivo, bloqueoPuntosActivo, canjeParcialActivo, subtotalCanjeable, descuentoPuntosDinero, puntosACanjear } = puntos;
    const { cuponInput, cuponActivo, msgCupon, validandoCupon } = cupones;

    return (
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 space-y-4">
            <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">3. Descuentos</label>

            {puntosCanjeActivo && (bloqueoPuntosActivo || canjeParcialActivo) && clienteAsignado && carrito.length > 0 && (
                <div className={`border p-3 rounded-2xl mb-2 flex gap-3 text-left animate-in slide-in-from-top-2 ${bloqueoPuntosActivo ? 'bg-red-50 border-red-200 text-red-600' : 'bg-orange-50 border-orange-200 text-orange-600'}`}>
                    <AlertTriangle size={20} className="shrink-0 mt-0.5" />
                    <div>
                        <p className="font-black text-xs uppercase tracking-widest">{bloqueoPuntosActivo ? 'Canje Restringido' : 'Canje Parcial (Solo aplica en algunos)'}</p>
                        <p className="text-[10px] font-bold mt-0.5 opacity-90">
                            {bloqueoPuntosActivo
                                ? 'El carrito contiene solo productos que NO participan en el programa de lealtad.'
                                : `Los puntos solo aplicarán sobre $${subtotalCanjeable.toFixed(2)} del total de tu orden.`}
                        </p>
                    </div>
                </div>
            )}

            {puntosCanjeActivo && clienteAsignado && (
                <div className={`border p-4 rounded-2xl flex justify-between items-center shadow-sm animate-in fade-in zoom-in-95 ${bloqueoPuntosActivo ? 'bg-slate-50 border-slate-200' : 'bg-indigo-50 border-indigo-200'}`}>
                    <div>
                        <p className={`text-[10px] font-black uppercase tracking-widest mb-1 ${bloqueoPuntosActivo ? 'text-slate-400' : 'text-indigo-500'}`}>Puntos Disponibles</p>
                        <p className={`text-xl font-black ${bloqueoPuntosActivo ? 'text-slate-500' : 'text-indigo-800'}`}>{clienteAsignado.puntos || 0} pts</p>
                    </div>
                    {clienteAsignado.puntos > 0 && descuentoPuntosDinero === 0 && (
                        <button
                            disabled={bloqueoPuntosActivo || deshabilitado}
                            onClick={puntos.solicitarCanje} // 🛡️ Solo abre el NIP
                            className={`px-5 py-3 rounded-xl text-sm font-black uppercase shadow-md transition active:scale-95 flex items-center gap-1.5 ${bloqueoPuntosActivo ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}
                        >
                            {bloqueoPuntosActivo ? <><Lock size={14} /> Bloqueado</> : 'Canjear'}
                        </button>
                    )}
                    {descuentoPuntosDinero > 0 && (
                        <div className="flex items-center gap-3">
                            <span className="text-[10px] font-bold text-indigo-600 bg-indigo-100 px-2 py-1 rounded-lg">Usando {puntosACanjear} pts</span>
                            <button onClick={puntos.quitarPuntos} className="bg-red-100 text-red-600 px-5 py-3 rounded-xl text-sm font-black uppercase shadow-sm hover:bg-red-200 transition active:scale-95">Quitar</button>
                        </div>
                    )}
                </div>
            )}

            <div className="flex gap-3 items-center">
                <div className="relative flex-1">
                    <Tag size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input type="text" placeholder="Ingresar Cupón" value={cuponInput} onChange={(e) => cupones.cambiarCuponInput(e.target.value)} disabled={cuponActivo !== null || deshabilitado}
                        className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl py-4 pl-12 pr-4 font-bold outline-none uppercase focus:border-blue-500 transition-all text-slate-800 placeholder-slate-400" />
                </div>
                {!cuponActivo ? (
                    <button disabled={!cuponInput.trim() || deshabilitado || validandoCupon} onClick={cupones.aplicarCupon} className="bg-slate-800 text-white px-6 py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-slate-700 transition shadow-md disabled:opacity-50">Aplicar</button>
                ) : (
                    <button onClick={cupones.quitarCupon} className="bg-red-100 text-red-600 px-6 py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-red-200 transition shadow-sm">Quitar</button>
                )}
            </div>
            {msgCupon.texto && <p className={`text-xs font-bold px-2 ${msgCupon.tipo === 'error' ? 'text-red-500' : msgCupon.tipo === 'success' ? 'text-emerald-600' : 'text-slate-500'}`}>{msgCupon.texto}</p>}
        </div>
    );
};

export default SeccionDescuentosPOS;