// src/components/caja/hooks/useTurnoGastos.js
import { useState, useEffect, useCallback, useMemo } from 'react';
import { apiFetch } from '../../../utils/apiFetch';
import { enviarJson, leerJsonSeguro, leerErrorSeguro, errorNegocio } from '../utils/cajaHttp';

const leerFondosGuardados = (clave, claveAnterior) => {
  try {
    const guardado = localStorage.getItem(clave) ?? localStorage.getItem(claveAnterior);
    const datos = guardado ? JSON.parse(guardado) : {};
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? datos : {};
  } catch (e) {
    return {};
  }
};

export const useTurnoGastos = ({
  apiUrl, hoyStr, empresaSlug, operadorActual, gastosDia,
  cargarDataDinamica, mostrarAlertaCaja, isSubmitting, setIsSubmitting
}) => {
  const [fondoCaja, setFondoCaja] = useState(null);
  const [inputFondo, setInputFondo] = useState('');
  const [turnoActivo, setTurnoActivo] = useState(null);

  const [modalCompraRapida, setModalCompraRapida] = useState(false);
  const [modalMermas, setModalMermas] = useState(false);
  const [insumoComprar, setInsumoComprar] = useState(null);
  const [paquetesComprados, setPaquetesComprados] = useState('');

  const operadorId = operadorActual?.id;

  // 1. Detección del turno abierto del operador
  const detectarTurno = useCallback(async () => {
    if (!operadorId || !apiUrl) return;
    try {
      const res = await apiFetch(`${apiUrl}/cortes/historial?fecha=${hoyStr}&completo=true&t=${Date.now()}`);
      const data = await leerJsonSeguro(res);
      if (data === null) return; // error de red/servidor: NO se cierra el turno en pantalla

      const cortes = Array.isArray(data) ? data : (data && data.id ? [data] : []);
      const mios = cortes
        .filter((c) => Number(c.usuario_id) === Number(operadorId))
        .sort((a, b) => Number(a.id) - Number(b.id));
      const ultimo = mios[mios.length - 1];

      if (ultimo && ultimo.turno_cerrado === false && ultimo.fondo_inicial !== null) {
        setFondoCaja(Number(ultimo.fondo_inicial));
        setTurnoActivo(ultimo);
      } else {
        setFondoCaja(null);
        setTurnoActivo(null);
      }
    } catch (e) { /* se reintenta en la siguiente carga */ }
  }, [apiUrl, hoyStr, operadorId]);

  useEffect(() => { detectarTurno(); }, [detectarTurno]);

  // 2. Apertura de turno
  const iniciarTurno = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting || !operadorId) return;

    const monto = Number(inputFondo);
    if (!Number.isFinite(monto) || monto < 0) {
      mostrarAlertaCaja('Fondo inválido', 'Escribe un fondo inicial válido (0 o mayor).', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      // El turno y su fondo viven SOLO en historico_cortes (corteController). La tabla usuarios no se toca.
      const resCorte = await enviarJson(`${apiUrl}/cortes`, 'POST', {
        fecha: hoyStr, usuario_id: operadorId, fondo_inicial: monto, turno_cerrado: false
      });
      if (!resCorte.ok) throw errorNegocio((await leerErrorSeguro(resCorte)).error || 'No se pudo abrir el turno.');

      setFondoCaja(monto);
      await detectarTurno(); // carga turnoActivo (necesario para gastosTurnoActivo)
      await cargarDataDinamica();
    } catch (err) {
      mostrarAlertaCaja('No se pudo abrir el turno', err?.esNegocio ? err.message : 'Revisa tu conexión e inténtalo de nuevo.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 3. Fondos de repartidores (localStorage por empresa y día)
  const claveFondos = `fondos_repartidores_${empresaSlug || 'local'}_${hoyStr}`;
  const claveAnterior = `fondos_repartidores_${hoyStr}`;
  const [fondosRepartidores, setFondosRepartidores] = useState(() => leerFondosGuardados(claveFondos, claveAnterior));

  const actualizarFondoRepartidor = useCallback((repartidorId, valor) => {
    const num = Number(valor);
    setFondosRepartidores((prev) => {
      const nuevos = { ...prev, [repartidorId]: Number.isFinite(num) ? num : 0 };
      try { localStorage.setItem(claveFondos, JSON.stringify(nuevos)); } catch (e) { /* almacenamiento lleno o bloqueado */ }
      return nuevos;
    });
  }, [claveFondos]);

  const fondoRepartidorGlobal = useMemo(
    () => Object.values(fondosRepartidores).reduce((sum, val) => sum + (Number(val) || 0), 0),
    [fondosRepartidores]
  );

  // 4. Compras rápidas (insumo directo o factura de proveedor)
  const registrarCompraRapida = async (payload) => {
    if (isSubmitting || !payload) return;
    setIsSubmitting(true);
    try {
      if (payload.tipo_compra === 'proveedor_multi') {
        const res = await enviarJson(`${apiUrl}/gastos-proveedores`, 'POST', {
          proveedor_id: payload.proveedor_id,
          cantidad_recibida: payload.cantidad_recibida,
          total_pago: payload.total_pago,
          origen: 'Caja',
          estado: 'Pendiente',
          usuario_id: operadorId,
          articulos_comprados: payload.articulos_comprados
        });
        if (!res.ok) throw errorNegocio((await leerErrorSeguro(res)).error || 'No se pudo enviar la factura a Administración.');
        mostrarAlertaCaja('Recepción Exitosa', 'La factura ha sido enviada a Administración para su aprobación y pago.', 'success');
        setModalCompraRapida(false);
      } else {
        const res = await enviarJson(`${apiUrl}/insumos/${payload.insumo_id}/comprar`, 'PUT', { ...payload, usuario_id: operadorId });
        if (!res.ok) throw errorNegocio((await leerErrorSeguro(res)).error || 'No se pudo registrar la compra.');
        mostrarAlertaCaja('Compra Registrada', 'El gasto se ha descontado de la caja', 'success');
      }
      setInsumoComprar(null);
      setPaquetesComprados('');
      await cargarDataDinamica();
    } catch (e) {
      mostrarAlertaCaja('Error', e?.esNegocio ? e.message : 'Fallo de conexión al registrar la operación.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 5. Gasto libre de caja (no toca inventario)
  const registrarGastoCajaLibre = async (payload) => {
    if (isSubmitting || !payload) return;
    setIsSubmitting(true);
    try {
      const res = await enviarJson(`${apiUrl}/insumos/gasto-caja`, 'POST', { ...payload, usuario_id: operadorId });
      if (res.ok) {
        mostrarAlertaCaja('Gasto Registrado', 'El gasto se ha descontado de la caja.', 'success');
        await cargarDataDinamica();
      } else {
        const data = await leerErrorSeguro(res);
        mostrarAlertaCaja('Error', data.error || 'No se pudo registrar el gasto.', 'error');
      }
    } catch (e) {
      mostrarAlertaCaja('Error', 'Fallo de conexión al registrar el gasto.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 6. Egresos del turno activo
  const gastosTurnoActivo = useMemo(() => (Array.isArray(gastosDia) ? gastosDia : []).filter((g) => {
    if (Number(g.usuario_id) !== Number(operadorId)) return false;
    if (turnoActivo && turnoActivo.created_at && g.created_at) {
      return new Date(g.created_at).getTime() >= new Date(turnoActivo.created_at).getTime();
    }
    return true;
  }), [gastosDia, operadorId, turnoActivo]);

  return {
    fondoCaja, inputFondo, setInputFondo, turnoActivo, iniciarTurno,
    fondosRepartidores, actualizarFondoRepartidor, fondoRepartidorGlobal,
    modalCompraRapida, setModalCompraRapida, modalMermas, setModalMermas,
    insumoComprar, setInsumoComprar, paquetesComprados, setPaquetesComprados,
    registrarCompraRapida, registrarGastoCajaLibre, gastosTurnoActivo
  };
};