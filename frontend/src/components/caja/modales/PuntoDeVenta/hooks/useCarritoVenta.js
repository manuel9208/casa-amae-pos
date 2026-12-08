import { useState, useCallback } from 'react';
import { validarCambioCantidad } from '../utils/reglasCarritoPOS';

export const useCarritoVenta = ({ carritoInicial = [], promocionesActivas = [], onAviso } = {}) => {
  const [carrito, setCarrito] = useState(carritoInicial);

  const cambiarCantidadCart = useCallback((idTicket, delta) => {
    const resultado = validarCambioCantidad({ carrito, idTicket, delta, promocionesActivas });
    if (!resultado.ok) {
      if (resultado.aviso && onAviso) onAviso(resultado.aviso);
      return;
    }
    setCarrito((prev) => prev.map((i) => (i.idTicket === idTicket ? { ...i, cantidad: resultado.cantidad } : i)));
  }, [carrito, promocionesActivas, onAviso]);

  // Igual que el original: quita solo el renglón tocado.
  const quitarDelCarrito = useCallback((idTicket) => {
    setCarrito((prev) => prev.filter((i) => i.idTicket !== idTicket));
  }, []);

  const agregarItemCarrito = useCallback((nuevoItem) => {
    setCarrito((prev) => [...prev, nuevoItem]);
  }, []);

  const agregarLoteCarrito = useCallback((items) => {
    if (!Array.isArray(items) || items.length === 0) return;
    setCarrito((prev) => [...prev, ...items]);
  }, []);

  const reemplazarItemCarrito = useCallback((idTicket, itemActualizado) => {
    setCarrito((prev) => prev.map((i) => (i.idTicket === idTicket ? itemActualizado : i)));
  }, []);

  const vaciarCarrito = useCallback(() => setCarrito([]), []);

  return {
    carrito, setCarrito, cambiarCantidadCart, quitarDelCarrito,
    agregarItemCarrito, agregarLoteCarrito, reemplazarItemCarrito, vaciarCarrito
  };
};