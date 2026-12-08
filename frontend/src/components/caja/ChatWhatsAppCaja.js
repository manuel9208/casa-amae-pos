import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { MessageCircle, X, Send, Bot, User, ArrowLeft, Loader2, Hand, Clock, Inbox, WifiOff } from 'lucide-react';
import { apiFetch } from '../../utils/apiFetch';

// =========================================================================
// 💬 CHAT DE WHATSAPP EN CAJA — una burbuja por línea (hasta 4)
// Cada burbuja abre solo los chats de SU línea y responde por esa misma línea.
// =========================================================================

// Clases literales para que Tailwind las detecte
const ESTILO_LINEA = {
  1: { burbuja: 'bg-blue-500 shadow-blue-500/40', cabecera: 'bg-blue-500', sub: 'text-blue-100', sel: 'bg-blue-50', mio: 'bg-blue-500', enviar: 'bg-blue-500 hover:bg-blue-600', foco: 'focus:ring-blue-400', num: 'bg-blue-500' },
  2: { burbuja: 'bg-emerald-500 shadow-emerald-500/40', cabecera: 'bg-emerald-500', sub: 'text-emerald-100', sel: 'bg-emerald-50', mio: 'bg-emerald-500', enviar: 'bg-emerald-500 hover:bg-emerald-600', foco: 'focus:ring-emerald-400', num: 'bg-emerald-500' },
  3: { burbuja: 'bg-purple-500 shadow-purple-500/40', cabecera: 'bg-purple-500', sub: 'text-purple-100', sel: 'bg-purple-50', mio: 'bg-purple-500', enviar: 'bg-purple-500 hover:bg-purple-600', foco: 'focus:ring-purple-400', num: 'bg-purple-500' },
  4: { burbuja: 'bg-amber-500 shadow-amber-500/40', cabecera: 'bg-amber-500', sub: 'text-amber-100', sel: 'bg-amber-50', mio: 'bg-amber-500', enviar: 'bg-amber-500 hover:bg-amber-600', foco: 'focus:ring-amber-400', num: 'bg-amber-500' }
};
const estiloDe = (n) => ESTILO_LINEA[n] || ESTILO_LINEA[1];
const lineaDeChat = (c) => Number(c?.linea) || 1;

const formatearHora = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d)) return '';
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
};
const tituloChat = (c) => c.nombre_cliente || `+${c.telefono_cliente}`;
const inicialChat = (c) => (tituloChat(c).replace('+', '').trim().charAt(0) || '?').toUpperCase();

const ChipModo = ({ pausa, iaActiva }) => {
  if (pausa) return <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Humano</span>;
  if (iaActiva) return <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-600">IA</span>;
  return <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">Manual</span>;
};

const ChatWhatsAppCaja = ({ apiUrl, showAlert, sonar }) => {
  const [habilitado, setHabilitado] = useState(false);
  const [iaActiva, setIaActiva] = useState(false);
  const [chats, setChats] = useState([]);
  const [lineasInfo, setLineasInfo] = useState([]);
  const [lineaAbierta, setLineaAbierta] = useState(null); // null = panel cerrado
  const [noLeidos, setNoLeidos] = useState(0);
  const [chatId, setChatId] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cambiandoPausa, setCambiandoPausa] = useState(false);
  const [cerrandoId, setCerrandoId] = useState(null);

  const abierto = lineaAbierta !== null;

  const showAlertRef = useRef(showAlert);
  const sonarRef = useRef(sonar);
  sonarRef.current = sonar;
  const noLeidosPrevRef = useRef(null);
  const chatIdRef = useRef(null);
  const abiertoRef = useRef(false);
  const timerListaRef = useRef(null);
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => { showAlertRef.current = showAlert; });
  useEffect(() => { abiertoRef.current = abierto; }, [abierto]);
  const alerta = useCallback((t, m, tipo) => showAlertRef.current && showAlertRef.current(t, m, tipo), []);

  const cargarLista = useCallback(async () => {
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/chats`);
      if (!res.ok) {
        console.warn(`[ChatWhatsAppCaja] GET /omnichannel/chats respondió ${res.status}: las burbujas permanecen ocultas.`);
        setHabilitado(false);
        return;
      }
      const data = await res.json();
      if (!data.success) return;
      setHabilitado(!!data.habilitado);
      setIaActiva(!!data.ia_activa);
      setChats(Array.isArray(data.chats) ? data.chats : []);
      setLineasInfo(Array.isArray(data.lineas) ? data.lineas : []);
      const totalNoLeidos = Number(data.no_leidos) || 0;
      if (noLeidosPrevRef.current !== null && totalNoLeidos > noLeidosPrevRef.current && sonarRef.current) {
        sonarRef.current('mensaje');
      }
      noLeidosPrevRef.current = totalNoLeidos;
      setNoLeidos(totalNoLeidos);
    } catch (e) { /* ante fallo de red se conserva el último estado */ }
  }, [apiUrl]);

  const cargarDetalle = useCallback(async (id, silencioso = false) => {
    if (!silencioso) setCargandoDetalle(true);
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/chats/${id}`);
      const data = await res.json();
      if (res.ok && data.success) {
        if (chatIdRef.current === id) setDetalle(data.chat);
      } else if (!silencioso) {
        alerta('Chat no disponible', data.error || 'No se pudo abrir la conversación.', 'error');
      }
    } catch (e) {
      if (!silencioso) alerta('Error de red', 'No se pudo contactar al servidor.', 'error');
    } finally {
      if (!silencioso) setCargandoDetalle(false);
    }
  }, [apiUrl, alerta]);

  useEffect(() => {
    cargarLista();
    const t = setInterval(() => { if (!document.hidden) cargarLista(); }, 30000);
    return () => clearInterval(t);
  }, [cargarLista]);

  useEffect(() => {
    const handler = (e) => {
      const p = e.detail || {};
      clearTimeout(timerListaRef.current);
      timerListaRef.current = setTimeout(cargarLista, 400);
      if (p.chat_id && abiertoRef.current && chatIdRef.current === p.chat_id) cargarDetalle(p.chat_id, true);
      if (p.tipo === 'handoff' || p.tipo === 'ia_fallo') {
        try { new Audio('/campana.mp3').play().catch(() => {}); } catch (err) {}
        alerta(
          'Cliente esperando atención',
          p.tipo === 'handoff'
            ? 'Un cliente pidió hablar con una persona. Revisa el chat de WhatsApp.'
            : 'La IA no pudo responder un mensaje. Atiende ese chat manualmente.',
          'info'
        );
      }
    };
    window.addEventListener('omnichannel_actualizado', handler);
    return () => {
      window.removeEventListener('omnichannel_actualizado', handler);
      clearTimeout(timerListaRef.current);
    };
  }, [cargarLista, cargarDetalle, alerta]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [detalle?.mensajes?.length, chatId]);

  // Líneas con burbuja = líneas activas + cualquier línea que tenga chats abiertos
  const lineasVisibles = useMemo(() => {
    const set = new Set(lineasInfo.map(l => Number(l.linea)));
    chats.forEach(c => set.add(lineaDeChat(c)));
    if (set.size === 0) set.add(1);
    return [...set].filter(n => n >= 1 && n <= 4).sort((a, b) => a - b);
  }, [lineasInfo, chats]);

  const noLeidosPorLinea = useMemo(() => {
    const acc = {};
    chats.forEach(c => { acc[lineaDeChat(c)] = (acc[lineaDeChat(c)] || 0) + Number(c.no_leidos || 0); });
    return acc;
  }, [chats]);

  const chatsDeLinea = useMemo(
    () => chats.filter(c => lineaDeChat(c) === lineaAbierta),
    [chats, lineaAbierta]
  );

  const infoLineaAbierta = lineasInfo.find(l => Number(l.linea) === lineaAbierta) || null;
  const lineaCaida = !!infoLineaAbierta && infoLineaAbierta.estado !== 'conectado';
  const estilo = estiloDe(lineaAbierta || 1);

  const resetChat = () => {
    chatIdRef.current = null;
    setChatId(null);
    setDetalle(null);
    setTexto('');
  };

  const cerrarPanel = () => { setLineaAbierta(null); resetChat(); };

  const abrirLinea = (n) => {
    if (lineaAbierta === n) { cerrarPanel(); return; }
    resetChat();
    setLineaAbierta(n);
  };

  const abrirChat = (id) => {
    chatIdRef.current = id;
    setChatId(id);
    setDetalle(null);
    setTexto('');
    cargarDetalle(id).then(cargarLista);
  };

  const volverALista = () => {
    chatIdRef.current = null;
    setChatId(null);
    setDetalle(null);
  };

  const enviar = async (e) => {
    if (e) e.preventDefault();
    const t = texto.trim();
    if (!t || enviando || !chatId) return;
    setEnviando(true);
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/chats/${chatId}/mensajes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: t })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTexto('');
        if (textareaRef.current) textareaRef.current.style.height = 'auto';
        await cargarDetalle(chatId, true);
        cargarLista();
      } else {
        alerta(data.codigo === 'VENTANA_24H' ? 'Ventana de 24 h cerrada' : 'Mensaje no enviado', data.error || 'Intenta de nuevo.', 'error');
        if (data.codigo === 'VENTANA_24H') cargarDetalle(chatId, true);
      }
    } catch (err) {
      alerta('Error de red', 'No se pudo enviar el mensaje. Revisa tu conexión.', 'error');
    } finally {
      setEnviando(false);
    }
  };

  const cambiarPausa = async (pausa) => {
    if (!chatId || cambiandoPausa) return;
    setCambiandoPausa(true);
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/chats/${chatId}/pausa`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pausa })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setDetalle(prev => (prev ? { ...prev, pausa_ia: data.pausa_ia } : prev));
        cargarLista();
        alerta(
          data.pausa_ia ? 'Tienes el control' : 'Chat devuelto a la IA',
          data.pausa_ia ? 'La IA no responderá en este chat hasta que se la devuelvas.' : 'La IA retomará las próximas respuestas de este cliente.',
          'success'
        );
      } else {
        alerta('No se pudo cambiar', data.error || 'Intenta de nuevo.', 'error');
      }
    } catch (err) {
      alerta('Error de red', 'No se pudo contactar al servidor.', 'error');
    } finally {
      setCambiandoPausa(false);
    }
  };

  const cerrarChat = async (id) => {
    if (cerrandoId) return;
    setCerrandoId(id);
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/chats/${id}/cerrar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setChats(prev => prev.filter(c => c.id !== id));
        if (chatIdRef.current === id) volverALista();
        cargarLista();
      } else {
        alerta('No se pudo cerrar', data.error || 'Intenta de nuevo.', 'error');
      }
    } catch (err) {
      alerta('Error de red', 'No se pudo cerrar la conversación.', 'error');
    } finally {
      setCerrandoId(null);
    }
  };

  if (!habilitado) return null;

  const mensajes = detalle?.mensajes || [];
  const variasLineas = lineasVisibles.length > 1;

  return (
    <>
      {/* Burbujas: una por línea */}
      <div className={`fixed bottom-4 left-4 sm:bottom-6 sm:left-6 z-[45] gap-3 ${abierto ? 'hidden sm:flex' : 'flex'}`}>
        {lineasVisibles.map(n => {
          const e = estiloDe(n);
          const activa = lineaAbierta === n;
          const pendientes = noLeidosPorLinea[n] || 0;
          return (
            <button
              key={n}
              onClick={() => abrirLinea(n)}
              aria-label={`Chats de WhatsApp línea ${n}`}
              title={`Línea ${n}`}
              className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-full text-white shadow-2xl flex items-center justify-center hover:scale-105 active:scale-95 transition-all ${e.burbuja} ${activa ? 'ring-4 ring-white scale-105' : ''}`}
            >
              {activa ? <X size={26} /> : <MessageCircle size={28} />}
              {variasLineas && (
                <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white text-slate-700 text-[10px] font-black flex items-center justify-center border border-slate-200 shadow">
                  {n}
                </span>
              )}
              {!activa && pendientes > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-red-500 text-white text-[11px] font-black flex items-center justify-center border-2 border-white animate-pulse">
                  {pendientes > 9 ? '9+' : pendientes}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {abierto && (
        <div className="fixed inset-0 sm:inset-auto sm:bottom-24 sm:left-6 z-[60] sm:w-[880px] sm:max-w-[calc(100vw-3rem)] sm:h-[640px] sm:max-h-[calc(100vh-8rem)] bg-white sm:rounded-[28px] shadow-2xl sm:border border-slate-200 flex overflow-hidden animate-in slide-in-from-bottom-4 fade-in duration-300">

          {/* ───────── LISTA (solo esta línea) ───────── */}
          <aside className={`${chatId ? 'hidden sm:flex' : 'flex'} w-full sm:w-[320px] shrink-0 flex-col border-r border-slate-100 bg-white`}>
            <div className={`px-5 py-4 text-white flex items-center justify-between shrink-0 ${estilo.cabecera}`}>
              <div className="min-w-0">
                <p className="font-black text-lg leading-tight">
                  WhatsApp{variasLineas ? ` · Línea ${lineaAbierta}` : ''}
                </p>
                <p className={`text-[11px] font-bold uppercase tracking-wider truncate ${estilo.sub}`}>
                  {infoLineaAbierta?.numero ? `+${infoLineaAbierta.numero} · ` : ''}
                  {iaActiva ? 'IA activa' : 'Atención manual'}
                </p>
              </div>
              <button onClick={cerrarPanel} className="sm:hidden p-2 -mr-2 rounded-full hover:bg-white/20" aria-label="Cerrar">
                <X size={22} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-50">
              {chatsDeLinea.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-300 p-8 text-center">
                  <Inbox size={44} />
                  <p className="mt-3 text-sm font-bold text-slate-400">Sin conversaciones en esta línea</p>
                </div>
              ) : chatsDeLinea.map(c => (
                <div key={c.id} className={`flex items-center transition-colors ${chatId === c.id ? estilo.sel : 'hover:bg-slate-50'}`}>
                  <button
                    onClick={() => abrirChat(c.id)}
                    className="flex-1 min-w-0 text-left pl-4 pr-1 py-3 flex items-center gap-3 active:bg-slate-100"
                  >
                    <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 font-black flex items-center justify-center shrink-0">
                      {inicialChat(c)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-black text-slate-800 text-sm truncate">{tituloChat(c)}</p>
                        <span className="text-[10px] font-bold text-slate-400 shrink-0">{formatearHora(c.ultimo_mensaje)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-xs text-slate-500 truncate">
                          {c.ultimo_rol && c.ultimo_rol !== 'cliente' ? 'Tú: ' : ''}{c.ultimo_texto || '—'}
                        </p>
                        {Number(c.no_leidos) > 0 && (
                          <span className={`shrink-0 min-w-[20px] h-5 px-1.5 rounded-full text-white text-[10px] font-black flex items-center justify-center ${estilo.num}`}>{c.no_leidos}</span>
                        )}
                      </div>
                      <div className="mt-1"><ChipModo pausa={c.pausa_ia} iaActiva={iaActiva} /></div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => cerrarChat(c.id)}
                    disabled={cerrandoId === c.id}
                    title="Cerrar conversación"
                    aria-label="Cerrar conversación"
                    className="shrink-0 self-start mt-3 mr-2 p-1.5 rounded-full text-slate-300 hover:text-red-500 hover:bg-red-50 transition active:scale-90 disabled:opacity-40"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </aside>

          {/* ───────── CONVERSACIÓN ───────── */}
          <section className={`${chatId ? 'flex' : 'hidden sm:flex'} flex-1 min-w-0 flex-col bg-slate-50`}>
            {!chatId ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-300 p-8 text-center">
                <MessageCircle size={56} />
                <p className="mt-3 font-black text-slate-400">Selecciona una conversación</p>
                <button onClick={cerrarPanel} className="mt-6 text-xs font-bold text-slate-400 hover:text-slate-600 underline">Cerrar panel</button>
              </div>
            ) : (
              <>
                <div className="px-3 sm:px-5 py-3 bg-white border-b border-slate-100 flex items-center gap-3 shrink-0">
                  <button onClick={volverALista} className="sm:hidden p-2 -ml-1 rounded-full hover:bg-slate-100 text-slate-500" aria-label="Volver">
                    <ArrowLeft size={20} />
                  </button>
                  <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-500 font-black flex items-center justify-center shrink-0">
                    {detalle ? inicialChat(detalle) : <User size={18} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-black text-slate-800 text-sm truncate">{detalle ? tituloChat(detalle) : 'Cargando…'}</p>
                    {detalle && <p className="text-[11px] font-bold text-slate-400">+{detalle.telefono_cliente}</p>}
                  </div>
                  {detalle && (
                    detalle.pausa_ia ? (
                      <button onClick={() => cambiarPausa(false)} disabled={cambiandoPausa} className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition active:scale-95 disabled:opacity-50">
                        <Bot size={14} /> <span className="hidden sm:inline">Devolver a la IA</span><span className="sm:hidden">IA</span>
                      </button>
                    ) : (
                      <button onClick={() => cambiarPausa(true)} disabled={cambiandoPausa} className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-700 text-xs font-black transition active:scale-95 disabled:opacity-50">
                        <Hand size={14} /> <span className="hidden sm:inline">Tomar control</span><span className="sm:hidden">Tomar</span>
                      </button>
                    )
                  )}
                  <button onClick={cerrarPanel} className="hidden sm:block p-2 rounded-full hover:bg-slate-100 text-slate-400" aria-label="Cerrar">
                    <X size={18} />
                  </button>
                </div>

                {lineaCaida && (
                  <div className="px-4 py-2 bg-red-50 text-[11px] font-bold text-red-600 flex items-center gap-2">
                    <WifiOff size={14} /> La línea {lineaAbierta} está desconectada: no se podrán enviar mensajes hasta reconectarla.
                  </div>
                )}

                {detalle?.pausa_ia && !iaActiva && (
                  <div className="px-4 py-2 bg-slate-100 text-[11px] font-bold text-slate-500">
                    La IA está apagada en este negocio (Premium o IA de WhatsApp); este chat sigue en modo manual.
                  </div>
                )}

                <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-2">
                  {cargandoDetalle && !detalle ? (
                    <div className="h-full flex items-center justify-center text-slate-400"><Loader2 className="animate-spin" size={24} /></div>
                  ) : mensajes.map(m => {
                    const esCliente = m.rol === 'cliente';
                    const esIA = m.rol === 'ia';
                    return (
                      <div key={m.id} className={`flex ${esCliente ? 'justify-start' : 'justify-end'}`}>
                        <div className={`max-w-[82%] sm:max-w-[70%] px-3.5 py-2 rounded-2xl text-sm leading-snug shadow-sm ${
                          esCliente ? 'bg-white text-slate-700 border border-slate-200 rounded-bl-sm'
                          : esIA ? 'bg-indigo-50 text-indigo-900 border border-indigo-100 rounded-br-sm'
                          : `${estilo.mio} text-white rounded-br-sm`
                        }`}>
                          {esIA && <p className="text-[10px] font-black uppercase tracking-wider text-indigo-400 mb-0.5 flex items-center gap-1"><Bot size={11} /> IA</p>}
                          <p className="whitespace-pre-wrap break-words">{m.contenido}</p>
                          <p className={`text-[10px] mt-1 text-right font-bold ${esCliente ? 'text-slate-400' : esIA ? 'text-indigo-300' : 'text-white/70'}`}>
                            {m.error_envio ? 'No enviado · ' : ''}{formatearHora(m.ts)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {detalle && !detalle.ventana_abierta ? (
                  <div className="p-4 bg-amber-50 border-t border-amber-100 flex items-start gap-3 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    <Clock size={18} className="text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-800 font-medium leading-relaxed">
                      Pasaron más de 24 horas desde el último mensaje del cliente. WhatsApp solo permite escribirle con una plantilla aprobada. Podrás responder en cuanto el cliente escriba de nuevo.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={enviar} className="p-3 bg-white border-t border-slate-100 flex items-end gap-2 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <textarea
                      ref={textareaRef}
                      value={texto}
                      rows={1}
                      maxLength={2000}
                      disabled={!detalle || enviando}
                      placeholder={variasLineas ? `Respondiendo desde Línea ${lineaAbierta}…` : (detalle?.pausa_ia ? 'Escribe tu respuesta…' : 'Al responder, la IA se pausa en este chat…')}
                      onChange={(e) => {
                        setTexto(e.target.value);
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); }
                      }}
                      className={`flex-1 resize-none bg-slate-100 border border-slate-200 rounded-2xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 disabled:opacity-60 max-h-32 ${estilo.foco}`}
                    />
                    <button
                      type="submit"
                      disabled={!texto.trim() || enviando || !detalle || lineaCaida}
                      className={`text-white w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 disabled:opacity-40 ${estilo.enviar}`}
                      aria-label="Enviar"
                    >
                      {enviando ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                    </button>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
};

export default ChatWhatsAppCaja;