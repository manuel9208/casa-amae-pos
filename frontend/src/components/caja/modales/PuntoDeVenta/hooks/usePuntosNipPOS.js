// front/src/components/caja/modales/PuntoDeVenta/hooks/usePuntosNipPOS.js
import { useState, useMemo, useCallback, useEffect } from 'react';
import { apiFetch } from '../../../../../utils/apiFetch';
import { calcularCanjeCarrito, calcularDescuentoPuntos, puntosParaDescuento } from '../utils/puntosCanje';

const esVerdadero = (v, porDefecto = true) =>
  v === undefined || v === null || v === '' ? porDefecto : (v === true || String(v) === 'true');

export const usePuntosNipPOS = ({
  apiUrl, clienteAsignado, carrito, productos, clasificaciones, configGlobal,
  montoMaximo // opcional: tope extra (ej. total después del cupón). Lo pasa el hook de totales.
}) => {
  const [descuentoPuntosPuntosFisicos, setDescuentoPuntosPuntosFisicos] = useState(0);
  const [modalNip, setModalNip] = useState(false);
  const [nipInput, setNipInputCrudo] = useState('');
  const [errorNip, setErrorNip] = useState('');
  const [verificandoNip, setVerificandoNip] = useState(false);
  const [tokenCanje, setTokenCanje] = useState(null); // constancia firmada de que el cliente dio su NIP

  const valorPeso = Number(configGlobal?.puntos_valor_peso) || 1;
  const puntosCanjeActivo = esVerdadero(configGlobal?.puntos_canje_activo, true);
  const saldoCliente = Number(clienteAsignado?.puntos) || 0;

  const { subtotalCanjeable, itemsCanjeables, itemsNoCanjeables } = useMemo(
    () => calcularCanjeCarrito(carrito, productos, clasificaciones),
    [carrito, productos, clasificaciones]
  );

  const hayCarrito = Array.isArray(carrito) && carrito.length > 0;
  const bloqueoPuntosActivo = hayCarrito && subtotalCanjeable <= 0;
  const canjeParcialActivo = hayCarrito && !bloqueoPuntosActivo && itemsNoCanjeables.length > 0;

  const tope = montoMaximo !== undefined && montoMaximo !== null
    ? Math.min(subtotalCanjeable, Number(montoMaximo) || 0)
    : subtotalCanjeable;

  const descuentoPuntosDinero = useMemo(
    () => calcularDescuentoPuntos({ puntos: descuentoPuntosPuntosFisicos, valorPeso, tope }),
    [descuentoPuntosPuntosFisicos, valorPeso, tope]
  );
  const puntosACanjear = puntosParaDescuento(descuentoPuntosDinero, valorPeso);

  const limpiarNip = useCallback(() => { setNipInputCrudo(''); setErrorNip(''); }, []);

  const quitarPuntos = useCallback(() => {
    setDescuentoPuntosPuntosFisicos(0);
    setTokenCanje(null);
  }, []);

  // Cambio de cliente: nunca se arrastran puntos ni constancia del anterior
  useEffect(() => {
    setDescuentoPuntosPuntosFisicos(0);
    setTokenCanje(null);
    setModalNip(false);
    setNipInputCrudo('');
    setErrorNip('');
  }, [clienteAsignado?.id]);

  // 🛡️ El botón "Canjear" SOLO abre el NIP; nunca aplica puntos directo
  const solicitarCanje = useCallback(() => {
    if (!puntosCanjeActivo || bloqueoPuntosActivo || !clienteAsignado?.id || saldoCliente <= 0) return;
    limpiarNip();
    setModalNip(true);
  }, [puntosCanjeActivo, bloqueoPuntosActivo, clienteAsignado?.id, saldoCliente, limpiarNip]);

  const cambiarNipInput = useCallback((valor) => {
    setNipInputCrudo(String(valor || '').replace(/\D/g, '').slice(0, 4));
    setErrorNip('');
  }, []);

  const verificarNip = useCallback(async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (verificandoNip || !clienteAsignado?.id) return;
    if (nipInput.length !== 4) { setErrorNip('Ingresa 4 dígitos.'); return; }

    setVerificandoNip(true);
    try {
      const res = await apiFetch(`${apiUrl}/clientes/verificar-nip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cliente_id: clienteAsignado.id, nip: nipInput })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDescuentoPuntosPuntosFisicos(saldoCliente);
        setTokenCanje(data.token_canje || null);
        setModalNip(false);
        limpiarNip();
      } else {
        setErrorNip(data.error || 'NIP Incorrecto.');
        setNipInputCrudo('');
      }
    } catch (err) {
      setErrorNip('Error de red.');
    } finally {
      setVerificandoNip(false);
    }
  }, [apiUrl, clienteAsignado?.id, nipInput, saldoCliente, verificandoNip, limpiarNip]);

  // 🛡️ Cancelar cierra el modal SIN aplicar puntos
  const cancelarNip = useCallback(() => {
    setModalNip(false);
    limpiarNip();
  }, [limpiarNip]);

  return {
    puntosCanjeActivo, bloqueoPuntosActivo, canjeParcialActivo,
    subtotalCanjeable, itemsCanjeables, itemsNoCanjeables,
    saldoCliente, valorPeso,
    descuentoPuntosPuntosFisicos, descuentoPuntosDinero, puntosACanjear, tokenCanje,
    modalNip, nipInput, errorNip, verificandoNip,
    solicitarCanje, cambiarNipInput, verificarNip, cancelarNip, quitarPuntos
  };
};