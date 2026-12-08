import React, { useState, useEffect } from 'react';
import MarcaIdentidad from './configuracion/MarcaIdentidad';
import PagosContacto from './configuracion/PagosContacto';
import BrandingGlobal from './configuracion/BrandingGlobal';
import PublicidadTV from './configuracion/PublicidadTV';
import TicketImpresion from './configuracion/TicketImpresion';
import CostosEnvio from './configuracion/CostosEnvio';
import NotificacionesWA from './configuracion/NotificacionesWA';
import GestorSeguridad from './configuracion/GestorSeguridad';
import GestorComedorPersonal from './configuracion/GestorComedorPersonal';
import GestorPoliticasVenta from './configuracion/GestorPoliticasVenta';
import GestorLogisticaMapas from './configuracion/GestorLogisticaMapas';
import GestorCorreos from './configuracion/GestorCorreos';
import AnimacionesKiosco from './configuracion/AnimacionesKiosco';
import AsistenteKioscoConfig from './configuracion/AsistenteKioscoConfig';
import GestorDatosEmpresa from './configuracion/GestorDatosEmpresa';
import GestorAvisoPrivacidad from './configuracion/GestorAvisoPrivacidad';
import { apiFetch } from '../../utils/apiFetch';

// 🗂️ Una pestaña por módulo. enFormulario = se guarda con el botón "Guardar Configuración".
const PESTANAS = [
  { id: 'marca', etiqueta: 'Marca y diseño', icono: '🎨', enFormulario: true },
  { id: 'seguridad', etiqueta: 'Seguridad', icono: '🔐', enFormulario: true },
  { id: 'ventas', etiqueta: 'Políticas de venta', icono: '🧾', enFormulario: true },
  { id: 'comedor', etiqueta: 'Comedor del personal', icono: '🍽️', enFormulario: true },
  { id: 'pagos', etiqueta: 'Pagos y contacto', icono: '💳', enFormulario: true },
  { id: 'correos', etiqueta: 'Correos', icono: '✉️', enFormulario: true },
  { id: 'tv', etiqueta: 'Pantalla TV', icono: '📺', enFormulario: true },
  { id: 'ticket', etiqueta: 'Ticket', icono: '🖨️', enFormulario: true },
  { id: 'envios', etiqueta: 'Envíos y mapas', icono: '🛵', enFormulario: true },
  { id: 'whatsapp', etiqueta: 'WhatsApp', icono: '💬', enFormulario: true },
  { id: 'animaciones', etiqueta: 'Animaciones Kiosco', icono: '🎬' },
  { id: 'asistente', etiqueta: 'Asistente IA', icono: '🤖' },
  { id: 'empresa', etiqueta: 'Datos de la empresa', icono: '🏢' },
  { id: 'aviso', etiqueta: 'Aviso de privacidad', icono: '🔏' }
];

const AdminConfiguracion = ({ configGlobal, setConfigGlobal, baseUrl, apiUrl, refrescarDatos, showAlert, showConfirm, puedeEditarAviso = false }) => {
  const [logoBlob, setLogoBlob] = useState(null);
  const [tvBlob1, setTvBlob1] = useState(null);
  const [tvBlob2, setTvBlob2] = useState(null);
  const [tvBlob3, setTvBlob3] = useState(null);
  const [tvVideoBlob, setTvVideoBlob] = useState(null);
  const [tarifasEnvio, setTarifasEnvio] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pestana, setPestana] = useState('marca');
  const esFormulario = PESTANAS.find(p => p.id === pestana)?.enFormulario === true;
  const ver = (id) => (pestana === id ? 'space-y-8' : 'hidden');

  useEffect(() => {
    if (configGlobal.tarifas_envio) {
      try {
        const parsed = typeof configGlobal.tarifas_envio === 'string' ? JSON.parse(configGlobal.tarifas_envio) : configGlobal.tarifas_envio;
        setTarifasEnvio(Array.isArray(parsed) ? parsed : []);
      } catch (e) {
        setTarifasEnvio([]);
      }
    }
  }, [configGlobal.tarifas_envio]);

  const getImageUrl = (url) => {
    if (!url) return '';
    if (url.includes('cloudinary.com')) {
      const parts = url.split('res.cloudinary.com/');
      return `https://res.cloudinary.com/${parts[1]}`;
    }
    if (url.startsWith('http')) return url;
    return `${baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  const parseArraySeguro = (val) => {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') {
      try { return JSON.parse(val || '[]'); } catch(e) { return []; }
    }
    return [];
  };

  const guardarConfiguracion = async (e) => {
    e.preventDefault();
    if(isSubmitting) return;
    setIsSubmitting(true);
    const formData = new FormData();

    // 👇 1. AGREGAMOS LAS MATRICES FALTANTES A LA LISTA DE EXCLUSIÓN
    const llavesManuales = [
      'tarifas_envio', 'comedor_clasif_bebidas', 'comedor_clasif_platillos',
      'bloqueo_caja_activo', 'bloqueo_caja_segundos', 'comedor_limite', 'matriz_limpieza',
      'cocina_en_caja_activa', 'horarios_semana', 'politicas_sustitucion',
      'ticket_impresion_activa', 'ticket_modo_impresion', 'ticket_domicilio', 'ticket_mensaje_final', 'ticket_firma_sistema', 'ticket_impresora_ip', 'ticket_impresora_puerto', 'ticket_impresora_parzibyte',
      'matriz_observaciones', 'calendario_anual' // <-- AÑADIDAS
    ];

    Object.keys(configGlobal).forEach(key => {
      if (!llavesManuales.includes(key)) {
        let val = configGlobal[key];
        if (val === null || val === undefined) val = '';
        formData.append(key, val);
      }
    });

    formData.append('tarifas_envio', JSON.stringify(tarifasEnvio));
    const isBloqueoActivo = configGlobal.bloqueo_caja_activo === true || configGlobal.bloqueo_caja_activo === 'true';
    const isCocinaActiva = configGlobal.cocina_en_caja_activa === true || configGlobal.cocina_en_caja_activa === 'true';
    formData.append('bloqueo_caja_activo', isBloqueoActivo ? 'true' : 'false');
    formData.append('bloqueo_caja_segundos', configGlobal.bloqueo_caja_segundos || 30);
    formData.append('cocina_en_caja_activa', isCocinaActiva ? 'true' : 'false');
    formData.append('comedor_limite', configGlobal.comedor_limite || 'ambos');
    formData.append('comedor_clasif_bebidas', JSON.stringify(parseArraySeguro(configGlobal.comedor_clasif_bebidas)));
    formData.append('comedor_clasif_platillos', JSON.stringify(parseArraySeguro(configGlobal.comedor_clasif_platillos)));

    let horSem = configGlobal.horarios_semana || '{}';
    if (horSem === '') horSem = '{}';
    formData.append('horarios_semana', typeof horSem === 'string' ? horSem : JSON.stringify(horSem));

    let polSustitucion = configGlobal.politicas_sustitucion || '{}';
    if (polSustitucion === '') polSustitucion = '{}';
    formData.append('politicas_sustitucion', typeof polSustitucion === 'string' ? polSustitucion : JSON.stringify(polSustitucion));

    // 👇 2. INYECCIÓN MANUAL ESTRICTA DE LAS MATRICES
    let matLimp = configGlobal.matriz_limpieza || '{}';
    if (matLimp === '') matLimp = '{}';
    formData.append('matriz_limpieza', typeof matLimp === 'string' ? matLimp : JSON.stringify(matLimp));

    let matObs = configGlobal.matriz_observaciones || '{}';
    if (matObs === '') matObs = '{}';
    formData.append('matriz_observaciones', typeof matObs === 'string' ? matObs : JSON.stringify(matObs));

    let calAnual = configGlobal.calendario_anual || '{}';
    if (calAnual === '') calAnual = '{}';
    formData.append('calendario_anual', typeof calAnual === 'string' ? calAnual : JSON.stringify(calAnual));
    // -------------------------------------------------------------

    const isTicketActivo = configGlobal.ticket_impresion_activa === true || configGlobal.ticket_impresion_activa === 'true';
    formData.append('ticket_impresion_activa', isTicketActivo ? 'true' : 'false');
    formData.append('ticket_modo_impresion', configGlobal.ticket_modo_impresion || 'pdf');
    formData.append('ticket_domicilio', configGlobal.ticket_domicilio || '');
    formData.append('ticket_mensaje_final', configGlobal.ticket_mensaje_final || '');
    formData.append('ticket_firma_sistema', configGlobal.ticket_firma_sistema !== undefined ? configGlobal.ticket_firma_sistema : 'Powered by MiSistemaPOS');

    formData.append('ticket_impresora_ip', configGlobal.ticket_impresora_ip || '192.168.1.100');
    formData.append('ticket_impresora_puerto', configGlobal.ticket_impresora_puerto || '9100');
    formData.append('ticket_impresora_parzibyte', configGlobal.ticket_impresora_parzibyte || '');

    if (logoBlob) formData.append('logo', logoBlob);
    if (tvBlob1) formData.append('tv_imagen_1', tvBlob1);
    if (tvBlob2) formData.append('tv_imagen_2', tvBlob2);
    if (tvBlob3) formData.append('tv_imagen_3', tvBlob3);
    if (tvVideoBlob) formData.append('tv_video', tvVideoBlob);

    try {
      //console.log('🚩 [guardarConfiguracion] Disparando PUT a:', `${apiUrl}/configuracion`);
      //console.log('🚩 [guardarConfiguracion] Contenido del FormData:');
      for (let pair of formData.entries()) {
        console.log('   ', pair[0], '=', pair[1]);
      }

      const res = await apiFetch(`${apiUrl}/configuracion`, { method: 'PUT', body: formData });

      //console.log('🚩 [guardarConfiguracion] Respuesta recibida. Status:', res.status);

      if (res.ok) {
        showAlert("¡Éxito!", "Configuración actualizada correctamente.", "success");
        setLogoBlob(null); setTvBlob1(null); setTvBlob2(null); setTvBlob3(null); setTvVideoBlob(null);
        refrescarDatos();
      } else {
        //const dataError = await res.json().catch(() => null);
        //console.error('🚩 [guardarConfiguracion] Backend respondió con error:', dataError);
        showAlert("Error", "No se pudo guardar la configuración.", "error");
      }
    } catch (error) {
      //console.error('🚩 [guardarConfiguracion] EXCEPCIÓN (el fetch nunca completó):', error);
      showAlert("Error", "Error de conexión con el servidor.", "error");
    }
    setIsSubmitting(false);
  };

  const restablecerBranding = () => {
    showConfirm("Restablecer Diseño", "¿Deseas borrar toda la configuración visual y volver a los valores de fábrica?", () => {
      setConfigGlobal({
        ...configGlobal,
        color_primario: '#2563eb', color_secundario: '#10b981', color_fondo: '#f1f5f9',
        color_fondo_tarjetas: '#ffffff', color_texto_principal: '#1e293b', color_texto_secundario: '#64748b',
        fuente_titulos: 'system-ui, sans-serif', fuente_textos: 'system-ui, sans-serif',
        kiosco_mensaje: '¿Qué se te antoja hoy?', color_texto_kiosco: '#1e293b',
        modo_oscuro_preferencia: 'automatico',
        tv_msg_cola: 'EN COLA', tv_msg_progreso: 'PREPARANDO', tv_msg_listo: '¡LISTOS!',
        tv_carrusel_activo: false, tv_carrusel_segundos: 10,
        mensaje_cierre: 'El negocio se encuentra cerrado temporalmente.',
        ticket_impresion_activa: false, ticket_modo_impresion: 'pdf', ticket_domicilio: '',
        ticket_mensaje_final: '¡Gracias por su preferencia!', ticket_firma_sistema: 'Powered by MiSistemaPOS',
        ticket_impresora_ip: '192.168.1.100', ticket_impresora_puerto: '9100', ticket_impresora_parzibyte: '',
        mensaje_envio: 'El costo de envío se calculará según tu zona.',
        bloqueo_caja_activo: false, bloqueo_caja_segundos: 30,
        cocina_en_caja_activa: false,
        comedor_limite: 'ambos', comedor_clasif_bebidas: '[]', comedor_clasif_platillos: '[]',
        politicas_sustitucion: { activa: false, modalidad: 'proporcional', tarifa_fija: 0 }
      });
      setTarifasEnvio([]);
      setTvVideoBlob(null);
      showAlert("Restablecido", "Diseño vuelto a valores predeterminados. Recuerda guardar cambios.", "info");
    });
  };

  return (
    <div className="w-full max-w-screen-2xl mx-auto space-y-6 pb-12 animate-in fade-in px-4">
      <h2 className="text-2xl md:text-3xl font-black text-slate-800 tracking-tight">Configuración</h2>

      {/* 🗂️ Barra de módulos: deslizable en celular, en varias líneas en escritorio */}
      <nav className="sticky top-0 z-20 -mx-4 px-4 py-3 bg-slate-50/90 backdrop-blur-md border-b border-slate-200/60">
        <div className="flex gap-2 overflow-x-auto md:flex-wrap pb-1">
          {PESTANAS.map(p => (
            <button key={p.id} type="button" onClick={() => setPestana(p.id)}
              className={`shrink-0 px-4 py-2.5 rounded-2xl text-sm font-black whitespace-nowrap transition active:scale-95 ${pestana === p.id ? 'bg-slate-900 text-white shadow-lg' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'}`}>
              <span className="mr-1">{p.icono}</span>{p.etiqueta}
            </button>
          ))}
        </div>
      </nav>

      {/* Formulario general: siempre montado, solo se muestra la sección activa */}
      <form onSubmit={guardarConfiguracion} className={esFormulario ? 'bg-white p-4 md:p-8 rounded-[32px] shadow-sm border border-slate-200 space-y-8' : 'hidden'}>
        <div className={ver('marca')}>
          <MarcaIdentidad configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} logoBlob={logoBlob} setLogoBlob={setLogoBlob} isSubmitting={isSubmitting} getImageUrl={getImageUrl} />
          <BrandingGlobal configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} />
        </div>
        <div className={ver('seguridad')}><GestorSeguridad configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} /></div>
        <div className={ver('ventas')}><GestorPoliticasVenta configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} /></div>
        <div className={ver('comedor')}><GestorComedorPersonal configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} apiUrl={apiUrl} /></div>
        <div className={ver('pagos')}><PagosContacto configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} /></div>
        <div className={ver('correos')}><GestorCorreos configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} /></div>
        <div className={ver('tv')}>
          <PublicidadTV configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} tvBlob1={tvBlob1} setTvBlob1={setTvBlob1} tvBlob2={tvBlob2} setTvBlob2={setTvBlob2} tvBlob3={tvBlob3} setTvBlob3={setTvBlob3} tvVideoBlob={tvVideoBlob} setTvVideoBlob={setTvVideoBlob} isSubmitting={isSubmitting} getImageUrl={getImageUrl} showAlert={showAlert} />
        </div>
        <div className={ver('ticket')}><TicketImpresion configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} apiUrl={apiUrl} /></div>
        <div className={ver('envios')}>
          <CostosEnvio configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} tarifasEnvio={tarifasEnvio} setTarifasEnvio={setTarifasEnvio} isSubmitting={isSubmitting} />
          <GestorLogisticaMapas configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} />
        </div>
        <div className={ver('whatsapp')}><NotificacionesWA configGlobal={configGlobal} setConfigGlobal={setConfigGlobal} isSubmitting={isSubmitting} apiUrl={apiUrl} /></div>

        <div className="flex flex-col md:flex-row items-center justify-between pt-6 border-t border-slate-100 gap-4">
          <button disabled={isSubmitting} type="button" onClick={restablecerBranding} className="w-full md:w-auto px-6 py-4 rounded-2xl font-bold text-slate-500 hover:bg-slate-100 border border-slate-200 transition disabled:opacity-50">↺ Restablecer Diseño</button>
          <div className="w-full md:w-auto flex flex-col items-center md:items-end gap-1">
            <button disabled={isSubmitting} type="submit" className="w-full md:w-auto bg-blue-600 hover:bg-blue-700 text-white px-8 py-4 rounded-2xl font-black text-lg shadow-lg shadow-blue-500/30 transition disabled:opacity-50 active:scale-95 flex justify-center items-center gap-2">
              {isSubmitting ? 'Guardando...' : 'Guardar Configuración'}
            </button>
            <p className="text-[11px] font-bold text-slate-400">Guarda los cambios de todas las pestañas del formulario.</p>
          </div>
        </div>
      </form>

      {/* Módulos independientes: guardan por su cuenta y se cargan solo al abrirlos */}
      {pestana === 'animaciones' && <AnimacionesKiosco apiUrl={apiUrl} showAlert={showAlert} showConfirm={showConfirm} />}
      {pestana === 'asistente' && <AsistenteKioscoConfig apiUrl={apiUrl} showAlert={showAlert} showConfirm={showConfirm} />}
      {pestana === 'empresa' && <GestorDatosEmpresa apiUrl={apiUrl} showAlert={showAlert} showConfirm={showConfirm} />}
      {puedeEditarAviso && ( pestana === 'aviso' && <GestorAvisoPrivacidad apiUrl={apiUrl} showAlert={showAlert} showConfirm={showConfirm} /> )}
    </div>
  );
};

export default AdminConfiguracion;