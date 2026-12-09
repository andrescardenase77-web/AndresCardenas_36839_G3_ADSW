/**
 * Suite de pruebas unitarias y de integración para SCRUM-11 (RF-27 — Recuperar contraseña).
 * Verifica:
 *  - GestorTokenRecuperacion (entropía criptográfica crypto.randomBytes, expiración 30 min, un solo uso)
 *  - ServicioCorreoRecuperacion (modo simulación local, transporte inyectado y tolerancia a fallos RNF-07/RNF-17)
 *  - CA-01: Generación de token, restablecimiento exitoso con ServicioHash (RNF-15),
 *           desactivación de contrasenaTemporal, desbloqueo de cuenta e invalidación inmediata del token
 *  - CA-02: Rechazo ante correo inválido (FMT-03), respuesta neutra idéntica ante correo inexistente o inactivo
 *           (anti-enumeración), rechazo de token expirado, reutilizado o inválido, y rechazo ante incumplimiento
 *           FMT-02 / confirmación distinta reutilizando ValidadorPoliticaContrasena (RNF-18)
 *  - CA-03: Integridad y atomicidad (RNF-10) ante error de almacenamiento (ROLLBACK real y simulado)
 *           conservando contraseña, estado previo y token sin invalidar
 *  - AuditoriaUsuarioDecorador (RNF-11 / RNF-14): registra solicitudes, emisión, restablecimiento e invalidación
 *           SIN exponer jamás el valor del token, contraseñas en texto plano ni hashes
 *  - Integración HTTP Express: /recuperar-password.html, /login.html, POST /api/auth/recuperar-contrasena,
 *           POST /api/auth/restablecer-contrasena, combinados con RF-04 y RF-05
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Usuario = require('../src/modulos/autenticacion/modelo/Usuario');
const Sesion = require('../src/modulos/autenticacion/modelo/Sesion');
const TokenRecuperacion = require('../src/modulos/autenticacion/modelo/TokenRecuperacion');
const ServicioHash = require('../src/modulos/autenticacion/logica/ServicioHash');
const GestorTokenRecuperacion = require('../src/modulos/autenticacion/logica/GestorTokenRecuperacion');
const ServicioCorreoRecuperacion = require('../src/modulos/autenticacion/logica/ServicioCorreoRecuperacion');
const RepositorioUsuario = require('../src/modulos/autenticacion/datos/RepositorioUsuario');
const AuditoriaUsuarioDecorador = require('../src/modulos/autenticacion/datos/decoradores/AuditoriaUsuarioDecorador');
const AutenticacionFachada = require('../src/modulos/autenticacion/fachada/AutenticacionFachada');
const { crearAuthRouter } = require('../src/modulos/autenticacion/rutas/auth.routes');
const { crearApp } = require('../server');

class RepositorioUsuarioMemoriaRF27 {
  constructor(
    usuariosIniciales = [],
    {
      fallarAlActualizarContrasena = false,
      fallarAlInvalidarTokenEnTransaccion = false,
      fallarAlGuardarToken = false,
    } = {}
  ) {
    this.usuarios = new Map();
    this.sesiones = new Map();
    this.tokens = new Map();
    this.fallarAlActualizarContrasena = fallarAlActualizarContrasena;
    this.fallarAlInvalidarTokenEnTransaccion = fallarAlInvalidarTokenEnTransaccion;
    this.fallarAlGuardarToken = fallarAlGuardarToken;

    for (const u of usuariosIniciales) {
      const entidad = u instanceof Usuario ? u : new Usuario(u);
      this.usuarios.set(entidad.correo, entidad);
    }
  }

  async buscarPorCorreo(correo) {
    const u = this.usuarios.get(String(correo || '').trim().toLowerCase());
    return u ? new Usuario({ ...u }) : null;
  }

  async actualizarContrasena(usuario, hash, opciones = {}) {
    if (this.fallarAlActualizarContrasena) {
      throw new Error('Fallo simulado de almacenamiento al actualizar usuarios');
    }

    const correo = typeof usuario === 'string' ? usuario.toLowerCase() : usuario.correo;
    const actual = this.usuarios.get(correo);
    if (!actual) return null;

    const tokenInvalidar = opciones.tokenInvalidar || null;
    const valorToken = tokenInvalidar
      ? typeof tokenInvalidar === 'string'
        ? tokenInvalidar
        : tokenInvalidar.valor
      : null;

    const snapshotUsuario = new Usuario({ ...actual });
    const tokenOriginal = valorToken ? this.tokens.get(valorToken) : null;
    const snapshotToken = tokenOriginal ? new TokenRecuperacion({ ...tokenOriginal }) : null;

    try {
      actual.contrasenaHash = hash;
      actual.contrasenaTemporal =
        typeof opciones.contrasenaTemporal === 'boolean' ? opciones.contrasenaTemporal : false;
      actual.intentosFallidos = 0;
      actual.bloqueadoHasta = null;

      if (valorToken) {
        if (this.fallarAlInvalidarTokenEnTransaccion) {
          throw new Error('Fallo simulado al marcar token como usado dentro de la transacción');
        }
        if (!tokenOriginal || tokenOriginal.usado || !tokenOriginal.estaVigente(new Date())) {
          const err = new Error('Token no disponible durante la transacción.');
          err.code = 'TOKEN_NO_DISPONIBLE';
          throw err;
        }
        tokenOriginal.usado = true;
      }

      return new Usuario({ ...actual });
    } catch (error) {
      // ROLLBACK atómico (RNF-10)
      this.usuarios.set(correo, snapshotUsuario);
      if (valorToken && snapshotToken) {
        this.tokens.set(valorToken, snapshotToken);
      }
      throw error;
    }
  }

  async registrarIntentoFallido(usuario, { maxIntentos = 3, minutosBloqueo = 15 } = {}) {
    const correo = typeof usuario === 'string' ? usuario.toLowerCase() : usuario.correo;
    const actual = this.usuarios.get(correo);
    if (!actual) return null;
    actual.intentosFallidos += 1;
    if (actual.intentosFallidos >= maxIntentos) {
      actual.bloqueadoHasta = new Date(Date.now() + minutosBloqueo * 60000);
    }
    return new Usuario({ ...actual });
  }

  async restablecerIntentosFallidos(usuario) {
    const correo = typeof usuario === 'string' ? usuario.toLowerCase() : usuario.correo;
    const actual = this.usuarios.get(correo);
    if (!actual) return null;
    actual.intentosFallidos = 0;
    actual.bloqueadoHasta = null;
    return new Usuario({ ...actual });
  }

  async crearSesion(sesion) {
    const copia = new Sesion({ ...sesion });
    this.sesiones.set(copia.idSesion, copia);
    return copia;
  }

  async buscarSesionPorId(idSesion) {
    const s = this.sesiones.get(idSesion);
    return s ? new Sesion({ ...s, permisos: [...s.permisos] }) : null;
  }

  async buscarSesionActivaPorCorreo(correo) {
    const normalizado = String(correo || '').trim().toLowerCase();
    for (const s of this.sesiones.values()) {
      if (s.usuarioCorreo === normalizado && s.activa) {
        return new Sesion({ ...s, permisos: [...s.permisos] });
      }
    }
    return null;
  }

  async cerrarSesion(idSesion) {
    const s = this.sesiones.get(idSesion);
    if (!s || !s.activa) return false;
    s.activa = false;
    return true;
  }

  async guardarToken(token) {
    if (this.fallarAlGuardarToken) {
      throw new Error('Fallo simulado al guardar token en BD');
    }
    const copia = new TokenRecuperacion({ ...token });
    this.tokens.set(copia.valor, copia);
    return new TokenRecuperacion({ ...copia });
  }

  async buscarToken(valor) {
    const t = this.tokens.get(valor);
    return t ? new TokenRecuperacion({ ...t }) : null;
  }

  async invalidarToken(token) {
    const valor = typeof token === 'string' ? token : token.valor;
    const t = this.tokens.get(valor);
    if (!t || t.usado) return false;
    t.usado = true;
    return true;
  }
}

async function crearEntornoRF27({
  fallarAlActualizarContrasena = false,
  fallarAlInvalidarTokenEnTransaccion = false,
  fallarAlGuardarToken = false,
  fallarCorreo = false,
} = {}) {
  const servicioHash = new ServicioHash();
  const hashParticipante = await servicioHash.generarHash('Part#2026');
  const hashTemporal = await servicioHash.generarHash('Temp#2026');
  const hashInactivo = await servicioHash.generarHash('Inac#2026');

  const eventosAuditoria = [];
  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };

  const correosEnviados = [];
  const transporteCorreo = {
    async enviar(mensaje) {
      if (fallarCorreo) {
        throw new Error('SMTP temporalmente no disponible');
      }
      correosEnviados.push(mensaje);
    },
  };

  const loggerSilencioso = { info() {}, error() {} };
  const servicioCorreo = new ServicioCorreoRecuperacion({
    urlBaseApp: 'http://localhost:3000',
    transporte: transporteCorreo,
    logger: loggerSilencioso,
    entorno: 'test',
  });

  const repoBase = new RepositorioUsuarioMemoriaRF27(
    [
      {
        id: 1,
        correo: 'participante@cepeige.org',
        contrasenaHash: hashParticipante,
        perfil: 'Participante',
        estado: 'Activo',
        intentosFallidos: 3,
        bloqueadoHasta: new Date(Date.now() + 10 * 60000),
        contrasenaTemporal: false,
      },
      {
        id: 2,
        correo: 'temporal@cepeige.org',
        contrasenaHash: hashTemporal,
        perfil: 'Participante',
        estado: 'Activo',
        intentosFallidos: 0,
        contrasenaTemporal: true,
      },
      {
        id: 3,
        correo: 'inactivo@cepeige.org',
        contrasenaHash: hashInactivo,
        perfil: 'Participante',
        estado: 'Inactivo',
        intentosFallidos: 0,
        contrasenaTemporal: false,
      },
    ],
    {
      fallarAlActualizarContrasena,
      fallarAlInvalidarTokenEnTransaccion,
      fallarAlGuardarToken,
    }
  );

  const repoDecorado = new AuditoriaUsuarioDecorador(repoBase, registradorAuditoria);
  const fachada = new AutenticacionFachada({
    repositorio: repoDecorado,
    servicioHash,
    servicioCorreo,
  });

  return { fachada, repoBase, eventosAuditoria, correosEnviados, servicioHash };
}

test('GestorTokenRecuperacion genera tokens únicos criptográficos de 30 min y valida estado/vigencia', () => {
  const gestor = new GestorTokenRecuperacion({ minutosExpiracion: 30 });
  const ahora = new Date('2026-12-09T12:00:00.000Z');

  const t1 = gestor.generarToken('Participante@Cepeige.org', { ahora });
  const t2 = gestor.generarToken('Participante@Cepeige.org', { ahora });

  assert.equal(t1.usuarioCorreo, 'participante@cepeige.org');
  assert.equal(t1.valor.length, 64);
  assert.match(t1.valor, /^[a-f0-9]{64}$/);
  assert.notEqual(t1.valor, t2.valor);
  assert.equal(t1.usado, false);
  assert.equal(t1.fechaExpiracion.getTime() - ahora.getTime(), 30 * 60 * 1000);

  // Vigente dentro del límite (inclusive ahora === fechaExpiracion)
  assert.equal(gestor.validarToken(t1, new Date('2026-12-09T12:29:59.000Z')).valido, true);
  assert.equal(gestor.validarToken(t1, new Date('2026-12-09T12:30:00.000Z')).valido, true);

  // Expirado 1ms después
  const exp = gestor.validarToken(t1, new Date('2026-12-09T12:30:00.001Z'));
  assert.equal(exp.valido, false);
  assert.equal(exp.codigo, 'TOKEN_EXPIRADO');

  // Ya usado
  t1.usado = true;
  const usado = gestor.validarToken(t1, ahora);
  assert.equal(usado.valido, false);
  assert.equal(usado.codigo, 'TOKEN_USADO');

  // Inexistente
  const nulo = gestor.validarToken(null, ahora);
  assert.equal(nulo.valido, false);
  assert.equal(nulo.codigo, 'TOKEN_INVALIDO');
});

test('ServicioCorreoRecuperacion soporta modo simulación local y tolerancia a fallos (RNF-07/RNF-17)', async () => {
  const logsInfo = [];
  const logsError = [];
  const loggerMock = {
    info: (...args) => logsInfo.push(args.join(' ')),
    error: (...args) => logsError.push(args.join(' ')),
  };

  // Modo simulación sin SMTP
  const servicioSim = new ServicioCorreoRecuperacion({
    urlBaseApp: 'http://localhost:3000',
    logger: loggerMock,
    entorno: 'development',
  });
  const resSim = await servicioSim.enviarEnlaceRecuperacion({
    correo: 'tics@cepeige.org',
    token: 'abc123token',
    minutosExpiracion: 30,
  });
  assert.equal(resSim.enviado, true);
  assert.equal(resSim.modo, 'simulacion');
  assert.ok(logsInfo.some((l) => l.includes('/recuperar-password.html?token=abc123token')));

  // Tolerancia a fallos con transporte que falla (no lanza excepción)
  const servicioFallido = new ServicioCorreoRecuperacion({
    transporte: {
      async enviar() {
        throw new Error('Conexión SMTP rechazada');
      },
    },
    logger: loggerMock,
    entorno: 'test',
  });
  const resErr = await servicioFallido.enviarEnlaceRecuperacion({
    correo: 'tics@cepeige.org',
    token: 'secreto-no-exponer',
  });
  assert.equal(resErr.enviado, false);
  assert.equal(resErr.modo, 'error');
  assert.ok(!logsError.join(' ').includes('secreto-no-exponer'));
});

test('CA-01: Genera token único, restablece contraseña con hash salado, invalida token, desactiva temporal y audita sin secretos', async () => {
  const { fachada, repoBase, eventosAuditoria, correosEnviados, servicioHash } =
    await crearEntornoRF27();

  // 1. Solicitar recuperación para cuenta con contrasenaTemporal = true
  const solicitud = await fachada.recuperarContrasena('  TEMPORAL@cepeige.org  ');
  assert.equal(solicitud.exito, true);
  assert.equal(solicitud.statusCode, 200);
  assert.equal(solicitud.codigo, 'SOLICITUD_RECUPERACION_PROCESADA');
  assert.equal(correosEnviados.length, 1);

  const tokensEmitidos = Array.from(repoBase.tokens.values());
  assert.equal(tokensEmitidos.length, 1);
  const token = tokensEmitidos[0];
  assert.equal(token.usuarioCorreo, 'temporal@cepeige.org');
  assert.equal(token.usado, false);
  assert.ok(correosEnviados[0].enlace.includes(`?token=${token.valor}`));

  // 2. Restablecer contraseña usando el token
  const restablecer = await fachada.restablecerContrasena(
    token.valor,
    'NuevaRecuperada#2026',
    'NuevaRecuperada#2026'
  );
  assert.equal(restablecer.exito, true);
  assert.equal(restablecer.statusCode, 200);
  assert.equal(restablecer.codigo, 'CONTRASENA_RESTABLECIDA');
  assert.equal(restablecer.redirigirA, '/login.html');

  // 3. Token quedó invalidado inmediatamente y usuario actualizó hash y contrasenaTemporal = false
  const tokenBD = await repoBase.buscarToken(token.valor);
  assert.equal(tokenBD.usado, true);

  const usuarioBD = await repoBase.buscarPorCorreo('temporal@cepeige.org');
  assert.equal(usuarioBD.contrasenaTemporal, false);
  assert.equal(
    await servicioHash.verificarContrasena('NuevaRecuperada#2026', usuarioBD.contrasenaHash),
    true
  );
  assert.equal(
    await servicioHash.verificarContrasena('Temp#2026', usuarioBD.contrasenaHash),
    false
  );

  // 4. RF-04 acepta la nueva contraseña con acceso directo al panel (ya no temporal)
  const loginNuevo = await fachada.iniciarSesion('temporal@cepeige.org', 'NuevaRecuperada#2026');
  assert.equal(loginNuevo.exito, true);
  assert.equal(loginNuevo.sesion.restringidaCambioPassword, false);
  assert.equal(loginNuevo.redirigirA, '/panel.html');

  // 5. Reutilizar el mismo token inmediatamente es rechazado (CA-01 / CA-02)
  const reuso = await fachada.restablecerContrasena(
    token.valor,
    'OtraClaveValida#2026',
    'OtraClaveValida#2026'
  );
  assert.equal(reuso.exito, false);
  assert.equal(reuso.statusCode, 400);
  assert.equal(reuso.codigo, 'TOKEN_USADO');

  // 6. Auditoría RNF-11 / RNF-14: eventos registrados SIN exponer token plano, contraseña ni hash
  const acciones = eventosAuditoria.map((e) => e.accion);
  assert.ok(acciones.includes('SOLICITUD_RECUPERACION_CONTRASENA'));
  assert.ok(acciones.includes('GENERAR_TOKEN_RECUPERACION'));
  assert.ok(acciones.includes('RESTABLECER_CONTRASENA'));
  assert.ok(acciones.includes('INVALIDAR_TOKEN_RECUPERACION'));

  const serializado = JSON.stringify(eventosAuditoria);
  assert.ok(!serializado.includes(token.valor), 'RNF-14: nunca exponer valor del token en auditoría');
  assert.ok(!serializado.includes('NuevaRecuperada#2026'), 'RNF-14: nunca exponer contraseña');
  assert.ok(!serializado.includes(usuarioBD.contrasenaHash), 'RNF-14: nunca exponer hash');
  assert.ok(
    serializado.includes(AuditoriaUsuarioDecorador.huellaToken(token.valor)),
    'Debe auditar mediante huella SHA-256 irreversible'
  );
});

test('CA-02: Rechaza correo inválido, protege anti-enumeración, rechaza token expirado/reutilizado y valida FMT-02', async () => {
  const { fachada, repoBase, correosEnviados } = await crearEntornoRF27();

  // 1. Correo vacío e inválido (FMT-03)
  const vacio = await fachada.recuperarContrasena('   ');
  assert.equal(vacio.exito, false);
  assert.equal(vacio.statusCode, 400);
  assert.equal(vacio.codigo, 'CAMPOS_INCOMPLETOS');

  const invalido = await fachada.recuperarContrasena('correo-sin-dominio');
  assert.equal(invalido.exito, false);
  assert.equal(invalido.statusCode, 400);
  assert.equal(invalido.codigo, 'CORREO_INVALIDO');
  assert.equal(repoBase.tokens.size, 0);

  // 2. Anti-enumeración: respuesta idéntica para cuenta inexistente, inactiva y activa
  const resInexistente = await fachada.recuperarContrasena('noexiste@cepeige.org');
  const resInactiva = await fachada.recuperarContrasena('inactivo@cepeige.org');
  assert.equal(repoBase.tokens.size, 0, 'No debe emitir token para cuentas inexistentes o inactivas');
  assert.equal(correosEnviados.length, 0);

  const resActiva = await fachada.recuperarContrasena('participante@cepeige.org');
  assert.deepEqual(resInexistente, resInactiva);
  assert.deepEqual(resInexistente, resActiva, 'Anti-enumeración: respuesta HTTP debe ser idéntica');
  assert.equal(repoBase.tokens.size, 1);

  const tokenActivo = Array.from(repoBase.tokens.values())[0];
  const usuarioAntes = await repoBase.buscarPorCorreo('participante@cepeige.org');

  // 3. Token inexistente rechazado
  const tokenFalso = await fachada.restablecerContrasena(
    'token-inventado-123',
    'ClaveFuerte#2026',
    'ClaveFuerte#2026'
  );
  assert.equal(tokenFalso.exito, false);
  assert.equal(tokenFalso.statusCode, 400);
  assert.equal(tokenFalso.codigo, 'TOKEN_INVALIDO');

  // 4. Token expirado rechazado
  const tokenExpirado = new TokenRecuperacion({
    valor: 'e'.repeat(64),
    usuarioCorreo: 'participante@cepeige.org',
    fechaExpiracion: new Date(Date.now() - 60000),
    usado: false,
  });
  await repoBase.guardarToken(tokenExpirado);

  const resExpirado = await fachada.restablecerContrasena(
    tokenExpirado.valor,
    'ClaveFuerte#2026',
    'ClaveFuerte#2026'
  );
  assert.equal(resExpirado.exito, false);
  assert.equal(resExpirado.statusCode, 400);
  assert.equal(resExpirado.codigo, 'TOKEN_EXPIRADO');

  // 5. Contraseña que incumple FMT-02 rechazada sin invalidar el token vigente
  const resDebil = await fachada.restablecerContrasena(
    tokenActivo.valor,
    'debil123',
    'debil123'
  );
  assert.equal(resDebil.exito, false);
  assert.equal(resDebil.statusCode, 400);
  assert.equal(resDebil.codigo, 'POLITICA_CONTRASENA_INCUMPLIDA');
  assert.equal((await repoBase.buscarToken(tokenActivo.valor)).usado, false);

  // 6. Confirmación distinta rechazada sin invalidar el token vigente
  const resDistinta = await fachada.restablecerContrasena(
    tokenActivo.valor,
    'ClaveFuerte#2026',
    'OtraDiferente#2026'
  );
  assert.equal(resDistinta.exito, false);
  assert.equal(resDistinta.statusCode, 400);
  assert.equal(resDistinta.codigo, 'CONFIRMACION_NO_COINCIDE');
  assert.equal((await repoBase.buscarToken(tokenActivo.valor)).usado, false);

  // Contraseña original del usuario intacta tras todos los rechazos
  const usuarioDespuesRechazos = await repoBase.buscarPorCorreo('participante@cepeige.org');
  assert.equal(usuarioDespuesRechazos.contrasenaHash, usuarioAntes.contrasenaHash);

  // 7. Al enviar una contraseña válida FMT-02 con el mismo token vigente, tiene éxito y desbloquea la cuenta
  const resOk = await fachada.restablecerContrasena(
    tokenActivo.valor,
    'ClaveFuerte#2026',
    'ClaveFuerte#2026'
  );
  assert.equal(resOk.exito, true);
  assert.equal(resOk.statusCode, 200);

  const usuarioDesbloqueado = await repoBase.buscarPorCorreo('participante@cepeige.org');
  assert.equal(usuarioDesbloqueado.intentosFallidos, 0);
  assert.equal(usuarioDesbloqueado.bloqueadoHasta, null);
});

test('CA-03 (RNF-10 y RNF-07): Error de almacenamiento revierte sin invalidar token y fallo de correo no bloquea emisión', async () => {
  // Escenario A: Fallo del canal de correo (RNF-07) NO revierte el token ni falla la solicitud
  const envCorreo = await crearEntornoRF27({ fallarCorreo: true });
  const solCorreo = await envCorreo.fachada.recuperarContrasena('temporal@cepeige.org');
  assert.equal(solCorreo.exito, true);
  assert.equal(solCorreo.statusCode, 200);
  assert.equal(envCorreo.repoBase.tokens.size, 1, 'El token debe conservarse aunque falle el correo');
  assert.ok(
    envCorreo.eventosAuditoria.some((e) => e.accion === 'ENVIO_CORREO_RECUPERACION_FALLIDO')
  );

  // Escenario B: Fallo al actualizar usuarios -> conserva hash previo, contrasenaTemporal y token sin usar
  const envFalloUsuario = await crearEntornoRF27({ fallarAlActualizarContrasena: true });
  await envFalloUsuario.fachada.recuperarContrasena('temporal@cepeige.org');
  const tokenB = Array.from(envFalloUsuario.repoBase.tokens.values())[0];
  const antesB = await envFalloUsuario.repoBase.buscarPorCorreo('temporal@cepeige.org');

  const resB = await envFalloUsuario.fachada.restablecerContrasena(
    tokenB.valor,
    'ClaveValida#2026',
    'ClaveValida#2026'
  );
  assert.equal(resB.exito, false);
  assert.equal(resB.statusCode, 500);
  assert.equal(resB.codigo, 'ERROR_RESTABLECER_CONTRASENA');

  const despuesB = await envFalloUsuario.repoBase.buscarPorCorreo('temporal@cepeige.org');
  assert.equal(despuesB.contrasenaHash, antesB.contrasenaHash);
  assert.equal(despuesB.contrasenaTemporal, true);
  assert.equal((await envFalloUsuario.repoBase.buscarToken(tokenB.valor)).usado, false);

  const errAuditB = envFalloUsuario.eventosAuditoria.find(
    (e) => e.accion === 'ERROR_RESTABLECER_CONTRASENA'
  );
  assert.ok(errAuditB);
  assert.ok(!JSON.stringify(errAuditB).includes(tokenB.valor));
  assert.ok(!JSON.stringify(errAuditB).includes('ClaveValida#2026'));

  // Escenario C: Fallo al invalidar token dentro de la transacción -> ROLLBACK completo de usuario y token
  const envFalloToken = await crearEntornoRF27({ fallarAlInvalidarTokenEnTransaccion: true });
  await envFalloToken.fachada.recuperarContrasena('temporal@cepeige.org');
  const tokenC = Array.from(envFalloToken.repoBase.tokens.values())[0];
  const antesC = await envFalloToken.repoBase.buscarPorCorreo('temporal@cepeige.org');

  const resC = await envFalloToken.fachada.restablecerContrasena(
    tokenC.valor,
    'ClaveValida#2026',
    'ClaveValida#2026'
  );
  assert.equal(resC.exito, false);
  assert.equal(resC.statusCode, 500);

  const despuesC = await envFalloToken.repoBase.buscarPorCorreo('temporal@cepeige.org');
  assert.equal(despuesC.contrasenaHash, antesC.contrasenaHash, 'ROLLBACK debe preservar hash previo');
  assert.equal(despuesC.contrasenaTemporal, true);
  assert.equal((await envFalloToken.repoBase.buscarToken(tokenC.valor)).usado, false);
});

test('RNF-10 (PostgreSQL): RepositorioUsuario ejecuta BEGIN/ROLLBACK si falla invalidación de token en transacción', async () => {
  const sentencias = [];
  let liberado = false;

  const clienteFalso = {
    async query(sql) {
      const comando = sql.trim().split(/\s+/)[0].toUpperCase();
      sentencias.push(comando);
      if (sql.includes('UPDATE usuarios')) {
        return {
          rows: [
            {
              id: 2,
              correo: 'temporal@cepeige.org',
              contrasena_hash: 'scrypt$sal$hash',
              perfil: 'Participante',
              estado: 'Activo',
              intentos_fallidos: 0,
              bloqueado_hasta: null,
              contrasena_temporal: false,
            },
          ],
        };
      }
      if (sql.includes('UPDATE tokens_recuperacion')) {
        throw new Error('Error simulado en UPDATE tokens_recuperacion');
      }
      return { rows: [] };
    },
    release() {
      liberado = true;
    },
  };

  const repo = new RepositorioUsuario({
    async getClient() {
      return clienteFalso;
    },
  });

  await assert.rejects(
    () =>
      repo.actualizarContrasena('temporal@cepeige.org', 'scrypt$sal$hash', {
        contrasenaTemporal: false,
        tokenInvalidar: 'tok-abc-123',
      }),
    /Error simulado en UPDATE tokens_recuperacion/
  );

  assert.deepEqual(sentencias, ['BEGIN', 'UPDATE', 'UPDATE', 'ROLLBACK']);
  assert.equal(liberado, true, 'El cliente dedicado debe liberarse en finally');
});

test('Integración HTTP Express: /login.html, /recuperar-password.html, RF-27 completo y compatibilidad RF-04/RF-05', async () => {
  const { fachada, repoBase } = await crearEntornoRF27();
  const app = crearApp({ authRouter: crearAuthRouter(fachada) });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Verificar enlace en login.html y carga de recuperar-password.html + JS
    const loginHtmlRes = await fetch(`${baseUrl}/login.html`);
    assert.equal(loginHtmlRes.status, 200);
    const loginHtml = await loginHtmlRes.text();
    assert.ok(loginHtml.includes('href="/recuperar-password.html"'));

    const recHtmlRes = await fetch(`${baseUrl}/recuperar-password.html`);
    assert.equal(recHtmlRes.status, 200);
    const recHtml = await recHtmlRes.text();
    assert.ok(recHtml.includes('/js/recuperar-password.js'));
    assert.ok(recHtml.includes('vista-solicitar-enlace'));
    assert.ok(recHtml.includes('vista-restablecer-password'));

    const recJsRes = await fetch(`${baseUrl}/js/recuperar-password.js`);
    assert.equal(recJsRes.status, 200);
    const recJs = await recJsRes.text();
    assert.ok(recJs.includes('/api/auth/recuperar-contrasena'));
    assert.ok(recJs.includes('/api/auth/restablecer-contrasena'));

    // 2. POST /api/auth/recuperar-contrasena con correo inválido -> 400
    const badEmailRes = await fetch(`${baseUrl}/api/auth/recuperar-contrasena`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'no-es-correo' }),
    });
    assert.equal(badEmailRes.status, 400);

    // 3. POST /api/auth/recuperar-contrasena con cuenta inexistente -> 200 neutro
    const noExisteRes = await fetch(`${baseUrl}/api/auth/recuperar-contrasena`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'desconocido@cepeige.org' }),
    });
    assert.equal(noExisteRes.status, 200);
    const noExisteData = await noExisteRes.json();

    // 4. POST /api/auth/recuperar-contrasena con cuenta activa bloqueada -> 200 idéntico
    const activaRes = await fetch(`${baseUrl}/api/auth/recuperar-contrasena`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'participante@cepeige.org' }),
    });
    assert.equal(activaRes.status, 200);
    const activaData = await activaRes.json();
    assert.deepEqual(activaData, noExisteData);

    const tokenEmitido = Array.from(repoBase.tokens.values())[0];
    assert.ok(tokenEmitido);

    // 5. POST /api/auth/restablecer-contrasena exitoso -> 200
    const restRes = await fetch(`${baseUrl}/api/auth/restablecer-contrasena`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: tokenEmitido.valor,
        nuevaContrasena: 'Restablecida#2026',
        confirmacion: 'Restablecida#2026',
      }),
    });
    assert.equal(restRes.status, 200);
    const restData = await restRes.json();
    assert.equal(restData.exito, true);
    assert.equal(restData.redirigirA, '/login.html');

    // 6. Reutilizar el token vía HTTP -> 400
    const reusoRes = await fetch(`${baseUrl}/api/auth/restablecer-contrasena`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: tokenEmitido.valor,
        nuevaContrasena: 'OtraClave#2026',
        confirmacion: 'OtraClave#2026',
      }),
    });
    assert.equal(reusoRes.status, 400);

    // 7. RF-04 Login con nueva contraseña -> 200
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        correo: 'participante@cepeige.org',
        contrasena: 'Restablecida#2026',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.exito, true);

    // 8. RF-05 Cambio de contraseña autenticado sigue operando sin regresión -> 200
    const cambioRes = await fetch(`${baseUrl}/api/auth/cambiar-contrasena`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-sesion-id': loginData.sesion.idSesion,
      },
      body: JSON.stringify({
        correo: 'participante@cepeige.org',
        contrasenaActual: 'Restablecida#2026',
        nuevaContrasena: 'CambiadaPostRF27#2026',
        confirmacion: 'CambiadaPostRF27#2026',
      }),
    });
    assert.equal(cambioRes.status, 200);
    const cambioData = await cambioRes.json();
    assert.equal(cambioData.exito, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
