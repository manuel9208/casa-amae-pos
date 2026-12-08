// FrontEnd/src/components/admin/configuracion/GestorAvisoPrivacidad.js
import React, { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, Pencil, History, X, Users } from 'lucide-react';
import { obtenerPanelAviso, obtenerVersionAviso, publicarAviso } from '../../../services/avisoPrivacidadAdmin.service';

const MIN = 50;
const MAX = 30000;
const fecha = (f) => (f ? new Date(f).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

const GestorAvisoPrivacidad = ({ apiUrl, showAlert, showConfirm }) => {
  const [panel, setPanel] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [versionAbierta, setVersionAbierta] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try { setPanel(await obtenerPanelAviso(apiUrl)); }
    catch (e) { showAlert('Error', e.message, 'error'); }
    setCargando(false);
  }, [apiUrl, showAlert]);

  useEffect(() => { cargar(); }, [cargar]);

  const vigente = panel?.vigente;
  const largo = borrador.trim().length;
  const valido = largo >= MIN && largo <= MAX && borrador.trim() !== String(vigente?.texto || '').trim();

  const empezarEdicion = (texto) => { setBorrador(texto || ''); setEditando(true); setVersionAbierta(null); };

  const publicar = () => {
    showConfirm(
      '¿Publicar nueva versión?',
      `Se publicará como versión ${(vigente?.version || 0) + 1}. Las versiones anteriores se conservan como respaldo legal.`,
      async () => {
        setGuardando(true);
        try {
          await publicarAviso(apiUrl, borrador);
          showAlert('¡Publicado!', 'El nuevo aviso de privacidad ya está vigente.', 'success');
          setEditando(false);
          await cargar();
        } catch (e) { showAlert('Error', e.message, 'error'); }
        setGuardando(false);
      }
    );
  };

  const verVersion = async (v) => {
    try { setVersionAbierta(await obtenerVersionAviso(apiUrl, v)); }
    catch (e) { showAlert('Error', e.message, 'error'); }
  };

  if (cargando) {
    return <div className="bg-white rounded-[32px] border border-slate-200 p-10 text-center text-slate-400 font-bold animate-pulse">Cargando aviso de privacidad...</div>;
  }

  return (
    <section className="bg-white rounded-[32px] border border-slate-200 shadow-sm p-5 md:p-8 space-y-6 animate-in fade-in">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center"><ShieldCheck size={26} /></div>
          <div>
            <h3 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight">Aviso de Privacidad</h3>
            <p className="text-sm text-slate-500 font-medium">Es el texto que ven tus clientes antes de acumular puntos.</p>
          </div>
        </div>
        {!editando && (
          <button type="button" onClick={() => empezarEdicion(vigente?.texto)}
            className="w-full md:w-auto bg-slate-900 hover:bg-slate-800 text-white px-6 py-3 rounded-2xl font-black flex items-center justify-center gap-2 transition active:scale-95">
            <Pencil size={18} /> Modificar aviso
          </button>
        )}
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Versión vigente</p>
          <p className="text-2xl font-black text-slate-800">{vigente?.version ? `v${vigente.version}` : 'Sin publicar'}</p>
        </div>
        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Publicado</p>
          <p className="text-base font-black text-slate-800">{fecha(vigente?.fecha_publicacion)}</p>
        </div>
        <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-100">
          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-1"><Users size={12} /> Clientes que aceptaron</p>
          <p className="text-2xl font-black text-emerald-700">{panel?.clientes?.aceptados || 0}<span className="text-sm text-emerald-500"> / {panel?.clientes?.total || 0}</span></p>
        </div>
      </div>

      {/* Vista o edición */}
      {editando ? (
        <div className="space-y-3">
          <textarea value={borrador} onChange={(e) => setBorrador(e.target.value.slice(0, MAX))} disabled={guardando} rows={14}
            className="w-full bg-slate-50 border-2 border-slate-200 focus:border-blue-500 rounded-2xl p-4 text-sm font-medium text-slate-800 leading-relaxed outline-none transition resize-y"
            placeholder="Escribe aquí el aviso de privacidad de tu negocio..." />
          <div className="flex justify-between text-xs font-bold">
            <span className={largo < MIN ? 'text-red-500' : 'text-slate-400'}>
              {largo < MIN ? `Mínimo ${MIN} caracteres` : 'Texto válido'}
            </span>
            <span className="text-slate-400">{largo.toLocaleString('es-MX')} / {MAX.toLocaleString('es-MX')}</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-end">
            <button type="button" onClick={() => setEditando(false)} disabled={guardando}
              className="px-6 py-3 rounded-2xl font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition">Cancelar</button>
            <button type="button" onClick={publicar} disabled={!valido || guardando}
              className="px-8 py-3 rounded-2xl font-black text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-500/30 transition active:scale-95 disabled:opacity-50">
              {guardando ? 'Publicando...' : 'Publicar nueva versión'}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 max-h-[50vh] overflow-y-auto whitespace-pre-line text-sm text-slate-700 font-medium leading-relaxed">
          {vigente?.texto || 'Aún no hay un aviso publicado. Presiona "Modificar aviso" para crearlo.'}
        </div>
      )}

      {/* Historial (plegable) */}
      {panel?.versiones?.length > 0 && (
        <details className="group bg-white border border-slate-200 rounded-2xl">
          <summary className="cursor-pointer list-none p-4 font-black text-slate-700 flex items-center gap-2">
            <History size={18} className="text-slate-400" /> Historial de versiones ({panel.versiones.length})
          </summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {panel.versiones.map((v) => (
              <li key={v.version} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-black text-slate-800">v{v.version} {v.version === vigente?.version && <span className="ml-1 text-[10px] uppercase bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-md">Vigente</span>}</p>
                  <p className="text-xs text-slate-500 font-medium">{fecha(v.fecha_publicacion)} · {v.publicado_por_nombre || 'Sistema'} · {v.aceptaciones} aceptaciones</p>
                </div>
                <button type="button" onClick={() => verVersion(v.version)}
                  className="text-sm font-black text-blue-600 bg-blue-50 hover:bg-blue-100 px-4 py-2 rounded-xl transition">Ver texto</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Modal de versión anterior */}
      {versionAbierta && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9000] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-[32px] sm:rounded-[32px] p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-xl font-black text-slate-800">Versión {versionAbierta.version}</h4>
              <button type="button" onClick={() => setVersionAbierta(null)} className="p-2 rounded-full bg-slate-100 text-slate-500 hover:text-red-500"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto bg-slate-50 rounded-2xl p-4 whitespace-pre-line text-sm text-slate-700 leading-relaxed">{versionAbierta.texto}</div>
            <button type="button" onClick={() => empezarEdicion(versionAbierta.texto)}
              className="mt-4 w-full py-3 rounded-2xl font-black bg-slate-900 text-white hover:bg-slate-800 transition active:scale-95">Usar como base para editar</button>
          </div>
        </div>
      )}
    </section>
  );
};

export default GestorAvisoPrivacidad;