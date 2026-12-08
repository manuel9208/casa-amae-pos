const db = require('../config/db');
const nodemailer = require('nodemailer');
const { sanitizarCliente } = require('../utils/sanitizarCliente'); // 🔒 el propio cliente nunca recibe su NIP/códigos
const { emitirTokenCanje } = require('../utils/sesionTokenCliente');
const ClienteRepository = require('../repositories/cliente.repository');
const AvisoPrivacidadRepository = require('../repositories/avisoPrivacidad.repository');
const { verificarToken } = require('../utils/sesionToken');

// 🔏 Personal con sesión de ESTA empresa: nunca acepta el aviso por el cliente
const esPersonalDeEmpresa = (req) => {
  const cab = String(req.headers.authorization || '');
  const datos = cab.startsWith('Bearer ') ? verificarToken(cab.slice(7).trim()) : null;
  return Boolean(datos && Number(datos.eid) === Number(req.empresa_id));
};

// 🔒 Anti fuerza bruta del NIP (4 dígitos): 5 fallos por cliente y empresa cada 15 min (memoria del proceso)
const intentosNip = new Map();
const MAX_FALLOS_NIP = 5;
const VENTANA_NIP_MS = 15 * 60 * 1000;

exports.registrar = async (req, res) => {
  const { telefono, nombre, apellido, correo, fecha_nacimiento, nip, direccion } = req.body;
  const { empresa_id } = req; // 🆕 TENANT
  const aceptaAviso = req.body.acepta_aviso === true && !esPersonalDeEmpresa(req); // 🔏 solo el titular
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      'INSERT INTO clientes (telefono, nombre, apellido, correo, fecha_nacimiento, nip, direccion, empresa_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *', // 🆕 TENANT
      [ telefono, nombre, apellido || '', correo || null, fecha_nacimiento || null, nip || '0000', direccion || null, empresa_id ]
    );
    const cliente = result.rows[0];

    if (aceptaAviso) {
      const vigente = await AvisoPrivacidadRepository.obtenerVigente({ empresaId: empresa_id, client });
      const version = vigente ? vigente.version : null;
      await AvisoPrivacidadRepository.guardarDecision({ empresaId: empresa_id, client, clienteId: cliente.id, acepta: true, version });
      await AvisoPrivacidadRepository.registrarHistorial({
        empresaId: empresa_id, client, clienteId: cliente.id, accion: 'acepto', version,
        ip: String(req.ip || '').slice(0, 64),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 255)
      });
      Object.assign(cliente, { aviso_privacidad_aceptado: true, aviso_privacidad_version: version });
    }

    await client.query('COMMIT');
    res.json({ cliente });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error("Error al registrar cliente:", error);
    res.status(500).json({ error: 'Ese número ya está registrado o hubo un error' });
  } finally {
    client.release();
  }
};

exports.verificarNip = async (req, res) => {
  const { empresa_id } = req;
  const { cliente_id, nip } = req.body;
  const llaveIntentos = `${empresa_id}_${cliente_id}`;
  const registroIntentos = intentosNip.get(llaveIntentos);
  if (registroIntentos && registroIntentos.hasta > Date.now() && registroIntentos.n >= MAX_FALLOS_NIP) {
    return res.status(429).json({ error: 'Demasiados intentos fallidos. Espera unos minutos o canjea con tu huella.' });
  }
  try {
    const result = await db.query('SELECT nip FROM clientes WHERE id = $1 AND empresa_id = $2', [cliente_id, empresa_id]);
    if (result.rows.length > 0) {
      const dbNip = String(result.rows[0].nip).trim();
      const inputNip = String(nip).trim();
      if (dbNip === inputNip) {
        intentosNip.delete(llaveIntentos);
        return res.json({ success: true, token_canje: emitirTokenCanje({ id: cliente_id, empresa_id }) }); // 🎁 prueba firmada de NIP
      }
    }
    const previo = intentosNip.get(llaveIntentos);
    const vigente = previo && previo.hasta > Date.now();
    intentosNip.set(llaveIntentos, { n: vigente ? previo.n + 1 : 1, hasta: vigente ? previo.hasta : Date.now() + VENTANA_NIP_MS });
    res.status(401).json({ error: 'NIP Incorrecto' });
  } catch (error) {
    console.error('🚨 [verificarNip] Error:', error.message); // antes el catch no dejaba rastro
    res.status(500).json({ error: 'Error del servidor' });
  }
};

exports.recuperarNip = async (req, res) => {
  const { empresa_id } = req;
  const { cliente_id, correo } = req.body;

  if (!cliente_id || !correo) {
    return res.status(400).json({ error: 'El ID del cliente y el correo son obligatorios.' });
  }

  try {
    await db.query(`ALTER TABLE configuracion ADD COLUMN IF NOT EXISTS smtp_email TEXT, ADD COLUMN IF NOT EXISTS smtp_password TEXT, ADD COLUMN IF NOT EXISTS smtp_host TEXT, ADD COLUMN IF NOT EXISTS smtp_port TEXT;`);

    const result = await db.query(
      'SELECT * FROM clientes WHERE id = $1 AND empresa_id = $2',
      [cliente_id, empresa_id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Cliente no encontrado en la base de datos.' });
    }

    // 🔒 El correo ya NO se sobrescribe: debe coincidir con el registrado en la cuenta.
    const cliente = result.rows[0];
    const correoRegistrado = String(cliente.correo || '').trim().toLowerCase();
    if (!correoRegistrado) {
      return res.status(400).json({ error: 'Tu cuenta aún no tiene un correo registrado. Pide al personal que lo registre y vuelve a intentarlo.' });
    }
    if (correoRegistrado !== String(correo).trim().toLowerCase()) {
      return res.status(403).json({ error: 'El correo no coincide con el registrado en tu cuenta.' });
    }
    const nipCliente = cliente.nip;

    const configRes = await db.query('SELECT smtp_email, smtp_password, smtp_host, smtp_port, nombre_negocio FROM configuracion WHERE empresa_id = $1', [empresa_id]);
    const configData = configRes.rows[0] || {};
    
    if (!configData.smtp_email || !configData.smtp_password) {
      return res.status(500).json({ error: 'El administrador aún no ha configurado el servidor de correos del negocio.' });
    }

    const hostSmtp = configData.smtp_host || 'smtp.gmail.com';
    const puertoSmtp = configData.smtp_port ? Number(configData.smtp_port) : 465;

    let mailConfig;
    if (hostSmtp.toLowerCase().includes('gmail')) {
      mailConfig = {
        service: 'gmail',
        auth: {
          user: configData.smtp_email.trim(),
          pass: configData.smtp_password.trim()
        }
      };
    } else {
      mailConfig = {
        host: hostSmtp.trim(),
        port: puertoSmtp,
        secure: puertoSmtp === 465,
        auth: {
          user: configData.smtp_email.trim(),
          pass: configData.smtp_password.trim()
        }
      };
    }

    const transporter = nodemailer.createTransport(mailConfig);

    await transporter.sendMail({
      from: `"${configData.nombre_negocio || 'El Restaurante'}" `,
      to: cliente.correo, // 🔒 siempre al correo registrado, nunca al del body
      subject: '🎁 Tu NIP de Seguridad',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 16px; text-align: center;">
          <h2 style="color: #1e293b;">Hola, ${cliente.nombre}</h2>
          <p style="color: #64748b; font-size: 16px;">Has solicitado recuperar tu NIP de seguridad para usar tus puntos de lealtad.</p>
          <div style="background-color: #f8fafc; padding: 20px; border-radius: 12px; margin: 20px 0;">
            <p style="color: #64748b; margin: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 2px;">Tu NIP actual es:</p>
            <h1 style="color: #2563eb; font-size: 40px; letter-spacing: 8px; margin: 10px 0;">${nipCliente}</h1>
          </div>
          <p style="color: #94a3b8; font-size: 12px;">Por favor, no compartas este NIP con nadie.</p>
        </div>
      `
    });

    res.json({ success: true, mensaje: 'NIP enviado al correo registrado.' });

  } catch (error) {
    console.error("Error al recuperar NIP:", error);
    res.status(500).json({ error: 'Ocurrió un error al intentar enviar el correo. Verifica las credenciales SMTP.' });
  }
};

// ==========================================
// 🛡️ MÓDULO 2FA: CÓDIGO DE VERIFICACIÓN
// ==========================================

exports.solicitarCodigoNip = async (req, res) => {
  const { empresa_id } = req;
  const { cliente_id } = req.body;
  if (!cliente_id) return res.status(400).json({ error: 'ID de cliente requerido.' });

  try {
    await db.query(`ALTER TABLE clientes ADD COLUMN IF NOT EXISTS codigo_verificacion VARCHAR(10);`);
    await db.query(`ALTER TABLE clientes ADD COLUMN IF NOT EXISTS codigo_verificacion_expira TIMESTAMP;`); // 🔧 FIX: ventana de validez del código
    await db.query(`ALTER TABLE configuracion ADD COLUMN IF NOT EXISTS smtp_email TEXT, ADD COLUMN IF NOT EXISTS smtp_password TEXT, ADD COLUMN IF NOT EXISTS smtp_host TEXT, ADD COLUMN IF NOT EXISTS smtp_port TEXT;`);

    const result = await db.query('SELECT nombre, correo FROM clientes WHERE id = $1 AND empresa_id = $2', [cliente_id, empresa_id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Cliente no encontrado.' });

    const cliente = result.rows[0];
    
    if (!cliente.correo) {
      return res.status(400).json({ error: 'Por seguridad, debes guardar un correo electrónico en tus datos antes de hacer cambios.' });
    }

    const codigo = Math.floor(100000 + Math.random() * 900000).toString();

    // 🔧 FIX: el código ahora expira a los 10 minutos.
    await db.query(
      "UPDATE clientes SET codigo_verificacion = $1, codigo_verificacion_expira = CURRENT_TIMESTAMP + INTERVAL '10 minutes' WHERE id = $2 AND empresa_id = $3",
      [codigo, cliente_id, empresa_id]
    );

    const configRes = await db.query('SELECT smtp_email, smtp_password, smtp_host, smtp_port, nombre_negocio FROM configuracion WHERE empresa_id = $1', [empresa_id]);
    const configData = configRes.rows[0] || {};
    
    if (!configData.smtp_email || !configData.smtp_password) {
      return res.status(500).json({ error: 'El administrador aún no ha configurado el servidor de correos del negocio.' });
    }

    const hostSmtp = configData.smtp_host || 'smtp.gmail.com';
    const puertoSmtp = configData.smtp_port ? Number(configData.smtp_port) : 465;

    let mailConfig;
    if (hostSmtp.toLowerCase().includes('gmail')) {
      mailConfig = {
        service: 'gmail',
        auth: {
          user: configData.smtp_email.trim(),
          pass: configData.smtp_password.trim()
        }
      };
    } else {
      mailConfig = {
        host: hostSmtp.trim(),
        port: puertoSmtp,
        secure: puertoSmtp === 465,
        auth: {
          user: configData.smtp_email.trim(),
          pass: configData.smtp_password.trim()
        }
      };
    }

    const transporter = nodemailer.createTransport(mailConfig);

    // 👇 FIX: Hacemos el texto del correo genérico para NIP y Correo
    await transporter.sendMail({
      from: `"${configData.nombre_negocio || 'El Restaurante'}" `,
      to: cliente.correo,
      subject: '🔐 Código de Verificación de Seguridad',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 16px; text-align: center;">
          <h2 style="color: #1e293b;">Verificación de Seguridad</h2>
          <p style="color: #64748b; font-size: 16px;">Hola ${cliente.nombre}, alguien solicitó un cambio de seguridad (NIP o Correo) en tu cuenta.</p>
          <div style="background-color: #eff6ff; padding: 20px; border-radius: 12px; margin: 20px 0; border: 1px solid #bfdbfe;">
            <p style="color: #3b82f6; margin: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 2px; font-weight: bold;">Tu Código de Autorización es:</p>
            <h1 style="color: #1d4ed8; font-size: 44px; letter-spacing: 12px; margin: 10px 0;">${codigo}</h1>
          </div>
          <p style="color: #ef4444; font-size: 12px; font-weight: bold;">Si no fuiste tú, ignora este mensaje y tus datos estarán a salvo.</p>
        </div>
      `
    });

    res.json({ success: true, mensaje: 'Código de verificación enviado al correo.' });
  } catch (error) {
    console.error("Error al solicitar código 2FA:", error);
    res.status(500).json({ error: 'Error al enviar el correo de verificación. Revisa la configuración SMTP.' });
  }
};

exports.cambiarNipConCodigo = async (req, res) => {
  const { empresa_id } = req;
  const { cliente_id, codigo, nuevoNip } = req.body;

  if (!cliente_id || !codigo || !nuevoNip) {
    return res.status(400).json({ error: 'Faltan datos requeridos.' });
  }

  if (nuevoNip.length !== 4) {
    return res.status(400).json({ error: 'El NIP debe ser exactamente de 4 dígitos.' });
  }

  try {
    const result = await db.query('SELECT codigo_verificacion, codigo_verificacion_expira FROM clientes WHERE id = $1 AND empresa_id = $2', [cliente_id, empresa_id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Cliente no encontrado.' });

    const { codigo_verificacion: dbCodigo, codigo_verificacion_expira: expira } = result.rows[0];

    if (!dbCodigo || dbCodigo !== String(codigo).trim()) {
      return res.status(401).json({ error: 'El código de verificación es incorrecto.' });
    }
    if (!expira || new Date(expira) < new Date()) { // 🔧 FIX: validación real de expiración
      return res.status(401).json({ error: 'El código de verificación ya expiró. Solicita uno nuevo.' });
    }

    await db.query('UPDATE clientes SET nip = $1, codigo_verificacion = NULL, codigo_verificacion_expira = NULL WHERE id = $2 AND empresa_id = $3', [nuevoNip, cliente_id, empresa_id]);

    res.json({ success: true, mensaje: 'Tu NIP ha sido actualizado correctamente.' });
  } catch (error) {
    console.error("Error al cambiar NIP:", error);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
};

// 👇 NUEVA FUNCIÓN: Cambiar correo con el mismo sistema 2FA
exports.cambiarCorreoConCodigo = async (req, res) => {
  const { empresa_id } = req;
  const { cliente_id, codigo, nuevoCorreo } = req.body;

  if (!cliente_id || !codigo || !nuevoCorreo) {
    return res.status(400).json({ error: 'Faltan datos requeridos.' });
  }

  try {
    const result = await db.query('SELECT codigo_verificacion, codigo_verificacion_expira FROM clientes WHERE id = $1 AND empresa_id = $2', [cliente_id, empresa_id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Cliente no encontrado.' });

    const { codigo_verificacion: dbCodigo, codigo_verificacion_expira: expira } = result.rows[0];

    if (!dbCodigo || dbCodigo !== String(codigo).trim()) {
      return res.status(401).json({ error: 'El código de verificación es incorrecto.' });
    }
    if (!expira || new Date(expira) < new Date()) { // 🔧 FIX: validación real de expiración
      return res.status(401).json({ error: 'El código de verificación ya expiró. Solicita uno nuevo.' });
    }

    const checkEmail = await db.query('SELECT id FROM clientes WHERE correo = $1 AND id != $2 AND empresa_id = $3', [nuevoCorreo, cliente_id, empresa_id]);
    if (checkEmail.rows.length > 0) {
      return res.status(400).json({ error: 'Ese correo ya está registrado en otra cuenta.' });
    }

    await db.query('UPDATE clientes SET correo = $1, codigo_verificacion = NULL, codigo_verificacion_expira = NULL WHERE id = $2 AND empresa_id = $3', [nuevoCorreo, cliente_id, empresa_id]);

    res.json({ success: true, mensaje: 'Tu correo ha sido actualizado correctamente.' });
  } catch (error) {
    console.error("Error al cambiar correo:", error);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
};

// ==========================================
// FUNCIONES PARA EL ADMIN CRM
// ==========================================

exports.obtenerClientes = async (req, res) => {
  const { empresa_id } = req;
  try {
    const result = await db.query('SELECT c.*, EXISTS(SELECT 1 FROM credenciales_biometricas cb WHERE cb.cliente_id = c.id AND cb.empresa_id = c.empresa_id) as tiene_huella FROM clientes c WHERE c.empresa_id = $1 ORDER BY id DESC', [empresa_id]);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener clientes' });
  }
};

// 🆕 FIX 404: Obtener un solo cliente por ID (usado para refrescar puntos en tiempo real desde Caja)
exports.obtenerClientePorId = async (req, res) => {
  const { id } = req.params;
  const { empresa_id } = req;
  try {
    const result = await db.query(
      'SELECT c.*, EXISTS(SELECT 1 FROM credenciales_biometricas cb WHERE cb.cliente_id = c.id AND cb.empresa_id = c.empresa_id) as tiene_huella FROM clientes c WHERE c.id = $1 AND c.empresa_id = $2',
      [id, empresa_id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(req.actorCliente ? sanitizarCliente(result.rows[0]) : result.rows[0]); // personal sigue viendo el registro completo
  } catch (error) {
    console.error("Error al obtener cliente por ID:", error);
    res.status(500).json({ error: 'Error al obtener cliente' });
  }
};

// 🔍 NUEVO: Buscador optimizado en servidor (reemplaza la descarga masiva del frontend)
exports.buscarClientes = async (req, res) => {
  const { empresa_id } = req;
  const termino = String(req.query.q || '').trim().slice(0, 60);
  if (termino.length < 2) return res.json({ registrados: [], invitados: [] });

  try {
    const terminos = termino.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
    const [registrados, invitados] = await Promise.all([
      ClienteRepository.buscarRegistrados({ empresaId: empresa_id, terminos }),
      ClienteRepository.buscarInvitados({ empresaId: empresa_id, terminos })
    ]);
    res.json({ registrados, invitados });
  } catch (error) {
    console.error("Error al buscar clientes:", error);
    res.status(500).json({ error: 'Error al buscar clientes' });
  }
};

exports.actualizarCliente = async (req, res) => {
  const { id } = req.params;
  const { empresa_id } = req;
  const { nombre, apellido, telefono, correo, puntos, nip, direccion, fecha_nacimiento } = req.body;
  
  try {
    const curr = await db.query('SELECT * FROM clientes WHERE id = $1 AND empresa_id = $2', [id, empresa_id]);
    if (curr.rows.length === 0) return res.status(404).json({ error: 'Cliente no encontrado' });
    
    const c = curr.rows[0];

    const nNombre = nombre !== undefined ? nombre : c.nombre;
    const nApellido = apellido !== undefined ? apellido : c.apellido;
    const nTelefono = telefono !== undefined ? telefono : c.telefono;
    const nCorreo = correo !== undefined ? correo : c.correo;
    const nPuntos = puntos !== undefined ? puntos : c.puntos;
    const nNip = nip !== undefined ? nip : c.nip;
    const nDireccion = direccion !== undefined ? direccion : c.direccion;
    const nFechaNacimiento = fecha_nacimiento !== undefined ? fecha_nacimiento : c.fecha_nacimiento; 

    const result = await db.query(
      'UPDATE clientes SET nombre=$1, apellido=$2, telefono=$3, correo=$4, puntos=$5, nip=$6, direccion=$7, fecha_nacimiento=$8 WHERE id=$9 AND empresa_id=$10 RETURNING *',
      [nNombre, nApellido, nTelefono, nCorreo, nPuntos, nNip, nDireccion, nFechaNacimiento, id, empresa_id]
    );
    res.json(req.actorCliente ? sanitizarCliente(result.rows[0]) : result.rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al actualizar cliente' });
  }
};

// 🔒 Consentimiento del aviso de privacidad: solo el titular (ver requerirClienteDueno)
exports.actualizarAvisoPrivacidad = async (req, res) => {
  const { empresa_id } = req;
  const clienteId = req.actorCliente?.id;
  const { aceptado } = req.body || {};

  if (!clienteId) return res.status(403).json({ error: 'Solo el titular de la cuenta puede cambiar su consentimiento.' });
  if (typeof aceptado !== 'boolean') return res.status(400).json({ error: 'El valor "aceptado" debe ser verdadero o falso.' });

  try {
    const cliente = await ClienteRepository.actualizarAvisoPrivacidad({ empresaId: empresa_id, clienteId, aceptado });
    if (!cliente) return res.status(404).json({ error: 'Cliente no encontrado.' });
    res.json({ success: true, cliente });
  } catch (error) {
    console.error('Error al actualizar aviso de privacidad:', error.message);
    res.status(500).json({ error: 'No se pudo guardar tu preferencia. Inténtalo de nuevo.' });
  }
};

exports.obtenerReportes = async (req, res) => {
  const { empresa_id } = req;
  try {
    const edadRes = await db.query("SELECT ROUND(AVG(EXTRACT(YEAR FROM age(CURRENT_DATE, fecha_nacimiento)))) as promedio_edad FROM clientes WHERE fecha_nacimiento IS NOT NULL AND empresa_id = $1", [empresa_id]);
    const topPuntos = await db.query("SELECT nombre, apellido, puntos FROM clientes WHERE empresa_id = $1 ORDER BY puntos DESC LIMIT 5", [empresa_id]);
    const antiguos = await db.query("SELECT nombre, apellido, fecha_registro FROM clientes WHERE empresa_id = $1 ORDER BY fecha_registro ASC LIMIT 5", [empresa_id]);
    const pagos = await db.query("SELECT metodo_pago, COUNT(*) as cantidad FROM pedidos WHERE cliente_id IS NOT NULL AND empresa_id = $1 GROUP BY metodo_pago ORDER BY cantidad DESC", [empresa_id]);
    const origenes = await db.query("SELECT origen, COUNT(*) as cantidad FROM pedidos WHERE cliente_id IS NOT NULL AND empresa_id = $1 GROUP BY origen ORDER BY cantidad DESC", [empresa_id]);
    const platillos = await db.query(`
      SELECT obj->>'nombre' as platillo, sum(CAST(obj->>'cantidad' AS INTEGER)) as total
      FROM pedidos p, jsonb_array_elements(p.carrito) obj
      WHERE p.cliente_id IS NOT NULL AND p.empresa_id = $1
      GROUP BY platillo ORDER BY total DESC LIMIT 5
    `, [empresa_id]);

    res.json({
      promedioEdad: edadRes.rows[0]?.promedio_edad || 0,
      topPuntos: topPuntos.rows,
      antiguos: antiguos.rows,
      pagos: pagos.rows,
      origenes: origenes.rows,
      platillos: platillos.rows
    });
  } catch (error) {
    console.error("Error en reportes CRM:", error);
    res.status(500).json({ error: 'Error al generar reportes' });
  }
};

exports.eliminarCliente = async (req, res) => {
  const { id } = req.params;
  const { empresa_id } = req;
  try {
    const result = await db.query('DELETE FROM clientes WHERE id = $1 AND empresa_id = $2 RETURNING id', [id, empresa_id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Cliente no encontrado o no pertenece a tu negocio.' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error("Error al eliminar cliente:", error);
    res.status(500).json({ error: 'Error al eliminar el cliente.' });
  }
};