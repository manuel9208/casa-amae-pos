import { useState, useCallback, useMemo } from 'react';
import { construirPasosWiz } from '../utils/productoPOS';

export const useAsistenteProducto = () => {
    const [productoEnEspera, setProductoEnEspera] = useState(null);
    const [itemEditandoId, setItemEditandoId] = useState(null);
    const [comboEnEspera, setComboEnEspera] = useState(null);
    const [pasoPersonalizacion, setPasoPersonalizacion] = useState(0);
    const [opcionSeleccionada, setOpcionSeleccionada] = useState(null);
    const [saborSeleccionado, setSaborSeleccionado] = useState(null);
    const [gruposSeleccionados, setGruposSeleccionados] = useState({});
    const [gruposOpcionalesSeleccionados, setGruposOpcionalesSeleccionados] = useState({});
    const [ingredientesBase, setIngredientesBase] = useState([]);
    const [ingredientesSustituidos, setIngredientesSustituidos] = useState({});
    const [ingredienteDesplegado, setIngredienteDesplegado] = useState(null);
    const [extrasSeleccionados, setExtrasSeleccionados] = useState([]);
    const [notaProducto, setNotaProducto] = useState('');
    const [cantidadProducto, setCantidadProducto] = useState(1);

    const limpiarPasos = useCallback(() => {
        setPasoPersonalizacion(0); setOpcionSeleccionada(null); setSaborSeleccionado(null);
        setGruposSeleccionados({}); setGruposOpcionalesSeleccionados({}); setIngredientesBase([]);
        setIngredientesSustituidos({}); setIngredienteDesplegado(null); setExtrasSeleccionados([]);
        setNotaProducto(''); setCantidadProducto(1);
    }, []);

    const resetWizard = useCallback(() => {
        setProductoEnEspera(null); setItemEditandoId(null); limpiarPasos();
    }, [limpiarPasos]);

    const queue = useMemo(
        () => (Array.isArray(productoEnEspera) ? productoEnEspera : (productoEnEspera ? [productoEnEspera] : [])),
        [productoEnEspera]
    );
    const currentItem = queue[0] || null;

    const avanzarCola = useCallback(() => {
        if (queue.length > 1) { setProductoEnEspera(queue.slice(1)); limpiarPasos(); }
        else resetWizard();
    }, [queue, limpiarPasos, resetWizard]);

    const abrirProductos = useCallback((lista, idEditar = null) => {
        limpiarPasos(); setItemEditandoId(idEditar); setProductoEnEspera(lista);
    }, [limpiarPasos]);

    const pasosWiz = useMemo(() => construirPasosWiz(currentItem), [currentItem]);

    return {
        currentItem, queue, itemEditandoId, setItemEditandoId, comboEnEspera, setComboEnEspera,
        cantidadProducto, resetWizard, avanzarCola, abrirProductos,
        propsAsistente: {
            productoEnEspera: currentItem, pasosWiz, pasoActualObj: pasosWiz[pasoPersonalizacion] || null,
            pasoPersonalizacion, setPasoPersonalizacion, opcionSeleccionada, setOpcionSeleccionada,
            saborSeleccionado, setSaborSeleccionado, gruposSeleccionados, setGruposSeleccionados,
            gruposOpcionalesSeleccionados, setGruposOpcionalesSeleccionados, ingredientesBase, setIngredientesBase,
            ingredientesSustituidos, setIngredientesSustituidos, ingredienteDesplegado, setIngredienteDesplegado,
            extrasSeleccionados, setExtrasSeleccionados, notaProducto, setNotaProducto,
            cantidadProducto, setCantidadProducto, resetWizard,
            queueLength: queue.length, onCancelarPersonalizacion: avanzarCola
        }
    };
};