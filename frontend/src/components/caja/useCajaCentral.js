// src/components/caja/useCajaCentral.js
// Orquestador: une los hooks de Caja y conserva EXACTAMENTE la interfaz que consume Caja.js.
import { useState, useEffect } from 'react';
import { useConfigOperativa } from '../../hooks/useConfigOperativa';
import { fechaNegocioStr, ZONA_HORARIA_DEFECTO } from './utils/cajaFechas';
import { useAlertaCaja } from './hooks/useAlertaCaja';
import { useDatosCaja } from './hooks/useDatosCaja';
import { useListasCaja } from './hooks/useListasCaja';
import { useTurnoGastos } from './hooks/useTurnoGastos';
import { useBloqueoCaja } from './hooks/useBloqueoCaja';
import { useImpresionTicket } from './hooks/useImpresionTicket';
import { useCobrosPedidos } from './hooks/useCobrosPedidos';
import { useAlertasCocina } from './hooks/useAlertasCocina';
import { useAgregarPlatillo } from './hooks/useAgregarPlatillo';
import { useClientesPedido } from './hooks/useClientesPedido';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:4000/api';
const EMPRESA_SLUG = process.env.REACT_APP_EMPRESA_SLUG;

export const useCajaCentral = (user, onLogout, onGoToKiosco) => {
  const [vistaActiva, setVistaActiva] = useState('por_confirmar');
  const [subVistaHistorial, setSubVistaHistorial] = useState('activos');
  const [operadorActual, setOperadorActual] = useState(user);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalVerDetalle, setModalVerDetalle] = useState(null);
  const [modalAsistencia, setModalAsistencia] = useState(null);
  const [modalComedor, setModalComedor] = useState(false);

  useEffect(() => { if (user) setOperadorActual(user); }, [user]);

  const apiUrl = API_URL;
  const hoyStr = fechaNegocioStr(ZONA_HORARIA_DEFECTO);
  const { usaCocina, actualizarUsaCocina, mesaObligatoria, modoReparto } = useConfigOperativa(apiUrl);
  const { alertaCaja, setAlertaCaja, mostrarAlertaCaja } = useAlertaCaja();

  const datos = useDatosCaja({ apiUrl, hoyStr, empresaSlug: EMPRESA_SLUG });
  const listas = useListasCaja(datos.pedidos);
  const envio = { mostrarAlertaCaja, cargarDataDinamica: datos.cargarDataDinamica, isSubmitting, setIsSubmitting };

  const turno = useTurnoGastos({ apiUrl, hoyStr, empresaSlug: EMPRESA_SLUG, operadorActual, gastosDia: datos.gastosDia, ...envio });
  const impresion = useImpresionTicket({ configGlobal: datos.configGlobal, mostrarAlertaCaja });
  const cobros = useCobrosPedidos({
    apiUrl, operadorActual, usaCocina,
    configGlobal: datos.configGlobal, setConfigGlobal: datos.setConfigGlobal,
    pedidos: datos.pedidos, setPedidos: datos.setPedidos, setMesas: datos.setMesas,
    pedidosPorConfirmar: listas.pedidosPorConfirmar, lanzarImpresion: impresion.lanzarImpresion,
    ...envio
  });
  const cocina = useAlertasCocina({ apiUrl, mesas: datos.mesas, setPedidos: datos.setPedidos, setMesas: datos.setMesas, ...envio });
  const agregar = useAgregarPlatillo({ apiUrl, pedidosAuditados: datos.pedidosAuditados, ...envio });
  const clientes = useClientesPedido({ apiUrl, pedidos: datos.pedidos, ...envio });

  const hayModalAbierto = Boolean(
    clientes.modalPuntoVenta || cobros.modalPago || turno.modalCompraRapida || cocina.modalResolver ||
    clientes.modalIdentificar || modalAsistencia || modalComedor || turno.modalMermas
  );
  const { isCajaBloqueada, setIsCajaBloqueada } = useBloqueoCaja({
    configGlobal: datos.configGlobal, fondoCaja: turno.fondoCaja, hayModalAbierto
  });

  const cerrarCajaYSalir = async () => { onLogout(); };

  return {
    vistaActiva, setVistaActiva, subVistaHistorial, setSubVistaHistorial,
    pedidos: datos.pedidos, mesas: datos.mesas, catalogoIngredientes: datos.catalogoIngredientes,
    configGlobal: datos.configGlobal, insumosDB: datos.insumosDB, gastosDia: datos.gastosDia,
    gastosTurnoActivo: turno.gastosTurnoActivo, turnoActivo: turno.turnoActivo,
    modalPago: cobros.modalPago, setModalPago: cobros.setModalPago,
    montoRecibido: cobros.montoRecibido, setMontoRecibido: cobros.setMontoRecibido,
    modalResolver: cocina.modalResolver, setModalResolver: cocina.setModalResolver,
    itemAfectadoIdx: cocina.itemAfectadoIdx, setItemAfectadoIdx: cocina.setItemAfectadoIdx,
    accionAlerta: cocina.accionAlerta, setAccionAlerta: cocina.setAccionAlerta,
    ingredienteReemplazo: cocina.ingredienteReemplazo, setIngredienteReemplazo: cocina.setIngredienteReemplazo,
    ticketImprimir: impresion.ticketImprimir,
    modalZonaEnvio: cobros.modalZonaEnvio, setModalZonaEnvio: cobros.setModalZonaEnvio,
    modalVerDetalle, setModalVerDetalle,
    modalEditarPedido: clientes.modalEditarPedido, setModalEditarPedido: clientes.setModalEditarPedido,
    modalCompraRapida: turno.modalCompraRapida, setModalCompraRapida: turno.setModalCompraRapida,
    modalMermas: turno.modalMermas, setModalMermas: turno.setModalMermas,
    insumoComprar: turno.insumoComprar, setInsumoComprar: turno.setInsumoComprar,
    paquetesComprados: turno.paquetesComprados, setPaquetesComprados: turno.setPaquetesComprados,
    alertaCaja, setAlertaCaja,
    modalAgregarExtra: cocina.modalAgregarExtra, setModalAgregarExtra: cocina.setModalAgregarExtra,
    alertaCobroExtra: cocina.alertaCobroExtra, setAlertaCobroExtra: cocina.setAlertaCobroExtra,
    modalIdentificar: clientes.modalIdentificar, setModalIdentificar: clientes.setModalIdentificar,
    pasoIdentificar: clientes.pasoIdentificar, setPasoIdentificar: clientes.setPasoIdentificar,
    telClienteNuevo: clientes.telClienteNuevo, setTelClienteNuevo: clientes.setTelClienteNuevo,
    datosNuevoCliente: clientes.datosNuevoCliente, setDatosNuevoCliente: clientes.setDatosNuevoCliente,
    modalPuntoVenta: clientes.modalPuntoVenta, setModalPuntoVenta: clientes.setModalPuntoVenta,
    ordenEditandoRapida: clientes.ordenEditandoRapida, setOrdenEditandoRapida: clientes.setOrdenEditandoRapida,
    modalComedor, setModalComedor,
    productos: datos.productos, clasificaciones: datos.clasificaciones, empleadosPOS: datos.empleadosPOS,
    isCajaBloqueada, setIsCajaBloqueada, operadorActual, setOperadorActual,
    isSubmitting, setIsSubmitting,
    fondoCaja: turno.fondoCaja, inputFondo: turno.inputFondo, setInputFondo: turno.setInputFondo,
    apiUrl, cargarDataDinamica: datos.cargarDataDinamica,
    fondosRepartidores: turno.fondosRepartidores, actualizarFondoRepartidor: turno.actualizarFondoRepartidor,
    fondoRepartidorGlobal: turno.fondoRepartidorGlobal, liquidarPedidoRepartidor: cobros.liquidarPedidoRepartidor,
    modalAsistencia, setModalAsistencia,
    pedidosPorConfirmar: listas.pedidosPorConfirmar, pendientesDePago: listas.pendientesDePago,
    listosParaEntregar: listas.listosParaEntregar, pedidosPorLiquidar: listas.pedidosPorLiquidar,
    mesasPagadas: listas.mesasPagadas, pedidosConAlerta: listas.pedidosConAlerta,
    usaCocina, actualizarUsaCocina, mesaObligatoria, modoReparto,
    buscarClienteParaPedido: clientes.buscarClienteParaPedido,
    registrarClienteParaPedido: clientes.registrarClienteParaPedido,
    toggleEstadoNegocio: cobros.toggleEstadoNegocio, cerrarCajaYSalir, iniciarTurno: turno.iniciarTurno,
    lanzarImpresion: impresion.lanzarImpresion, procesarPago: cobros.procesarPago,
    confirmarPedidoRecoger: cobros.confirmarPedidoRecoger, confirmarPedidoDomicilio: cobros.confirmarPedidoDomicilio,
    actualizarEstadoPedido: cobros.actualizarEstadoPedido, guardarEdicionPedido: clientes.guardarEdicionPedido,
    limpiarAlerta: cocina.limpiarAlerta, abrirModalResolver: cocina.abrirModalResolver,
    enviarRespuestaCocina: cocina.enviarRespuestaCocina,
    registrarCompraRapida: turno.registrarCompraRapida, registrarGastoCajaLibre: turno.registrarGastoCajaLibre,
    confirmarAgregarExtra: cocina.confirmarAgregarExtra, abrirIdentificador: clientes.abrirIdentificador,
    onGoToKiosco: clientes.onGoToKioscoLocal,
    forzarLiberacionMesas: cobros.forzarLiberacionMesas,
    confirmacionTicket: cobros.confirmacionTicket, setConfirmacionTicket: cobros.setConfirmacionTicket,
    resolverConfirmacionTicket: cobros.resolverConfirmacionTicket,
    pedidosAuditados: datos.pedidosAuditados, combosActivos: datos.combosActivos,
    modalAgregarPlatillo: agregar.modalAgregarPlatillo, setModalAgregarPlatillo: agregar.setModalAgregarPlatillo,
    modalCobrarDiferencia: agregar.modalCobrarDiferencia, setModalCobrarDiferencia: agregar.setModalCobrarDiferencia,
    abrirModalAgregarPlatillo: agregar.abrirModalAgregarPlatillo,
    confirmarItemsAgregarPlatillo: agregar.confirmarItemsAgregarPlatillo,
    confirmarCobroDiferenciaPlatillo: agregar.confirmarCobroDiferenciaPlatillo,
    agregarPlatilloAPedido: agregar.agregarPlatilloAPedido, puedeAgregarPlatillo: agregar.puedeAgregarPlatillo
  };
};