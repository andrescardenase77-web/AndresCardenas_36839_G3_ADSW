/**
 * Suite de pruebas unitarias y de integración para SCRUM-9 (RF-04 — Iniciar sesión).
 * Verifica CA-01, CA-02, CA-03, CA-04, CA-05, flujos 4.a, 4.b, 8.a,
 * protección criptográfica RNF-15 y auditoría sin fuga de secretos (AuditoriaUsuarioDecorador / RNF-11).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Usuario = require('../src/modulos/autenticacion/modelo/Usuario');
const Sesion = require('../src/modulos/autenticacion/modelo/Sesion');
const ServicioHash = require('../src/modulos/autenticacion/logica/ServicioHash');
const AuditoriaUsuarioDecorador = require('../src/modulos/autenticacion/datos/decoradores/AuditoriaUsuarioDecorador');
const AutenticacionFachada = require('../src/modulos/autenticacion/fachada/AutenticacionFachada');
const { crearAuthRouter } = require('../src/modulos/autenticacion/rutas/auth.routes');
const { crearApp } = require('../server');

/**
 * Repositorio en memoria compatible con el contrato de `RepositorioUsuario`
 * para probar la lógica y el decorador sin requerir conexión externa a Supabase.
 */
class RepositorioUsuarioMemoria {
  constructor(usuariosIniciales = [], { fallarAlCrearSesion = false } = {}) {
    this.usuarios = new Map();
    this.sesiones = new Map();
    this.tokens = new Map();
    this.fallarAlCrearSesion = fallarAlCrearSesion;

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
    const correo = typeof usuario === 'string' ? usuario.toLowerCase() : usuario.correo;
    const actual = this.usuarios.get(correo);
    if (!actual) return null;
    actual.contrasenaHash = hash;
    actual.contrasenaTemporal =
      typeof opciones.contrasenaTemporal === 'boolean' ? opciones.contrasenaTemporal : false;
    actual.intentosFallidos = 0;
    actual.bloqueadoHasta = null;
    return new Usuario({ ...actual });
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
    if (this.fallarAlCrearSesion) {
      throw new Error('Fallo simulado de conexión al insertar en tabla sesiones');
    }
    const copia = new Sesion({ ...sesion });
    this.sesiones.set(copia.idSesion, copia);
    return copia;
  }

  async buscarSesionPorId(idSesion) {
    const s = this.sesiones.get(idSesion);
    return s ? new Sesion({ ...s }) : null;
  }

  async cerrarSesion(idSesion) {
    const s = this.sesiones.get(idSesion);
    if (!s || !s.activa) return false;
    s.activa = false;
    return true;
  }

  async guardarToken(token) {
    this.tokens.set(token.valor, token);
    return token;
  }

  async buscarToken(valor) {
    return this.tokens.get(valor) || null;
  }

  async invalidarToken(token) {
    const valor = typeof token === 'string' ? token : token.valor;
    const existente = this.tokens.get(valor);
    if (!existente || existente.usado) return false;
    existente.usado = true;
    return true;
  }
}

async function crearEntornoPrueba({ fallarAlCrearSesion = false } = {}) {
  const servicioHash = new ServicioHash();
  const hashTics = await servicioHash.generarHash('Tics#2026');
  const hashAcademica = await servicioHash.generarHash('Acad#2026');
  const hashTemporal = await servicioHash.generarHash('Temp#2026');
  const hashSinPerfil = await servicioHash.generarHash('SinP#2026');

  const eventosAuditoria = [];
  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };

  const repoBase = new RepositorioUsuarioMemoria(
    [
      {
        id: 1,
        correo: 'tics@cepeige.org',
        contrasenaHash: hashTics,
        perfil: 'Jefe TICS',
        estado: 'Activo',
        intentosFallidos: 2, // Para comprobar restablecimiento tras éxito
        contrasenaTemporal: false,
      },
      {
        id: 2,
        correo: 'academica@cepeige.org',
        contrasenaHash: hashAcademica,
        perfil: 'Jefa Académica',
        estado: 'Activo',
        intentosFallidos: 0,
        contrasenaTemporal: false,
      },
      {
        id: 3,
        correo: 'temporal@cepeige.org',
        contrasenaHash: hashTemporal,
        perfil: 'Participante',
        estado: 'Activo',
        intentosFallidos: 0,
        contrasenaTemporal: true,
      },
      {
        id: 4,
        correo: 'sinperfil@cepeige.org',
        contrasenaHash: hashSinPerfil,
        perfil: null,
        estado: 'Activo',
        intentosFallidos: 0,
        contrasenaTemporal: false,
      },
    ],
    { fallarAlCrearSesion }
  );

  const repoDecorado = new AuditoriaUsuarioDecorador(repoBase, registradorAuditoria);
  const fachada = new AutenticacionFachada({
    repositorio: repoDecorado,
    servicioHash,
  });

  return { fachada, repoBase, eventosAuditoria, servicioHash };
}

test('RNF-15: ServicioHash genera sales individuales distintas y verifica en tiempo constante', async () => {
  const servicioHash = new ServicioHash();
  const hash1 = await servicioHash.generarHash('ClaveSecreta#2026');
  const hash2 = await servicioHash.generarHash('ClaveSecreta#2026');

  assert.notEqual(hash1, hash2, 'Cada contraseña debe usar una sal aleatoria distinta');
  assert.ok(hash1.startsWith('scrypt$'));
  assert.equal(await servicioHash.verificarContrasena('ClaveSecreta#2026', hash1), true);
  assert.equal(await servicioHash.verificarContrasena('ClaveIncorrecta#2026', hash1), false);
});

test('Flujos 4.a y 4.b: Campos vacíos y formato de correo inválido devuelven errores por campo', async () => {
  const { fachada } = await crearEntornoPrueba();

  const vacio = await fachada.iniciarSesion('', '');
  assert.equal(vacio.exito, false);
  assert.equal(vacio.statusCode, 400);
  assert.equal(vacio.codigo, 'CAMPOS_INCOMPLETOS');
  assert.ok(vacio.erroresCampos.correo);
  assert.ok(vacio.erroresCampos.contrasena);

  const correoInvalido = await fachada.iniciarSesion('correo-sin-arroba', 'Tics#2026');
  assert.equal(correoInvalido.exito, false);
  assert.equal(correoInvalido.statusCode, 400);
  assert.equal(correoInvalido.codigo, 'CORREO_INVALIDO');
  assert.ok(correoInvalido.erroresCampos.correo);
});

test('CA-01: Inicio de sesión correcto crea sesión con permisos FMT-01, restablece intentos y audita', async () => {
  const { fachada, repoBase, eventosAuditoria } = await crearEntornoPrueba();

  // Incluye mayúsculas para verificar normalización a minúsculas FMT-03
  const res = await fachada.iniciarSesion('TICS@CEPEIGE.ORG', 'Tics#2026');

  assert.equal(res.exito, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.redirigirA, '/panel.html');
  assert.equal(res.sesion.perfil, 'Jefe TICS');
  assert.equal(res.sesion.restringidaCambioPassword, false);
  assert.ok(res.sesion.permisos.some((p) => p.modulo === 'usuarios'));
  assert.ok(
    !res.sesion.permisos.some((p) => p.modulo === 'comprobantes'),
    'No debe incluir módulos fuera del perfil Jefe TICS'
  );

  const usuarioBD = await repoBase.buscarPorCorreo('tics@cepeige.org');
  assert.equal(usuarioBD.intentosFallidos, 0, 'Debe restablecer el contador de intentos fallidos');

  assert.equal(eventosAuditoria.length, 1);
  assert.equal(eventosAuditoria[0].accion, 'INICIO_SESION_EXITOSO');
  assert.ok(
    !JSON.stringify(eventosAuditoria).includes('Tics#2026'),
    'Auditoría nunca debe guardar contraseñas en texto plano'
  );
});

test('CA-02: Credenciales incorrectas no crean sesión, incrementan contador y dan mensaje genérico', async () => {
  const { fachada, repoBase, eventosAuditoria } = await crearEntornoPrueba();

  const res = await fachada.iniciarSesion('academica@cepeige.org', 'Incorrecta#1');
  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.codigo, 'CREDENCIALES_INCORRECTAS');
  assert.equal(res.mensaje, 'El correo electrónico o la contraseña son incorrectos.');
  assert.equal(repoBase.sesiones.size, 0, 'No debe crear ninguna sesión');

  const usuarioBD = await repoBase.buscarPorCorreo('academica@cepeige.org');
  assert.equal(usuarioBD.intentosFallidos, 1);
  assert.equal(eventosAuditoria[0].accion, 'INTENTO_ACCESO_FALLIDO');

  // Correo inexistente debe devolver exactamente el mismo mensaje genérico
  const resInexistente = await fachada.iniciarSesion('nadie@cepeige.org', 'Cualquiera#1');
  assert.equal(resInexistente.statusCode, 401);
  assert.equal(resInexistente.mensaje, res.mensaje);
});

test('CA-03: Al alcanzar 3 intentos fallidos bloquea temporalmente por 15 minutos e impide acceso', async () => {
  const { fachada, repoBase, eventosAuditoria } = await crearEntornoPrueba();

  const r1 = await fachada.iniciarSesion('academica@cepeige.org', 'Mala#1');
  const r2 = await fachada.iniciarSesion('academica@cepeige.org', 'Mala#2');
  const r3 = await fachada.iniciarSesion('academica@cepeige.org', 'Mala#3');

  assert.equal(r1.statusCode, 401);
  assert.equal(r2.statusCode, 401);
  assert.equal(r3.statusCode, 423);
  assert.equal(r3.codigo, 'CUENTA_BLOQUEADA');
  assert.equal(r3.minutosRestantes, 15);
  assert.equal(repoBase.sesiones.size, 0);

  // Aunque ingrese la contraseña correcta estando bloqueada, debe impedir el acceso (Flujo 4.d)
  const r4 = await fachada.iniciarSesion('academica@cepeige.org', 'Acad#2026');
  assert.equal(r4.exito, false);
  assert.equal(r4.statusCode, 423);
  assert.equal(r4.codigo, 'CUENTA_BLOQUEADA');
  assert.equal(repoBase.sesiones.size, 0);

  assert.ok(
    eventosAuditoria.some((e) => e.accion === 'BLOQUEO_CUENTA_INTENTOS_FALLIDOS'),
    'Debe auditar el evento de bloqueo de cuenta'
  );
  assert.ok(
    eventosAuditoria.some((e) => e.accion === 'INTENTO_ACCESO_CUENTA_BLOQUEADA'),
    'Debe auditar intento sobre cuenta ya bloqueada'
  );
});

test('CA-04: Contraseña temporal abre sesión restringida y redirige a /cambiar-password.html', async () => {
  const { fachada, eventosAuditoria } = await crearEntornoPrueba();

  const res = await fachada.iniciarSesion('temporal@cepeige.org', 'Temp#2026');
  assert.equal(res.exito, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.codigo, 'CAMBIO_PASSWORD_OBLIGATORIO');
  assert.equal(res.redirigirA, '/cambiar-password.html');
  assert.equal(res.sesion.restringidaCambioPassword, true);
  assert.equal(res.sesion.permisos.length, 1);
  assert.equal(res.sesion.permisos[0].modulo, 'cambiar_password');
  assert.equal(eventosAuditoria[0].accion, 'INICIO_SESION_RESTRINGIDO');
});

test('CA-05: Error al crear sesión no concede acceso ni deja sesión parcial ni restablece intentos', async () => {
  const { fachada, repoBase, eventosAuditoria } = await crearEntornoPrueba({
    fallarAlCrearSesion: true,
  });

  const res = await fachada.iniciarSesion('tics@cepeige.org', 'Tics#2026');
  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 500);
  assert.equal(res.codigo, 'ERROR_CREACION_SESION');
  assert.equal(res.sesion, undefined);
  assert.equal(repoBase.sesiones.size, 0);

  const usuarioBD = await repoBase.buscarPorCorreo('tics@cepeige.org');
  assert.equal(usuarioBD.intentosFallidos, 2, 'No debe modificar estado del usuario si falló la sesión');
  assert.ok(eventosAuditoria.some((e) => e.accion === 'ERROR_CREACION_SESION'));
});

test('Flujo 8.a: Usuario sin perfil activo no obtiene sesión ni acceso interno', async () => {
  const { fachada, repoBase } = await crearEntornoPrueba();

  const res = await fachada.iniciarSesion('sinperfil@cepeige.org', 'SinP#2026');
  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.codigo, 'SIN_PERFIL_ACTIVO');
  assert.equal(repoBase.sesiones.size, 0);
});

test('Integración HTTP Express: GET /, /login.html, POST /api/auth/login y GET /api/auth/sesion/:id', async () => {
  const { fachada } = await crearEntornoPrueba();
  const app = crearApp({ authRouter: crearAuthRouter(fachada) });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Raíz redirige a /login.html
    const rootRes = await fetch(`${baseUrl}/`, { redirect: 'manual' });
    assert.equal(rootRes.status, 302);
    assert.equal(rootRes.headers.get('location'), '/login.html');

    // 2. Pantalla login.html se sirve correctamente
    const loginHtmlRes = await fetch(`${baseUrl}/login.html`);
    assert.equal(loginHtmlRes.status, 200);
    const html = await loginHtmlRes.text();
    assert.ok(html.includes('Iniciar sesión'));

    // 3. POST /api/auth/login exitoso
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'academica@cepeige.org', contrasena: 'Acad#2026' }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.exito, true);
    assert.equal(loginData.redirigirA, '/panel.html');
    assert.equal(loginData.sesion.perfil, 'Jefa Académica');

    // 4. GET /api/auth/sesion/:id devuelve la sesión activa
    const sesionRes = await fetch(`${baseUrl}/api/auth/sesion/${loginData.sesion.idSesion}`);
    assert.equal(sesionRes.status, 200);
    const sesionData = await sesionRes.json();
    assert.equal(sesionData.exito, true);
    assert.equal(sesionData.sesion.usuarioCorreo, 'academica@cepeige.org');

    // 5. POST /api/auth/logout cierra la sesión
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idSesion: loginData.sesion.idSesion }),
    });
    assert.equal(logoutRes.status, 200);

    const sesionCerradaRes = await fetch(
      `${baseUrl}/api/auth/sesion/${loginData.sesion.idSesion}`
    );
    assert.equal(sesionCerradaRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
