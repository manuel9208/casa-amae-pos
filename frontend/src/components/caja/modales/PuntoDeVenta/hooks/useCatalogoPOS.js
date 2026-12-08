import { useState, useMemo, useCallback } from 'react';

export const useCatalogoPOS = (productos = [], clasificaciones = []) => {
    const [categoriaActiva, setCategoriaActiva] = useState(null);

    const { disponibles, categoriasUnicas } = useMemo(() => {
        const activas = new Set(clasificaciones.map(c => c.nombre));
        const lista = productos.filter(p => { const cat = p.categoria || 'General'; return cat === 'General' || activas.has(cat); });
        return { disponibles: lista, categoriasUnicas: [...new Set(lista.map(p => p.categoria || 'General'))] };
    }, [productos, clasificaciones]);

    const productosFiltrados = useMemo(
        () => disponibles.filter(p => (p.categoria || 'General') === categoriaActiva),
        [disponibles, categoriaActiva]
    );

    const getPortadaCategoria = useCallback((catName) => {
        const c = clasificaciones.find(x => x.nombre === catName);
        return { imagen_url: c?.imagen_url || null, emoji: c?.emoji || '🍽️' };
    }, [clasificaciones]);

    return { categoriaActiva, setCategoriaActiva, categoriasUnicas, productosFiltrados, getPortadaCategoria };
};