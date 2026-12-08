// src/components/caja/hooks/useClientesPedido.js
import { useState, useCallback } from 'react';
import { apiFetch } from '../../../utils/apiFetch';
import { enviarJson, leerJsonSeguro, leerErrorSeguro } from '../utils/cajaHttp';
import { parsearCarrito } from '../utils/cajaCalculos';

const soloDigitos = (v) => String(v || '').replace(/\D/g, '');

const mergeSeguro = (nuevo, original) => {
  if (nuevo === undefined || nuevo === null) return original;
  if (typeof nuevo === 'string' && nuevo.trim() === '') {
    return (original !== null && original !== undefined && original !== '') ? original : nuevo;
  }
  return nuevo;
};

export const useClientesPedido = ({ apiUrl, pedidos, mostrarAlertaCaja, cargarDataDinamica, isSubmitting, setIsSubmitting }) => {
  const [modalIdentificar, setModalIdentificar] = useState(false);
  const [pasoIdentificar, setPasoIdentificar] = useState(1);
  const [telClienteNuevo, setTelClienteNuevo] = useState('');
  const [datosNuevoCliente, setDatosNuevoCliente] = useState({ nombre: '', apellido: '', correo: '', fecha_nacimiento: '', nip: '', direccion: '' });
  const [modalPuntoVenta, setModalPuntoVenta] = useState(false);
  const [ordenEditandoRapida, setOrdenEditandoRapida] = useState(null);
  const [modalEditarPedido, setModalEditarPedido] = useState(null);

  // ⚠️ Igual que el original: el parámetro "cliente" aún no se usa (ver pendientes).
  const onGoToKioscoLocal = useCallback((cliente, orden) => {
    setOrdenEditandoRapida(orden);
    setModalEditarPedido(null);
    setModalPuntoVenta(true);
  }, []);

  const abrirIdentificador = () => {
    setOrdenEditandoRapida(null);
    setModalPuntoVenta(true);
  };

  const buscarClienteParaPedido = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;
    const tel = soloDigitos(telClienteNuevo);
    if (!tel) {
      mostrarAlertaCaja('Falta el teléfono', 'Escribe el teléfono del cliente.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const clientes = await leerJsonSeguro(await apiFetch(`${apiUrl}/clientes`));
      if (!Array.isArray(clientes)) throw new Error('Respuesta inválida');
      const encontrado = clientes.find((c) => soloDigitos(c.telefono) === tel);
      if (encontrado) {
        setModalIdentificar(false);
        onGoToKioscoLocal(encontrado, null);
      } else {
        setPasoIdentificar('registro');
      }
    } catch (error) {
      mostrarAlertaCaja('Sin Conexión', 'No se pudo buscar al cliente. Verifica tu conexión.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const registrarClienteParaPedido = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await enviarJson(`${apiUrl}/clientes/registro`, 'POST', { telefono: telClienteNuevo, ...datosNuevoCliente });
      if (res.ok) {
        const data = (await leerJsonSeguro(res)) || {};
        setModalIdentificar(false);
        onGoToKioscoLocal(data.cliente || data.data || data, null);
      } else {
        const err = await leerErrorSeguro(res);
        mostrarAlertaCaja('No se pudo registrar', err.error || 'Revisa los datos del cliente.', 'error');
      }
    } catch (error) {
      mostrarAlertaCaja('Sin Conexión', 'No se pudo registrar al cliente. Verifica tu conexión.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const guardarEdicionPedido = async (id, nuevosDatos = {}) => {
    if (isSubmitting) return;
    const pedidoRef = pedidos.find((p) => p.id === id);
    if (!pedidoRef) {
      mostrarAlertaCaja('Error', 'La orden ya no está en la lista. Recarga e inténtalo de nuevo.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const paqueteCompleto = {
        cliente_id: mergeSeguro(nuevosDatos.cliente_id, pedidoRef.cliente_id),
        cliente_nombre: mergeSeguro(nuevosDatos.cliente_nombre, pedidoRef.cliente_nombre),
        cliente_telefono: mergeSeguro(nuevosDatos.cliente_telefono, pedidoRef.cliente_telefono),
        tipo_consumo: mergeSeguro(nuevosDatos.tipo_consumo, pedidoRef.tipo_consumo),
        metodo_pago: mergeSeguro(nuevosDatos.metodo_pago, pedidoRef.metodo_pago),
        origen: mergeSeguro(nuevosDatos.origen, pedidoRef.origen),
        direccion_entrega: mergeSeguro(nuevosDatos.direccion_entrega, pedidoRef.direccion_entrega),
        estado_preparacion: mergeSeguro(nuevosDatos.estado_preparacion, pedidoRef.estado_preparacion),
        mesa: mergeSeguro(nuevosDatos.mesa, pedidoRef.mesa),
        carrito: nuevosDatos.carrito !== undefined ? nuevosDatos.carrito : parsearCarrito(pedidoRef.carrito),
        total: mergeSeguro(nuevosDatos.total, pedidoRef.total),
        costo_envio: mergeSeguro(nuevosDatos.costo_envio, pedidoRef.costo_envio),
        descuento_puntos: pedidoRef.descuento_puntos,
        cupon_codigo: pedidoRef.cupon_codigo,
        ...(nuevosDatos.pagos_mixtos !== undefined ? { pagos_mixtos: nuevosDatos.pagos_mixtos } : {})
      };

      const res = await enviarJson(`${apiUrl}/pedidos/${id}`, 'PUT', paqueteCompleto);
      if (res.ok) {
        setModalEditarPedido(null);
        await cargarDataDinamica();
        mostrarAlertaCaja('Edición Exitosa', 'Los cambios se han guardado correctamente.', 'success');
      } else {
        const err = await leerErrorSeguro(res);
        mostrarAlertaCaja('Error', err.error || 'No se pudo guardar la edición.', 'error');
      }
    } catch (e) {
      console.error('Error en guardarEdicionPedido:', e);
      mostrarAlertaCaja('Error', 'Fallo de conexión al editar.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    modalIdentificar, setModalIdentificar, pasoIdentificar, setPasoIdentificar,
    telClienteNuevo, setTelClienteNuevo, datosNuevoCliente, setDatosNuevoCliente,
    modalPuntoVenta, setModalPuntoVenta, ordenEditandoRapida, setOrdenEditandoRapida,
    modalEditarPedido, setModalEditarPedido,
    onGoToKioscoLocal, abrirIdentificador, buscarClienteParaPedido, registrarClienteParaPedido, guardarEdicionPedido
  };
};