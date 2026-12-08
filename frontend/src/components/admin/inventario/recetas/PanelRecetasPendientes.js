import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { apiFetch } from '../../../../utils/apiFetch';

const ETIQUETAS = { producto: 'Platillo', sub_receta: 'Base', ingrediente: 'Extra' };

// Lista de recetas por aprobar. El servidor decide quién puede aprobar (admin/gerente).
const PanelRecetasPendientes = ({ apiUrl, showAlert, claveRefresco }) => {
  const [items, setItems] = useState([]);
  const [abierto, setAbierto] = useState(false);
  const [confirmando, setConfirmando] = useState(null);
  const [procesando, setProcesando] = useState(null);

  const cargar = useCallback(async () => {
    try {
      const res = await apiFetch(`${apiUrl}/recetas/pendientes`);
      if (!res.ok) return;
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (e) { /* informativo: si falla, no estorba */ }
  }, [apiUrl]);

  useEffect(() => { cargar(); }, [cargar, claveRefresco]);

  useEffect(() => {
    const intervalo = setInterval(cargar, 30000);
    const alCambiar = () => cargar();
    window.addEventListener('receta_estado_cambiado', alCambiar);
    return () => { clearInterval(intervalo); window.removeEventListener('receta_estado_cambiado', alCambiar); };
  }, [cargar]);

  const aprobar = async (item) => {
    const clave = `${item.tipo}_${item.id}`;
    if (confirmando !== clave) { setConfirmando(clave); return; } // primer toque: pide confirmar
    setProcesando(clave);
    try {
      const res = await apiFetch(`${apiUrl}/recetas/aprobar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: item.tipo, id: item.id })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (showAlert) showAlert('Receta aprobada', `"${item.nombre}" ya quedó validada.`, 'success');
        window.dispatchEvent(new CustomEvent('receta_estado_cambiado'));
      } else if (showAlert) {
        showAlert('No se pudo aprobar', data.error || 'Intenta de nuevo.', 'error');
      }
    } catch (e) {
      if (showAlert) showAlert('Error', 'Problema de conexión.', 'error');
    } finally {
      setProcesando(null);
      setConfirmando(null);
    }
  };

  if (items.length === 0) return null;

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-[28px] p-4 md:p-6 shadow-sm animate-in fade-in">
      <button onClick={() => setAbierto(!abierto)} className="w-full flex items-center justify-between gap-3 text-left">
        <span className="flex items-center gap-3">
          <span className="p-2.5 bg-amber-100 text-amber-700 rounded-2xl"><ClipboardCheck size={20} /></span>
          <span>
            <span className="block font-black text-amber-900 text-sm md:text-base">Recetas por aprobar</span>
            <span className="block text-xs font-bold text-amber-700">{items.length} con cambios sin validar</span>
          </span>
        </span>
        {abierto ? <ChevronUp className="text-amber-700" /> : <ChevronDown className="text-amber-700" />}
      </button>

      {abierto && (
        <ul className="mt-4 space-y-2 max-h-80 overflow-y-auto">
          {items.map(item => {
            const clave = `${item.tipo}_${item.id}`;
            const pidiendoConfirmacion = confirmando === clave;
            return (
              <li key={clave} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-amber-100">
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 truncate">{item.nombre}</p>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                    {ETIQUETAS[item.tipo] || item.tipo}{item.editado_en ? ` · ${new Date(item.editado_en).toLocaleString()}` : ''}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  {pidiendoConfirmacion && (
                    <button onClick={() => setConfirmando(null)} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-600 font-black text-xs active:scale-95 transition">
                      Cancelar
                    </button>
                  )}
                  <button
                    disabled={procesando === clave}
                    onClick={() => aprobar(item)}
                    className={`px-4 py-2 rounded-xl font-black text-xs active:scale-95 transition disabled:opacity-50 ${pidiendoConfirmacion ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}
                  >
                    {procesando === clave ? 'Aprobando…' : pidiendoConfirmacion ? 'Confirmar' : 'Aprobar'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default PanelRecetasPendientes;