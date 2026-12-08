// BackEnd/controllers/baileysController.js
// =========================================================================
// 📱 Endpoints del panel de vinculación Baileys (hasta 4 líneas). SOLO admin.
// Las rutas viejas (sin :linea) siguen funcionando y apuntan a la línea 1.
// =========================================================================
const db = require('../config/db');
const manager = require('../utils/whatsappBaileysManager');
const ElegibilidadBaileys = require('../services/omnichannel/elegibilidadBaileys.service');

exports.soloAdmin = (req, res, next) => {
  if (req.usuario?.rol !== 'admin') {
    return res.status(403).json({ success: false, error: 'Solo el administrador puede vincular el número.' });
  }
  next();
};

// 🔐 Admin siempre; el resto del personal POS solo si la empresa cumple los filtros de IA (se valida en el servidor)
exports.adminOCajaElegible = async (req, res, next) => {
  if (req.usuario?.rol === 'admin') return next();
  try {
    const r = await ElegibilidadBaileys.evaluar(req.empresa_id);
    if (!r.puede_vincular) {
      return res.status(403).json({ success: false, codigo: 'VINCULACION_NO_DISPONIBLE', error: r.motivo });
    }
    next();
  } catch (error) {
    console.error('🚨 Error en baileys.adminOCajaElegible:', error.message);
    res.status(500).json({ success: false, error: 'No se pudo validar la vinculación.' });
  }
};

// Respuesta ligera para Caja: solo sí/no y el motivo. Nunca llaves ni configuración.
exports.elegibilidad = async (req, res) => {
  try {
    const r = await ElegibilidadBaileys.evaluar(req.empresa_id);
    res.json({ success: true, puede_vincular: r.puede_vincular, motivo: r.motivo, es_admin: req.usuario?.rol === 'admin' });
  } catch (error) {
    console.error('🚨 Error en baileys.elegibilidad:', error.message);
    res.status(500).json({ success: false, puede_vincular: false });
  }
};

// Sin :linea => línea 1 (rutas viejas). Con :linea inválida => null.
const lineaDe = (req) => (req.params.linea === undefined ? 1 : manager.lineaOk(req.params.linea));

const armarEstado = async (empresaId, linea) => {
  let qr = null;
  const qrCrudo = manager.obtenerQr(empresaId, linea);
  if (qrCrudo) qr = await require('qrcode').toDataURL(qrCrudo, { margin: 1, width: 320 });
  return { ...manager.estadoDe(empresaId, linea), qr, codigo: manager.obtenerCodigo(empresaId, linea) };
};

const lineaInvalida = (res) => res.status(400).json({ success: false, error: 'Línea inválida (usa 1 a 4).' });

exports.estado = async (req, res) => {
  try {
    const linea = lineaDe(req);
    if (!linea) return lineaInvalida(res);
    res.json({ success: true, ...(await armarEstado(req.empresa_id, linea)) });
  } catch (error) {
    console.error('🚨 Error en baileys.estado:', error.message);
    res.status(500).json({ success: false, error: 'No se pudo obtener el estado de la conexión.' });
  }
};

// Las 4 líneas de una sola vez (lo usa el panel)
exports.estadoLineas = async (req, res) => {
  try {
    const lineas = await Promise.all(manager.LINEAS.map(l => armarEstado(req.empresa_id, l)));
    res.json({ success: true, lineas });
  } catch (error) {
    console.error('🚨 Error en baileys.estadoLineas:', error.message);
    res.status(500).json({ success: false, error: 'No se pudo obtener el estado de las líneas.' });
  }
};

exports.conectar = async (req, res) => {
  try {
    const empresaId = req.empresa_id;
    const linea = lineaDe(req);
    if (!linea) return lineaInvalida(res);

    // 🔐 Un no-admin nunca reemplaza ni reinicia una línea que ya está funcionando
    if (req.usuario?.rol !== 'admin' && manager.estadoDe(empresaId, linea)?.estado === 'conectado') {
      return res.status(409).json({ success: false, error: 'Esta línea ya está vinculada. Solo el administrador puede reemplazarla.' });
    }

    const wa = await db.query('SELECT proveedor FROM whatsapp_configuraciones WHERE empresa_id = $1', [empresaId]);
    if (wa.rows[0]?.proveedor !== 'baileys') {
      return res.status(409).json({ success: false, error: 'Primero selecciona "Baileys" como proveedor de WhatsApp.' });
    }
    const modo = req.body?.modo === 'codigo' ? 'codigo' : 'qr';
    let telefono = null;
    if (modo === 'codigo') {
      telefono = String(req.body?.telefono || '').replace(/\D/g, '');
      if (telefono.length < 10 || telefono.length > 15) {
        return res.status(400).json({ success: false, error: 'Escribe el número con lada de país, solo dígitos.' });
      }
    }
    // 🔒 Solo el admin puede reemplazar una línea que ya está conectada
    if (req.usuario?.rol !== 'admin' && manager.estadoDe(empresaId, linea)?.estado === 'conectado') {
      return res.status(403).json({ success: false, error: 'Esta línea ya está conectada. Solo el administrador puede reemplazarla.' });
    }
    if (req.body && req.body.forzar === true) await manager.reiniciar(empresaId, linea, { modo, telefono });
    else await manager.iniciar(empresaId, linea, { modo, telefono });
    res.json({ success: true, ...manager.estadoDe(empresaId, linea) });
  } catch (error) {
    console.error('🚨 Error en baileys.conectar:', error.message);
    res.status(500).json({ success: false, error: error.message || 'No se pudo iniciar la vinculación.' });
  }
};

exports.desconectar = async (req, res) => {
  try {
    const linea = lineaDe(req);
    if (!linea) return lineaInvalida(res);
    await manager.cerrarSesion(req.empresa_id, linea);
    res.json({ success: true, ...manager.estadoDe(req.empresa_id, linea) });
  } catch (error) {
    console.error('🚨 Error en baileys.desconectar:', error.message);
    res.status(500).json({ success: false, error: 'No se pudo desvincular el número.' });
  }
};