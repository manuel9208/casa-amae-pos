// BackEnd/utils/whatsappBaileysManager.js
// =========================================================================
// 📱 GESTOR BAILEYS (WhatsApp por QR) — hasta 4 líneas por empresa, cada una
// con su sesión persistida en Postgres (whatsapp_sesiones). Todo por empresa_id.
//   Línea 1: session_id sin prefijo (compatible con lo ya vinculado).
//   Líneas 2-4: session_id con prefijo "l2:", "l3:", "l4:".
// ⚠️ Requiere UNA sola instancia del backend (dos instancias se pelean la sesión).
// Variables de entorno:
//   BAILEYS_ENABLED=true    -> habilita la vinculación (apagado por defecto)
//   BAILEYS_LOG=warn|info   -> nivel de log de Baileys (por defecto 'silent')
//   BAILEYS_BROWSER=ubuntu|windows -> nombre del dispositivo (por defecto 'MiSistemaPOS')
// =========================================================================
const db = require('../config/db');

const RUIDO_LIBSIGNAL = /^(Closing session|Closing open session|Decrypted message with closed session|Failed to decrypt message with any known session|Session error:|Removing old closed session|Migrating session)/;
if (!global.__filtroRuidoLibsignal) {
  global.__filtroRuidoLibsignal = true;
  ['log', 'info', 'warn', 'error'].forEach((metodo) => {
    const original = console[metodo].bind(console);
    console[metodo] = (...args) => {
      if (typeof args[0] === 'string' && RUIDO_LIBSIGNAL.test(args[0])) return;
      original(...args);
    };
  });
}

const MAX_INTENTOS = 8;
const VERSION_TTL_MS = 6 * 60 * 60 * 1000;
const VERSION_TIMEOUT_MS = 8000;
const CONEXION_TIMEOUT_MS = 45000;

const LINEAS = [1, 2, 3, 4];

const sesiones = new Map();   // `${empresaId}:${linea}` -> estado en memoria
const propios = new Set();    // ids de mensajes enviados por el POS
const mapaLid = new Map();    // `${empresaId}:${linea}:${digitos}` -> jid @lid
const libsCache = new Map();
let versionCache = { valor: undefined, ts: 0 };

const dormir = (ms) => new Promise(r => setTimeout(r, ms));
const habilitado = () => process.env.BAILEYS_ENABLED === 'true';

const lineaOk = (l) => { const n = Number(l); return LINEAS.includes(n) ? n : null; };
const claveSesion = (empresaId, linea) => `${empresaId}:${linea}`;
const prefijoSesion = (linea) => (linea === 1 ? '' : `l${linea}:`);

const PAQUETES = { principal: '@whiskeysockets/baileys', alterno: 'baileys-alterno' };
const paqueteDe = (empresaId) => {
  const ids = String(process.env.BAILEYS_ALTERNO_EMPRESAS || '').split(',').map(x => x.trim()).filter(Boolean);
  return ids.includes(String(empresaId)) ? 'alterno' : 'principal';
};

const cargarLib = async (empresaId) => {
  const clave = paqueteDe(empresaId);
  if (libsCache.has(clave)) return libsCache.get(clave);
  try {
    const mod = await import(PAQUETES[clave]);
    const base = (mod.default && typeof mod.default === 'object') ? mod.default : mod;
    const makeWASocket = typeof base.default === 'function' ? base.default : base.makeWASocket;
    if (typeof makeWASocket !== 'function') throw new Error('no se encontró makeWASocket');
    const lib = { ...base, makeWASocket };
    libsCache.set(clave, lib);
    return lib;
  } catch (e) {
    console.error('🚨 [BAILEYS] No se pudo cargar la librería:', e.message);
    throw new Error('No se pudo cargar @whiskeysockets/baileys. Revisa que esté instalada (npm install) y los logs del servidor.');
  }
};

const navegadorBaileys = () => {
  const modo = String(process.env.BAILEYS_BROWSER || '').toLowerCase();
  if (modo === 'ubuntu') return ['Ubuntu', 'Chrome', '22.04.4'];
  if (modo === 'windows') return ['Windows', 'Chrome', '10.0.22631'];
  return ['MiSistemaPOS', 'Chrome', '1.0.0'];
};

// 🔒 Solo a la sala de la empresa. Payload sin datos personales.
const emitir = (empresaId, payload) => {
  const io = global.ioInstance;
  if (io) io.to(`empresa_${empresaId}`).emit('omnichannel_actualizado', payload);
};

const digitosDeJid = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');

// ¿Este número es una de las líneas vinculadas de la misma empresa? (evita bucles de IA entre líneas propias)
const esNumeroPropio = (empresaId, digitos) => LINEAS.some((l) => {
  const s = sesiones.get(claveSesion(empresaId, l));
  return !!(s && s.numero && s.numero.slice(-10) === String(digitos).slice(-10));
});

// Borra SOLO las credenciales de esa línea
const borrarSesion = (empresaId, linea) => (
  linea === 1
    ? db.query(`DELETE FROM whatsapp_sesiones WHERE empresa_id = $1 AND session_id !~ '^l[2-4]:'`, [empresaId])
    : db.query('DELETE FROM whatsapp_sesiones WHERE empresa_id = $1 AND session_id LIKE $2', [empresaId, `l${linea}:%`])
);

// 🔒 Evita vincular el MISMO número en dos líneas de la misma empresa.
// México: 521XXXXXXXXXX y 52XXXXXXXXXX son el mismo número.
const normalizarNumero = (jid) => {
  let d = digitosDeJid(jid);
  if (d.startsWith('521') && d.length === 13) d = '52' + d.slice(3);
  return d;
};

// Devuelve el número de la otra línea que ya lo tiene, o null si está libre.
const lineaConNumero = async (empresaId, linea, jid) => {
  const num = normalizarNumero(jid);
  if (!num) return null;

  // 1) Otras líneas conectadas ahora mismo (memoria)
  for (const l of LINEAS) {
    if (l === linea) continue;
    const o = sesiones.get(claveSesion(empresaId, l));
    if (o && o.estado === 'conectado' && normalizarNumero(o.numero) === num) return l;
  }

  // 2) Otras líneas con credenciales guardadas (BD), solo de ESTA empresa.
  //    Si dos líneas chocan al arrancar, gana la de número menor (así no se rechazan las dos).
  const r = await db.query(
    `SELECT session_id, datos -> 'me' ->> 'id' AS jid
     FROM whatsapp_sesiones
     WHERE empresa_id = $1 AND session_id ~ '^(l[2-4]:)?creds$' AND session_id <> $2`,
    [empresaId, `${prefijoSesion(linea)}creds`]
  );
  for (const f of r.rows) {
    const l = f.session_id === 'creds' ? 1 : Number(f.session_id.substring(1, 2));
    if (l < linea && normalizarNumero(f.jid) === num) return l;
  }
  return null;
};

// ─────────────────────────────────────────────────────────────
// Estado de autenticación de Baileys guardado en Postgres (por línea)
// ─────────────────────────────────────────────────────────────
const usarEstadoPostgres = async (empresaId, lib, linea) => {
  const { initAuthCreds, BufferJSON, proto } = lib;
  const pre = prefijoSesion(linea);

  const revivir = (crudo) => (crudo ? JSON.parse(JSON.stringify(crudo), BufferJSON.reviver) : null);

  const leer = async (id) => {
    const r = await db.query(
      'SELECT datos FROM whatsapp_sesiones WHERE empresa_id = $1 AND session_id = $2',
      [empresaId, `${pre}${id}`]
    );
    return r.rows[0] ? revivir(r.rows[0].datos) : null;
  };

  const escribir = (id, valor) => db.query(
    `INSERT INTO whatsapp_sesiones (empresa_id, session_id, datos)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (empresa_id, session_id) DO UPDATE SET datos = EXCLUDED.datos, updated_at = NOW()`,
    [empresaId, `${pre}${id}`, JSON.stringify(valor, BufferJSON.replacer)]
  );

  const creds = (await leer('creds')) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          if (!ids.length) return data;
          const r = await db.query(
            'SELECT session_id, datos FROM whatsapp_sesiones WHERE empresa_id = $1 AND session_id = ANY($2::text[])',
            [empresaId, ids.map(id => `${pre}${type}-${id}`)]
          );
          const mapa = new Map(r.rows.map(f => [f.session_id, f.datos]));
          for (const id of ids) {
            let v = revivir(mapa.get(`${pre}${type}-${id}`));
            if (type === 'app-state-sync-key' && v) v = proto.Message.AppStateSyncKeyData.fromObject(v);
            data[id] = v;
          }
          return data;
        },
        set: async (data) => {
          const ids = [];
          const valores = [];
          const borrados = [];
          for (const categoria of Object.keys(data)) {
            for (const id of Object.keys(data[categoria])) {
              const valor = data[categoria][id];
              const sid = `${pre}${categoria}-${id}`;
              if (valor) { ids.push(sid); valores.push(JSON.stringify(valor, BufferJSON.replacer)); }
              else borrados.push(sid);
            }
          }
          if (ids.length) {
            await db.query(
              `INSERT INTO whatsapp_sesiones (empresa_id, session_id, datos)
               SELECT $1::int, t.sid, t.d::jsonb FROM UNNEST($2::text[], $3::text[]) AS t(sid, d)
               ON CONFLICT (empresa_id, session_id) DO UPDATE SET datos = EXCLUDED.datos, updated_at = NOW()`,
              [empresaId, ids, valores]
            );
          }
          if (borrados.length) {
            await db.query(
              'DELETE FROM whatsapp_sesiones WHERE empresa_id = $1 AND session_id = ANY($2::text[])',
              [empresaId, borrados]
            );
          }
        }
      }
    },
    saveCreds: () => escribir('creds', creds)
  };
};

const obtenerVersion = async (lib) => {
  if (versionCache.valor && Date.now() - versionCache.ts < VERSION_TTL_MS) return versionCache.valor;
  try {
    const { version } = await Promise.race([
      lib.fetchLatestBaileysVersion(),
      new Promise((_, rechazar) => setTimeout(() => rechazar(new Error('timeout consultando version de WhatsApp Web')), VERSION_TIMEOUT_MS))
    ]);
    versionCache = { valor: version, ts: Date.now() };
    return version;
  } catch (e) {
    console.warn(`[BAILEYS] No se pudo consultar la version de WhatsApp Web (${e.message}); se usa la version por defecto.`);
    return versionCache.valor;
  }
};

const detenerSocket = (s) => {
  if (!s || !s.sock) return;
  try {
    ['connection.update', 'creds.update', 'messages.upsert'].forEach(ev => s.sock.ev.removeAllListeners(ev));
    s.sock.end(undefined);
  } catch (e) { /* ya cerrado */ }
  s.sock = null;
};

// ─────────────────────────────────────────────────────────────
// Mensajes entrantes -> enrutador omnicanal (mismo flujo que Meta)
// La config se entrega con { linea } para que las respuestas salgan por la misma línea.
// ─────────────────────────────────────────────────────────────
const manejarMensajes = async (empresaId, linea, { messages, type }, lib) => {
  if (type !== 'notify') return;
  const router = require('./whatsappRouterIA');

  for (const m of messages) {
    try {
      const key = m.key || {};
      let jid = key.remoteJid;
      if (!jid || !m.message) continue;
      if (jid === 'status@broadcast' || jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) continue;

      if (jid.endsWith('@lid')) {
        const alterno = key.senderPn || key.remoteJidAlt || key.participantPn;
        if (alterno) jid = alterno;
        else mapaLid.set(`${empresaId}:${linea}:${digitosDeJid(jid)}`, jid);
      }

      const waId = digitosDeJid(jid);
      if (!waId) continue;
      if (!key.fromMe && esNumeroPropio(empresaId, waId)) continue; // mensaje de otra línea propia: no se procesa

      const contenido = lib.normalizeMessageContent(m.message);
      const tipo = contenido ? lib.getContentType(contenido) : null;
      if (!tipo || ['protocolMessage', 'senderKeyDistributionMessage', 'reactionMessage', 'pollUpdateMessage', 'messageContextInfo'].includes(tipo)) continue;

      const texto = String(
        contenido.conversation ||
        contenido.extendedTextMessage?.text ||
        contenido.buttonsResponseMessage?.selectedDisplayText ||
        contenido.listResponseMessage?.title || ''
      );

      if (key.fromMe) {
        if (propios.has(key.id) || !texto) continue;
        await router.registrarSalienteHumanoCelular(empresaId, waId, texto, linea);
        continue;
      }

      const cfgRes = await db.query('SELECT * FROM whatsapp_configuraciones WHERE empresa_id = $1', [empresaId]);
      const cfg = cfgRes.rows[0];
      if (!cfg || cfg.proveedor !== 'baileys') continue;

      router.procesarMensajeEntrante({
        value: { contacts: [{ profile: { name: m.pushName || '' } }] },
        mensaje: { from: waId, id: key.id, type: texto ? 'text' : tipo.replace(/Message$/, ''), text: { body: texto } },
        phoneNumberId: null,
        cfgOverride: { ...cfg, linea }
      }).catch(e => console.error(`🚨 [BAILEYS] Error procesando mensaje (empresa ${empresaId}, línea ${linea}):`, e.message));
    } catch (e) {
      console.error(`🚨 [BAILEYS] Mensaje ignorado por error (empresa ${empresaId}, línea ${linea}):`, e.message);
    }
  }
};

// ─────────────────────────────────────────────────────────────
// Cierre de conexión / reconexión
// ─────────────────────────────────────────────────────────────
const manejarCierre = async (empresaId, s, creds, lastDisconnect) => {
  if (s.cerrando) return;
  const linea = s.linea;
  const code = lastDisconnect?.error?.output?.statusCode;
  detenerSocket(s);
  s.qr = null;
  s.numero = null;
  s.codigoVinculacion = null;

  if (s.pareando && code !== 515) {
    await borrarSesion(empresaId, linea);
    s.pareando = false;
    s.estado = 'sin_sesion';
    s.motivo = 'El código de 8 dígitos expiró o no se completó. Genera uno nuevo.';
  } else if (code === 401 || code === 500) {
    await borrarSesion(empresaId, linea);
    s.estado = 'sin_sesion';
    s.motivo = code === 401 ? 'El dispositivo fue desvinculado desde el celular. Vuelve a vincularlo.' : 'La sesión guardada era inválida. Vuelve a vincular.';
  } else if (code === 440) {
    s.estado = 'desconectado';
    s.motivo = 'La sesión se abrió en otro servidor o dispositivo. No se reconectará sola.';
  } else if (code === 403) {
    s.estado = 'desconectado';
    s.motivo = 'WhatsApp rechazó la conexión (posible restricción del número).';
  } else if (code === 515) {
    iniciar(empresaId, linea).catch(e => console.error('🚨 [BAILEYS] Reinicio post-QR falló:', e.message));
    return;
  } else if (!creds?.me) {
    s.estado = 'desconectado';
    s.motivo = 'El código QR expiró. Genera uno nuevo.';
  } else {
    s.intentos += 1;
    if (s.intentos > MAX_INTENTOS) {
      s.estado = 'desconectado';
      s.motivo = 'No se pudo reconectar. Pulsa "Reconectar".';
    } else {
      s.estado = 'conectando';
      const espera = Math.min(60000, 2000 * 2 ** (s.intentos - 1));
      s.timer = setTimeout(() => iniciar(empresaId, linea).catch(e => console.error('🚨 [BAILEYS] Reconexión falló:', e.message)), espera);
    }
  }
  emitir(empresaId, { tipo: 'canal', linea });
};

// ─────────────────────────────────────────────────────────────
// API pública (linea: 1..4)
// ─────────────────────────────────────────────────────────────
const iniciar = async (empresaId, linea = 1, opciones = {}) => {
  linea = lineaOk(linea);
  if (!linea) throw new Error('Línea inválida (usa 1 a 4).');
  if (!habilitado()) {
    throw new Error('La vinculación por QR está desactivada en este servidor (BAILEYS_ENABLED).');
  }
  const lib = await cargarLib(empresaId);
  const clave = claveSesion(empresaId, linea);
  let s = sesiones.get(clave);
  if (!s) {
    s = {
      linea, sock: null, estado: 'sin_sesion', qr: null, numero: null, motivo: null, intentos: 0, timer: null, iniciando: false,
      modo: 'qr', telefono: null, codigoVinculacion: null, pareando: false, cerrando: false
    };
    sesiones.set(clave, s);
  }
  if (s.iniciando) return s;
  if (s.sock && ['conectando', 'esperando_qr', 'conectado'].includes(s.estado)) return s;

  s.iniciando = true;
  try {
    clearTimeout(s.timer);
    detenerSocket(s);
    s.estado = 'conectando';
    s.qr = null;
    s.motivo = null;
    s.cerrando = false;
    s.modo = opciones.modo || s.modo || 'qr';
    if (opciones.telefono) s.telefono = opciones.telefono;
    s.codigoVinculacion = null;
    let codigoPedido = false;

    const { state, saveCreds } = await usarEstadoPostgres(empresaId, lib, linea);
    const RUIDO_BAILEYS = /failed to decrypt message|stream errored out|unexpected error in 'init queries'/;
    const destinoLog = new (require('stream').Writable)({
      write(chunk, _enc, cb) {
        const linea_ = chunk.toString();
        if (!RUIDO_BAILEYS.test(linea_)) process.stdout.write(linea_);
        cb();
      }
    });
    const logger = require('pino')({ level: process.env.BAILEYS_LOG || 'silent' }, destinoLog);
    const version = await obtenerVersion(lib);
    const makeWASocket = lib.makeWASocket;

    const sock = makeWASocket({
      version,
      logger,
      auth: { creds: state.creds, keys: lib.makeCacheableSignalKeyStore(state.keys, logger) },
      printQRInTerminal: false,
      browser: navegadorBaileys(),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false
    });
    s.sock = sock;
    console.log(`[BAILEYS] Socket creado para empresa ${empresaId} línea ${linea} (version: ${version ? version.join('.') : 'por defecto'}, dispositivo: ${navegadorBaileys()[0]}, modo: ${s.modo}, paquete: ${paqueteDe(empresaId)}).`);

    setTimeout(() => {
      if (s.sock !== sock || s.estado !== 'conectando') return;
      console.error(`🚨 [BAILEYS] Empresa ${empresaId} línea ${linea}: sin respuesta de WhatsApp tras ${CONEXION_TIMEOUT_MS / 1000} s. Revisa red/firewall o la version de Baileys.`);
      if (state.creds?.me) {
        manejarCierre(empresaId, s, state.creds, { error: { message: 'timeout de conexion' } })
          .catch(e => console.error('🚨 [BAILEYS] Error en reintento por timeout:', e.message));
      } else {
        detenerSocket(s);
        s.estado = 'desconectado';
        s.motivo = 'WhatsApp no respondió a tiempo. Revisa la conexión a internet del servidor y vuelve a intentar.';
        emitir(empresaId, { tipo: 'canal', linea });
      }
    }, CONEXION_TIMEOUT_MS).unref();

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (u) => {
      if (s.sock !== sock) return;
      const { connection, lastDisconnect, qr } = u;
      if (connection || qr) console.log(`[BAILEYS] empresa ${empresaId} línea ${linea} -> connection=${connection || '-'} qr=${qr ? 'si' : 'no'} codigo=${lastDisconnect?.error?.output?.statusCode || '-'} motivo=${lastDisconnect?.error?.message || '-'}`);
      if (qr) {
        s.estado = 'esperando_qr';
        if (s.modo === 'codigo' && s.telefono) {
          s.qr = null;
          if (!codigoPedido && !state.creds.registered) {
            codigoPedido = true;
            s.pareando = true;
            sock.requestPairingCode(s.telefono)
              .then((codigo) => {
                if (s.sock !== sock) return;
                console.log(`[BAILEYS] empresa ${empresaId} línea ${linea} -> código de vinculación generado para ***${String(s.telefono).slice(-4)} (${codigo.length} caracteres)`);
                s.codigoVinculacion = codigo;
                emitir(empresaId, { tipo: 'canal', linea });
              })
              .catch((e) => {
                s.pareando = false;
                console.error(`🚨 [BAILEYS] Empresa ${empresaId} línea ${linea}: no se pudo generar el código de vinculación: ${e.message}`);
                if (s.sock !== sock) return;
                detenerSocket(s);
                s.estado = 'desconectado';
                s.motivo = 'No se pudo generar el código de 8 dígitos. Revisa el número (con lada de país) o usa el QR.';
                emitir(empresaId, { tipo: 'canal', linea });
              });
          }
        } else {
          s.qr = qr;
        }
        emitir(empresaId, { tipo: 'canal', linea });
      }
      if (connection === 'open') {
        // 🔒 Número ya vinculado en otra línea: se rechaza y se borra esta sesión
        let lineaDuplicada = null;
        try { lineaDuplicada = await lineaConNumero(empresaId, linea, sock.user?.id); }
        catch (e) { console.error('🚨 [BAILEYS] Error verificando número duplicado:', e.message); }
        if (s.sock !== sock) return;
        if (lineaDuplicada) {
          console.warn(`⚠️ [BAILEYS] Empresa ${empresaId} línea ${linea}: el número ya está en la línea ${lineaDuplicada}. Se rechaza.`);
          s.cerrando = true; // evita que manejarCierre pise el aviso
          try { await sock.logout(); } catch (e) { /* ya cerrada */ }
          detenerSocket(s);
          await borrarSesion(empresaId, linea);
          s.estado = 'sin_sesion';
          s.qr = null;
          s.numero = null;
          s.pareando = false;
          s.codigoVinculacion = null;
          s.intentos = 0;
          s.motivo = `Ese número ya está vinculado en la línea ${lineaDuplicada}. Usa un número distinto o desvincula primero esa línea.`;
          s.cerrando = false;
          emitir(empresaId, { tipo: 'canal', linea });
          return;
        }

        s.estado = 'conectado';
        s.qr = null;
        s.pareando = false;
        s.codigoVinculacion = null;
        s.motivo = null;
        s.intentos = 0;
        s.numero = digitosDeJid(sock.user?.id);
        console.log(`✅ [BAILEYS] Empresa ${empresaId} línea ${linea} conectada (${s.numero}).`);
        emitir(empresaId, { tipo: 'canal', linea });
      }
      if (connection === 'close') {
        manejarCierre(empresaId, s, state.creds, lastDisconnect)
          .catch(e => console.error('🚨 [BAILEYS] Error manejando cierre:', e.message));
      }
    });

    sock.ev.on('messages.upsert', (evt) => {
      if (s.sock !== sock) return;
      manejarMensajes(empresaId, linea, evt, lib).catch(e => console.error('🚨 [BAILEYS] Error en upsert:', e.message));
    });

    return s;
  } catch (e) {
    s.estado = 'desconectado';
    s.motivo = e.message;
    throw e;
  } finally {
    s.iniciando = false;
  }
};

const reiniciar = async (empresaId, linea = 1, opciones = {}) => {
  linea = lineaOk(linea);
  if (!linea) throw new Error('Línea inválida (usa 1 a 4).');
  const s = sesiones.get(claveSesion(empresaId, linea));
  if (s) {
    clearTimeout(s.timer);
    detenerSocket(s);
    if (s.pareando) await borrarSesion(empresaId, linea);
    s.pareando = false;
    s.codigoVinculacion = null;
    s.iniciando = false;
    s.estado = 'sin_sesion';
    s.qr = null;
    s.motivo = null;
    s.intentos = 0;
  }
  return iniciar(empresaId, linea, opciones);
};

const cerrarSesion = async (empresaId, linea = 1) => {
  linea = lineaOk(linea);
  if (!linea) throw new Error('Línea inválida (usa 1 a 4).');
  const s = sesiones.get(claveSesion(empresaId, linea));
  if (s) {
    clearTimeout(s.timer);
    s.cerrando = true;
    try { if (s.sock && s.estado === 'conectado') await s.sock.logout(); } catch (e) { /* ya cerrada */ }
    detenerSocket(s);
    s.estado = 'sin_sesion';
    s.qr = null;
    s.numero = null;
    s.motivo = null;
    s.intentos = 0;
    s.pareando = false;
    s.codigoVinculacion = null;
  }
  await borrarSesion(empresaId, linea);
  if (s) s.cerrando = false;
  emitir(empresaId, { tipo: 'canal', linea });
};

const estadoDe = (empresaId, linea = 1) => {
  const s = sesiones.get(claveSesion(empresaId, linea));
  return s
    ? { linea, estado: s.estado, numero: s.numero, motivo: s.motivo, modo: s.modo }
    : { linea, estado: 'sin_sesion', numero: null, motivo: null, modo: 'qr' };
};

const estadosDe = (empresaId) => LINEAS.map(l => estadoDe(empresaId, l));

const obtenerCodigo = (empresaId, linea = 1) => {
  const s = sesiones.get(claveSesion(empresaId, linea));
  return s && s.estado === 'esperando_qr' ? s.codigoVinculacion : null;
};

const obtenerQr = (empresaId, linea = 1) => {
  const s = sesiones.get(claveSesion(empresaId, linea));
  return s && s.estado === 'esperando_qr' ? s.qr : null;
};

// Línea conectada y lista para enviar
const lineaLista = (empresaId, l) => {
  const s = sesiones.get(claveSesion(empresaId, l));
  return !!(s && s.estado === 'conectado' && s.sock);
};

// Con línea indicada -> SOLO esa (si está caída, falla y no cambia de número).
// Sin línea (tickets/notificaciones) -> la primera conectada (la 1 si está lista).
const elegirLinea = (empresaId, preferida) => {
  const p = lineaOk(preferida);
  if (p) return lineaLista(empresaId, p) ? p : null;
  return LINEAS.find(l => lineaLista(empresaId, l)) || null;
};

const enviarTexto = async (empresaId, telefono, texto, linea = null) => {
  const l = elegirLinea(empresaId, linea);
  if (!l) return false;
  const s = sesiones.get(claveSesion(empresaId, l));

  let jid = mapaLid.get(`${empresaId}:${l}:${telefono}`);
  if (!jid) {
    s.jidCache = s.jidCache || new Map();
    jid = s.jidCache.get(telefono);
    if (!jid) {
      try {
        const r = await s.sock.onWhatsApp(telefono);
        if (r && r[0] && r[0].exists) { jid = r[0].jid; s.jidCache.set(telefono, jid); }
      } catch (e) { /* si falla, se usa el formato directo */ }
    }
    if (!jid) jid = `${telefono}@s.whatsapp.net`;
  }
  try {
    try {
      await s.sock.sendPresenceUpdate('composing', jid);
      await dormir(600);
    } catch (e) { /* ignorado a propósito */ }

    const r = await s.sock.sendMessage(jid, { text: texto });
    if (r?.key?.id) {
      propios.add(r.key.id);
      setTimeout(() => propios.delete(r.key.id), 2 * 60 * 1000).unref();
    }
    return true;
  } catch (e) {
    console.error(`🚨 [BAILEYS] No se pudo enviar (empresa ${empresaId}, línea ${l}):`, e.message);
    return false;
  }
};

// Al arrancar: reconecta (escalonado) cada línea que ya tenía un número vinculado
const restaurarSesiones = async () => {
  if (!habilitado()) return;
  const r = await db.query(`
    SELECT ws.empresa_id,
           CASE WHEN ws.session_id = 'creds' THEN 1 ELSE substring(ws.session_id from 2 for 1)::int END AS linea
    FROM whatsapp_sesiones ws
    JOIN whatsapp_configuraciones wc ON wc.empresa_id = ws.empresa_id
    WHERE ws.session_id ~ '^(l[2-4]:)?creds$' AND wc.proveedor = 'baileys' AND ws.datos ? 'me'
  `);
  for (const fila of r.rows) {
    iniciar(fila.empresa_id, fila.linea).catch(e => console.error(`🚨 [BAILEYS] No se pudo restaurar empresa ${fila.empresa_id} línea ${fila.linea}:`, e.message));
    await dormir(3000);
  }
  if (r.rows.length) console.log(`📱 [BAILEYS] ${r.rows.length} sesión(es) restaurada(s).`);
};

module.exports = { LINEAS, lineaOk, iniciar, reiniciar, cerrarSesion, estadoDe, estadosDe, obtenerQr, obtenerCodigo, enviarTexto, restaurarSesiones };