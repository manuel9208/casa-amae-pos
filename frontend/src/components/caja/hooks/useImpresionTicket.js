// src/components/caja/hooks/useImpresionTicket.js
import { useState, useRef, useEffect } from 'react';
import { construirTextoTicket } from '../utils/cajaTicket';

const URL_TRADUCTOR_SILENCIOSO = 'http://127.0.0.1:4000/imprimir';

export const useImpresionTicket = ({ configGlobal, mostrarAlertaCaja }) => {
  const [ticketImprimir, setTicketImprimir] = useState(null);
  const timerRef = useRef(null);

  const limpiarEn = (ms) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { setTicketImprimir(null); timerRef.current = null; }, ms);
  };

  useEffect(() => {
    const ref = timerRef;
    return () => { if (ref.current) clearTimeout(ref.current); };
  }, []);

  const imprimirRawBT = (pedido) => {
    try {
      const base64 = btoa(unescape(encodeURIComponent(construirTextoTicket(pedido, configGlobal))));
      window.location.href = `intent:base64,${base64}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
      mostrarAlertaCaja('Imprimiendo', 'Abriendo la app RawBT para imprimir el ticket...', 'success');
    } catch (err) {
      mostrarAlertaCaja('Error de RawBT', 'No se pudo conectar con la aplicación de impresión instalada.', 'error');
    }
    limpiarEn(3000);
  };

  const imprimirTraductor = (pedido) => {
    try {
      const receipt = construirTextoTicket(pedido, configGlobal);
      const iframeName = `iframe_traductor_${Date.now()}`;
      const iframe = document.createElement('iframe');
      iframe.name = iframeName;
      iframe.style.display = 'none';
      document.body.appendChild(iframe);

      const form = document.createElement('form');
      form.target = iframeName;
      form.method = 'POST';
      form.action = URL_TRADUCTOR_SILENCIOSO;
      form.enctype = 'text/plain';
      form.style.display = 'none';

      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = '---NUEVO TICKET---';
      input.value = `\n\n${receipt}`;
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();

      mostrarAlertaCaja('Enviado', 'Ticket inyectado al Traductor Silencioso con éxito.', 'success');
      setTimeout(() => {
        if (document.body.contains(form)) document.body.removeChild(form);
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 2000);
    } catch (err) {
      mostrarAlertaCaja('Error', 'Fallo interno al enviar el texto del ticket.', 'error');
    }
    limpiarEn(8000);
  };

  const imprimirPDF = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      let terminado = false;
      const alTerminar = () => {
        if (terminado) return;
        terminado = true;
        window.removeEventListener('afterprint', alTerminar);
        setTicketImprimir(null);
      };
      window.addEventListener('afterprint', alTerminar);
      window.print();
      setTimeout(alTerminar, 8000);
    }, 1500);
  };

  const lanzarImpresion = async (pedido) => {
    if (!pedido) return;
    setTicketImprimir(pedido);
    const modo = configGlobal?.ticket_modo_impresion || 'pdf';

    if (modo === 'bluetooth') limpiarEn(3000);
    else if (modo === 'rawbt_nativo') imprimirRawBT(pedido);
    else if (modo === 'traductor_silencioso') imprimirTraductor(pedido);
    else imprimirPDF();
  };

  return { ticketImprimir, lanzarImpresion };
};