import React, { useState, useEffect, useRef } from 'react';
import { Store, ShoppingBag, Bike, Phone, Search, UserCheck, Zap } from 'lucide-react';
import FormularioConsumoLocal from '../FormularioConsumoLocal';
import FormularioConsumoLlevar from '../FormularioConsumoLlevar';
import FormularioConsumoDomicilio from '../FormularioConsumoDomicilio';
import FormularioConsumoRecoger from '../FormularioConsumoRecoger';
import SeccionDescuentosPOS from './SeccionDescuentosPOS';
import { useBuscadorClientes } from '../../../useBuscadorClientes';

const TIPOS_SERVICIO = [
    { id: 'Local', Icono: Store }, { id: 'Para llevar', Icono: ShoppingBag },
    { id: 'Domicilio', Icono: Bike }, { id: 'Recoger', Icono: Phone }
];
const CLAVE_BUSQUEDA_RAPIDA = 'pos_busqueda_rapida';

// Lista de coincidencias reutilizable (debajo del nombre o debajo del teléfono)
const ListaSugerencias = ({ sugerencias, buscando, onElegir, flotante }) => (
    <div className={`${flotante ? 'absolute top-full left-0 right-0 mt-2 z-50' : 'mt-2'} bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in slide-in-from-top-2`}>
        <div className="bg-slate-50 px-4 py-2 border-b border-slate-100 flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
            <span>Coincidencias</span>
            {buscando && <span className="text-blue-500">Buscando…</span>}
        </div>
        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
            {!buscando && sugerencias.length === 0 && (
                <p className="p-3.5 text-xs font-bold text-slate-400 text-center">Sin coincidencias</p>
            )}
            {sugerencias.map((sug, i) => (
                <button key={`${sug.cliente_id || 'h'}_${i}`} type="button" onClick={() => onElegir(sug)}
                    className="w-full text-left p-3.5 hover:bg-blue-50 active:bg-blue-100 transition-colors flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="font-black text-slate-800 text-sm truncate">{sug.cliente_nombre}</p>
                        <p className="text-xs font-medium text-slate-500 truncate">
                            {sug.cliente_telefono ? `📞 ${sug.cliente_telefono}` : 'Sin teléfono'}{sug.direccion_entrega ? ` • 📍 ${sug.direccion_entrega}` : ''}
                        </p>
                    </div>
                    <span className={`shrink-0 text-[10px] font-black px-2 py-0.5 rounded-md uppercase ${sug.tipo !== 'registrado' ? 'bg-slate-100 text-slate-500' : sug.avisoAceptado ? 'bg-indigo-100 text-indigo-700' : 'bg-amber-100 text-amber-700'}`}>
                        {sug.tipo !== 'registrado' ? 'Historial' : sug.avisoAceptado ? `${sug.puntos} pts` : 'Sin aviso'}
                    </span>
                </button>
            ))}
        </div>
    </div>
);

const PasoDetallesEntrega = ({ orden, mesas, ordenEditandoRapida, mesaObligatoria, tarifasEnvio, onBuscarCliente, carrito, puntos, cupones, deshabilitado, apiUrl, modoReparto = 'app' }) => {
    const tiposServicio = modoReparto === 'sin_domicilio' ? TIPOS_SERVICIO.filter(t => t.id !== 'Domicilio') : TIPOS_SERVICIO;
    const { tipoConsumo, nombreOrden, telefonoOrdenRapida, setTelefonoOrdenRapida, notaOpcional, setNotaOpcional, clienteAsignado } = orden;

    const [busquedaRapida, setBusquedaRapida] = useState(() => localStorage.getItem(CLAVE_BUSQUEDA_RAPIDA) === 'true');
    const [termino, setTermino] = useState('');
    const [abierto, setAbierto] = useState(false);
    const [origen, setOrigen] = useState('nombre'); // 'nombre' | 'telefono'
    const cajaRef = useRef(null);
    const { sugerencias, buscando } = useBuscadorClientes(busquedaRapida ? termino : '', apiUrl);

    useEffect(() => { localStorage.setItem(CLAVE_BUSQUEDA_RAPIDA, String(busquedaRapida)); }, [busquedaRapida]);

    useEffect(() => {
        const fuera = (e) => { if (cajaRef.current && !cajaRef.current.contains(e.target)) setAbierto(false); };
        document.addEventListener('mousedown', fuera);
        return () => document.removeEventListener('mousedown', fuera);
    }, []);

    const escribirNombre = (valor) => {
        orden.cambiarNombre(valor);
        if (!busquedaRapida) return;
        setOrigen('nombre');
        setTermino(valor);
        setAbierto(valor.trim().length >= 2);
    };

    const escribirTelefono = (valor) => {
        const limpio = String(valor || '').replace(/\D/g, '').slice(0, 10);
        setTelefonoOrdenRapida(limpio);
        if (!busquedaRapida) return;
        setOrigen('telefono');
        setTermino(limpio);
        setAbierto(limpio.length >= 3);
    };

    const elegir = (sug) => {
        orden.seleccionarSugerencia(sug);
        setAbierto(false);
        setTermino('');
    };

    const mostrar = busquedaRapida && abierto && termino.trim().length >= 2;
    const listaTelefono = mostrar && origen === 'telefono'
        ? <ListaSugerencias sugerencias={sugerencias} buscando={buscando} onElegir={elegir} />
        : null;

    const tel = { telefonoOrdenRapida, setTelefonoOrdenRapida: escribirTelefono, clienteAsignado, sugerenciasTelefono: listaTelefono };
    const nota = { notaOpcional, setNotaOpcional };

    return (
        <div className="p-4 md:p-8 max-w-3xl mx-auto space-y-6 animate-in slide-in-from-right-4 duration-300">
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-4">1. Tipo de Servicio</label>
                <div className={`grid gap-3 ${tiposServicio.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
                    {tiposServicio.map(({ id, Icono }) => (
                        <button key={id} onClick={() => orden.cambiarTipoConsumo(id)} className={`p-4 rounded-2xl border-2 font-black flex flex-col items-center justify-center gap-2 transition-all ${tipoConsumo === id ? 'bg-blue-600 text-white border-blue-600 shadow-lg scale-105' : 'bg-slate-50 text-slate-500 border-slate-100 hover:border-blue-300 hover:shadow-sm'}`}>
                            <Icono size={20} /> <span className="text-[10px] md:text-xs uppercase tracking-widest">{id}</span>
                        </button>
                    ))}
                </div>
            </div>

            <div ref={cajaRef} className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <label className="block text-xs font-black text-slate-400 uppercase tracking-widest">2. Datos de la Orden</label>
                    <button type="button" onClick={() => { setBusquedaRapida(v => !v); setAbierto(false); }}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider transition-all active:scale-95 ${busquedaRapida ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-400 border border-slate-200'}`}>
                        <Zap size={14} /> Búsqueda rápida {busquedaRapida ? 'ON' : 'OFF'}
                    </button>
                </div>

                <div className="relative">
                    <div className="flex gap-3">
                        <div className="relative flex-1">
                            <input type="text" placeholder="Nombre o Teléfono del Cliente *" value={nombreOrden}
                                onChange={e => escribirNombre(e.target.value)}
                                onFocus={(e) => e.target.select()}
                                onKeyDown={(e) => { if (e.key === 'Escape') setAbierto(false); }}
                                className={`w-full bg-slate-50 border-2 rounded-2xl p-4 pr-28 text-base font-bold outline-none transition-all ${!nombreOrden.trim() ? 'border-red-300 focus:border-red-500 text-red-900' : 'border-slate-100 focus:border-blue-500 text-slate-800'}`} />
                            {clienteAsignado && (
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[10px] font-black uppercase text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg">
                                    <UserCheck size={13} /> Vinculado
                                </span>
                            )}
                        </div>
                        <button type="button" onClick={onBuscarCliente} className="bg-blue-100 text-blue-700 hover:bg-blue-600 hover:text-white px-5 md:px-6 rounded-2xl font-black text-sm transition-all shadow-sm flex items-center gap-2 active:scale-95 shrink-0">
                            <Search size={18} /> <span className="hidden sm:inline">Buscar Cliente</span>
                        </button>
                    </div>
                    {mostrar && origen === 'nombre' && (
                        <ListaSugerencias sugerencias={sugerencias} buscando={buscando} onElegir={elegir} flotante />
                    )}
                </div>

                {tipoConsumo === 'Local' && <FormularioConsumoLocal mesas={mesas} mesaSeleccionada={orden.mesaSeleccionada} setMesaSeleccionada={orden.setMesaSeleccionada} ordenEditandoRapida={ordenEditandoRapida} obligatoria={mesaObligatoria} />}
                {tipoConsumo === 'Para llevar' && <FormularioConsumoLlevar {...tel} />}
                {tipoConsumo === 'Domicilio' && <FormularioConsumoDomicilio {...tel} {...nota} zonaEnvioCosto={orden.zonaEnvioCosto} setZonaEnvioCosto={orden.setZonaEnvioCosto} tarifasEnvio={tarifasEnvio} />}
                {tipoConsumo === 'Recoger' && <FormularioConsumoRecoger {...tel} {...nota} />}
            </div>

            <SeccionDescuentosPOS clienteAsignado={orden.clienteAsignado} carrito={carrito} puntos={puntos} cupones={cupones} deshabilitado={deshabilitado} />
            <div className="pb-10"></div>
        </div>
    );
};

export default PasoDetallesEntrega;