import React from 'react';
import { ShoppingBag, ArrowLeft, ArrowRight, Save } from 'lucide-react';

const BTN_ATRAS = 'px-6 md:px-8 py-4 md:py-5 bg-slate-100 text-slate-600 rounded-2xl font-black text-lg hover:bg-slate-200 transition-all active:scale-95 flex items-center gap-2';
const BTN_ACCION = 'flex-1 py-4 md:py-5 rounded-2xl font-black text-sm md:text-lg uppercase tracking-widest transition-all active:scale-95 disabled:opacity-50';
const SECUNDARIO_AMBAR = `${BTN_ACCION} bg-amber-100 text-amber-600 hover:bg-amber-200 border-2 border-amber-200`;
const SECUNDARIO_NARANJA = `${BTN_ACCION} bg-orange-100 text-orange-600 hover:bg-orange-200 border-2 border-orange-200`;
const PRIMARIO_VERDE = `${BTN_ACCION} bg-emerald-500 hover:bg-emerald-600 text-white shadow-xl shadow-emerald-500/30`;

const Dato = ({ etiqueta, valor, color }) => (
    <div>
        <p className={`text-[10px] font-black ${color[0]} uppercase tracking-widest mb-1`}>{etiqueta}</p>
        <p className={`text-lg font-black ${color[1]}`}>{valor}</p>
    </div>
);

const BarraTotalesPOS = ({
    paso, onCambiarPaso, cantidadItems, subtotal, descuentoCupon, descuentoPuntos, zonaEnvioCosto,
    total, yaPagado, tipoConsumo, bloqueado, onGuardar, onCuentaAbiertaDomicilio
}) => (
    <div className="bg-white border-t border-slate-200 p-4 md:p-6 shrink-0 z-20 shadow-[0_-10px_30px_rgba(0,0,0,0.05)]">
        {paso > 1 && (
            <div className="max-w-4xl mx-auto mb-4 md:mb-6 px-2 flex flex-wrap gap-x-8 gap-y-2 justify-between items-end">
                <div className="flex gap-6">
                    <Dato etiqueta="Subtotal" valor={`$${subtotal.toFixed(2)}`} color={['text-slate-400', 'text-slate-600']} />
                    {descuentoCupon > 0 && <Dato etiqueta="Cupón" valor={`-$${descuentoCupon.toFixed(2)}`} color={['text-emerald-500', 'text-emerald-600']} />}
                    {descuentoPuntos > 0 && <Dato etiqueta="Puntos" valor={`-$${descuentoPuntos.toFixed(2)}`} color={['text-indigo-500', 'text-indigo-600']} />}
                    {zonaEnvioCosto !== '' && Number(zonaEnvioCosto) > 0 && <Dato etiqueta="Envío" valor={`+$${Number(zonaEnvioCosto).toFixed(2)}`} color={['text-purple-500', 'text-purple-600']} />}
                </div>
                <div className="text-right ml-auto">
                    <p className="text-[10px] md:text-xs font-black text-slate-800 uppercase tracking-widest mb-1">{yaPagado ? 'Nuevo Total' : 'Total Final'}</p>
                    <p className="text-3xl md:text-5xl font-black text-slate-900 leading-none">${total.toFixed(2)}</p>
                </div>
            </div>
        )}

        <div className="max-w-4xl mx-auto flex gap-3 md:gap-4">
            {paso === 1 && (
                <button disabled={cantidadItems === 0} onClick={() => onCambiarPaso(2)} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 md:py-5 rounded-2xl font-black text-lg md:text-xl shadow-xl shadow-blue-500/30 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3">
                    <ShoppingBag size={24} /> Ver Orden ({cantidadItems}) <ArrowRight size={24} />
                </button>
            )}
            {paso === 2 && (
                <>
                    <button onClick={() => onCambiarPaso(1)} className={BTN_ATRAS}><ArrowLeft size={20} /> Menú</button>
                    <button onClick={() => onCambiarPaso(3)} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-4 md:py-5 rounded-2xl font-black text-lg md:text-xl shadow-xl shadow-blue-500/30 transition-all active:scale-95 flex items-center justify-center gap-3">
                        Siguiente Paso <ArrowRight size={24} />
                    </button>
                </>
            )}
            {paso === 3 && (
                <>
                    <button onClick={() => onCambiarPaso(2)} className={BTN_ATRAS}><ArrowLeft size={20} /> Atrás</button>
                    {yaPagado ? (
                        <button disabled={bloqueado} onClick={() => onGuardar('Mandar a Cocina')} className="flex-1 bg-orange-500 hover:bg-orange-600 text-white py-4 md:py-5 rounded-2xl font-black text-lg md:text-xl shadow-xl shadow-orange-500/30 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2">
                            <Save size={24} /> Guardar Modificación
                        </button>
                    ) : (tipoConsumo === 'Domicilio' || tipoConsumo === 'Recoger') ? (
                        <>
                            <button disabled={bloqueado} onClick={() => onGuardar('Cobrar Ahora')} className={SECUNDARIO_AMBAR}>Cobrar Ahora</button>
                            <button disabled={bloqueado} onClick={() => (tipoConsumo === 'Domicilio' ? onCuentaAbiertaDomicilio() : onGuardar('Mandar a Cocina'))} className={PRIMARIO_VERDE}>Cuenta Abierta</button>
                        </>
                    ) : (
                        <>
                            <button disabled={bloqueado} onClick={() => onGuardar('Mandar a Cocina')} className={SECUNDARIO_NARANJA}>Cuenta Abierta</button>
                            <button disabled={bloqueado} onClick={() => onGuardar('Cobrar Ahora')} className={PRIMARIO_VERDE}>Cobrar Ahora</button>
                        </>
                    )}
                </>
            )}
        </div>
    </div>
);

export default BarraTotalesPOS;