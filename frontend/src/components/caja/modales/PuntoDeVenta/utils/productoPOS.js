// Utilidades puras para preparar productos antes del asistente de personalización.
const FLAGS_TEMPORALES = [
    '_esPromo', '_nombrePromo', '_variacionBasePromo', '_isCustomizedChild', '_variacionesBaseComboHijo',
    '_comboGroupId', '_esComboBuilder', '_configuracionCombo', '_esCombo', '_comboId', '_precioDescontadoAplicado'
];

export const clonarProductoLimpio = (producto) => {
    const copia = JSON.parse(JSON.stringify(producto));
    FLAGS_TEMPORALES.forEach((k) => delete copia[k]);
    return copia;
};

export const leerJSON = (valor, porDefecto) => {
    if (typeof valor !== 'string') return valor || porDefecto;
    try { return JSON.parse(valor || 'null') ?? porDefecto; } catch (e) { return porDefecto; }
};

const porNombre = (a, b) => a.nombre.localeCompare(b.nombre);

export const construirPasosWiz = (item) => {
    if (!item) return [];
    const opciones = item.opciones || [];
    const pasos = [];

    const tamanos = opciones.filter(o => o.categoria === 'Tamaño');
    const sabores = opciones.filter(o => o.tipo === 'variacion' && o.categoria !== 'Tamaño');
    const gruposObl = [...new Set(opciones.filter(o => o.tipo === 'grupo_obligatorio').map(o => o.categoria))];
    const gruposOpc = {};
    opciones.filter(o => o.tipo === 'grupo_opcional').forEach(o => {
        if (!gruposOpc[o.categoria]) gruposOpc[o.categoria] = { limite: o.limite || 1, opciones: [] };
        gruposOpc[o.categoria].opciones.push(o);
    });

    if (tamanos.length > 0) pasos.push({ id: 'tamano', tipo: 'tamaño', titulo: 'Elige el Tamaño *', opciones: tamanos });
    if (sabores.length > 0) pasos.push({ id: 'sabor', tipo: 'sabor', titulo: 'Elige un Sabor *', opciones: sabores.sort(porNombre) });

    gruposObl.forEach(g => pasos.push({
        id: `grupo_obl_${g}`, tipo: 'grupo_obligatorio', titulo: `Elige: ${g} *`, categoria: g,
        opciones: opciones.filter(o => o.tipo === 'grupo_obligatorio' && o.categoria === g).sort(porNombre)
    }));
    Object.keys(gruposOpc).forEach(g => pasos.push({
        id: `grupo_opc_${g}`, tipo: 'grupo_opcional', titulo: `Personaliza: ${g}`, categoria: g,
        limite: gruposOpc[g].limite, opciones: gruposOpc[g].opciones.sort(porNombre)
    }));

    const bases = opciones.filter(o => o.tipo === 'base').sort(porNombre);
    if (bases.length > 0) pasos.push({ id: 'quitar_ingredientes', tipo: 'quitar_ingredientes', titulo: 'Modificar Ingredientes Base', opciones: bases });

    pasos.push({ id: 'extras_notas', tipo: 'extras_notas', titulo: 'Añadir Extras y Notas' });
    return pasos;
};