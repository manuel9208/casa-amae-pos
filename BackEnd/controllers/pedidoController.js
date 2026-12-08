const PedidoService = require('../services/pedidos/pedido.service');
const ErrorNegocio = require('../utils/errorNegocio');
const PedidoActualizarService = require('../services/pedidos/pedidoActualizar.service');
const PedidoEstadoService = require('../services/pedidos/pedidoEstado.service');
const { eventoNotificacionPorEstado } = require('../calculos/pedidoEstado');
const PedidoAlertaService = require('../services/pedidos/pedidoAlerta.service');
const PedidoConsultaService = require('../services/pedidos/pedidoConsulta.service');
const PedidoItemsService = require('../services/pedidos/pedidoAgregarItems.service');
const PedidoCobroService = require('../services/pedidos/pedidoCobro.service');

const db = require('../config/db');
const webpush = require('web-push');
const cocinaOperativaCtrl = require('./cocinaOperativaController');
const { resolverVariables } = require('../utils/envResolver'); // 🆕 MULTI-TENANT
const notificacionesConfigCtrl = require('./notificacionesConfigController'); // 🆕 FASE 3: cierre de círculo (require en un solo sentido, sin ciclo)

// 💳 Métodos de pago que significan "el dinero ya entró".
// 'Tarjeta' se conserva para que los pedidos históricos sigan contando.
const METODOS_TARJETA = ['Tarjeta', 'Tarjeta de Débito', 'Tarjeta de Crédito'];
const METODOS_PAGADOS = ['Efectivo', ...METODOS_TARJETA, 'Transferencia', 'Mixto', 'Puntos'];

// 🆕 MULTI-TENANT: ya NO se configura una sola vez al arrancar el servidor
// con process.env global. Ahora se resuelve POR EMPRESA, justo antes de cada
// tanda de envíos, leyendo primero empresas.variables y cayendo a process.env
// si esa empresa aún no configuró sus propias llaves VAPID (fallback seguro).
// 🆕 Aviso visible (máx. 1 vez por hora y empresa) cuando el push no puede enviarse por falta de llaves
const avisosVapid = new Map();
const avisarSinVapid = (empresaId, motivo) => {
  const ahora = Date.now();
  if (ahora - (avisosVapid.get(empresaId) || 0) < 60 * 60 * 1000) return;
  avisosVapid.set(empresaId, ahora);
  console.warn(`⚠️ [PUSH] Empresa ${empresaId}: ${motivo}. No se enviarán notificaciones push hasta configurarlas en Admin Empresas.`);
};

const configurarVapidPorEmpresa = async (empresaId) => {
    try {
        // 🔒 Candado comercial del Admin Global: push apagado para esta empresa (default: encendido)
        const flagPush = await db.query('SELECT notificaciones_push FROM empresas WHERE id = $1', [empresaId]);
        if (flagPush.rows[0] && flagPush.rows[0].notificaciones_push === false) return null;

        const vars = await resolverVariables(empresaId, ['VAPID_EMAIL', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']);
        const email = String(vars.VAPID_EMAIL || 'soporte@pos.com').trim();
        const publicKey = String(vars.VAPID_PUBLIC_KEY || '').trim();
        const privateKey = String(vars.VAPID_PRIVATE_KEY || '').trim();
        if (publicKey && privateKey) {
        // El valor guardado puede traer ya "mailto:" o ser https://: solo se antepone si hace falta
        const subject = /^(mailto:|https?:\/\/)/i.test(email) ? email : `mailto:${email}`;
          return { subject, publicKey, privateKey }; // se pasa en CADA envío: sin estado global entre empresas
        }
            avisarSinVapid(empresaId, 'sin llaves VAPID (ni propias en Admin Empresas ni globales en el servidor)');
        return null;
        } catch (e) {
        console.log("No se pudieron configurar las llaves VAPID para la empresa:", empresaId, e.message);
        return false;
    }
};

// =========================================================
// FUNCIONES GLOBALES DE NOTIFICACIÓN PUSH
// =========================================================
// 🆕 Envía con las llaves de ESTA empresa y borra suscripciones muertas (404/410).
// El log trae el status: 401/403 = llave distinta, 410 = suscripción expirada.
const enviarPushSeguro = async (sub, payload, vapidDetails, empresaId, etiqueta) => {
  try {
    await webpush.sendNotification(sub, payload, { vapidDetails });
  } catch (e) {
    console.log(`Push no entregado (${etiqueta}, empresa ${empresaId}): status=${e.statusCode || '-'} ${e.body ? String(e.body).slice(0, 120) : e.message}`);
    if ((e.statusCode === 404 || e.statusCode === 410) && sub && sub.endpoint) {
      db.query("DELETE FROM suscripciones_push WHERE suscripcion->>'endpoint' = $1 AND empresa_id = $2", [sub.endpoint, empresaId]).catch(() => {});
    }
  }
};

const notificarCliente = async (cliente_id, titulo, cuerpo, empresaId) => { // 🆕 TENANT: nuevo parámetro empresaId
    if(!cliente_id) return;
    try {
        const vapidListo = await configurarVapidPorEmpresa(empresaId); // 🆕 por empresa, antes de enviar
        if (!vapidListo) return;

        const subs = await db.query("SELECT suscripcion FROM suscripciones_push WHERE cliente_id = $1 AND empresa_id = $2", [cliente_id, empresaId]); // 🔒 FILTRO EMPRESA
        const payload = JSON.stringify({ title: titulo, body: cuerpo });
        for(let row of subs.rows) {
            const sub = typeof row.suscripcion === 'string' ? JSON.parse(row.suscripcion) : row.suscripcion;
            await enviarPushSeguro(sub, payload, vapidListo, empresaId, 'cliente');
        }
    } catch(e) { console.error("Error al notificar cliente:", e.message); }
};

const notificarStaff = async (rolesArray, titulo, cuerpo, empresaId) => { // 🆕 TENANT: nuevo parámetro empresaId
    try {
        const vapidListo = await configurarVapidPorEmpresa(empresaId); // 🆕 por empresa, antes de enviar
        if (!vapidListo) return;

        let query = "SELECT s.suscripcion FROM suscripciones_push s JOIN usuarios u ON s.usuario_id = u.id";
        let subs;
        if (rolesArray && rolesArray.length > 0) {
            const placeholders = rolesArray.map((_, i) => `$${i+1}`).join(',');
            query += ` WHERE u.rol IN (${placeholders}) AND u.empresa_id = $${rolesArray.length + 1} AND s.empresa_id = $${rolesArray.length + 1}`; // 🔒 FILTRO EMPRESA
            subs = await db.query(query, [...rolesArray, empresaId]);
        } else {
            query += ` WHERE u.empresa_id = $1 AND s.empresa_id = $1`; // 🔒 FILTRO EMPRESA
            subs = await db.query(query, [empresaId]);
        }
        const payload = JSON.stringify({ title: titulo, body: cuerpo });
        for(let row of subs.rows) {
            const sub = typeof row.suscripcion === 'string' ? JSON.parse(row.suscripcion) : row.suscripcion;
            await enviarPushSeguro(sub, payload, vapidListo, empresaId, 'staff');
        }
    } catch(e) { console.error("Error al notificar staff:", e.message); }
};

// =========================================================================
// 🆕 FASE 3 (cierre de círculo): disparador genérico de eventos.
// Sustituye los bloques hardcodeados de notificarStaff/notificarCliente —
// ahora TODO pasa por lo configurado en notificaciones_configuracion
// (destinatarios por rol + mensajes editables), con fallback automático
// a los defaults (= comportamiento actual) si el negocio nunca lo tocó.
// El canal "cliente_whatsapp" NO se envía aquí (ver nota de plantillas Meta
// en el plan de WhatsApp) — solo se resuelve destinatarios/mensaje de
// Staff y Push-Cliente, que no tienen esa restricción.
// =========================================================================
const TITULOS_PUSH_STAFF = {
    pedido_nuevo: '¡Nuevo Pedido!',
    pedido_directo_cocina: '👨‍🍳 Nueva Comanda (Comedor)',
    pedido_confirmado_cocina: '👨‍🍳 Nueva Comanda',
    en_preparacion: 'Preparando Orden',
    pedido_listo: 'Orden Lista ✅',
    asignado_repartidor: '🛵 Pedido Asignado', // 🆕 FASE 3
    entregado: 'Pedido Entregado', // 🆕 FASE 3
    cancelado: 'Pedido Cancelado ❌'
};
const TITULOS_PUSH_CLIENTE = {
    pedido_nuevo: 'Orden Recibida 🕒',
    pedido_directo_cocina: 'Orden Confirmada ✅',
    pedido_confirmado_cocina: 'Orden Confirmada ✅',
    en_preparacion: '¡En el fuego! 🔥',
    pedido_listo: '¡Tu comida está lista! 🍔',
    repartidor_en_camino: '¡Orden en Camino! 🛵',
    entregado: '¡Gracias por tu compra! 🙌', // 🆕 FASE 3
    cancelado: 'Pedido Cancelado'
};

const dispararEvento = async (empresaId, evento, datos = {}) => {
    try {
        const cfg = await notificacionesConfigCtrl.obtenerConfigEventoInterno(empresaId, evento);
        if (!cfg) return; // evento no reconocido en el catálogo: no rompe nada, simplemente no notifica

        const reemplazarVariables = (txt) => {
            if (!txt) return txt;
            let out = txt;
            Object.keys(datos).forEach(key => { out = out.replace(new RegExp(`{{${key}}}`, 'g'), datos[key] ?? ''); });
            return out;
        };

        const rolesStaff = ['admin', 'gerente', 'cajero', 'chef', 'cocina', 'ayudante_cocina', 'repartidor']
            .filter(rol => cfg.destinatarios[rol]);

        if (rolesStaff.length > 0 && cfg.mensaje_staff) {
            notificarStaff(rolesStaff, TITULOS_PUSH_STAFF[evento] || 'Notificación', reemplazarVariables(cfg.mensaje_staff), empresaId);
        }

        if (cfg.destinatarios.cliente_push && datos.cliente_id && cfg.mensaje_cliente_push) {
            notificarCliente(datos.cliente_id, TITULOS_PUSH_CLIENTE[evento] || 'Notificación', reemplazarVariables(cfg.mensaje_cliente_push), empresaId);
        }

        // 🆕 WhatsApp al cliente — SOLO si hay plantilla aprobada mapeada para este evento.
        const nombrePlantilla = TEMPLATES_WHATSAPP_CLIENTE[evento];
        if (cfg.destinatarios.cliente_whatsapp && datos.pedido) {
            const telefonoCliente = await resolverTelefonoCliente(empresaId, datos.pedido);
            if (telefonoCliente) {
                const negocioRes = await db.query('SELECT nombre_negocio FROM configuracion WHERE empresa_id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
                const nombreNegocio = negocioRes.rows[0]?.nombre_negocio || 'nuestro restaurante';
                let parametrosTexto;
                if (evento === 'pedido_listo') {
                    const instruccion = datos.pedido.tipo_consumo === 'Domicilio' ? 'Ya va en camino a tu domicilio 🛵' : datos.pedido.tipo_consumo === 'Recoger en Local' ? 'Puedes pasar a la sucursal por ella 🚗' : 'Por favor pasa a la barra a recogerla 🍔';
                    parametrosTexto = [datos.numero_pedido, nombreNegocio, instruccion];
                } else {
                    parametrosTexto = [datos.numero_pedido, nombreNegocio];
                }
                const textoLibre = reemplazarVariables(
  String(cfg.mensaje_cliente_whatsapp || '')
    .replace(/{{nombre_negocio}}/g, nombreNegocio)
    .replace(/{{instruccion_entrega}}/g, parametrosTexto[2] || '')
);
enviarPlantillaWhatsApp(empresaId, telefonoCliente, nombrePlantilla, parametrosTexto, textoLibre);
            }
        }
    } catch (e) {
        console.error(`Error al disparar evento "${evento}":`, e.message);
    }
};
exports.dispararEvento = dispararEvento; // 🆕 FASE 3: reutilizado por repartidorController.js (Principio DRY)

// 🆕 Resuelve el teléfono del cliente para un pedido — MISMO criterio que ya
// usaba el bloque inline de 'Listo' (cliente registrado o CONTACTO: en la dirección).
const resolverTelefonoCliente = async (empresaId, pedido) => {
    const telPedido = String(pedido.cliente_telefono || '').replace(/\D/g, '');
    if (telPedido.length === 10) return telPedido;
    if (pedido.cliente_id) {
        const clienteRes = await db.query('SELECT telefono FROM clientes WHERE id = $1 AND empresa_id = $2', [pedido.cliente_id, empresaId]);
        if (clienteRes.rows.length > 0) return clienteRes.rows[0].telefono;
    } else if (pedido.direccion_entrega && pedido.direccion_entrega.includes('CONTACTO:')) {
        const match = pedido.direccion_entrega.match(/CONTACTO:\s*(\d+)/);
        if (match && match[1]) return match[1];
    }
    return null;
};

// 🆕 Envío genérico de plantilla aprobada de Meta — reutilizable para cualquier evento.
// Si Meta aún no aprueba la plantilla, solo lo loguea (no rompe el flujo del pedido).
const enviarPlantillaWhatsApp = async (empresaId, telefonoCliente, nombrePlantilla, parametrosTexto, textoLibre = '') => {
    try {
        // 🆕 FASE 2: candado comercial — revalidación real en backend, nunca confiar solo en el candado visual de NotificacionesWA.js
        const empresaFlagRes = await db.query('SELECT whatsapp_notificaciones FROM empresas WHERE id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
        const comercialHabilitado = empresaFlagRes.rows[0]?.whatsapp_notificaciones === true;
        if (!comercialHabilitado) return;

        // 🆕 CANAL ÚNICO: el elegido en Centro Omnicanal (whatsapp_configuraciones).
        // Baileys / 360dialog envían texto libre; Meta sigue usando plantillas aprobadas.
        const waCfgRes = await db.query('SELECT * FROM whatsapp_configuraciones WHERE empresa_id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
        const waCfg = waCfgRes.rows[0];
        if (waCfg && (waCfg.proveedor === 'baileys' || waCfg.proveedor === '360dialog')) {
        if (!textoLibre || !telefonoCliente || String(telefonoCliente).length !== 10) return;
        const { enviarTextoPorProveedor } = require('../utils/whatsappHelpers');
        const enviado = await enviarTextoPorProveedor(waCfg, `52${telefonoCliente}`, textoLibre);
        if (!enviado) console.error(`⚠️ No se pudo enviar la notificación por ${waCfg.proveedor} (empresa ${empresaId}).`);
        return;
        }

        let config = null;
        if (waCfg && waCfg.proveedor === 'meta' && waCfg.meta_phone_id && waCfg.meta_api_token) {
            config = { wa_api_token: waCfg.meta_api_token, wa_phone_id: waCfg.meta_phone_id };
        } else {
            const configRes = await db.query('SELECT wa_api_activa, wa_api_token, wa_phone_id FROM configuracion WHERE empresa_id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
            const legacy = configRes.rows[0];
            if (legacy && (legacy.wa_api_activa === true || legacy.wa_api_activa === 'true') && legacy.wa_api_token && legacy.wa_phone_id) config = legacy;
        }
        if (!config || !nombrePlantilla) return; // Meta solo envía plantillas aprobadas
        if (!telefonoCliente || telefonoCliente.length !== 10) return;

        const numeroDestino = `52${telefonoCliente}`;
        const payloadMeta = {
            messaging_product: "whatsapp", recipient_type: "individual", to: numeroDestino, type: "template",
            template: {
                name: nombrePlantilla, language: { code: "es_MX" },
                components: [{ type: "body", parameters: parametrosTexto.map(texto => ({ type: "text", text: String(texto) })) }]
            }
        };
        const waRes = await fetch(`https://graph.facebook.com/v17.0/${config.wa_phone_id}/messages`, {
            method: 'POST', headers: { 'Authorization': `Bearer ${config.wa_api_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payloadMeta)
        });
        const waData = await waRes.json();
        if (!waData.error) console.log(`✅ Plantilla "${nombrePlantilla}" enviada a ${numeroDestino}`);
        else console.error(`⚠️ Meta rechazó la plantilla "${nombrePlantilla}" (posiblemente aún no aprobada):`, waData.error.message);
    } catch (e) { console.error("Error de red al enviar plantilla de WhatsApp:", e.message); }
};

// 🆕 Mapa evento -> nombre de plantilla APROBADA en Meta. Si el evento no está
// aquí (o Meta aún no la aprueba), simplemente no se intenta el envío por
// WhatsApp, aunque el toggle del negocio esté activo — así nunca se manda
// texto libre fuera de ventana de 24h, que Meta rechazaría de inmediato.
const TEMPLATES_WHATSAPP_CLIENTE = {
    pedido_listo: 'alerta_pedido_listo',             // ✅ ya aprobada y en uso
    repartidor_en_camino: 'alerta_pedido_en_camino', // ⏳ pendiente de aprobación en Meta
    cancelado: 'alerta_pedido_cancelado'             // ⏳ pendiente de aprobación en Meta
};

const limpiarNulos = (obj) => {
    const newObj = { ...obj };
    for (let key in newObj) { if (newObj[key] === undefined) { delete newObj[key]; } }
    return newObj;
};

// =========================================================
// OBTENER HISTORIAL DEL DÍA
// =========================================================
exports.obtenerPedidosHoy = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const pedidos = await PedidoConsultaService.obtenerPedidosHoy({ empresaId });
        res.json(pedidos);
    } catch (error) {
        console.error('Error al obtener pedidos de hoy:', error.message);
        res.status(500).json({ error: 'Error al obtener pedidos' });
    }
};

// =========================================================
// CREAR UN NUEVO PEDIDO (Motor con Fallback Múltiple JSONB)
// =========================================================
exports.crearPedido = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const { pedido, evento } = await PedidoService.crearPedido({
            empresaId,
            datos: limpiarNulos(req.body),
            usuarioId: req.usuario?.id || null // 🔐 sale del token, nunca del body
        });

        const io = req.app.get('io');
        if (io) {
            io.to(`empresa_${empresaId}`).emit('catalogo_actualizado'); // 🔒 FILTRO EMPRESA
            io.to(`empresa_${empresaId}`).emit('nuevo_pedido'); // 🔒 FILTRO EMPRESA
        }

        dispararEvento(empresaId, evento, { numero_pedido: pedido.numero_pedido, cliente_id: pedido.cliente_id });
        res.status(201).json(pedido);
    } catch (error) {
        if (error instanceof ErrorNegocio) {
            return res.status(error.status).json({ error: error.message });
        }
        console.error('Error al crear pedido:', error);
        res.status(500).json({ error: 'Error en el servidor al crear pedido' });
    }
};

// =========================================================
// ACTUALIZAR DATOS BRUTOS DEL PEDIDO
// =========================================================
exports.actualizarPedido = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const resultado = await PedidoActualizarService.actualizarPedido({
            empresaId,
            pedidoId: req.params.id,
            datos: req.body
        });

        if (resultado.sinCambios) return res.json({ success: true, message: 'No hay cambios' });

        // 👇 FIX: Sincronización Total — avisa a las demás pantallas de la empresa
        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('pedido_actualizado'); // 🔒 FILTRO EMPRESA

        res.json(resultado.pedido);
    } catch (error) {
        if (error instanceof ErrorNegocio) {
            return res.status(error.status).json({ error: error.message, ...error.extra });
        }
        console.error("Error al actualizar pedido:", error);
        res.status(500).json({ error: 'Error en el servidor al actualizar pedido' });
    }
};

// =========================================================
// MOTOR DE TRANSICIONES DE ESTADO Y FLUJO DE CAJA-COCINA
// =========================================================
exports.actualizarEstado = async (req, res) => {
    const { id } = req.params;
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const { pedido: pedidoActual, estadoReal } = await PedidoEstadoService.actualizarEstado({
            empresaId, pedidoId: id, datos: req.body,
            usuarioId: req.usuario?.id || null // 🔐 quién cobra
        });

        // 👇 FASE 2: Log append-only de colaboración (quién preparó/ayudó/terminó cada ítem y cuándo)
        const { log_evento } = req.body;
        if (log_evento && Array.isArray(log_evento.indices) && log_evento.accion) {
            log_evento.indices.forEach(idx => {
                cocinaOperativaCtrl.registrarEventoProduccion(id, idx, log_evento.usuario_id, log_evento.accion, empresaId); // 🆕 TENANT
            });
        }

        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('pedido_actualizado');

        // 🆕 FASE 3: notificaciones por evento
        const evento = eventoNotificacionPorEstado(estadoReal);
        if (evento) {
            dispararEvento(empresaId, evento, { numero_pedido: pedidoActual.numero_pedido, cliente_id: pedidoActual.cliente_id, pedido: pedidoActual });
        }

        // 🧾 Ticket por WhatsApp (opcional: lo decide el cajero en Caja). Nunca rompe la actualización del pedido.
        let ticketWhatsapp = null;
        if (req.body.enviar_ticket_whatsapp === true) {
            try {
                ticketWhatsapp = await require('../utils/whatsappTicketCaja').enviarTicketPedido(empresaId, id);
            } catch (errTicket) {
                console.error(`⚠️ Ticket por WhatsApp falló (empresa ${empresaId}):`, errTicket.message);
                ticketWhatsapp = { ok: false, motivo: 'envio_fallido' };
            }
        }

        res.json(ticketWhatsapp ? { ...pedidoActual, ticket_whatsapp: ticketWhatsapp } : pedidoActual);
    } catch (error) {
        if (error instanceof ErrorNegocio) return res.status(error.status).json({ error: error.message });
        console.error('Error al actualizar estado:', error);
        res.status(500).json({ error: 'Error al actualizar estado' });
    }
};

exports.actualizarAlerta = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const p = await PedidoAlertaService.actualizarAlerta({
            empresaId, pedidoId: req.params.id, alertaCocina: req.body.alerta_cocina
        });

        if (req.body.notificar_cliente && p) {
            if (p.cliente_id && typeof notificarCliente !== 'undefined') {
                await notificarCliente(p.cliente_id, '¡Tu Repartidor llegó! 🛵', `Se encuentra afuera de tu domicilio para entregarte la orden #${p.numero_pedido}.`, empresaId); // 🆕 TENANT
            }
        }

        // 🐞 FIX: Faltaba emitir 'pedido_actualizado'. Sin esto, Caja (que no tiene
        // polling de respaldo como sí tiene Cocina.js) nunca se enteraba en vivo de
        // un nuevo "Faltante" reportado por Cocina, ni Cocina se enteraba de la
        // respuesta de Caja, hasta que alguien recargaba la página manualmente (F5).
        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('pedido_actualizado');
        
        res.json(p || {});
    } catch (error) {
        console.error("Error al actualizar alerta:", error);
        res.status(500).json({ error: 'Error al actualizar alerta' });
    }
};

exports.obtenerHistorialAuditoria = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    const { periodo, fecha } = req.query; // 🆕 FIX: antes se ignoraban, traía hasta 3000 pedidos de TODAS las fechas

    try {
        const pedidos = await PedidoConsultaService.obtenerHistorialAuditoria({ empresaId, periodo, fecha });
        res.json(pedidos);
    } catch (error) {
        console.error("Error al obtener historial de auditoría:", error);
        res.status(500).json({ error: 'Error al obtener historial' });
    }
};

exports.obtenerPedidosCliente = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const pedidos = await PedidoConsultaService.obtenerPedidosCliente({
            empresaId, clienteId: req.params.cliente_id
        });
        res.json(pedidos);
    } catch (error) {
        console.error('Error al obtener pedidos del cliente:', error.message);
        res.status(500).json({ error: 'Error al obtener pedidos del cliente' });
    }
};

// =========================================================
// 🍽️ AGREGAR PLATILLOS A UN PEDIDO EXISTENTE (Opción B: motor de inventario DUPLICADO)
// No modifica ni reutiliza código de crearPedido/actualizarEstado — cero riesgo sobre lo existente.
// Reglas de negocio acordadas:
//  - Bloquea: Cancelado, Liquidado, Finalizado-sin-mesa (genera Nuevo Pedido en su lugar),
//    Finalizado-con-mesa-ya-liberada, y pedidos ya incluidos en un Corte de Caja.
//  - Si NO estaba pagado: solo se suma el total, sin preguntar método de pago.
//  - Si YA estaba pagado: la diferencia se cobra con el método que indique el frontend
//    (metodo_pago_diferencia). Si es el mismo método -> se suma. Si es distinto -> Mixto con desglose.
//  - Respeta la bandera usa_cocina: si hay cocina, reabre el pedido a 'Preparando' para que
//    el nuevo platillo aparezca en el KDS (los ítems viejos, al conservar su 'estado', no reaparecen).
//    Si no hay cocina, el pedido completo pasa/sigue en 'Listo'.
// =========================================================
exports.agregarItemsAPedido = async (req, res) => {
    const empresaId = req.empresa_id; // 🆕 TENANT
    try {
        const { pedido, diferencia, itemsAgregados } = await PedidoItemsService.agregarItems({
            empresaId,
            pedidoId: req.params.id,
            itemsNuevos: req.body.items,
            metodoPagoDiferencia: req.body.metodo_pago_diferencia
        });

        const io = req.app.get('io');
        if (io) {
            io.to(`empresa_${empresaId}`).emit('catalogo_actualizado'); // 🔒 FILTRO EMPRESA
            io.to(`empresa_${empresaId}`).emit('pedido_actualizado');   // 🔒 FILTRO EMPRESA
        }

        res.json({ pedido, diferencia, items_agregados: itemsAgregados });
    } catch (error) {
        if (error instanceof ErrorNegocio) {
            return res.status(error.status).json({ error: error.message, ...error.extra });
        }
        console.error('Error al agregar platillos al pedido:', error);
        res.status(500).json({ error: 'Error en el servidor al agregar los platillos.' });
    }
};

// =========================================================
// 💳 COBRO: única vía segura. El total, los puntos, el cambio y el estado los decide el servidor.
// =========================================================
exports.cobrarPedido = async (req, res) => {
    const empresaId = req.empresa_id;
    try {
        const r = await PedidoCobroService.cobrar({ empresaId, pedidoId: req.params.id, datos: req.body, usuarioId: req.usuario?.id || null });

        const io = req.app.get('io');
        if (io) io.to(`empresa_${empresaId}`).emit('pedido_actualizado'); // 🔒 FILTRO EMPRESA

        if (r.estadoReal !== r.estadoPrevio) {
            const evento = eventoNotificacionPorEstado(r.estadoReal);
            if (evento) dispararEvento(empresaId, evento, { numero_pedido: r.pedido.numero_pedido, cliente_id: r.pedido.cliente_id, pedido: r.pedido });
        }

        res.json({ pedido: r.pedido, estado_real: r.estadoReal, a_cobrar: r.aCobrar, cambio: r.cambio });
    } catch (error) {
        if (error instanceof ErrorNegocio) return res.status(error.status).json({ error: error.message });
        console.error('Error al cobrar pedido:', error);
        res.status(500).json({ error: 'Error en el servidor al cobrar el pedido' });
    }
};