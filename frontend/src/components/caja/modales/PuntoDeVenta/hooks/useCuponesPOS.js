// front/src/components/caja/modales/PuntoDeVenta/hooks/useCuponesPOS.js
import { useState, useCallback } from 'react';
import { apiFetch } from '../../../../../utils/apiFetch';

const MSG_VACIO = { texto: '', tipo: '' };
// Misma limpieza que hace el servidor (mayúsculas y sin espacios)
const normalizarCodigo = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');

export const useCuponesPOS = ({ apiUrl, deshabilitado = false }) => {
  const [cuponInput, setCuponInputCrudo] = useState('');
  const [cuponActivo, setCuponActivo] = useState(null);
  const [msgCupon, setMsgCupon] = useState(MSG_VACIO);
  const [descuentoCuponDinero, setDescuentoCuponDinero] = useState(0);
  const [validandoCupon, setValidandoCupon] = useState(false);

  const cambiarCuponInput = useCallback((valor) => {
    setCuponInputCrudo(String(valor || '').toUpperCase());
    setMsgCupon(MSG_VACIO);
  }, []);

  // El servidor decide: existe, activo, vigente y con usos disponibles
  const aplicarCupon = useCallback(async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const codigo = normalizarCodigo(cuponInput);
    if (!codigo || validandoCupon || deshabilitado || cuponActivo) return;

    setValidandoCupon(true);
    setMsgCupon({ texto: 'Verificando...', tipo: 'info' });
    try {
      const res = await apiFetch(`${apiUrl}/cupones/validar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCuponActivo(null);
        setMsgCupon({ texto: data.error || 'Cupón no válido.', tipo: 'error' });
        return;
      }
      setCuponActivo(data);
      setMsgCupon({
        texto: `¡Aplicado! -${data.tipo === 'porcentaje' ? `${data.valor}%` : `$${data.valor}`}`,
        tipo: 'success'
      });
    } catch (err) {
      setMsgCupon({ texto: 'Error de red.', tipo: 'error' });
    } finally {
      setValidandoCupon(false);
    }
  }, [apiUrl, cuponInput, validandoCupon, deshabilitado, cuponActivo]);

  const quitarCupon = useCallback(() => {
    setCuponActivo(null);
    setCuponInputCrudo('');
    setMsgCupon(MSG_VACIO);
    setDescuentoCuponDinero(0);
  }, []);

  return {
    cuponInput, cambiarCuponInput,
    cuponActivo, setCuponActivo,
    msgCupon,
    descuentoCuponDinero, setDescuentoCuponDinero,
    validandoCupon,
    aplicarCupon, quitarCupon
  };
};