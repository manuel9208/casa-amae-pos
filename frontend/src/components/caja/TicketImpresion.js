import React from 'react';
import { MessageCircle } from 'lucide-react';
import { leerContactoPedido } from '../../utils/pedidoContacto';
import { resumenPagoTicket } from './utils/cajaTicket';

const TicketImpresion = ({ ticketImprimir, configGlobal, apiUrl }) => {
  if (!ticketImprimir || !configGlobal) return null;

  // FUNCIÓN ESTRICTA: Elimina cualquier emoji o símbolo incompatible con impresoras térmicas
  const stripEmojis = (str) => {
    return String(str || '')
      .replace(/([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF])/g, '')
      .replace(/[⭐🔹🔸📝❌]/g, '')
      .trim();
  };

  const contacto = leerContactoPedido(ticketImprimir);
  const pago = resumenPagoTicket(ticketImprimir);

  // 🖼️ Dirección del logo armada de forma segura: quita solo el "/api" del final y cuida la diagonal
  const urlLogo = (() => {
    const logo = String(configGlobal.logo_url || '').trim();
    if (!logo) return null;
    if (/^https?:\/\//i.test(logo)) return logo;
    const base = String(apiUrl || '').replace(/\/api\/?$/, '');
    return `${base}${logo.startsWith('/') ? '' : '/'}${logo}`;
  })();

  const cleanPhone = contacto.telefono;
  const hasValidPhone = cleanPhone.length >= 10;

  const total = Number(ticketImprimir.total) || 0;
  const costoEnvio = Number(ticketImprimir.costo_envio) || 0;
  const descuentoPuntos = Number(ticketImprimir.descuento_puntos) || 0;
  const dinero = (n) => `$${Number(n || 0).toFixed(2)}`;

  // Una fila del ticket: texto a la izquierda, valor a la derecha
  const fila = (izq, der, clase = '', key) => (
    <div key={key} className={`flex justify-between gap-2 ${clase}`}>
      <span>{izq}</span>
      <span className="text-right">{der}</span>
    </div>
  );

  const handleWhatsApp = () => {
    if (hasValidPhone) {
      // 1. Extraemos y parseamos el carrito tal como lo hace tu tabla de impresión
      const carrito = typeof ticketImprimir.carrito === 'string'
        ? JSON.parse(ticketImprimir.carrito)
        : ticketImprimir.carrito;

      // 2. Construimos el texto del detalle de los productos
      let detallesPedido = '';
      carrito.forEach(item => {
        const cantidad = item.cantidad || 1;
        const precioTotalItem = (Number(item.precioFinal) * cantidad).toFixed(2);
        detallesPedido += `\n▪️ ${cantidad}x ${stripEmojis(item.nombre)} - $${precioTotalItem}`;

        // Si el producto tiene extras, los agregamos debajo
        if (item.extras && item.extras.length > 0) {
          const textoExtras = item.extras.map(e => stripEmojis(e.nombre)).join(', ');
          detallesPedido += `\n   └ Extras: ${textoExtras}`;
        }
      });

      // 3. Armamos el mensaje completo
      let texto = `Hola ${stripEmojis(ticketImprimir.cliente_nombre) || ''}, te comparto el detalle de tu orden #${ticketImprimir.numero_pedido}:\n${detallesPedido}\n`;

      // 4. Agregamos desglose financiero si aplica
      if (Number(ticketImprimir.costo_envio) > 0) {
        texto += `\n🛵 Envío: +$${Number(ticketImprimir.costo_envio).toFixed(2)}`;
      }
      if (Number(ticketImprimir.descuento_puntos) > 0) {
        texto += `\n⭐ Desc. Puntos: -$${Number(ticketImprimir.descuento_puntos).toFixed(2)}`;
      }

      const etiquetaTotal = pago.pagado ? '*Total pagado:*' : '*Total a pagar:*';
      texto += `\n\n${etiquetaTotal} *$${Number(ticketImprimir.total).toFixed(2)}*`;
      if (pago.pagado) {
        texto += `\nMétodo: ${pago.metodo}`;
      } else if (pago.pagaCon > 0) {
        texto += `\nPaga con: $${pago.pagaCon.toFixed(2)} · Cambio: $${pago.cambio.toFixed(2)}`;
      }
      texto += `\n\n¡Gracias por tu preferencia!`;

      // 5. Enviamos a WhatsApp
      const url = `https://wa.me/52${cleanPhone}?text=${encodeURIComponent(texto)}`;
      window.open(url, '_blank');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[10000] flex flex-col items-center justify-center p-4 print:bg-transparent print:backdrop-blur-none print:p-0 print:static print:block animate-in fade-in duration-200">

      <div className="mb-6 text-white text-center print:hidden animate-in slide-in-from-top-4">
        <div className="bg-emerald-500 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3 shadow-[0_0_20px_rgba(16,185,129,0.4)]">
          <span className="text-3xl">🧾</span>
        </div>
        <h2 className="font-black text-2xl tracking-tight">Generando Ticket</h2>
        <p className="text-sm font-medium text-slate-300 mt-1">Enviando orden a la impresora...</p>
      </div>

      <div className="bg-white text-black shadow-2xl print:shadow-none relative" style={{ width: '58mm', fontSize: '12px', fontFamily: 'monospace', margin: '0', padding: '4mm', boxSizing: 'border-box' }}>
        <div className="text-center mb-3">
          {urlLogo && (
            <img
              src={urlLogo}
              alt="Logo"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
              className="w-16 h-16 mx-auto mb-1 object-contain grayscale"
            />
          )}
          <h2 className="font-bold text-base uppercase leading-tight">{stripEmojis(configGlobal.nombre_negocio)}</h2>
          {configGlobal.ticket_domicilio && <p className="text-[10px] mt-1 whitespace-pre-line leading-tight">{stripEmojis(configGlobal.ticket_domicilio)}</p>}
          <p className="text-[10px] mt-1">Tel: {configGlobal.whatsapp}</p>
        </div>

        <div className="border-b border-black border-dashed pb-2 mb-2 text-[10px] uppercase">
          <p>Ticket: #{ticketImprimir.numero_pedido}</p>
          <p>Fecha: {new Date().toLocaleString()}</p>
          <p>Cliente: {stripEmojis(contacto.nombre)}</p>
          {contacto.telefono && <p>Tel: {contacto.telefono}</p>}
          <p>Tipo: {stripEmojis(ticketImprimir.tipo_consumo)}</p>
          {ticketImprimir.mesa && <p className="font-bold">MESA: {stripEmojis(ticketImprimir.mesa)}</p>}
          {contacto.direccion && contacto.direccion !== 'Pendiente de dirección' && (
            <p className="font-bold mt-1 text-[11px] leading-tight">DIR: {stripEmojis(contacto.direccion)}</p>
          )}
          {contacto.textoCobro && !pago.pagado && !pago.tieneInstruccion && (
            <p className="font-bold mt-1">&gt;&gt; {stripEmojis(contacto.textoCobro)}</p>
          )}
        </div>

        <table className="w-full text-left mb-2 text-[10px] uppercase">
          <thead>
            <tr className="border-b border-black border-dashed">
              <th className="pb-1 w-8">Cant</th>
              <th className="pb-1">Desc</th>
              <th className="text-right pb-1">Imp</th>
            </tr>
          </thead>
          <tbody className="align-top">
            {(typeof ticketImprimir.carrito === 'string' ? JSON.parse(ticketImprimir.carrito) : ticketImprimir.carrito).map((item, idx) => (
              <tr key={idx} className="border-b border-gray-300 border-dotted">
                <td className="pt-1">{item.cantidad || 1}</td>
                <td className="pt-1 pr-1">
                  {stripEmojis(item.nombre)}
                  {item.extras && item.extras.length > 0 && (
                    <div className="text-[9px] text-gray-700 normal-case leading-tight mt-0.5">
                      {item.extras.map(e => stripEmojis(e.nombre)).join(', ')}
                    </div>
                  )}
                </td>
                <td className="text-right pt-1">${(Number(item.precioFinal) * Number(item.cantidad || 1)).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* ── Bloque 1: la cuenta ── */}
        <div className="border-t border-black border-dashed pt-2 uppercase text-[10px]">
          {costoEnvio > 0 && fila('Subtotal', dinero(total - costoEnvio), 'text-gray-800')}
          {costoEnvio > 0 && fila('Envío', `+${dinero(costoEnvio)}`, 'text-gray-800')}
          {descuentoPuntos > 0 && fila('Desc Puntos', `-${dinero(descuentoPuntos)}`, 'text-gray-800')}
          {fila('Total', dinero(total), 'font-bold text-sm mt-1')}
        </div>

        {/* ── Bloque 2: cómo se paga (línea doble = termina la cuenta) ── */}
        <div className="border-t-4 border-double border-black mt-2 pt-2 uppercase text-[10px]">
          {fila('Método de pago', pago.metodo, 'font-bold')}
          {pago.desglose.map((pm, idx) =>
            fila(`> ${stripEmojis(pm.metodo)}`, dinero(pm.monto), 'pl-2 text-[9px] text-gray-700', idx)
          )}
          {pago.porCobrar > 0 && fila('Por cobrar', dinero(pago.porCobrar), 'font-bold mt-0.5')}
          {pago.pagaCon > 0 && fila('Paga con', dinero(pago.pagaCon))}
          {pago.pagaCon > 0 && fila('Cambio', dinero(pago.cambio), 'font-bold')}
        </div>

        {/* ── Bloque 3: estado del pago, solo y centrado ── */}
        <div className="border-t border-b border-black border-dashed mt-2 py-1.5 text-center uppercase font-black text-[12px]">
          *** {pago.estado} ***
        </div>

        <div className="text-center mt-3 text-[10px]">
          <p className="font-bold uppercase leading-tight">{stripEmojis(configGlobal.ticket_mensaje_final || '¡Gracias por su compra!')}</p>
          {configGlobal.ticket_firma_sistema && configGlobal.ticket_firma_sistema.trim() !== '' && (
            <p className="mt-2 text-[8px] opacity-50">{stripEmojis(configGlobal.ticket_firma_sistema)}</p>
          )}
        </div>
      </div>

      {hasValidPhone && (
        <div className="mt-8 print:hidden animate-in slide-in-from-bottom-4">
          <button
            onClick={handleWhatsApp}
            className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-3 rounded-2xl font-black flex items-center justify-center gap-2 mx-auto shadow-lg shadow-emerald-500/30 transition-all active:scale-95"
          >
            <MessageCircle size={20} />
            Enviar Ticket por WhatsApp
          </button>
        </div>
      )}
    </div>
  );
};

export default TicketImpresion;