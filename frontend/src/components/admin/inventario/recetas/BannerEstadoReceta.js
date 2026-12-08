import React, { useCallback, useEffect, useState } from 'react';
import { Clock, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../../../utils/apiFetch';

// Muestra si la receta abierta está pendiente de aprobación o ya validada.
const BannerEstadoReceta = ({ apiUrl, tipo, id, claveRefresco }) => {
  const [info, setInfo] = useState(null);

  const cargar = useCallback(async () => {
    if (!tipo || !id) { setInfo(null); return; }
    try {
      const res = await apiFetch(`${apiUrl}/recetas/estado/${tipo}/${id}`);
      setInfo(res.ok ? await res.json() : null);
    } catch (e) {
      setInfo(null);
    }
  }, [apiUrl, tipo, id]);

  useEffect(() => { cargar(); }, [cargar, claveRefresco]);

  useEffect(() => {
    const alCambiar = () => cargar();
    window.addEventListener('receta_estado_cambiado', alCambiar);
    return () => window.removeEventListener('receta_estado_cambiado', alCambiar);
  }, [cargar]);

  if (!info || !info.estado) return null;
  const pendiente = info.estado === 'pendiente';
  const fecha = info.aprobado_en ? new Date(info.aprobado_en).toLocaleDateString() : '';

  return (
    <div className={`mt-6 flex items-start gap-3 p-4 rounded-2xl border animate-in fade-in ${pendiente ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
      {pendiente ? <Clock size={20} className="shrink-0 mt-0.5" /> : <CheckCircle2 size={20} className="shrink-0 mt-0.5" />}
      <div className="min-w-0">
        <p className="font-black text-sm">{pendiente ? 'Pendiente de aprobación' : 'Receta aprobada'}</p>
        <p className="text-xs font-bold opacity-80 leading-snug">
          {pendiente
            ? 'Hubo cambios en esta receta. El inventario ya se descuenta con ella; falta que el administrador la valide.'
            : `Validada por el administrador${fecha ? ` el ${fecha}` : ''}.`}
        </p>
      </div>
    </div>
  );
};

export default BannerEstadoReceta;