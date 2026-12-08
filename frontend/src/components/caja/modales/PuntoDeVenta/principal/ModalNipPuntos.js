import React from 'react';

const ModalNipPuntos = ({ abierto, saldo, nipInput, errorNip, verificando, onCambiar, onVerificar, onCancelar }) => {
    if (!abierto) return null;
    return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center z-[200] p-4 animate-in fade-in duration-200">
            <form onSubmit={onVerificar} className="bg-white p-8 rounded-[40px] w-full max-w-sm shadow-2xl text-center animate-in zoom-in-95 border border-slate-200">
                <span className="text-6xl mb-4 block">🎁</span>
                <h2 className="text-2xl font-black text-slate-800 mb-2">Seguridad de Puntos</h2>
                <p className="text-slate-500 font-medium mb-6">Pídele al cliente que ingrese su NIP para usar sus <strong className="text-indigo-600">{saldo} pts</strong>.</p>
                <input type="password" inputMode="numeric" autoComplete="off" maxLength="4" required autoFocus value={nipInput} onChange={e => onCambiar(e.target.value)}
                    className="w-full bg-slate-50 border-2 border-slate-200 rounded-2xl p-4 text-center text-3xl font-black tracking-[1em] outline-none focus:border-indigo-500 mb-4 text-slate-800" placeholder="••••" />
                {errorNip && <p className="text-red-500 text-xs font-bold bg-red-50 p-2 rounded-xl mb-4">{errorNip}</p>}
                <div className="flex gap-4">
                    {/* 🛡️ Cancelar NO aplica puntos */}
                    <button type="button" onClick={onCancelar} className="flex-1 py-4 bg-slate-100 text-slate-600 font-black rounded-2xl hover:bg-slate-200 transition">Cancelar</button>
                    <button type="submit" disabled={nipInput.length !== 4 || verificando} className="flex-1 py-4 bg-indigo-600 text-white font-black rounded-2xl disabled:opacity-50 transition active:scale-95 shadow-lg shadow-indigo-500/30">
                        {verificando ? 'Verificando...' : 'Autorizar'}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default ModalNipPuntos;