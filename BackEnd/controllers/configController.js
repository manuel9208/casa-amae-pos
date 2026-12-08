const db = require('../config/db');
const cloudinary = require('cloudinary').v2;
const { resolverVariable } = require('../utils/envResolver'); // 🆕 MULTI-TENANT: Variables de Entorno por Empresa

// 👇 FIX 1: Extractor Robusto (Limpia parámetros basura '?v=...' y procesa extensiones)
const extraerPublicId = (url) => {
  if (!url || !url.includes('cloudinary.com')) return null;
  try {
    const urlLimpia = url.split('?')[0]; // Eliminar queries (ej. ?v=12345)
    const parts = urlLimpia.split('/upload/');
    if (parts.length < 2) return null;
    
    let pathSinVersion = parts[1].replace(/^v\d+\//, '');
    const lastDotIndex = pathSinVersion.lastIndexOf('.');
    
    if (lastDotIndex !== -1) {
        pathSinVersion = pathSinVersion.substring(0, lastDotIndex);
    }
    return pathSinVersion;
  } catch (e) {
    console.error("Error extrayendo ID:", e);
    return null;
  }
};

// 👇 FIX 2: Borrado Inteligente (Distingue Video/Imagen y purga la caché)
// 🆕 MULTI-TENANT: acepta empresaId opcional para usar las credenciales
// propias de esa empresa (con fallback automático al .env global si esa
// empresa aún no configuró su propio Cloudinary en Admin Empresas).
const borrarDeCloudinary = async (urlVieja, empresaId = null) => {
  const publicId = extraerPublicId(urlVieja);
  if (publicId) {
      try {
          // Si es un video, Cloudinary EXIGE el resource_type='video' para borrarlo
          const esVideo = urlVieja.includes('/video/upload/');
          const options = { 
              resource_type: esVideo ? 'video' : 'image', 
              invalidate: true // 👈 Purgar de la CDN (Internet) de inmediato
          };

          if (empresaId) {
            const { resolverVariables } = require('../utils/envResolver');
            const creds = await resolverVariables(empresaId, [
              'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'
            ]);
            options.cloud_name = creds.CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_CLOUD_NAME;
            options.api_key = creds.CLOUDINARY_API_KEY || process.env.CLOUDINARY_API_KEY;
            options.api_secret = creds.CLOUDINARY_API_SECRET || process.env.CLOUDINARY_API_SECRET;
          }
          
          await cloudinary.uploader.destroy(publicId, options);
          console.log(`✅ Archivo basura eliminado de Cloudinary (${options.resource_type}): ${publicId}`);
      } catch (err) {
          console.error(`🚨 Error al borrar basura en Cloudinary (${publicId}):`, err);
      }
  }
};

exports.obtenerConfiguracion = async (req, res) => {
  const empresaId = req.empresa_id; // 🆕 TENANT
  try {
    // 👇 AUTO-MIGRACIÓN: Se agregaron los DROP COLUMN para limpiar la tabla en la nube automáticamente
    // NOTA: el ADD COLUMN de empresa_id ya NO se hace aquí; vive centralizado
    // en config/migracionMultiTenant.js (Bloque B) para no repetirlo por archivo.
    await db.query(`
      ALTER TABLE configuracion
      ADD COLUMN IF NOT EXISTS horarios_semana JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS politicas_sustitucion JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS calendario_anual JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS limite_vacaciones_simultaneas INTEGER DEFAULT 2,
      ADD COLUMN IF NOT EXISTS ticket_impresion_activa BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS ticket_modo_impresion VARCHAR(50) DEFAULT 'pdf',
      ADD COLUMN IF NOT EXISTS ticket_domicilio TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS ticket_mensaje_final TEXT DEFAULT '¡Gracias por su preferencia!',
      ADD COLUMN IF NOT EXISTS ticket_firma_sistema VARCHAR(100) DEFAULT 'Powered by MiSistemaPOS',
      ADD COLUMN IF NOT EXISTS ticket_impresora_ip VARCHAR(50) DEFAULT '192.168.1.100',
      ADD COLUMN IF NOT EXISTS ticket_impresora_puerto VARCHAR(10) DEFAULT '9100',
      ADD COLUMN IF NOT EXISTS gps_ciudad_estado TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS gps_direccion_local TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS gps_api_key TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS kiosco_pin_maestro VARCHAR(10) DEFAULT '1234',
      ADD COLUMN IF NOT EXISTS smtp_email TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS smtp_password TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS smtp_host TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS smtp_port TEXT DEFAULT '',
      DROP COLUMN IF EXISTS asistencia_pin_caja,
      DROP COLUMN IF EXISTS asistencia_login,
      DROP COLUMN IF EXISTS asistencia_huella;
    `);
    // 🆕 TENANT: garantiza 1 sola fila de configuración por empresa (reemplaza el singleton id=1)
    await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_configuracion_empresa_unica ON configuracion(empresa_id)`);

    let result = await db.query('SELECT * FROM configuracion WHERE empresa_id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
    if (result.rows.length === 0) {
      await db.query(
        "INSERT INTO configuracion (empresa_id, nombre_negocio) VALUES ($1, $2) ON CONFLICT (empresa_id) DO NOTHING", // 🔒 FILTRO EMPRESA
        [empresaId, req.empresa_nombre || 'Mi Restaurante']
      );
      result = await db.query('SELECT * FROM configuracion WHERE empresa_id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
    }

    let config = result.rows[0] || {};

    // Limpiamos nulos para el frontend
    for (let key in config) {
      if (config[key] === null) {
        config[key] = '';
      }
    }

    // Inyectamos las promociones activas a la configuración global
    const promoRes = await db.query(`
      SELECT p.*,
        t.nombre AS trigger_nombre,
        o.nombre AS oferta_nombre, o.imagen_url AS oferta_imagen
      FROM promociones p
      LEFT JOIN productos t ON p.producto_trigger_id = t.id
      LEFT JOIN productos o ON p.producto_oferta_id = o.id
      WHERE p.activo = true AND p.empresa_id = $1
    `, [empresaId]); // 🔒 FILTRO EMPRESA
    config.promociones = promoRes.rows;

    // 🆕 MULTI-TENANT: se expone la llave pública VAPID resuelta por empresa
    // (empresas.variables, con fallback automático al .env global si esa
    // empresa aún no la configuró). Esto permite que pushManager.js
    // (frontend) deje de depender de REACT_APP_VAPID_PUBLIC_KEY fijo en el
    // build de Vercel — así puedes cambiar la llave de un cliente sin
    // tener que re-desplegar su frontend.
    config.vapid_public_key = await resolverVariable(empresaId, 'VAPID_PUBLIC_KEY');

    res.json(config);
  } catch (error) {
    console.error("Error al obtener config:", error);
    res.status(500).json({ error: 'Error al obtener configuración' });
  }
};

exports.actualizarConfiguracion = async (req, res) => {
  const empresaId = req.empresa_id; // 🆕 TENANT
  let configActual = {};
  try {
    const resActual = await db.query('SELECT * FROM configuracion WHERE empresa_id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
    if (resActual.rows.length > 0) {
      configActual = resActual.rows[0];
    } else {
      return res.status(500).json({ error: 'Fallo de seguridad: Configuración base no encontrada. Se abortó el guardado para evitar borrar tus datos.' });
    }
  } catch (e) {
    console.error("Fallo crítico al leer config previa:", e);
    return res.status(500).json({ error: 'La Base de Datos está ocupada o no responde. Se abortó el guardado para proteger la configuración actual.' });
  }

  const mergedBody = { ...configActual, ...req.body };

  const {
    nombre_negocio, whatsapp, banco, cuenta, titular,
    color_primario, color_secundario, color_fondo,
    color_fondo_tarjetas, color_texto_principal, color_texto_secundario,
    fuente_titulos, fuente_textos,
    kiosco_mensaje, color_texto_kiosco,
    tv_msg_cola, tv_msg_progreso, tv_msg_listo,
    tv_carrusel_activo, tv_carrusel_segundos,
    negocio_abierto, mensaje_cierre,
    ticket_impresion_activa, ticket_modo_impresion, ticket_domicilio, ticket_mensaje_final, ticket_firma_sistema,
    ticket_impresora_ip, ticket_impresora_puerto,
    mensaje_envio, tarifas_envio,
    wa_api_activa, wa_api_token, wa_phone_id,
    puntos_porcentaje, puntos_valor_peso, puntos_activos, puntos_canje_activo,
    bloqueo_caja_activo, bloqueo_caja_segundos,
    comedor_limite, comedor_clasif_bebidas, comedor_clasif_platillos,
    matriz_limpieza, matriz_observaciones,
    cocina_en_caja_activa, horarios_semana,
    politicas_sustitucion, calendario_anual, limite_vacaciones_simultaneas,
    gps_ciudad_estado, gps_direccion_local, gps_api_key,
    kiosco_pin_maestro,
    smtp_email, smtp_password, smtp_host, smtp_port
  } = mergedBody;

  let logo_url = configActual.logo_url || null;
  let tv_imagen_1 = configActual.tv_imagen_1 || null;
  let tv_imagen_2 = configActual.tv_imagen_2 || null;
  let tv_imagen_3 = configActual.tv_imagen_3 || null;
  let tv_video = configActual.tv_video || null;

  if (req.files && req.files.length > 0) {
    req.files.forEach(file => {
      if (file.fieldname === 'logo') { logo_url = file.path; if (configActual.logo_url) borrarDeCloudinary(configActual.logo_url, empresaId); } // 🆕 MULTI-TENANT
      if (file.fieldname === 'tv_imagen_1') { tv_imagen_1 = file.path; if (configActual.tv_imagen_1) borrarDeCloudinary(configActual.tv_imagen_1, empresaId); } // 🆕 MULTI-TENANT
      if (file.fieldname === 'tv_imagen_2') { tv_imagen_2 = file.path; if (configActual.tv_imagen_2) borrarDeCloudinary(configActual.tv_imagen_2, empresaId); } // 🆕 MULTI-TENANT
      if (file.fieldname === 'tv_imagen_3') { tv_imagen_3 = file.path; if (configActual.tv_imagen_3) borrarDeCloudinary(configActual.tv_imagen_3, empresaId); } // 🆕 MULTI-TENANT
      if (file.fieldname === 'tv_video') { tv_video = file.path; if (configActual.tv_video) borrarDeCloudinary(configActual.tv_video, empresaId); } // 🆕 MULTI-TENANT
    });
  }

  const isCarruselActivo = tv_carrusel_activo === 'true' || tv_carrusel_activo === true;
  const isNegocioAbierto = negocio_abierto === undefined ? true : (negocio_abierto === 'true' || negocio_abierto === true);
  const isTicketActivo = ticket_impresion_activa === 'true' || ticket_impresion_activa === true;
  const isWaActiva = wa_api_activa === 'true' || wa_api_activa === true;
  const isPuntosActivos = puntos_activos === undefined ? true : (puntos_activos === 'true' || puntos_activos === true);
  const isCanjeActivo = puntos_canje_activo === undefined ? true : (puntos_canje_activo === 'true' || puntos_canje_activo === true);
  const isBloqueoCajaActivo = bloqueo_caja_activo === 'true' || bloqueo_caja_activo === true;
  const isCocinaCajaActiva = cocina_en_caja_activa === 'true' || cocina_en_caja_activa === true;

  const segundosSeguros = bloqueo_caja_segundos !== undefined ? Number(bloqueo_caja_segundos) : 30;
  const limiteComedorSeguro = comedor_limite || 'ambos';
  const porcentajeSeguro = puntos_porcentaje !== undefined ? Number(puntos_porcentaje) : 10;
  const valorPesoSeguro = puntos_valor_peso !== undefined ? Number(puntos_valor_peso) : 1.00;
  const limiteVacSeguro = limite_vacaciones_simultaneas !== undefined ? Number(limite_vacaciones_simultaneas) : 2;

  let tarifasParsed = '[]', bebidasParsed = '[]', platillosParsed = '[]', matrizParsed = '{}', matrizObsParsed = '{}', horariosParsed = '{}', politicasParsed = '{}', calendarioParsed = '{}';

  try { tarifasParsed = (tarifas_envio && typeof tarifas_envio !== 'string') ? JSON.stringify(tarifas_envio) : (tarifas_envio || '[]'); } catch (e) {}
  try { bebidasParsed = (comedor_clasif_bebidas && typeof comedor_clasif_bebidas !== 'string') ? JSON.stringify(comedor_clasif_bebidas) : (comedor_clasif_bebidas || '[]'); } catch (e) {}
  try { platillosParsed = (comedor_clasif_platillos && typeof comedor_clasif_platillos !== 'string') ? JSON.stringify(comedor_clasif_platillos) : (comedor_clasif_platillos || '[]'); } catch (e) {}
  try { matrizParsed = (matriz_limpieza && typeof matriz_limpieza !== 'string') ? JSON.stringify(matriz_limpieza) : (matriz_limpieza || '{}'); } catch (e) {}
  try { matrizObsParsed = (matriz_observaciones && typeof matriz_observaciones !== 'string') ? JSON.stringify(matriz_observaciones) : (matriz_observaciones || '{}'); } catch (e) {}
  try { horariosParsed = (horarios_semana && typeof horarios_semana !== 'string') ? JSON.stringify(horarios_semana) : (horarios_semana || '{}'); } catch (e) {}
  try { politicasParsed = (politicas_sustitucion && typeof politicas_sustitucion !== 'string') ? JSON.stringify(politicas_sustitucion) : (politicas_sustitucion || '{}'); } catch (e) {}

  try {
    if (calendario_anual) {
      if (typeof calendario_anual === 'object') {
        calendarioParsed = JSON.stringify(calendario_anual);
      } else if (calendario_anual === '[object Object]') {
        calendarioParsed = '{}';
      } else {
        calendarioParsed = calendario_anual;
      }
    }
  } catch (e) {}

  try {
    // 👇 Comodines SQL reajustados ($63) para compensar las columnas eliminadas
    await db.query(`
      INSERT INTO configuracion (
        empresa_id, nombre_negocio, whatsapp, banco, cuenta, titular, logo_url,
        color_primario, color_secundario, color_fondo, color_fondo_tarjetas,
        color_texto_principal, color_texto_secundario, fuente_titulos, fuente_textos,
        kiosco_mensaje, color_texto_kiosco, tv_msg_cola, tv_msg_progreso, tv_msg_listo,
        tv_carrusel_activo, tv_carrusel_segundos, tv_imagen_1, tv_imagen_2, tv_imagen_3, tv_video,
        negocio_abierto, mensaje_cierre,
        ticket_impresion_activa, ticket_modo_impresion, ticket_domicilio, ticket_mensaje_final, ticket_firma_sistema,
        mensaje_envio, tarifas_envio,
        wa_api_activa, wa_api_token, wa_phone_id,
        puntos_porcentaje, puntos_valor_peso, puntos_activos, puntos_canje_activo,
        bloqueo_caja_activo, bloqueo_caja_segundos,
        comedor_limite, comedor_clasif_bebidas, comedor_clasif_platillos, matriz_limpieza,
        cocina_en_caja_activa, horarios_semana,
        politicas_sustitucion, calendario_anual, limite_vacaciones_simultaneas,
        ticket_impresora_ip, ticket_impresora_puerto,
        gps_ciudad_estado, gps_direccion_local, gps_api_key,
        matriz_observaciones,
        kiosco_pin_maestro,
        smtp_email, smtp_password, smtp_host, smtp_port
      ) VALUES (
        $64, $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10,
        $11, $12, $13, $14,
        $15, $16, $17, $18, $19,
        $20, $21, $22, $23, $24, $25,
        $26, $27,
        $28, $29, $30, $31, $32,
        $33, $34,
        $35, $36, $37,
        $38, $39, $40, $41,
        $42, $43,
        $44, $45, $46, $47,
        $48, $49,
        $50, $51, $52,
        $53, $54,
        $55, $56, $57,
        $58,
        $59,
        $60, $61, $62, $63
      ) ON CONFLICT (empresa_id) DO UPDATE SET
        nombre_negocio = EXCLUDED.nombre_negocio,
        whatsapp = EXCLUDED.whatsapp,
        banco = EXCLUDED.banco,
        cuenta = EXCLUDED.cuenta,
        titular = EXCLUDED.titular,
        logo_url = COALESCE(EXCLUDED.logo_url, configuracion.logo_url),
        color_primario = EXCLUDED.color_primario,
        color_secundario = EXCLUDED.color_secundario,
        color_fondo = EXCLUDED.color_fondo,
        color_fondo_tarjetas = EXCLUDED.color_fondo_tarjetas,
        color_texto_principal = EXCLUDED.color_texto_principal,
        color_texto_secundario = EXCLUDED.color_texto_secundario,
        fuente_titulos = EXCLUDED.fuente_titulos,
        fuente_textos = EXCLUDED.fuente_textos,
        kiosco_mensaje = EXCLUDED.kiosco_mensaje,
        color_texto_kiosco = EXCLUDED.color_texto_kiosco,
        tv_msg_cola = EXCLUDED.tv_msg_cola,
        tv_msg_progreso = EXCLUDED.tv_msg_progreso,
        tv_msg_listo = EXCLUDED.tv_msg_listo,
        tv_carrusel_activo = EXCLUDED.tv_carrusel_activo,
        tv_carrusel_segundos = EXCLUDED.tv_carrusel_segundos,
        tv_imagen_1 = COALESCE(EXCLUDED.tv_imagen_1, configuracion.tv_imagen_1),
        tv_imagen_2 = COALESCE(EXCLUDED.tv_imagen_2, configuracion.tv_imagen_2),
        tv_imagen_3 = COALESCE(EXCLUDED.tv_imagen_3, configuracion.tv_imagen_3),
        tv_video = COALESCE(EXCLUDED.tv_video, configuracion.tv_video),
        negocio_abierto = EXCLUDED.negocio_abierto,
        mensaje_cierre = EXCLUDED.mensaje_cierre,
        ticket_impresion_activa = EXCLUDED.ticket_impresion_activa,
        ticket_modo_impresion = EXCLUDED.ticket_modo_impresion,
        ticket_domicilio = EXCLUDED.ticket_domicilio,
        ticket_mensaje_final = EXCLUDED.ticket_mensaje_final,
        ticket_firma_sistema = EXCLUDED.ticket_firma_sistema,
        mensaje_envio = EXCLUDED.mensaje_envio,
        tarifas_envio = EXCLUDED.tarifas_envio::jsonb,
        wa_api_activa = EXCLUDED.wa_api_activa,
        wa_api_token = EXCLUDED.wa_api_token,
        wa_phone_id = EXCLUDED.wa_phone_id,
        puntos_porcentaje = EXCLUDED.puntos_porcentaje,
        puntos_valor_peso = EXCLUDED.puntos_valor_peso,
        puntos_activos = EXCLUDED.puntos_activos,
        puntos_canje_activo = EXCLUDED.puntos_canje_activo,
        bloqueo_caja_activo = EXCLUDED.bloqueo_caja_activo,
        bloqueo_caja_segundos = EXCLUDED.bloqueo_caja_segundos,
        comedor_limite = EXCLUDED.comedor_limite,
        comedor_clasif_bebidas = EXCLUDED.comedor_clasif_bebidas::jsonb,
        comedor_clasif_platillos = EXCLUDED.comedor_clasif_platillos::jsonb,
        matriz_limpieza = EXCLUDED.matriz_limpieza::jsonb,
        cocina_en_caja_activa = EXCLUDED.cocina_en_caja_activa,
        horarios_semana = EXCLUDED.horarios_semana::jsonb,
        politicas_sustitucion = EXCLUDED.politicas_sustitucion::jsonb,
        calendario_anual = EXCLUDED.calendario_anual::jsonb,
        limite_vacaciones_simultaneas = EXCLUDED.limite_vacaciones_simultaneas,
        ticket_impresora_ip = EXCLUDED.ticket_impresora_ip,
        ticket_impresora_puerto = EXCLUDED.ticket_impresora_puerto,
        gps_ciudad_estado = EXCLUDED.gps_ciudad_estado,
        gps_direccion_local = EXCLUDED.gps_direccion_local,
        gps_api_key = EXCLUDED.gps_api_key,
        matriz_observaciones = EXCLUDED.matriz_observaciones::jsonb,
        kiosco_pin_maestro = COALESCE(EXCLUDED.kiosco_pin_maestro, '1234'),
        smtp_email = EXCLUDED.smtp_email, 
        smtp_password = EXCLUDED.smtp_password,
        smtp_host = EXCLUDED.smtp_host,
        smtp_port = EXCLUDED.smtp_port
    `, [
      nombre_negocio, whatsapp, banco, cuenta, titular, logo_url,
      color_primario, color_secundario, color_fondo, color_fondo_tarjetas,
      color_texto_principal, color_texto_secundario, fuente_titulos, fuente_textos,
      kiosco_mensaje, color_texto_kiosco, tv_msg_cola, tv_msg_progreso, tv_msg_listo,
      isCarruselActivo, tv_carrusel_segundos, tv_imagen_1, tv_imagen_2, tv_imagen_3, tv_video,
      isNegocioAbierto, mensaje_cierre,
      isTicketActivo, ticket_modo_impresion, ticket_domicilio, ticket_mensaje_final, ticket_firma_sistema,
      mensaje_envio, tarifasParsed,
      isWaActiva, wa_api_token, wa_phone_id,
      porcentajeSeguro, valorPesoSeguro, isPuntosActivos, isCanjeActivo,
      isBloqueoCajaActivo, segundosSeguros, limiteComedorSeguro, bebidasParsed, platillosParsed, matrizParsed,
      isCocinaCajaActiva, horariosParsed,
      politicasParsed, calendarioParsed, limiteVacSeguro,
      ticket_impresora_ip || '192.168.1.100', ticket_impresora_puerto || '9100',
      gps_ciudad_estado || '', gps_direccion_local || '', gps_api_key || '',
      matrizObsParsed,
      kiosco_pin_maestro || '1234',
      smtp_email || '', smtp_password || '', smtp_host || '', smtp_port || '',
      empresaId // 🆕 TENANT: corresponde al placeholder $64
    ]);

    const io = req.app.get('io');
    if (io) { io.emit('config_actualizada'); }

    res.json({ success: true, logo_url });
  } catch (error) {
    console.error("Error al guardar config:", error);
    res.status(500).json({ error: 'Error al actualizar configuración' });
  }
};

exports.subirEvidenciaLimpieza = async (req, res) => {
  const empresaId = req.empresa_id; // 🆕 TENANT
  try {
    const { area, fecha } = req.body;
    let imgUrl = null;
    if (req.files && req.files.length > 0) { imgUrl = req.files[0].path; }
    if (!imgUrl) return res.status(400).json({ error: 'No se procesó la imagen en Cloudinary' });

    const resConf = await db.query('SELECT matriz_limpieza FROM configuracion WHERE empresa_id = $1', [empresaId]); // 🔒 FILTRO EMPRESA
    let matriz = {};
    if (resConf.rows.length > 0 && resConf.rows[0].matriz_limpieza) {
      matriz = typeof resConf.rows[0].matriz_limpieza === 'string' ? JSON.parse(resConf.rows[0].matriz_limpieza) : resConf.rows[0].matriz_limpieza;
    }
    
    if (!matriz.evidencias) matriz.evidencias = {};
    if (!matriz.evidencias[area]) matriz.evidencias[area] = {};

    matriz.evidencias[area][fecha] = imgUrl;

    await db.query('UPDATE configuracion SET matriz_limpieza = $1 WHERE empresa_id = $2', [JSON.stringify(matriz), empresaId]); // 🔒 FILTRO EMPRESA
    res.json({ success: true, url: imgUrl, matriz });

  } catch (error) {
    console.error("Error al subir evidencia:", error);
    res.status(500).json({ error: 'Error interno al subir evidencia' });
  }
};

exports.obtenerCupones = async (req, res) => {
  const empresaId = req.empresa_id; // 🆕 TENANT
  try { 
    res.json((await db.query('SELECT * FROM cupones WHERE empresa_id = $1 ORDER BY id DESC', [empresaId])).rows); // 🔒 FILTRO EMPRESA
  } catch (error) { 
    res.status(500).json({ error: 'Error al obtener cupones' }); 
  }
};

exports.crearCupon = async (req, res) => {
  const { codigo, tipo, valor, limite_usos, fecha_vencimiento } = req.body;
  const empresaId = req.empresa_id; // 🆕 TENANT
  try {
    const codigoLimpio = String(codigo).toUpperCase().replace(/\s+/g, '');
    const result = await db.query(
      'INSERT INTO cupones (codigo, tipo, valor, limite_usos, fecha_vencimiento, empresa_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *', // 🆕 TENANT
      [codigoLimpio, tipo, valor, limite_usos || null, fecha_vencimiento || null, empresaId]
    );
    res.json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') return res.status(400).json({ error: 'El código del cupón ya existe.' });
    res.status(500).json({ error: 'Error al guardar cupón' });
  }
};

exports.actualizarCuponEstado = async (req, res) => {
  const empresaId = req.empresa_id; // 🆕 TENANT
  try { 
    res.json((await db.query('UPDATE cupones SET activo=$1 WHERE id=$2 AND empresa_id=$3 RETURNING *', [req.body.activo, req.params.id, empresaId])).rows[0]); // 🔒 FILTRO EMPRESA
  } catch (error) { 
    res.status(500).json({ error: 'Error al actualizar cupón' }); 
  }
};

exports.eliminarCupon = async (req, res) => {
  const empresaId = req.empresa_id; // 🆕 TENANT
  try { 
    await db.query('DELETE FROM cupones WHERE id=$1 AND empresa_id=$2', [req.params.id, empresaId]); // 🔒 FILTRO EMPRESA
    res.json({ success: true }); 
  } catch (error) { 
    res.status(500).json({ error: 'Error al eliminar' }); 
  }
};

exports.validarCupon = async (req, res) => {
  const empresaId = req.empresa_id; // 🆕 TENANT
  try {
    const result = await db.query(
      `SELECT id, codigo, tipo, valor, activo, limite_usos, usos_actuales,
              (fecha_vencimiento IS NULL
               OR fecha_vencimiento::date >= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Mazatlan')::date) AS vigente
       FROM cupones WHERE codigo = $1 AND empresa_id = $2`, // 🔒 FILTRO EMPRESA
      [String(req.body.codigo || '').toUpperCase().replace(/\s+/g, ''), empresaId]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Cupón no encontrado.' });

    const cup = result.rows[0];
    if (!cup.activo) return res.status(400).json({ error: 'El cupón está inactivo.' });
    if (!cup.vigente) return res.status(400).json({ error: 'El cupón ha expirado.' });
    if (cup.limite_usos && Number(cup.usos_actuales) >= Number(cup.limite_usos)) return res.status(400).json({ error: 'Límite de usos alcanzado.' });

    // Solo lo necesario para mostrar y calcular el descuento
    res.json({ id: cup.id, codigo: cup.codigo, tipo: cup.tipo, valor: Number(cup.valor) });
  } catch (error) { 
    res.status(500).json({ error: 'Error al validar' }); 
  }
};

exports.forzarActualizacionGlobal = (req, res) => {
  try {
    const io = req.app.get('io');
    if (io) {
      io.emit('forzar_actualizacion');
      return res.json({ success: true, mensaje: 'Actualización forzada en todos los clientes conectados.' });
    }
    return res.status(500).json({ error: 'Socket.io no está inicializado en el servidor.' });
  } catch (error) {
    console.error("Error forzando actualización:", error);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
};

exports.webhookVercelDeploy = (req, res) => {
  try {
    const io = req.app.get('io');
    if (io) {
      io.emit('forzar_actualizacion');
      console.log("🚀 [WEBHOOK VERCEL] Despliegue detectado. Forzando actualización en todos los clientes.");
      return res.status(200).json({ success: true, mensaje: 'Señal de actualización enviada a todos los dispositivos.' });
    } else {
      console.warn("⚠️ [WEBHOOK VERCEL] No se pudo emitir. Socket.io no está inicializado.");
      return res.status(500).json({ error: 'Socket.io no está disponible en el servidor.' });
    }
  } catch (error) {
    console.error("❌ Error en Webhook de Vercel:", error);
    return res.status(500).json({ error: 'Error interno al procesar el webhook.' });
  }
};

exports.eliminarArchivosCloudinary = async (req, res) => {
  const { urls } = req.body;
  const empresaId = req.empresa_id; // 🆕 TENANT
  if (!urls || !Array.isArray(urls)) {
    return res.status(400).json({ error: 'Se requiere un array de URLs' });
  }

  try {
    // Usamos el borrado inteligente que ahora detecta videos y limpia la caché
    const promises = urls.map(url => borrarDeCloudinary(url, empresaId)); // 🆕 MULTI-TENANT

    await Promise.all(promises);
    res.json({ success: true, message: 'Archivos eliminados permanentemente de Cloudinary.' });
  } catch (error) {
    console.error('Error al eliminar en Cloudinary:', error);
    res.status(500).json({ error: 'Error al limpiar los archivos de la nube.' });
  }
};