import React, { useState, useMemo } from 'react';
import MenuCategoriasYProductos from './MenuCategoriasYProductos';
import AsistentePersonalizacion from './AsistentePersonalizacion';
import ModalCuentaAbierta from './ModalCuentaAbierta';
import OfertaUpselling from './OfertaUpselling';
import ModalArmarCombo from './ModalArmarCombo';
import PuntoDeVentaMayoreo from './distribucion/PuntoDeVentaMayoreo';
import { useCarritoVenta } from './hooks/useCarritoVenta';
import { usePromocionesPOS } from './hooks/usePromocionesPOS';
import { usePuntosNipPOS } from './hooks/usePuntosNipPOS';
import { useCuponesPOS } from './hooks/useCuponesPOS';
import { useTotalesPOS } from './hooks/useTotalesPOS';
import { useAsistenteProducto } from './hooks/useAsistenteProducto';
import { useOrdenClientePOS } from './hooks/useOrdenClientePOS';
import { useGuardarPedidoPOS } from './hooks/useGuardarPedidoPOS';
import { useCatalogoPOS } from './hooks/useCatalogoPOS';
import { useConfigDistribucion } from './hooks/useConfigDistribucion';
import { useProteccionRecarga } from './hooks/useProteccionRecarga';
import { calcularTotalFinal, calcularPrecioSustitucion } from './utils/calculosPOS';
import { fusionarItemCarrito } from './utils/reglasCarritoPOS';
import { clonarProductoLimpio, leerJSON } from './utils/productoPOS';
import { formularioOrdenIncompleto } from './utils/pedidoPOS';
import ModalAlertaPOS from './principal/ModalAlertaPOS';
import EncabezadoPOS from './principal/EncabezadoPOS';
import PasoResumenOrden from './principal/PasoResumenOrden';
import PasoDetallesEntrega from './principal/PasoDetallesEntrega';
import BarraTotalesPOS from './principal/BarraTotalesPOS';
import ModalNipPuntos from './principal/ModalNipPuntos';
import ModalBuscadorCliente from './principal/ModalBuscadorCliente';
import ModalConfirmacionFinanciera from './principal/ModalConfirmacionFinanciera';

const PuntoDeVentaPrincipal = ({
    modalPuntoVenta, setModalPuntoVenta, ordenEditandoRapida, user, configGlobal,
    productos, clasificaciones, catalogoIngredientes, apiUrl, lanzarImpresion,
    setModalPago, refrescarDatosCaja, onClose, empleadosPOS, mesas, combosActivos = [],
    usaCocina = true,        // 🍳 Flujo sin Cocina
    mesaObligatoria = false, // 🪑 Mesa obligatoria en consumo Local
    modoReparto = 'app'      // 🛵 'sin_domicilio' oculta Domicilio
}) => {
    const [pasoFlujoCaja, setPasoFlujoCaja] = useState(1);
    const [modoVenta, setModoVenta] = useState('menu');
    const [alertaUI, setAlertaUI] = useState(null);
    const [modalBuscador, setModalBuscador] = useState(false);
    const [modalCuentaAbierta, setModalCuentaAbierta] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const configDist = useConfigDistribucion(apiUrl, modalPuntoVenta);
    const catalogo = useCatalogoPOS(productos, clasificaciones);
    const promos = usePromocionesPOS({ apiUrl });
    const carritoVenta = useCarritoVenta({ promocionesActivas: promos.promocionesActivas, onAviso: setAlertaUI });
    const { carrito, setCarrito } = carritoVenta;
    const asistente = useAsistenteProducto();
    const orden = useOrdenClientePOS({
        apiUrl, ordenEditandoRapida, modalPuntoVenta,
        onCargarEdicion: (items) => { setCarrito(items); setPasoFlujoCaja(2); }
    });
    const cupones = useCuponesPOS({ apiUrl, deshabilitado: isSubmitting });
    const totales = useTotalesPOS({ carrito, cuponActivo: cupones.cuponActivo, tipoConsumo: orden.tipoConsumo, zonaEnvioCosto: orden.zonaEnvioCosto, ordenEditandoRapida });
    const puntos = usePuntosNipPOS({ apiUrl, clienteAsignado: orden.clienteAsignado, carrito, productos, clasificaciones, configGlobal, montoMaximo: totales.topePuntos });
    const totalConEnvio = calcularTotalFinal({ subtotal: totales.subtotal, descuentoCupon: totales.descuentoCuponDinero, descuentoPuntos: puntos.descuentoPuntosDinero, costoEnvio: totales.costoEnvio });
    const politicasSustUI = useMemo(() => leerJSON(configGlobal?.politicas_sustitucion, {}), [configGlobal]);
    const tarifasEnvio = useMemo(() => leerJSON(configGlobal?.tarifas_envio, []), [configGlobal]);
    useProteccionRecarga(modalPuntoVenta && carrito.length > 0);

    const guardar = useGuardarPedidoPOS({
        apiUrl, configGlobal, ordenEditandoRapida, usaCocina, mesaObligatoria, carrito, orden,
        cuponCodigo: cupones.cuponActivo ? (cupones.cuponActivo.codigo || cupones.cuponInput.trim()) : null,
        puntosACanjear: puntos.puntosACanjear, tokenCanje: puntos.tokenCanje,
        totalConEnvio, costoEnvio: totales.costoEnvio, yaPagado: totales.yaPagado,
        isSubmitting, setIsSubmitting, onAviso: setAlertaUI, onCerrar: () => cerrarModalVenta(),
        refrescarDatosCaja, setModalPago, lanzarImpresion
    });

    const cerrarModalVenta = () => {
        catalogo.setCategoriaActiva(null); asistente.resetWizard(); carritoVenta.vaciarCarrito();
        orden.resetOrden(); cupones.quitarCupon(); puntos.quitarPuntos(); guardar.setConfirmacionFinanciera(null);
        setPasoFlujoCaja(1); setModoVenta('menu'); setModalPuntoVenta(false);
        if (onClose) onClose();
    };

    const abrirProducto = (p) => {
        const limpio = promos.aplicarHappyHour(clonarProductoLimpio(p)); // 👈 Happy Hour silencioso
        const combo = combosActivos.find(c => String(c.producto_base_id) === String(limpio.id));
        asistente.abrirProductos([combo ? { ...limpio, _esComboBuilder: true, _configuracionCombo: combo } : limpio]);
    };

    const iniciarEdicion = (item) => {
        const original = productos.find(p => String(p.id) === String(item.producto_id || item.id));
        if (!original) return setAlertaUI({ titulo: 'Error', mensaje: 'El producto original ya no existe en el menú.', tipo: 'error' });
        const base = clonarProductoLimpio(original);
        const combo = item._esCombo && combosActivos.find(c => c.id === item._comboId);
        if (combo) return asistente.abrirProductos([{ ...base, _esComboBuilder: true, _configuracionCombo: combo, _esCombo: true, _comboId: item._comboId }], item.idTicket);
        const { _esPromo, _nombrePromo, _variacionBasePromo, _isCustomizedChild, _variacionesBaseComboHijo, _comboGroupId } = item;
        asistente.abrirProductos([{ ...base, _esPromo, _nombrePromo, _variacionBasePromo, _isCustomizedChild, _variacionesBaseComboHijo, _comboGroupId }], item.idTicket);
    };

    const terminarPersonalizacion = (nuevoItem) => {
        const { currentItem, itemEditandoId, queue } = asistente;
        if (currentItem._esComboBuilder) {
            asistente.setComboEnEspera({
                productoPersonalizado: nuevoItem, configuracion: currentItem._configuracionCombo,
                itemAEditar: itemEditandoId ? carrito.find(i => i.idTicket === itemEditandoId) : null
            });
            return asistente.resetWizard();
        }
        if (itemEditandoId) {
            carritoVenta.reemplazarItemCarrito(itemEditandoId, { ...nuevoItem, idTicket: itemEditandoId });
            return asistente.avanzarCola();
        }
        setCarrito(prev => fusionarItemCarrito(prev, nuevoItem, asistente.cantidadProducto));
        if (queue.length > 1) return asistente.avanzarCola();
        if (!currentItem._esPromo && !currentItem._isCustomizedChild) {
            const promo = promos.evaluarUpsell(currentItem.id, currentItem.categoria);
            if (promo) promos.setPromocionVigente(promo);
        }
        asistente.resetWizard();
    };

    const agregarUpsellAlCarrito = (items) => {
        if (items && items.length > 0) asistente.abrirProductos(items.map(i => JSON.parse(JSON.stringify(i))));
        promos.setPromocionVigente(null);
    };

    if (!modalPuntoVenta) return null;
    const esMenu = modoVenta === 'menu';
    const bloqueado = formularioOrdenIncompleto({ carrito, isSubmitting, mesaObligatoria, ...orden }) || isSubmitting;

    return (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-[100] p-4 sm:p-6 animate-in fade-in duration-200 touch-pan-y overscroll-none">
            <div className="bg-slate-50 w-full max-w-4xl h-[90vh] rounded-[40px] shadow-2xl overflow-hidden flex flex-col relative border border-slate-300">
                <ModalAlertaPOS alerta={alertaUI} onCerrar={() => setAlertaUI(null)} />
                <EncabezadoPOS paso={pasoFlujoCaja} esEdicion={totales.esEdicion} configDist={configDist} modoVenta={modoVenta} onCambiarModo={setModoVenta} onCerrar={cerrarModalVenta} />

                <div className="flex-1 overflow-y-auto custom-scrollbar relative bg-slate-50/50 overscroll-none touch-pan-y">
                    {pasoFlujoCaja === 1 && esMenu && <MenuCategoriasYProductos {...catalogo} promociones={promos.promocionesActivas} abrirModalProducto={abrirProducto} />}
                    {pasoFlujoCaja === 1 && modoVenta === 'mayoreo' && (
                        <PuntoDeVentaMayoreo apiUrl={apiUrl} baseUrl={apiUrl.replace('/api', '')} showAlert={setAlertaUI} user={user} onClose={cerrarModalVenta} />
                    )}
                    {pasoFlujoCaja === 2 && esMenu && (
                        <PasoResumenOrden carrito={carrito} deshabilitado={isSubmitting} onCambiarCantidad={carritoVenta.cambiarCantidadCart} onEditar={iniciarEdicion} onQuitar={carritoVenta.quitarDelCarrito} />
                    )}
                    {pasoFlujoCaja === 3 && esMenu && (
                        <PasoDetallesEntrega orden={orden} mesas={mesas} ordenEditandoRapida={ordenEditandoRapida} mesaObligatoria={mesaObligatoria} tarifasEnvio={tarifasEnvio} modoReparto={modoReparto}
                            onBuscarCliente={() => setModalBuscador(true)} carrito={carrito} puntos={puntos} cupones={cupones} deshabilitado={isSubmitting} apiUrl={apiUrl} />
                    )}
                </div>

                {esMenu && (
                    <BarraTotalesPOS paso={pasoFlujoCaja} onCambiarPaso={setPasoFlujoCaja} cantidadItems={carrito.length}
                        subtotal={totales.subtotal} descuentoCupon={totales.descuentoCuponDinero} descuentoPuntos={puntos.descuentoPuntosDinero}
                        zonaEnvioCosto={orden.zonaEnvioCosto} total={totalConEnvio} yaPagado={totales.yaPagado} tipoConsumo={orden.tipoConsumo}
                        bloqueado={bloqueado} onGuardar={guardar.generarPedidoBD} onCuentaAbiertaDomicilio={() => setModalCuentaAbierta(true)} />
                )}

                <AsistentePersonalizacion
                    {...asistente.propsAsistente}
                    itemEditando={asistente.itemEditandoId ? carrito.find(i => i.idTicket === asistente.itemEditandoId) : null}
                    catalogoIngredientes={catalogoIngredientes} clasificaciones={clasificaciones} politicasSustUI={politicasSustUI}
                    calcularPrecioSustitucion={(base, nuevo) => calcularPrecioSustitucion({ politicas: politicasSustUI, catalogoIngredientes, nombreBase: base, nombreNuevo: nuevo })}
                    onTerminarPersonalizacion={terminarPersonalizacion} configGlobal={configGlobal} promociones={promos.promocionesActivas}
                />
                {asistente.comboEnEspera && (
                    <ModalArmarCombo comboEnEspera={asistente.comboEnEspera} setComboEnEspera={asistente.setComboEnEspera} carrito={carrito} setCarrito={setCarrito}
                        productos={productos} clasificaciones={clasificaciones} baseUrl={apiUrl.replace('/api', '')} setItemAEditar={asistente.setItemEditandoId}
                        catalogoIngredientes={catalogoIngredientes} configGlobal={configGlobal} />
                )}
                <ModalCuentaAbierta isOpen={modalCuentaAbierta} onClose={() => setModalCuentaAbierta(false)} total={totalConEnvio} configGlobal={configGlobal}
                    onConfirm={(detalles) => { setModalCuentaAbierta(false); guardar.generarPedidoBD('Cuenta Abierta', detalles); }}
                    telefonoCliente={orden.telefonoCliente || orden.telefonoOrdenRapida} />
                <OfertaUpselling promocionVigente={promos.promocionVigente} setPromocionVigente={promos.setPromocionVigente} agregarUpsellAlCarrito={agregarUpsellAlCarrito}
                    apiUrl={apiUrl} productos={productos} clasificaciones={clasificaciones} />
                {modalBuscador && <ModalBuscadorCliente apiUrl={apiUrl} onSeleccionar={orden.seleccionarSugerencia} onCerrar={() => setModalBuscador(false)} />}
                <ModalNipPuntos abierto={puntos.modalNip} saldo={puntos.saldoCliente} nipInput={puntos.nipInput} errorNip={puntos.errorNip} verificando={puntos.verificandoNip}
                    onCambiar={puntos.cambiarNipInput} onVerificar={puntos.verificarNip} onCancelar={puntos.cancelarNip} />
                <ModalConfirmacionFinanciera confirmacion={guardar.confirmacionFinanciera} onCancelar={() => guardar.setConfirmacionFinanciera(null)}
                    onProceder={() => {
                        const c = guardar.confirmacionFinanciera;
                        guardar.generarPedidoBD(c.metodoAcelerado, c.detallesCuentaAbierta, true);
                        guardar.setConfirmacionFinanciera(null);
                    }} />
            </div>
        </div>
    );
};

export default PuntoDeVentaPrincipal;