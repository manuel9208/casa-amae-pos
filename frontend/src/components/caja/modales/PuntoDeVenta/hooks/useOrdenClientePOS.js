import { useState, useEffect } from 'react';
import { apiFetch } from '../../../../../utils/apiFetch';

const leerCarrito = (c) => {
    if (typeof c !== 'string') return c || [];
    try { return JSON.parse(c); } catch (e) { console.error('Error parseando carrito', e); return []; }
};

const limpiarDireccionGuardada = (dirCruda = '') => {
    let dir = dirCruda;
    if (dir.includes('A NOMBRE DE:')) {
        const partes = dir.split('|').map(p => p.trim());
        dir = partes.find(p => !p.startsWith('A NOMBRE DE:') && !p.startsWith('TEL:') && !p.startsWith('[LLEVAR')) || dir;
    }
    return dir === 'Pendiente de dirección' ? '' : dir;
};

export const useOrdenClientePOS = ({ apiUrl, ordenEditandoRapida, modalPuntoVenta, onCargarEdicion }) => {
    const [clienteAsignado, setClienteAsignado] = useState(null);
    const [telefonoCliente, setTelefonoCliente] = useState('');
    const [telefonoOrdenRapida, setTelefonoOrdenRapida] = useState('');
    const [nombreOrden, setNombreOrden] = useState('Invitado');
    const [tipoConsumo, setTipoConsumo] = useState('Local');
    const [notaOpcional, setNotaOpcional] = useState('');
    const [mesaSeleccionada, setMesaSeleccionada] = useState('');
    const [zonaEnvioCosto, setZonaEnvioCosto] = useState('');

    // Carga de una orden en edición (misma lógica del monolito)
    useEffect(() => {
        if (!ordenEditandoRapida || !modalPuntoVenta) return;
        const o = ordenEditandoRapida;
        onCargarEdicion(leerCarrito(o.carrito));

        (async () => {
            try {
                const res = await apiFetch(`${apiUrl}/clientes`);
                if (!res.ok) return;
                const clientes = await res.json();
                const cReal = o.cliente_id
                    ? clientes.find(c => String(c.id) === String(o.cliente_id))
                    : (o.cliente_telefono ? clientes.find(c => c.telefono === o.cliente_telefono) : null);
                if (cReal) {
                    const nombreCompleto = `${cReal.nombre || ''} ${cReal.apellido || ''}`.trim();
                    setClienteAsignado({ id: cReal.id, nombre: nombreCompleto, telefono: cReal.telefono, puntos: Number(cReal.puntos || 0) });
                    setNombreOrden(nombreCompleto);
                } else {
                    setClienteAsignado(o.cliente_id ? { id: o.cliente_id, nombre: o.cliente_nombre, puntos: 0 } : null);
                }
            } catch (error) {
                console.error('Error recuperando puntos:', error);
            }
        })();

        setNombreOrden(o.cliente_nombre || '');
        setTipoConsumo(o.tipo_consumo || 'Local');
        setMesaSeleccionada(o.mesa || '');
        setTelefonoOrdenRapida(o.cliente_telefono || '');
        setZonaEnvioCosto(o.costo_envio !== undefined ? o.costo_envio : '');
        setNotaOpcional(o.tipo_consumo === 'Domicilio' || o.tipo_consumo === 'Recoger' ? limpiarDireccionGuardada(o.direccion_entrega || '') : '');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ordenEditandoRapida, modalPuntoVenta]);

    useEffect(() => {
        if (!ordenEditandoRapida && clienteAsignado?.direccion && tipoConsumo === 'Domicilio') {
            setNotaOpcional(prev => (prev.trim() === '' ? clienteAsignado.direccion : prev));
        }
    }, [clienteAsignado, tipoConsumo, ordenEditandoRapida]);

    const seleccionarSugerencia = async (sug) => {
        setNombreOrden(sug.cliente_nombre);
        if (sug.cliente_telefono) {
            setTelefonoCliente(String(sug.cliente_telefono));
            setTelefonoOrdenRapida(String(sug.cliente_telefono));
        }
        if (sug.direccion_entrega && sug.direccion_entrega !== 'Pendiente de dirección') {
            setNotaOpcional(sug.direccion_entrega);
        }
        if (sug.tipo !== 'registrado') return;

        setClienteAsignado({ id: sug.cliente_id, nombre: sug.cliente_nombre, telefono: sug.cliente_telefono, direccion: sug.direccion_entrega, puntos: sug.puntos });
        try {
            const res = await apiFetch(`${apiUrl}/clientes/${sug.cliente_id}?t=${Date.now()}`);
            if (res.ok) {
                const data = await res.json();
                const fresco = Array.isArray(data) ? data[0] : data;
                if (fresco && fresco.puntos !== undefined) {
                    setClienteAsignado(prev => (prev ? { ...prev, puntos: Number(fresco.puntos) } : null));
                }
            }
        } catch (e) {
            console.error('Error al actualizar puntos en tiempo real:', e);
        }
    };

    const cambiarNombre = (valor) => { setNombreOrden(valor); if (clienteAsignado) setClienteAsignado(null); };
    const cambiarTipoConsumo = (tipo) => { setTipoConsumo(tipo); if (tipo !== 'Domicilio') setZonaEnvioCosto(0); };

    const resetOrden = () => {
        setNombreOrden('Invitado'); setTipoConsumo('Local'); setNotaOpcional(''); setMesaSeleccionada('');
        setZonaEnvioCosto(''); setClienteAsignado(null); setTelefonoCliente(''); setTelefonoOrdenRapida('');
    };

    return {
        clienteAsignado, telefonoCliente, telefonoOrdenRapida, setTelefonoOrdenRapida, nombreOrden,
        tipoConsumo, notaOpcional, setNotaOpcional, mesaSeleccionada, setMesaSeleccionada,
        zonaEnvioCosto, setZonaEnvioCosto, seleccionarSugerencia, cambiarNombre, cambiarTipoConsumo, resetOrden
    };
};