import { useEffect } from 'react';

// Evita recargar la página con un carrito abierto (se ignora mientras se guarda el pedido)
export const useProteccionRecarga = (activo) => {
    useEffect(() => {
        if (!activo) return undefined;
        const manejar = (e) => {
            if (window.__isGuardandoPedido) return;
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', manejar);
        return () => window.removeEventListener('beforeunload', manejar);
    }, [activo]);
};