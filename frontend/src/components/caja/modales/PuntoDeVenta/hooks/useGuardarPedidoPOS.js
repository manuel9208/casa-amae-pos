import { useState } from 'react';
import { apiFetch } from '../../../../../utils/apiFetch';
import { avisoOrdenInvalida, armarDireccionEntrega, armarInstruccionPago, expandirCarrito, estadoInicialPedido } from '../utils/pedidoPOS';

export const useGuardarPedidoPOS = ({
    apiUrl, configGlobal, ordenEditandoRapida, usaCocina, mesaObligatoria, carrito, orden,
    cuponCodigo, puntosACanjear, tokenCanje, totalConEnvio, costoEnvio, yaPagado,
    isSubmitting, setIsSubmitting, onAviso, onCerrar, refrescarDatosCaja, setModalPago, lanzarImpresion
}) => {
    const [confirmacionFinanciera, setConfirmacionFinanciera] = useState(null);

    const generarPedidoBD = async (metodoAcelerado, detallesCuentaAbierta = null, skipConfirmacion = false) => {
        if (carrito.length === 0 || isSubmitting) return;
        const { clienteAsignado, nombreOrden, tipoConsumo, notaOpcional, mesaSeleccionada, zonaEnvioCosto } = orden;
        const telefono = orden.telefonoCliente || orden.telefonoOrdenRapida || clienteAsignado?.telefono || null;

        const aviso = avisoOrdenInvalida({ nombreOrden, tipoConsumo, zonaEnvioCosto, notaOpcional, telefono, mesaObligatoria, mesaSeleccionada });
        if (aviso) return onAviso(aviso);

        // 💳 Solo se pide cobrar/devolver diferencia si la orden YA estaba pagada
        if (ordenEditandoRapida && yaPagado && !skipConfirmacion) {
            const diferencia = totalConEnvio - Number(ordenEditandoRapida.total || 0);
            if (Math.abs(diferencia) > 0.01) {
                setConfirmacionFinanciera({ tipo: diferencia > 0 ? 'cobro' : 'devolucion', monto: Math.abs(diferencia), metodoAcelerado, detallesCuentaAbierta, isPagado: true });
                return;
            }
        }

        window.__isGuardandoPedido = true;
        setIsSubmitting(true);

        const carritoExpandido = expandirCarrito(carrito);
        const direccion = armarDireccionEntrega({ notaOpcional, tipoConsumo });
        const instruccionPago = armarInstruccionPago(detallesCuentaAbierta);
        const pagoFinal = ordenEditandoRapida ? ordenEditandoRapida.metodo_pago : 'Por Cobrar';
        const estadoInicial = estadoInicialPedido({ ordenEditando: ordenEditandoRapida, metodoAcelerado, usaCocina });
        const mesa = tipoConsumo === 'Local' ? (mesaSeleccionada || null) : null;

        const paquete = {
            cliente_id: clienteAsignado?.id || null, cliente_nombre: nombreOrden.trim(), cliente_telefono: telefono,
            tipo_consumo: tipoConsumo, metodo_pago: pagoFinal, total: totalConEnvio, costo_envio: costoEnvio,
            carrito: carritoExpandido, origen: 'Caja', direccion_entrega: direccion, estado_preparacion: estadoInicial,
            mesa, cupon_codigo: cuponCodigo, descuento_puntos: puntosACanjear,
            instruccion_pago: instruccionPago || undefined // sin dato no se envía: al editar no borra lo guardado
        };
        const headers = { 'Content-Type': 'application/json' };
        if (puntosACanjear > 0 && tokenCanje) headers['X-Canje-Token'] = tokenCanje; // 🛡️ constancia del NIP

        const url = ordenEditandoRapida ? `${apiUrl}/pedidos/${ordenEditandoRapida.id}` : `${apiUrl}/pedidos`;
        try {
            const res = await apiFetch(url, { method: ordenEditandoRapida ? 'PUT' : 'POST', headers, body: JSON.stringify(paquete) });
            if (res.ok) {
                const data = await res.json();
                const dirLimpia = notaOpcional.trim();
                if (clienteAsignado?.id && tipoConsumo === 'Domicilio' && dirLimpia && dirLimpia !== 'Pendiente de dirección') {
                    apiFetch(`${apiUrl}/clientes/${clienteAsignado.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ direccion: dirLimpia }) }).catch(() => {});
                }
                refrescarDatosCaja();

                const ordenArmada = {
                    ...data, cliente_nombre: nombreOrden.trim() || 'Invitado', cliente_telefono: telefono || '',
                    tipo_consumo: tipoConsumo, direccion_entrega: direccion.trim(), carrito: carritoExpandido, mesa,
                    total: totalConEnvio, costo_envio: costoEnvio, estado_preparacion: estadoInicial, metodo_pago: pagoFinal,
                    descuento_puntos: puntosACanjear, instruccion_pago: instruccionPago || data.instruccion_pago || null,
                    _esCobroDirecto: metodoAcelerado === 'Cobrar Ahora'
                };

                if (metodoAcelerado === 'Cobrar Ahora') {
                    onCerrar();
                    setTimeout(() => setModalPago(ordenArmada), 100);
                } else {
                    if (!ordenEditandoRapida && configGlobal?.ticket_impresion_activa) lanzarImpresion(ordenArmada);
                    onCerrar();
                }
            } else {
                const errData = await res.json().catch(() => ({}));
                onAviso({ titulo: 'Error al Guardar', mensaje: errData.error || 'Problema al guardar la orden.', tipo: 'error' });
            }
        } catch (e) {
            onAviso({ titulo: 'Sin Conexión', mensaje: 'No hay conexión con el servidor. Verifica tu red.', tipo: 'error' });
        }
        setIsSubmitting(false);
        setTimeout(() => { window.__isGuardandoPedido = false; }, 2000);
    };

    return { generarPedidoBD, confirmacionFinanciera, setConfirmacionFinanciera };
};