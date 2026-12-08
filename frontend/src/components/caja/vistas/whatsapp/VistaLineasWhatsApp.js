import React from 'react';
import BaileysVinculacion from '../../../admin/ia/BaileysVinculacion';

// Solo da de alta las líneas: no muestra llaves, proveedores ni ajustes de IA.
const VistaLineasWhatsApp = ({ apiUrl, setAlertaCaja }) => {
  const showAlert = (titulo, mensaje, tipo) => {
    if (!setAlertaCaja) return;
    setAlertaCaja({ titulo, mensaje, tipo });
    setTimeout(() => setAlertaCaja(null), 4000);
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 pb-12 animate-in fade-in">
      <div>
        <span className="text-[10px] font-black bg-green-50 text-green-700 border border-green-200 px-3 py-1 rounded-full uppercase tracking-widest">
          Canal WhatsApp
        </span>
        <h1 className="text-2xl md:text-3xl font-black text-slate-900 mt-2 tracking-tight">Líneas de WhatsApp</h1>
        <p className="text-slate-500 text-xs md:text-sm font-medium mt-1">
          Vincula los números del negocio con código QR o con código de 8 dígitos.
        </p>
      </div>
      <BaileysVinculacion apiUrl={apiUrl} showAlert={showAlert} />
    </div>
  );
};

export default VistaLineasWhatsApp;