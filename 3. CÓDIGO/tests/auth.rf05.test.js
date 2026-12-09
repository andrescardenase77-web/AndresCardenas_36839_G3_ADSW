/**
 * Suite de pruebas unitarias y de integración para SCRUM-10 (RF-05 — Cambiar contraseña).
 * Verifica:
 *  - ValidadorPoliticaContrasena (FMT-02: 8-64, mayúscula, minúscula, número, especial, confirmación)
 *    y reutilización sin duplicación desde ValidadorCredenciales (RNF-18)
 *  - CA-01: Cambio correcto (sesión normal y sesión restringida por contraseña temporal),
 *    hash seguro con sal individual (RNF-15), invalidación de clave anterior,
 *    desactivación de contrasenaTemporal y promoción de sesión restringida
 *  - CA-02: Rechazo ante no autenticado, clave actual incorrecta, clave igual a vigente,
 *    confirmación distinta o incumplimiento de FMT-02 sin modificar datos
 *  - CA-03: Integridad y atomicidad (RNF-10) ante error de almacenamiento (ROLLBACK real y simulado)
 *  - AuditoriaUsuarioDecorador (RNF-11 / RNF-15): audita éxitos y fallos sin texto plano ni hashes
 *  - Integración HTTP Express: PUT /api/auth/cambiar-contrasena + RF-04 POST /api/auth/login
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Usuario = require('../src/modulos/autenticacion/modelo/Usuario');
const Sesion = require('../src/modulos/autenticacion/modelo/Sesion');
const ServicioHash = require('../src/modulos/autenticacion/logica/ServicioHash');
const ValidadorPoliticaContrasena = require('../src/modulos/autenticacion/logica/ValidadorPoliticaContrasena');
const ValidadorCredenciales = require('../src/modulos/autenticacion/logica/ValidadorCredenciales');
const RepositorioUsuario = require('../src/modulos/autenticacion/datos/RepositorioUsuario');
const AuditoriaUsuarioDecorador = require('../src/modulos/autenticacion/datos/decoradores/AuditoriaUsuarioDecorador');
const AutenticacionFachada = require('../src/modulos/autenticacion/fachada/AutenticacionFachada');
const { crearAuthRouter } = require('../src/modulos/autenticacion/rutas/auth.routes');
const { crearApp } = require('../server');

class RepositorioUsuarioMemoriaRF05 {
  constructor(
    usuariosIniciales = [],
    { fallarAlActualizarContrasena = false, fallarAlPromoverSesion = false } = {}
  ) {
    this.usuarios = new Map();
    this.sesiones = new Map();
    this.fallarAlActualizarContrasena = fallarAlActualizarContrasena;
    this.fallarAlPromoverSesion = fallarAlPromoverSesion;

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

    // Instantánea previa para simular ROLLBACK atómico (RNF-10)
    const snapshotUsuario = new Usuario({ ...actual });
    const sesionAct = opciones.sesionActualizacion || null;
    const sesionOriginal = sesionAct ? this.sesiones.get(sesionAct.idSesion) : null;
    const snapshotSesion = sesionOriginal
      ? new Sesion({ ...sesionOriginal, permisos: [...sesionOriginal.permisos] })
      : null;

    try {
      actual.contrasenaHash = hash;
      actual.contrasenaTemporal =
        typeof opciones.contrasenaTemporal === 'boolean' ? opciones.contrasenaTemporal : false;
      actual.intentosFallidos = 0;
      actual.bloqueadoHasta = null;

      if (sesionAct && sesionOriginal && sesionOriginal.activa) {
        if (this.fallarAlPromoverSesion) {
          throw new Error('Fallo simulado al promover sesión restringida en tabla sesiones');
        }
        sesionOriginal.restringidaCambioPassword = false;
        sesionOriginal.permisos = [...(sesionAct.permisos || [])];
      }

      return new Usuario({ ...actual });
    } catch (error) {
      // ROLLBACK completo ante cualquier fallo parcial
      this.usuarios.set(correo, snapshotUsuario);
      if (sesionAct && snapshotSesion) {
        this.sesiones.set(sesionAct.idSesion, snapshotSesion);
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
}

async function crearEntornoRF05({
  fallarAlActualizarContrasena = false,
  fallarAlPromoverSesion = false,
} = {}) {
  const servicioHash = new ServicioHash();
  const hashAcademica = await servicioHash.generarHash('Acad#2026');
  const hashTemporal = await servicioHash.generarHash('Temp#2026');
  const hashInactivo = await servicioHash.generarHash('Inac#2026');

  const eventosAuditoria = [];
  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };

  const repoBase = new RepositorioUsuarioMemoriaRF05(
    [
      {
        id: 1,
        correo: 'academica@cepeige.org',
        contrasenaHash: hashAcademica,
        perfil: 'Jefa Académica',
        estado: 'Activo',
        intentosFallidos: 0,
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
    { fallarAlActualizarContrasena, fallarAlPromoverSesion }
  );

  const repoDecorado = new AuditoriaUsuarioDecorador(repoBase, registradorAuditoria);
  const fachada = new AutenticacionFachada({
    repositorio: repoDecorado,
    servicioHash,
  });

  return { fachada, repoBase, eventosAuditoria, servicioHash };
}

test('FMT-02 / RNF-18: ValidadorPoliticaContrasena valida estrictamente reglas y evita duplicación', () => {
  const validadorPolitica = new ValidadorPoliticaContrasena();
  const validadorCredenciales = new ValidadorCredenciales(validadorPolitica);

  // Válida
  const ok = validadorPolitica.validarPolitica('NuevaClave#2026');
  assert.equal(ok.valida, true);
  assert.deepEqual(ok.reglas, {
    longitud: true,
    mayuscula: true,
    minuscula: true,
    numero: true,
    especial: true,
  });
  assert.equal(ok.errores.length, 0);

  // Delegación desde ValidadorCredenciales
  assert.equal(validadorCredenciales.validarPoliticaContrasena('NuevaClave#2026').valida, true);

  // Menor a 8 caracteres
  assert.equal(validadorPolitica.validarPolitica('Aa1#abc').valida, false);
  // Mayor a 64 caracteres
  assert.equal(validadorPolitica.validarPolitica(`Aa1#${'x'.repeat(61)}`).valida, false);
  // Exactamente 64 caracteres (válida)
  assert.equal(validadorPolitica.validarPolitica(`Aa1#${'x'.repeat(60)}`).valida, true);
  // Sin mayúscula
  assert.equal(validadorPolitica.validarPolitica('nuevaclave#2026').reglas.mayuscula, false);
  // Sin minúscula
  assert.equal(validadorPolitica.validarPolitica('NUEVACLAVE#2026').reglas.minuscula, false);
  // Sin número
  assert.equal(validadorPolitica.validarPolitica('NuevaClave#Abcd').reglas.numero, false);
  // Sin carácter especial
  assert.equal(validadorPolitica.validarPolitica('NuevaClave2026').reglas.especial, false);

  // Contrato para Turno 3 (Steven — RF-27): validarNuevaYConfirmacion
  const restablecerOk = validadorPolitica.validarNuevaYConfirmacion({
    nuevaContrasena: 'Restablecida$2026',
    confirmacion: 'Restablecida$2026',
  });
  assert.equal(restablecerOk.valido, true);

  const restablecerDistinta = validadorPolitica.validarNuevaYConfirmacion({
    nuevaContrasena: 'Restablecida$2026',
    confirmacion: 'OtraClave$2026',
  });
  assert.equal(restablecerDistinta.valido, false);
  assert.equal(restablecerDistinta.codigo, 'CONFIRMACION_NO_COINCIDE');
  assert.ok(restablecerDistinta.erroresCampos.confirmacion);
});

test('CA-01 (sesión normal): Cambio correcto con hash salado, invalida clave anterior y audita sin secretos', async () => {
  const { fachada, repoBase, eventosAuditoria, servicioHash } = await crearEntornoRF05();

  const loginInicial = await fachada.iniciarSesion('academica@cepeige.org', 'Acad#2026');
  assert.equal(loginInicial.exito, true);

  const usuarioAntes = await repoBase.buscarPorCorreo('academica@cepeige.org');
  const hashAnterior = usuarioAntes.contrasenaHash;

  const cambio = await fachada.cambiarContrasena(
    'academica@cepeige.org',
    'Acad#2026',
    'SeguraNueva$2026',
    'SeguraNueva$2026',
    { idSesion: loginInicial.sesion.idSesion }
  );

  assert.equal(cambio.exito, true);
  assert.equal(cambio.statusCode, 200);
  assert.equal(cambio.codigo, 'CONTRASENA_ACTUALIZADA');
  assert.equal(cambio.usuario.contrasenaTemporal, false);
  assert.equal(cambio.usuario.contrasenaHash, undefined, 'DTO nunca debe exponer hash');

  const usuarioDespues = await repoBase.buscarPorCorreo('academica@cepeige.org');
  assert.notEqual(usuarioDespues.contrasenaHash, hashAnterior);
  assert.ok(usuarioDespues.contrasenaHash.startsWith('scrypt$'));
  assert.equal(
    await servicioHash.verificarContrasena('SeguraNueva$2026', usuarioDespues.contrasenaHash),
    true
  );
  assert.equal(
    await servicioHash.verificarContrasena('Acad#2026', usuarioDespues.contrasenaHash),
    false,
    'La contraseña anterior debe quedar invalidada'
  );

  // RF-04 rechaza la contraseña anterior y acepta la nueva
  const loginVieja = await fachada.iniciarSesion('academica@cepeige.org', 'Acad#2026');
  assert.equal(loginVieja.exito, false);
  assert.equal(loginVieja.statusCode, 401);

  const loginNueva = await fachada.iniciarSesion('academica@cepeige.org', 'SeguraNueva$2026');
  assert.equal(loginNueva.exito, true);
  assert.equal(loginNueva.statusCode, 200);

  // Auditoría RNF-11 / RNF-15 sin contraseñas ni hashes
  const eventoCambio = eventosAuditoria.find((e) => e.accion === 'CAMBIO_CONTRASENA');
  assert.ok(eventoCambio, 'Debe registrar evento de auditoría CAMBIO_CONTRASENA');
  assert.equal(eventoCambio.resultado, 'Exito');
  const serializado = JSON.stringify(eventosAuditoria);
  assert.ok(!serializado.includes('Acad#2026'), 'No debe registrar clave actual en auditoría');
  assert.ok(!serializado.includes('SeguraNueva$2026'), 'No debe registrar nueva clave en auditoría');
  assert.ok(!serializado.includes(usuarioDespues.contrasenaHash), 'No debe registrar hashes en auditoría');
});

test('CA-01 (sesión restringida RF-04): Desactiva contrasenaTemporal y promueve sesión a acceso normal', async () => {
  const { fachada, repoBase, eventosAuditoria } = await crearEntornoRF05();

  // 1. Login con contraseña temporal abre sesión restringida (RF-04 CA-04)
  const loginTemp = await fachada.iniciarSesion('temporal@cepeige.org', 'Temp#2026');
  assert.equal(loginTemp.exito, true);
  assert.equal(loginTemp.sesion.restringidaCambioPassword, true);
  assert.equal(loginTemp.redirigirA, '/cambiar-password.html');

  // 2. Cambiar contraseña promueve la misma sesión a sesión normal con permisos FMT-01
  const cambio = await fachada.cambiarContrasena(
    'temporal@cepeige.org',
    'Temp#2026',
    'MiClaveDefinitiva!2026',
    'MiClaveDefinitiva!2026',
    { idSesion: loginTemp.sesion.idSesion }
  );

  assert.equal(cambio.exito, true);
  assert.equal(cambio.statusCode, 200);
  assert.equal(cambio.redirigirA, '/panel.html');
  assert.equal(cambio.usuario.contrasenaTemporal, false);
  assert.equal(cambio.sesion.restringidaCambioPassword, false);
  assert.ok(
    cambio.sesion.permisos.some((p) => p.modulo === 'catalogo_cursos'),
    'Debe habilitar permisos completos del perfil Participante'
  );

  const usuarioBD = await repoBase.buscarPorCorreo('temporal@cepeige.org');
  assert.equal(usuarioBD.contrasenaTemporal, false);

  // 3. Próximo login con la nueva contraseña abre sesión normal directa al panel
  const nuevoLogin = await fachada.iniciarSesion('temporal@cepeige.org', 'MiClaveDefinitiva!2026');
  assert.equal(nuevoLogin.exito, true);
  assert.equal(nuevoLogin.sesion.restringidaCambioPassword, false);
  assert.equal(nuevoLogin.redirigirA, '/panel.html');

  const eventoCambio = eventosAuditoria.find((e) => e.accion === 'CAMBIO_CONTRASENA');
  assert.ok(eventoCambio);
  assert.equal(eventoCambio.valorAnterior.contrasenaTemporal, true);
  assert.equal(eventoCambio.valorNuevo.contrasenaTemporal, false);
  assert.equal(eventoCambio.valorNuevo.sesionHabilitada, true);
});

test('CA-02: Rechaza usuario no autenticado, clave actual incorrecta, igual a vigente, confirmación distinta e incumplimiento FMT-02 sin modificar datos', async () => {
  const { fachada, repoBase, eventosAuditoria } = await crearEntornoRF05();

  const usuarioOriginal = await repoBase.buscarPorCorreo('academica@cepeige.org');
  const hashOriginal = usuarioOriginal.contrasenaHash;

  // 1. Sin sesión activa (no autenticado)
  const sinSesion = await fachada.cambiarContrasena(
    'academica@cepeige.org',
    'Acad#2026',
    'ValidaNueva#2026',
    'ValidaNueva#2026'
  );
  assert.equal(sinSesion.exito, false);
  assert.equal(sinSesion.statusCode, 401);

  // Iniciar sesión legítima
  const login = await fachada.iniciarSesion('academica@cepeige.org', 'Acad#2026');
  const { idSesion } = login.sesion;

  // 2. Clave actual incorrecta
  const actualMala = await fachada.cambiarContrasena(
    'academica@cepeige.org',
    'Incorrecta#2026',
    'ValidaNueva#2026',
    'ValidaNueva#2026',
    { idSesion }
  );
  assert.equal(actualMala.exito, false);
  assert.equal(actualMala.statusCode, 401);
  assert.equal(actualMala.codigo, 'CONTRASENA_ACTUAL_INCORRECTA');
  assert.ok(actualMala.erroresCampos.contrasenaActual);

  // 3. Nueva contraseña igual a la vigente
  const igualVigente = await fachada.cambiarContrasena(
    'academica@cepeige.org',
    'Acad#2026',
    'Acad#2026',
    'Acad#2026',
    { idSesion }
  );
  assert.equal(igualVigente.exito, false);
  assert.equal(igualVigente.statusCode, 400);
  assert.equal(igualVigente.codigo, 'CONTRASENA_IGUAL_ACTUAL');
  assert.ok(igualVigente.erroresCampos.nuevaContrasena);

  // 4. Confirmación distinta
  const confDistinta = await fachada.cambiarContrasena(
    'academica@cepeige.org',
    'Acad#2026',
    'ValidaNueva#2026',
    'OtraDiferente#2026',
    { idSesion }
  );
  assert.equal(confDistinta.exito, false);
  assert.equal(confDistinta.statusCode, 400);
  assert.equal(confDistinta.codigo, 'CONFIRMACION_NO_COINCIDE');
  assert.ok(confDistinta.erroresCampos.confirmacion);

  // 5. Incumplimiento FMT-02 (débil)
  const debil = await fachada.cambiarContrasena(
    'academica@cepeige.org',
    'Acad#2026',
    'debil123',
    'debil123',
    { idSesion }
  );
  assert.equal(debil.exito, false);
  assert.equal(debil.statusCode, 400);
  assert.equal(debil.codigo, 'POLITICA_CONTRASENA_INCUMPLIDA');
  assert.ok(debil.erroresCampos.nuevaContrasena);

  // 6. Verificar que NINGÚN dato del usuario fue modificado
  const usuarioDespues = await repoBase.buscarPorCorreo('academica@cepeige.org');
  assert.equal(usuarioDespues.contrasenaHash, hashOriginal);

  // 7. Todos los rechazos auditados sin exponer contraseñas
  const fallosAuditados = eventosAuditoria.filter((e) => e.accion === 'CAMBIO_CONTRASENA_FALLIDO');
  assert.ok(fallosAuditados.length >= 5);
  const textoAuditoria = JSON.stringify(eventosAuditoria);
  assert.ok(!textoAuditoria.includes('Acad#2026'));
  assert.ok(!textoAuditoria.includes('Incorrecta#2026'));
  assert.ok(!textoAuditoria.includes('ValidaNueva#2026'));
  assert.ok(!textoAuditoria.includes('debil123'));
});

test('CA-03 (RNF-10): Error de almacenamiento conserva íntegramente contraseña y estado anterior sin cambios parciales', async () => {
  // Escenario A: fallo al actualizar tabla usuarios
  const envA = await crearEntornoRF05({ fallarAlActualizarContrasena: true });
  const loginA = await envA.fachada.iniciarSesion('temporal@cepeige.org', 'Temp#2026');
  const antesA = await envA.repoBase.buscarPorCorreo('temporal@cepeige.org');

  const resA = await envA.fachada.cambiarContrasena(
    'temporal@cepeige.org',
    'Temp#2026',
    'NuevaSegura#2026',
    'NuevaSegura#2026',
    { idSesion: loginA.sesion.idSesion }
  );

  assert.equal(resA.exito, false);
  assert.equal(resA.statusCode, 500);
  assert.equal(resA.codigo, 'ERROR_ACTUALIZACION_CONTRASENA');

  const despuesA = await envA.repoBase.buscarPorCorreo('temporal@cepeige.org');
  assert.equal(despuesA.contrasenaHash, antesA.contrasenaHash);
  assert.equal(despuesA.contrasenaTemporal, true);

  const sesionA = await envA.repoBase.buscarSesionPorId(loginA.sesion.idSesion);
  assert.equal(sesionA.restringidaCambioPassword, true);

  const errAuditA = envA.eventosAuditoria.find((e) => e.accion === 'ERROR_CAMBIO_CONTRASENA');
  assert.ok(errAuditA, 'Debe auditar error de almacenamiento');
  assert.equal(errAuditA.resultado, 'Error');
  assert.ok(!JSON.stringify(errAuditA).includes('NuevaSegura#2026'));

  // Escenario B: fallo al promover sesión restringida después de actualizar usuario -> ROLLBACK completo
  const envB = await crearEntornoRF05({ fallarAlPromoverSesion: true });
  const loginB = await envB.fachada.iniciarSesion('temporal@cepeige.org', 'Temp#2026');
  const antesB = await envB.repoBase.buscarPorCorreo('temporal@cepeige.org');

  const resB = await envB.fachada.cambiarContrasena(
    'temporal@cepeige.org',
    'Temp#2026',
    'NuevaSegura#2026',
    'NuevaSegura#2026',
    { idSesion: loginB.sesion.idSesion }
  );

  assert.equal(resB.exito, false);
  assert.equal(resB.statusCode, 500);

  const despuesB = await envB.repoBase.buscarPorCorreo('temporal@cepeige.org');
  assert.equal(
    despuesB.contrasenaHash,
    antesB.contrasenaHash,
    'El rollback debe preservar íntegramente el hash anterior'
  );
  assert.equal(despuesB.contrasenaTemporal, true);

  const sesionB = await envB.repoBase.buscarSesionPorId(loginB.sesion.idSesion);
  assert.equal(sesionB.restringidaCambioPassword, true);
});

test('RNF-10 (PostgreSQL): RepositorioUsuario ejecuta BEGIN/ROLLBACK al fallar actualización atómica con sesión', async () => {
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
              id: 1,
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
      if (sql.includes('UPDATE sesiones')) {
        throw new Error('Error simulado en UPDATE sesiones');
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
        sesionActualizacion: { idSesion: 'ses-1', permisos: [] },
      }),
    /Error simulado en UPDATE sesiones/
  );

  assert.deepEqual(sentencias, ['BEGIN', 'UPDATE', 'UPDATE', 'ROLLBACK']);
  assert.equal(liberado, true, 'El cliente dedicado debe liberarse en finally');
});

test('Integración HTTP Express: GET /cambiar-password.html, PUT /api/auth/cambiar-contrasena (RF-05) y POST /api/auth/login (RF-04)', async () => {
  const { fachada } = await crearEntornoRF05();
  const app = crearApp({ authRouter: crearAuthRouter(fachada) });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Pantalla cambiar-password.html y su script JS se sirven correctamente
    const htmlRes = await fetch(`${baseUrl}/cambiar-password.html`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Cambiar contraseña'));
    assert.ok(html.includes('/js/cambiar-password.js'));

    const jsRes = await fetch(`${baseUrl}/js/cambiar-password.js`);
    assert.equal(jsRes.status, 200);
    const js = await jsRes.text();
    assert.ok(js.includes('/api/auth/cambiar-contrasena'));

    // 2. PUT sin sesión devuelve 401
    const sinAuthRes = await fetch(`${baseUrl}/api/auth/cambiar-contrasena`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        correo: 'temporal@cepeige.org',
        contrasenaActual: 'Temp#2026',
        nuevaContrasena: 'NuevaClave$2026',
        confirmacion: 'NuevaClave$2026',
      }),
    });
    assert.equal(sinAuthRes.status, 401);

    // 3. Login con usuario de contraseña temporal (RF-04)
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'temporal@cepeige.org', contrasena: 'Temp#2026' }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.sesion.restringidaCambioPassword, true);

    // 4. PUT /api/auth/cambiar-contrasena exitoso con header x-sesion-id
    const cambioRes = await fetch(`${baseUrl}/api/auth/cambiar-contrasena`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-sesion-id': loginData.sesion.idSesion,
      },
      body: JSON.stringify({
        correo: 'temporal@cepeige.org',
        contrasenaActual: 'Temp#2026',
        nuevaContrasena: 'NuevaClave$2026',
        confirmacion: 'NuevaClave$2026',
      }),
    });
    assert.equal(cambioRes.status, 200);
    const cambioData = await cambioRes.json();
    assert.equal(cambioData.exito, true);
    assert.equal(cambioData.usuario.contrasenaTemporal, false);
    assert.equal(cambioData.sesion.restringidaCambioPassword, false);
    assert.equal(cambioData.redirigirA, '/panel.html');

    // 5. GET /api/auth/sesion/:id refleja la sesión promovida a normal
    const sesionRes = await fetch(`${baseUrl}/api/auth/sesion/${loginData.sesion.idSesion}`);
    assert.equal(sesionRes.status, 200);
    const sesionData = await sesionRes.json();
    assert.equal(sesionData.sesion.restringidaCambioPassword, false);
    assert.ok(sesionData.sesion.permisos.some((p) => p.modulo === 'catalogo_cursos'));

    // 6. RF-04 con la nueva contraseña funciona y con la anterior falla
    const loginAnteriorRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'temporal@cepeige.org', contrasena: 'Temp#2026' }),
    });
    assert.equal(loginAnteriorRes.status, 401);

    const loginNuevoRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'temporal@cepeige.org', contrasena: 'NuevaClave$2026' }),
    });
    assert.equal(loginNuevoRes.status, 200);
    const loginNuevoData = await loginNuevoRes.json();
    assert.equal(loginNuevoData.redirigirA, '/panel.html');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
