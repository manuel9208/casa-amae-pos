// src/components/caja/hooks/useDatosCaja.js
import { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import { leerJsonSeguro, pedirSinRomper } from '../utils/cajaHttp';
import { estaDisponiblePorHorario, ZONA_HORARIA_DEFECTO } from '../utils/cajaFechas';

const EVENTOS_RECARGA = ['nuevo_pedido', 'pedido_actualizado', 'corte_actualizado', 'cambio_catalogo', 'catalogo_actualizado'];

const extraerAuditados = (dataCortes) => {
  const cortes = Array.isArray(dataCortes) ? dataCortes : (dataCortes && dataCortes.id ? [dataCortes] : []);
  const auditados = new Set();
  cortes.forEach((c) => {
    let inc = [];
    try {
      inc = typeof c.pedidos_incluidos === 'string' ? JSON.parse(c.pedidos_incluidos) : c.pedidos_incluidos;
    } catch (e) { inc = []; }
    (Array.isArray(inc) ? inc : []).forEach((id) => auditados.add(id));
  });
  return auditados;
};

export const useDatosCaja = ({ apiUrl, hoyStr, empresaSlug, zonaHoraria = ZONA_HORARIA_DEFECTO }) => {
  const [pedidos, setPedidos] = useState([]);
  const [mesas, setMesas] = useState([]);
  const [productos, setProductos] = useState([]);
  const [clasificaciones, setClasificaciones] = useState([]);
  const [catalogoIngredientes, setCatalogoIngredientes] = useState([]);
  const [configGlobal, setConfigGlobal] = useState(null);
  const [empleadosPOS, setEmpleadosPOS] = useState([]);
  const [insumosDB, setInsumosDB] = useState([]);
  const [gastosDia, setGastosDia] = useState([]);
  const [pedidosAuditados, setPedidosAuditados] = useState(new Set());
  const [combosActivos, setCombosActivos] = useState([]);

  // Solo se aplica la respuesta de la ÚLTIMA carga (una vieja nunca pisa a una nueva).
  const solicitudRef = useRef(0);

  const aplicarConfig = useCallback((data) => {
    if (!data || typeof data !== 'object' || data.error) return;
    setConfigGlobal((prev) => (JSON.stringify(prev) === JSON.stringify(data) ? prev : data));
  }, []);

  const cargarConfig = useCallback(async () => {
    const res = await pedirSinRomper(`${apiUrl}/configuracion?t=${Date.now()}`);
    aplicarConfig(await leerJsonSeguro(res));
  }, [apiUrl, aplicarConfig]);

  const cargarDataDinamica = useCallback(async () => {
    const miSolicitud = ++solicitudRef.current;
    try {
      const t = Date.now();
      const respuestas = await Promise.all([
        pedirSinRomper(`${apiUrl}/pedidos/hoy?t=${t}`),
        pedirSinRomper(`${apiUrl}/mesas?t=${t}`),
        pedirSinRomper(`${apiUrl}/insumos?t=${t}`),
        pedirSinRomper(`${apiUrl}/insumos/compras/hoy?t=${t}`),
        pedirSinRomper(`${apiUrl}/productos?t=${t}`),
        pedirSinRomper(`${apiUrl}/clasificaciones?t=${t}`),
        pedirSinRomper(`${apiUrl}/ingredientes?t=${t}`),
        pedirSinRomper(`${apiUrl}/usuarios?t=${t}`),
        pedirSinRomper(`${apiUrl}/cortes/historial?fecha=${hoyStr}&completo=true&t=${t}`),
        pedirSinRomper(`${apiUrl}/configuracion?t=${t}`),
        pedirSinRomper(`${apiUrl}/combos?t=${t}`)
      ]);
      const [dPed, dMesas, dIns, dGastos, dProd, dClas, dIng, dUsu, dCortes, dConfig, dCombos] =
        await Promise.all(respuestas.map(leerJsonSeguro));

      if (miSolicitud !== solicitudRef.current) return; // llegó una carga más nueva

      const filtroHorario = (item) => estaDisponiblePorHorario(item, zonaHoraria);

      // Un endpoint con error ya NO vacía la lista: se conserva la última buena.
      if (Array.isArray(dPed)) setPedidos(dPed);
      if (Array.isArray(dMesas)) setMesas(dMesas);
      if (Array.isArray(dIns)) setInsumosDB(dIns);
      if (Array.isArray(dGastos)) setGastosDia(dGastos);
      if (Array.isArray(dProd)) setProductos(dProd.filter(filtroHorario));
      if (Array.isArray(dClas)) setClasificaciones(dClas.filter(filtroHorario));
      if (Array.isArray(dIng)) setCatalogoIngredientes(dIng);
      if (Array.isArray(dUsu)) setEmpleadosPOS(dUsu);
      if (dCortes !== null) setPedidosAuditados(extraerAuditados(dCortes));
      aplicarConfig(dConfig);
      if (Array.isArray(dCombos)) setCombosActivos(dCombos.filter((c) => c.activo));
    } catch (error) {
      console.error('Error cargando data dinámica:', error);
    }
  }, [apiUrl, hoyStr, zonaHoraria, aplicarConfig]);

  useEffect(() => {
    cargarConfig();
    cargarDataDinamica();

    const baseUrl = apiUrl ? apiUrl.replace('/api', '') : 'http://localhost:4000';
    const socket = io(baseUrl, {
      transports: ['websocket', 'polling'],
      auth: { empresa_slug: empresaSlug }
    });

    // Varios eventos seguidos (ej. crear pedido emite 2) = UNA sola recarga.
    let timer = null;
    const recargarAgrupado = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; cargarDataDinamica(); }, 300);
    };

    EVENTOS_RECARGA.forEach((ev) => socket.on(ev, recargarAgrupado));
    socket.on('configuracion_actualizada', cargarConfig);

    return () => {
      if (timer) clearTimeout(timer);
      socket.disconnect();
    };
  }, [apiUrl, empresaSlug, cargarConfig, cargarDataDinamica]);

  return {
    pedidos, setPedidos, mesas, setMesas, productos, clasificaciones, catalogoIngredientes,
    configGlobal, setConfigGlobal, empleadosPOS, insumosDB, gastosDia,
    pedidosAuditados, combosActivos, cargarDataDinamica
  };
};