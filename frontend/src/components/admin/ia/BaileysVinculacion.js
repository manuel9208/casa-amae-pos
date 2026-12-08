import React, { useState, useEffect, useRef, useCallback } from 'react';
import { QrCode, Loader2, CheckCircle2, AlertTriangle, Unplug, RefreshCw, ShieldAlert, Smartphone } from 'lucide-react';
import { apiFetch } from '../../../utils/apiFetch';

// =========================================================================
// 📱 Vinculación de hasta 4 números por QR (Baileys). Autónomo: solo usa apiUrl/showAlert.
// =========================================================================
const VACIO = { estado: 'sin_sesion', numero: null, motivo: null, qr: null, codigo: null, modoSesion: 'qr' };
const normalizar = (d) => ({
  linea: d.linea, estado: d.estado, numero: d.numero || null, motivo: d.motivo || null,
  qr: d.qr || null, codigo: d.codigo || null, modoSesion: d.modo || 'qr'
});
const enCursoDe = (l) => l.estado === 'conectando' || l.estado === 'esperando_qr';

const BaileysVinculacion = ({ apiUrl, showAlert, permitirDesvincular = true }) => {
  const [lineas, setLineas] = useState([1, 2, 3, 4].map(n => ({ ...VACIO, linea: n })));
  const [activa, setActiva] = useState(1);
  const [modo, setModo] = useState('qr');   // 'qr' | 'codigo'
  const [telefono, setTelefono] = useState('');
  const [permiso, setPermiso] = useState(true);
  const [cargando, setCargando] = useState(true);
  const [accionando, setAccionando] = useState(false);
  const [modalDesvincular, setModalDesvincular] = useState(false);

  const showAlertRef = useRef(showAlert);
  useEffect(() => { showAlertRef.current = showAlert; });
  const alerta = useCallback((...args) => showAlertRef.current && showAlertRef.current(...args), []);

  const info = lineas.find(l => l.linea === activa) || { ...VACIO, linea: activa };
  const aplicar = (data) => setLineas(prev => prev.map(l => (l.linea === data.linea ? normalizar(data) : l)));

  const cargarEstado = useCallback(async () => {
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/baileys/lineas`);
      if (res.status === 401 || res.status === 403) {
        console.warn(`[BaileysVinculacion] ${res.status}:`, await res.json().catch(() => ({})));
        setPermiso(false);
        return;
      }
      const data = await res.json();
      if (data.success && Array.isArray(data.lineas)) { setPermiso(true); setLineas(data.lineas.map(normalizar)); }
    } catch (e) { /* conserva el último estado */ }
    finally { setCargando(false); }
  }, [apiUrl]);

  const algunaEnCurso = lineas.some(enCursoDe);
  useEffect(() => {
    cargarEstado();
    const t = setInterval(() => { if (!document.hidden) cargarEstado(); }, algunaEnCurso ? 2500 : 10000);
    return () => clearInterval(t);
  }, [cargarEstado, algunaEnCurso]);

  const cambiarLinea = (n) => { setActiva(n); setModo('qr'); setTelefono(''); };

  const conectar = async (forzar = false) => {
    const soloDigitos = telefono.replace(/\D/g, '');
    if (modo === 'codigo' && (soloDigitos.length < 10 || soloDigitos.length > 15)) {
      alerta('Número incompleto', 'Escribe el número del celular con lada de país y solo dígitos (ej. 52 + 10 dígitos).', 'error');
      return;
    }
    setAccionando(true);
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/baileys/${activa}/conectar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forzar: forzar === true, modo, telefono: modo === 'codigo' ? soloDigitos : undefined })
      });
      const data = await res.json();
      if (res.ok && data.success) aplicar(data);
      else alerta('No se pudo iniciar', data.error || 'Intenta de nuevo.', 'error');
    } catch (e) {
      alerta('Error de red', 'No se pudo contactar al servidor.', 'error');
    } finally { setAccionando(false); }
  };

  const desvincular = async () => {
    setAccionando(true);
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/baileys/${activa}/desconectar`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        aplicar(data);
        setModalDesvincular(false);
        alerta('Número desvinculado', `La línea ${activa} se cerró y se borró del servidor.`, 'success');
      } else alerta('No se pudo desvincular', data.error || 'Intenta de nuevo.', 'error');
    } catch (e) {
      alerta('Error de red', 'No se pudo contactar al servidor.', 'error');
    } finally { setAccionando(false); }
  };

  const { estado } = info;
  const conectado = estado === 'conectado';

  return (
    <div className="bg-white border border-slate-200 p-5 md:p-8 rounded-3xl shadow-sm space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-green-100 rounded-xl text-green-600"><QrCode size={22} /></div>
          <div>
            <h3 className="text-lg font-black text-slate-800">Vincular números (Baileys)</h3>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mt-0.5">Hasta 4 líneas · escanea con cada celular</p>
          </div>
        </div>
      </div>

      {/* Selector de las 4 líneas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {lineas.map((l) => {
          const on = l.estado === 'conectado';
          const prog = enCursoDe(l);
          return (
            <button key={l.linea} type="button" onClick={() => cambiarLinea(l.linea)}
              className={`text-left rounded-2xl border-2 px-3 py-2.5 transition ${activa === l.linea ? 'border-green-500 bg-green-50' : 'border-slate-200 bg-white hover:border-green-200'}`}>
              <span className="flex items-center gap-2 text-sm font-black text-slate-800">
                <span className={`w-2 h-2 rounded-full ${on ? 'bg-emerald-500' : prog ? 'bg-amber-500 animate-pulse' : 'bg-slate-300'}`} />
                Línea {l.linea}
              </span>
              <span className="block text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                {on ? (l.numero ? `+${l.numero}` : 'Conectada') : prog ? 'Vinculando…' : l.estado === 'desconectado' ? 'Desconectada' : 'Sin vincular'}
              </span>
            </button>
          );
        })}
      </div>

      {!permiso && (
        <div className="flex items-start gap-3 bg-red-50 border border-red-100 rounded-2xl p-4">
          <ShieldAlert size={18} className="text-red-500 shrink-0 mt-0.5" />
          <p className="text-xs text-red-700 font-medium leading-relaxed">Tu sesión no tiene permiso para administrar la vinculación. Cierra sesión y entra de nuevo como administrador.</p>
        </div>
      )}

      {permiso && cargando && (
        <div className="flex items-center justify-center py-8 text-slate-400"><Loader2 className="animate-spin" size={24} /></div>
      )}

      {permiso && !cargando && (
        <>
          {conectado && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-emerald-50/70 border border-emerald-100 rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="text-emerald-500 shrink-0" size={28} />
                <div>
                  <p className="font-black text-slate-800 text-sm">Línea {activa} vinculada</p>
                  <p className="text-sm font-mono text-slate-600">{info.numero ? `+${info.numero}` : '—'}</p>
                </div>
              </div>
              {permitirDesvincular && (
                <button onClick={() => setModalDesvincular(true)} className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 hover:bg-red-50 text-xs font-black transition active:scale-95">
                  <Unplug size={14} /> Desvincular línea {activa}
                </button>
              )}
            </div>
          )}

          {estado === 'esperando_qr' && info.modoSesion === 'codigo' && (
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-8 text-center min-w-[260px]">
                {info.codigo
                  ? <p className="text-3xl sm:text-4xl font-black font-mono tracking-widest text-slate-800">{info.codigo.replace(/^(.{4})(.{4})$/, '$1-$2')}</p>
                  : <Loader2 className="animate-spin mx-auto text-slate-300" size={32} />}
                <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider mt-3">Código de vinculación</p>
              </div>
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Abre WhatsApp en el celular de la línea {activa}.</li>
                <li>Entra a <b>Ajustes → Dispositivos vinculados</b>.</li>
                <li>Pulsa <b>Vincular un dispositivo</b>.</li>
                <li>Elige <b>Vincular con el número de teléfono</b> y escribe el código.</li>
                <li className="text-slate-400 list-none -ml-4 text-xs">Caduca en pocos minutos; si no alcanzas, genera otro.</li>
              </ol>
            </div>
          )}

          {estado === 'esperando_qr' && info.modoSesion !== 'codigo' && (
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="bg-white p-3 rounded-2xl border-2 border-slate-100 shadow-sm shrink-0">
                {info.qr
                  ? <img src={info.qr} alt={`Código QR de WhatsApp línea ${activa}`} className="w-56 h-56 sm:w-64 sm:h-64" />
                  : <div className="w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center text-slate-300"><Loader2 className="animate-spin" size={32} /></div>}
              </div>
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Abre WhatsApp en el celular de la línea {activa}.</li>
                <li>Entra a <b>Ajustes → Dispositivos vinculados</b>.</li>
                <li>Pulsa <b>Vincular un dispositivo</b> y escanea este código.</li>
                <li className="text-slate-400 list-none -ml-4 text-xs">El código se renueva solo; si caduca, genera uno nuevo.</li>
              </ol>
            </div>
          )}

          {estado === 'conectando' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-3 text-slate-500">
                <Loader2 className="animate-spin" size={20} /> <span className="text-sm font-bold">Conectando línea {activa} con WhatsApp…</span>
              </div>
              <button
                onClick={() => conectar(true)}
                disabled={accionando}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-black transition active:scale-95 disabled:opacity-50"
              >
                <RefreshCw size={14} /> Cancelar y reintentar
              </button>
            </div>
          )}

          {(estado === 'sin_sesion' || estado === 'desconectado') && (
            <div className="space-y-4">
              {info.motivo && (
                <div className="flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-2xl p-4">
                  <AlertTriangle size={18} className="text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-800 font-medium leading-relaxed">{info.motivo}</p>
                </div>
              )}
              <div className="inline-flex w-full sm:w-auto p-1 rounded-2xl bg-slate-100">
                {[{ id: 'qr', texto: 'Código QR', Icono: QrCode }, { id: 'codigo', texto: 'Código de 8 dígitos', Icono: Smartphone }].map(({ id, texto, Icono }) => (
                  <button key={id} type="button" onClick={() => setModo(id)}
                    className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition ${modo === id ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}>
                    <Icono size={14} /> {texto}
                  </button>
                ))}
              </div>
              {modo === 'codigo' && (
                <div className="space-y-1">
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Número del celular de la línea {activa}</label>
                  <input type="tel" inputMode="numeric" value={telefono}
                    onChange={(e) => setTelefono(e.target.value.replace(/\D/g, '').slice(0, 15))}
                    placeholder="52 + 10 dígitos, sin +"
                    className="w-full sm:w-72 bg-slate-50 border-2 border-slate-100 rounded-xl p-3 text-slate-700 font-mono text-sm focus:border-green-500 outline-none transition-all" />
                </div>
              )}
              <button onClick={() => conectar()} disabled={accionando} className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-green-600 hover:bg-green-700 text-white font-black shadow-lg shadow-green-600/20 transition active:scale-95 disabled:opacity-50">
                {accionando ? <Loader2 className="animate-spin" size={18} /> : estado === 'desconectado' ? <RefreshCw size={18} /> : modo === 'codigo' ? <Smartphone size={18} /> : <QrCode size={18} />}
                {estado === 'desconectado' ? 'Reconectar / nuevo código' : modo === 'codigo' ? 'Generar código de 8 dígitos' : `Generar QR de la línea ${activa}`}
              </button>
            </div>
          )}

          <div className="flex items-start gap-3 bg-slate-50 border border-slate-100 rounded-2xl p-4">
            <ShieldAlert size={18} className="text-slate-400 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-500 leading-relaxed">
              <span className="font-black text-slate-700">Conexión no oficial.</span> WhatsApp puede restringir números que usan este método. Usa <b>números dedicados al negocio</b>, no tu WhatsApp personal: con la IA encendida, responderá a cualquiera que escriba a cualquiera de las líneas vinculadas.
            </p>
          </div>
        </>
      )}

      {modalDesvincular && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl text-center">
            <div className="w-14 h-14 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3"><Unplug size={26} /></div>
            <h4 className="text-lg font-black text-slate-800">¿Desvincular la línea {activa}?</h4>
            <p className="text-sm text-slate-500 mt-2">Se cerrará solo esa sesión y dejarás de recibir mensajes de ese número en el POS. Las demás líneas no se afectan.</p>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setModalDesvincular(false)} disabled={accionando} className="flex-1 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-black text-sm transition">Cancelar</button>
              <button onClick={desvincular} disabled={accionando} className="flex-1 py-3 rounded-2xl bg-red-500 hover:bg-red-600 text-white font-black text-sm transition disabled:opacity-50">
                {accionando ? 'Desvinculando…' : 'Desvincular'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BaileysVinculacion;