// frontend/src/components/caja/vistas/comandas/EtiquetasPedido.js
// Etiquetas reutilizables: estado del pedido · pago · método · tipo de consumo
import React from 'react';
import { Wallet } from 'lucide-react';
import { infoEstado, infoPago, textoMetodo, desgloseMixto } from '../../../../utils/pedidoEstados';

const BASE = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs md:text-sm font-black leading-none';

const EtiquetasPedido = ({ pedido, prefijoTipo = '' }) => {
  const estado = infoEstado(pedido);
  const pago = infoPago(pedido);
  const metodo = textoMetodo(pedido);
  const mixto = pedido?.metodo_pago === 'Mixto' ? desgloseMixto(pedido) : '';

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} uppercase tracking-wide ${estado.insignia}`}>{estado.texto}</span>
        {pago && <span className={`${BASE} uppercase tracking-wide ${pago.insignia}`}>{pago.texto}</span>}
        {metodo && (
          <span className={`${BASE} bg-white text-slate-900 border-2 border-slate-300`}>
            <Wallet size={14} className="shrink-0" /> {metodo}
          </span>
        )}
        {pedido?.tipo_consumo && (
          <span className={`${BASE} uppercase bg-slate-100 text-slate-700 border border-slate-300`}>
            {prefijoTipo}{pedido.tipo_consumo}
          </span>
        )}
      </div>
      {mixto && <p className="text-xs md:text-sm font-bold text-slate-700">↳ {mixto}</p>}
    </div>
  );
};

export default React.memo(EtiquetasPedido);