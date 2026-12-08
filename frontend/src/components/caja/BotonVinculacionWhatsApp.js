import React, { useState, useEffect, useCallback } from 'react';
import { QrCode, X } from 'lucide-react';
import { apiFetch } from '../../utils/apiFetch';
import BaileysVinculacion from '../admin/ia/BaileysVinculacion'; // ⚠️ AJUSTA ESTA RUTA

// 📱 Vinculación de líneas desde Caja. Solo aparece si el SERVIDOR dice que la empresa es elegible.
const BotonVinculacionWhatsApp = ({ apiUrl, showAlert }) => {
  const [elegible, setElegible] = useState(false);
  const [esAdmin, setEsAdmin] = useState(false);
  const [abierto, setAbierto] = useState(false);

  const revisar = useCallback(async () => {
    if (document.hidden) return;
    try {
      const res = await apiFetch(`${apiUrl}/omnichannel/baileys/elegibilidad?t=${Date.now()}`);
      if (!res.ok) { setElegible(false); return; }
      const data = await res.json();
      setElegible(data?.puede_vincular === true);
      setEsAdmin(data?.es_admin === true);
      if (data?.puede_vincular !== true) setAbierto(false); // si el admin apaga un filtro, se cierra solo
    } catch (e) { /* conserva el último estado conocido */ }
  }, [apiUrl]);

  useEffect(() => {
    revisar();
    const t = setInterval(revisar, 30000);
    document.addEventListener('visibilitychange', revisar);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', revisar); };
  }, [revisar]);

  if (!elegible) return null;

  return (
    <>
      <button
        onClick={() => setAbierto(true)}
        className="bg-green-50 hover:bg-green-100 text-green-700 px-3 md:px-4 py-2.5 md:py-3 rounded-2xl font-black text-xs md:text-sm transition-all flex items-center gap-2 active:scale-95 border border-green-200 shrink-0"
        title="Vincular líneas de WhatsApp"
      >
        <QrCode size={18} /> <span className="hidden sm:inline">Líneas WA</span>
      </button>

      {abierto && (
        <div className="fixed inset-0 z-[9998] bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200">
          <div className="bg-slate-50 w-full sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-[32px] sm:rounded-[40px] shadow-2xl p-4 sm:p-6 relative custom-scrollbar">
            <button
              onClick={() => setAbierto(false)}
              className="absolute top-4 right-4 z-10 bg-white text-slate-500 hover:text-slate-800 p-2 rounded-full shadow-sm border border-slate-200 transition active:scale-95"
              title="Cerrar"
            >
              <X size={20} />
            </button>
            <BaileysVinculacion apiUrl={apiUrl} showAlert={showAlert} permitirDesvincular={esAdmin} />
          </div>
        </div>
      )}
    </>
  );
};

export default BotonVinculacionWhatsApp;