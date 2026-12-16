/**
 * Suite de pruebas unitarias y de integración para Sprint 3 — Turno 2 (Steven Daniel Benalcázar Paspuel):
 *  - SCRUM-17 (SCRUM-59..SCRUM-62) / RF-09: Configurar condiciones de inscripción
 *    - ValidadorCondicionesCurso (validarCronologia, cupos > 0, costo >= 0 con 2 decimales, requisitos, estados)
 *    - GestionCursosFachada.configurarCondiciones (404, 409 Cancelado/Finalizado/no Borrador, 400, 200, 500)
 *    - RepositorioCurso.guardarCondicion en transacción única PostgreSQL (BEGIN/COMMIT y BEGIN/ROLLBACK — RNF-10)
 *    - AuditoriaCursoDecorador (RNF-11: valorAnterior y valorNuevo con cambio automático de gratuito)
 *    - Integración HTTP Express: PUT /api/cursos/:codigo/condiciones, FMT-01 y elementos RF-09 en /cursos.html
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Curso = require('../src/modulos/cursos/modelo/Curso');
const CondicionCurso = require('../src/modulos/cursos/modelo/CondicionCurso');
const ValidadorCondicionesCurso = require('../src/modulos/cursos/logica/ValidadorCondicionesCurso');
const RepositorioCurso = require('../src/modulos/cursos/datos/RepositorioCurso');
const AuditoriaCursoDecorador = require('../src/modulos/cursos/datos/decoradores/AuditoriaCursoDecorador');
const GestionCursosFachada = require('../src/modulos/cursos/fachada/GestionCursosFachada');
const { crearCursosRouter } = require('../src/modulos/cursos/rutas/cursos.routes');

const Usuario = require('../src/modulos/autenticacion/modelo/Usuario');
const Sesion = require('../src/modulos/autenticacion/modelo/Sesion');
const ServicioHash = require('../src/modulos/autenticacion/logica/ServicioHash');
const AutenticacionFachada = require('../src/modulos/autenticacion/fachada/AutenticacionFachada');
const { crearAuthRouter } = require('../src/modulos/autenticacion/rutas/auth.routes');
const { crearApp } = require('../server');

class RepositorioCursoMemoria {
  constructor(cursosIniciales = [], { fallarAlGuardarCondicion = false } = {}) {
    this.cursos = new Map();
    this.fallarAlGuardarCondicion = fallarAlGuardarCondicion;

    for (const c of cursosIniciales) {
      const entidad = c instanceof Curso ? c : new Curso(c);
      this.cursos.set(entidad.codigo.toLowerCase(), entidad);
    }
  }

  async guardar(curso) {
    const entidad = curso instanceof Curso ? curso : new Curso(curso);
    const ahora = new Date();
    const guardado = new Curso({
      ...entidad,
      codigo: entidad.codigo || RepositorioCurso.generarCodigoCurso(),
      estado: entidad.estado || 'Borrador',
      creadoEn: entidad.creadoEn || ahora,
      actualizadoEn: ahora,
    });
    this.cursos.set(guardado.codigo.toLowerCase(), guardado);
    return new Curso({ ...guardado });
  }

  async buscarPorCodigo(codigo) {
    const clave = String(codigo || '').trim().toLowerCase();
    const encontrado = this.cursos.get(clave);
    if (!encontrado) return null;
    return new Curso({
      ...encontrado,
      condicion: encontrado.condicion ? new CondicionCurso({ ...encontrado.condicion }) : null,
    });
  }

  async listarCursos() {
    return Array.from(this.cursos.values()).map(
      (c) =>
        new Curso({
          ...c,
          condicion: c.condicion ? new CondicionCurso({ ...c.condicion }) : null,
        })
    );
  }

  async guardarCondicion(codigoCurso, condicion, esGratuito = false) {
    if (this.fallarAlGuardarCondicion) {
      throw new Error('Fallo simulado de almacenamiento en condiciones_curso');
    }
    const clave = String(codigoCurso || '').trim().toLowerCase();
    const actual = this.cursos.get(clave);
    if (!actual) return null;

    const ahora = new Date();
    const condicionEntidad =
      condicion instanceof CondicionCurso
        ? new CondicionCurso({
            ...condicion,
            id: actual.condicion ? actual.condicion.id : 1,
            cursoCodigo: actual.codigo,
            creadoEn: actual.condicion ? actual.condicion.creadoEn : ahora,
            actualizadoEn: ahora,
          })
        : new CondicionCurso({
            ...condicion,
            id: actual.condicion ? actual.condicion.id : 1,
            cursoCodigo: actual.codigo,
            creadoEn: actual.condicion ? actual.condicion.creadoEn : ahora,
            actualizadoEn: ahora,
          });

    actual.gratuito = Boolean(esGratuito);
    actual.condicion = condicionEntidad;
    actual.actualizadoEn = ahora;

    return {
      curso: new Curso({
        ...actual,
        condicion: new CondicionCurso({ ...condicionEntidad }),
      }),
      condicion: new CondicionCurso({ ...condicionEntidad }),
    };
  }
}

class RepositorioAuthMemoria {
  constructor(usuarios = []) {
    this.usuarios = new Map();
    this.sesiones = new Map();
    for (const u of usuarios) {
      const entidad = u instanceof Usuario ? u : new Usuario(u);
      this.usuarios.set(entidad.correo, entidad);
    }
  }
  async buscarPorCorreo(correo) {
    const u = this.usuarios.get(String(correo || '').trim().toLowerCase());
    return u ? new Usuario({ ...u }) : null;
  }
  async restablecerIntentosFallidos(usuario) {
    const correo = typeof usuario === 'string' ? usuario : usuario.correo;
    const u = this.usuarios.get(correo);
    if (u) {
      u.intentosFallidos = 0;
      u.bloqueadoHasta = null;
    }
    return u;
  }
  async crearSesion(sesion) {
    const copia = new Sesion({ ...sesion });
    this.sesiones.set(copia.idSesion, copia);
    return copia;
  }
  async buscarSesionPorId(idSesion) {
    const s = this.sesiones.get(idSesion);
    return s ? new Sesion({ ...s }) : null;
  }
}

const CURSO_BORRADOR = {
  codigo: 'CUR-2026-200001',
  nombre: 'Análisis Espacial con QGIS y PostGIS',
  descripcion: 'Curso aplicado sobre bases de datos espaciales y geoprocesamiento.',
  contenido: 'Módulo 1: PostGIS. Módulo 2: Consultas espaciales. Módulo 3: Cartografía.',
  horasAcademicas: 48,
  modalidad: 'Virtual',
  tipo: 'Curso Panamericano',
  estado: 'Borrador',
  gratuito: false,
};

const CONDICIONES_GRATUITAS = {
  fechaInicioInscripcion: '2027-02-01',
  fechaFinInscripcion: '2027-02-15',
  fechaInicioEjecucion: '2027-02-20',
  fechaFinEjecucion: '2027-03-10',
  cupos: 35,
  costo: 0,
  requisitos: 'Conocimientos básicos de cartografía y manejo de computador.',
};

const CONDICIONES_PAGADAS = {
  fechaInicioInscripcion: '2027-04-01',
  fechaFinInscripcion: '2027-04-15',
  fechaInicioEjecucion: '2027-04-16',
  fechaFinEjecucion: '2027-04-16',
  cupos: 25,
  costo: 145.5,
  requisitos: 'Título de tercer nivel o certificado de estudiante universitario.',
};

function crearEntorno({ cursosIniciales = [CURSO_BORRADOR], fallarAlGuardarCondicion = false } = {}) {
  const eventosAuditoria = [];
  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };
  const repoBase = new RepositorioCursoMemoria(cursosIniciales, { fallarAlGuardarCondicion });
  const repoDecorado = new AuditoriaCursoDecorador(repoBase, registradorAuditoria);
  const fachada = new GestionCursosFachada({
    repositorio: repoDecorado,
    generadorCodigo: () => 'CUR-2026-200099',
  });
  return { fachada, repoBase, repoDecorado, eventosAuditoria };
}

test('SCRUM-60 / RNF-18: ValidadorCondicionesCurso valida cronología estricta, cupos, costo y requisitos', () => {
  const validador = new ValidadorCondicionesCurso();

  // Caso válido: inscripción de un solo día, ejecución el día siguiente de un solo día, costo 0
  const okGratis = validador.validarCondiciones({
    ...CONDICIONES_GRATUITAS,
    fechaInicioInscripcion: '2027-05-10',
    fechaFinInscripcion: '2027-05-10',
    fechaInicioEjecucion: '2027-05-11',
    fechaFinEjecucion: '2027-05-11',
  });
  assert.equal(okGratis.valido, true);
  assert.equal(okGratis.datosNormalizados.esGratuito, true);
  assert.equal(okGratis.datosNormalizados.costo, 0);

  // Caso válido con costo > 0
  const okPagado = validador.validarCondiciones(CONDICIONES_PAGADAS);
  assert.equal(okPagado.valido, true);
  assert.equal(okPagado.datosNormalizados.esGratuito, false);
  assert.equal(okPagado.datosNormalizados.costo, 145.5);

  // Inscripción termina el mismo día del inicio del curso -> debe rechazarse (finInsc < iniEjec)
  const mismoDia = validador.validarCronologia({
    fechaInicioInscripcion: '2027-02-01',
    fechaFinInscripcion: '2027-02-20',
    fechaInicioEjecucion: '2027-02-20',
    fechaFinEjecucion: '2027-03-01',
  });
  assert.equal(mismoDia.valido, false);
  assert.ok(mismoDia.erroresCampos.fechaInicioEjecucion);

  // Inscripción posterior al inicio del curso + rango de ejecución invertido + fecha inexistente
  const incoherente = validador.validarCronologia({
    fechaInicioInscripcion: '2027-03-10',
    fechaFinInscripcion: '2027-03-05',
    fechaInicioEjecucion: '2027-03-01',
    fechaFinEjecucion: '2027-02-30',
  });
  assert.equal(incoherente.valido, false);
  assert.ok(incoherente.erroresCampos.fechaFinInscripcion);
  assert.ok(incoherente.erroresCampos.fechaInicioEjecucion);
  assert.ok(incoherente.erroresCampos.fechaFinEjecucion);

  // Cupos <= 0, costo negativo, más de 2 decimales y requisitos vacíos
  const invalidos = validador.validarCondiciones({
    ...CONDICIONES_GRATUITAS,
    cupos: 0,
    costo: -15,
    requisitos: '   ',
  });
  assert.equal(invalidos.valido, false);
  assert.equal(invalidos.codigo, 'CONDICIONES_CURSO_INVALIDAS');
  assert.ok(invalidos.erroresCampos.cupos);
  assert.ok(invalidos.erroresCampos.costo);
  assert.ok(invalidos.erroresCampos.requisitos);

  const tresDecimales = validador.validarCondiciones({
    ...CONDICIONES_GRATUITAS,
    costo: '25.125',
  });
  assert.equal(tresDecimales.valido, false);
  assert.ok(tresDecimales.erroresCampos.costo);
});

test('RF-09 CA-01: Configurar condiciones con costo 0 marca curso como Gratuito y audita valorAnterior/valorNuevo', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntorno();

  const res = await fachada.configurarCondiciones(
    CURSO_BORRADOR.codigo,
    CONDICIONES_GRATUITAS,
    'academica@cepeige.org'
  );

  assert.equal(res.exito, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.codigo, 'CONDICIONES_CONFIGURADAS');
  assert.equal(res.curso.gratuito, true);
  assert.equal(res.curso.tieneCondiciones, true);
  assert.equal(res.condicion.cupos, 35);
  assert.equal(res.condicion.costo, 0);
  assert.equal(res.condicion.gratuito, true);

  const enRepo = await repoBase.buscarPorCodigo(CURSO_BORRADOR.codigo);
  assert.equal(enRepo.gratuito, true);
  assert.equal(enRepo.condicion.cupos, 35);

  assert.equal(eventosAuditoria.length, 1);
  assert.equal(eventosAuditoria[0].accion, 'CONFIGURAR_CONDICIONES_CURSO');
  assert.equal(eventosAuditoria[0].entidad, 'condiciones_curso');
  assert.equal(eventosAuditoria[0].registroId, CURSO_BORRADOR.codigo);
  assert.equal(eventosAuditoria[0].usuarioResponsable, 'academica@cepeige.org');
  assert.equal(eventosAuditoria[0].valorAnterior.gratuito, false);
  assert.equal(eventosAuditoria[0].valorAnterior.condicion, null);
  assert.equal(eventosAuditoria[0].valorNuevo.gratuito, true);
  assert.equal(eventosAuditoria[0].valorNuevo.condicion.costo, 0);

  // Reconfigurar con costo > 0 cambia gratuito de true a false y registra ambos estados en auditoría
  const resPagado = await fachada.configurarCondiciones(
    CURSO_BORRADOR.codigo,
    CONDICIONES_PAGADAS,
    'academica@cepeige.org'
  );
  assert.equal(resPagado.exito, true);
  assert.equal(resPagado.curso.gratuito, false);
  assert.equal(resPagado.condicion.costo, 145.5);
  assert.equal(eventosAuditoria.length, 2);
  assert.equal(eventosAuditoria[1].valorAnterior.gratuito, true);
  assert.equal(eventosAuditoria[1].valorAnterior.condicion.cupos, 35);
  assert.equal(eventosAuditoria[1].valorNuevo.gratuito, false);
  assert.equal(eventosAuditoria[1].valorNuevo.condicion.costo, 145.5);
});

test('RF-09 CA-02 y estados: Rechaza 404 inexistente, 409 Cancelado/Finalizado/Publicado y 400 datos inválidos sin modificar BD', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntorno({
    cursosIniciales: [
      CURSO_BORRADOR,
      { ...CURSO_BORRADOR, codigo: 'CUR-2026-200002', estado: 'Cancelado' },
      { ...CURSO_BORRADOR, codigo: 'CUR-2026-200003', estado: 'Finalizado' },
      { ...CURSO_BORRADOR, codigo: 'CUR-2026-200004', estado: 'Publicado' },
    ],
  });

  // 404 curso no existe
  const noExiste = await fachada.configurarCondiciones(
    'CUR-2026-999999',
    CONDICIONES_GRATUITAS,
    'academica@cepeige.org'
  );
  assert.equal(noExiste.exito, false);
  assert.equal(noExiste.statusCode, 404);
  assert.equal(noExiste.codigo, 'CURSO_NO_ENCONTRADO');

  // 409 Cancelado
  const cancelado = await fachada.configurarCondiciones(
    'CUR-2026-200002',
    CONDICIONES_GRATUITAS,
    'academica@cepeige.org'
  );
  assert.equal(cancelado.exito, false);
  assert.equal(cancelado.statusCode, 409);
  assert.equal(cancelado.codigo, 'ESTADO_CURSO_NO_PERMITE_CONDICIONES');

  // 409 Finalizado
  const finalizado = await fachada.configurarCondiciones(
    'CUR-2026-200003',
    CONDICIONES_GRATUITAS,
    'academica@cepeige.org'
  );
  assert.equal(finalizado.exito, false);
  assert.equal(finalizado.statusCode, 409);

  // 409 Publicado (no es Borrador)
  const publicado = await fachada.configurarCondiciones(
    'CUR-2026-200004',
    CONDICIONES_GRATUITAS,
    'academica@cepeige.org'
  );
  assert.equal(publicado.exito, false);
  assert.equal(publicado.statusCode, 409);

  // 400 cronología incoherente + cupos 0 + costo negativo
  const invalido = await fachada.configurarCondiciones(
    CURSO_BORRADOR.codigo,
    {
      fechaInicioInscripcion: '2027-05-01',
      fechaFinInscripcion: '2027-05-20',
      fechaInicioEjecucion: '2027-05-15',
      fechaFinEjecucion: '2027-05-30',
      cupos: 0,
      costo: -5,
      requisitos: '',
    },
    'academica@cepeige.org'
  );
  assert.equal(invalido.exito, false);
  assert.equal(invalido.statusCode, 400);
  assert.ok(invalido.erroresCampos.fechaInicioEjecucion);
  assert.ok(invalido.erroresCampos.cupos);
  assert.ok(invalido.erroresCampos.costo);
  assert.ok(invalido.erroresCampos.requisitos);

  const intacto = await repoBase.buscarPorCodigo(CURSO_BORRADOR.codigo);
  assert.equal(intacto.condicion, null);
  assert.equal(intacto.gratuito, false);
  assert.equal(eventosAuditoria.length, 0);
});

test('RF-09 CA-03 (RNF-08 / RNF-10): Fallo de almacenamiento conserva estado anterior y audita ERROR_CONFIGURAR_CONDICIONES_CURSO', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntorno({
    fallarAlGuardarCondicion: true,
  });

  const res = await fachada.configurarCondiciones(
    CURSO_BORRADOR.codigo,
    CONDICIONES_GRATUITAS,
    'academica@cepeige.org'
  );

  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 500);
  assert.equal(res.codigo, 'ERROR_CONFIGURAR_CONDICIONES');

  const cursoIntacto = await repoBase.buscarPorCodigo(CURSO_BORRADOR.codigo);
  assert.equal(cursoIntacto.gratuito, false);
  assert.equal(cursoIntacto.condicion, null);

  assert.equal(eventosAuditoria.length, 1);
  assert.equal(eventosAuditoria[0].accion, 'ERROR_CONFIGURAR_CONDICIONES_CURSO');
  assert.equal(eventosAuditoria[0].resultado, 'Error');
});

test('SCRUM-61 / RNF-10 (PostgreSQL): RepositorioCurso.guardarCondicion ejecuta BEGIN/UPDATE/INSERT/COMMIT y ROLLBACK ante fallo', async () => {
  const comandosOk = [];
  const clienteOk = {
    async query(sql) {
      const verbo = sql.trim().split(/\s+/)[0].toUpperCase();
      comandosOk.push(verbo);
      if (verbo === 'UPDATE') {
        return {
          rows: [
            {
              codigo: CURSO_BORRADOR.codigo,
              nombre: CURSO_BORRADOR.nombre,
              descripcion: CURSO_BORRADOR.descripcion,
              contenido: CURSO_BORRADOR.contenido,
              horas_academicas: CURSO_BORRADOR.horasAcademicas,
              modalidad: CURSO_BORRADOR.modalidad,
              tipo: CURSO_BORRADOR.tipo,
              estado: 'Borrador',
              gratuito: true,
              creado_en: new Date().toISOString(),
              actualizado_en: new Date().toISOString(),
            },
          ],
        };
      }
      if (verbo === 'INSERT') {
        assert.ok(sql.includes('ON CONFLICT (curso_codigo) DO UPDATE'));
        return {
          rows: [
            {
              id: 7,
              curso_codigo: CURSO_BORRADOR.codigo,
              fecha_inicio_inscripcion: CONDICIONES_GRATUITAS.fechaInicioInscripcion,
              fecha_fin_inscripcion: CONDICIONES_GRATUITAS.fechaFinInscripcion,
              fecha_inicio_ejecucion: CONDICIONES_GRATUITAS.fechaInicioEjecucion,
              fecha_fin_ejecucion: CONDICIONES_GRATUITAS.fechaFinEjecucion,
              cupos: CONDICIONES_GRATUITAS.cupos,
              costo: '0.00',
              requisitos: CONDICIONES_GRATUITAS.requisitos,
              creado_en: new Date().toISOString(),
              actualizado_en: new Date().toISOString(),
            },
          ],
        };
      }
      return { rows: [] };
    },
    release() {
      comandosOk.push('RELEASE');
    },
  };

  const repoOk = new RepositorioCurso({ getClient: async () => clienteOk });
  const resultado = await repoOk.guardarCondicion(
    CURSO_BORRADOR.codigo,
    CONDICIONES_GRATUITAS,
    true
  );
  assert.ok(resultado);
  assert.equal(resultado.curso.gratuito, true);
  assert.equal(resultado.condicion.id, 7);
  assert.deepEqual(comandosOk, ['BEGIN', 'UPDATE', 'INSERT', 'COMMIT', 'RELEASE']);

  // Fallo en el INSERT tras UPDATE exitoso -> debe ejecutar ROLLBACK
  const comandosFallo = [];
  const clienteFallo = {
    async query(sql) {
      const verbo = sql.trim().split(/\s+/)[0].toUpperCase();
      comandosFallo.push(verbo);
      if (verbo === 'UPDATE') {
        return {
          rows: [
            {
              codigo: CURSO_BORRADOR.codigo,
              nombre: CURSO_BORRADOR.nombre,
              descripcion: CURSO_BORRADOR.descripcion,
              contenido: CURSO_BORRADOR.contenido,
              horas_academicas: CURSO_BORRADOR.horasAcademicas,
              modalidad: CURSO_BORRADOR.modalidad,
              tipo: CURSO_BORRADOR.tipo,
              estado: 'Borrador',
              gratuito: true,
              creado_en: new Date().toISOString(),
              actualizado_en: new Date().toISOString(),
            },
          ],
        };
      }
      if (verbo === 'INSERT') {
        throw new Error('Error simulado en INSERT condiciones_curso');
      }
      return { rows: [] };
    },
    release() {
      comandosFallo.push('RELEASE');
    },
  };

  const repoError = new RepositorioCurso({ getClient: async () => clienteFallo });
  await assert.rejects(
    () => repoError.guardarCondicion(CURSO_BORRADOR.codigo, CONDICIONES_GRATUITAS, true),
    /Error simulado en INSERT condiciones_curso/
  );
  assert.deepEqual(comandosFallo, ['BEGIN', 'UPDATE', 'INSERT', 'ROLLBACK', 'RELEASE']);
});

test('Integración HTTP Express: PUT /api/cursos/:codigo/condiciones, FMT-01 y UI RF-09 en /cursos.html', async () => {
  const servicioHash = new ServicioHash();
  const hashAcad = await servicioHash.generarHash('Acad#2026');
  const hashPart = await servicioHash.generarHash('Part#2026');

  const repoAuth = new RepositorioAuthMemoria([
    {
      id: 1,
      correo: 'academica@cepeige.org',
      contrasenaHash: hashAcad,
      perfil: 'Jefa Académica',
      estado: 'Activo',
      contrasenaTemporal: false,
    },
    {
      id: 2,
      correo: 'participante@cepeige.org',
      contrasenaHash: hashPart,
      perfil: 'Participante',
      estado: 'Activo',
      contrasenaTemporal: false,
    },
  ]);

  const authFachada = new AutenticacionFachada({ repositorio: repoAuth, servicioHash });
  const { fachada: cursosFachada } = crearEntorno({
    cursosIniciales: [
      CURSO_BORRADOR,
      { ...CURSO_BORRADOR, codigo: 'CUR-2026-200002', estado: 'Cancelado' },
    ],
  });

  const app = crearApp({
    authRouter: crearAuthRouter(authFachada),
    cursosRouter: crearCursosRouter(cursosFachada, { authFachada }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. /cursos.html contiene los controles de RF-09 sin romper RF-08
    const html = await (await fetch(`${baseUrl}/cursos.html`)).text();
    assert.ok(html.includes('id="form-registrar-curso"'));
    assert.ok(html.includes('id="form-condiciones-curso"'));
    assert.ok(html.includes('id="cond-curso-codigo"'));
    assert.ok(html.includes('id="insignia-gratuidad-curso"'));

    // 2. Sin sesión -> 401
    const sinSesion = await fetch(`${baseUrl}/api/cursos/${CURSO_BORRADOR.codigo}/condiciones`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(CONDICIONES_GRATUITAS),
    });
    assert.equal(sinSesion.status, 401);

    // 3. Participante -> 403 (FMT-01)
    const loginPart = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'participante@cepeige.org', contrasena: 'Part#2026' }),
      })
    ).json();

    const prohibido = await fetch(`${baseUrl}/api/cursos/${CURSO_BORRADOR.codigo}/condiciones`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-sesion-id': loginPart.sesion.idSesion,
      },
      body: JSON.stringify(CONDICIONES_GRATUITAS),
    });
    assert.equal(prohibido.status, 403);

    // 4. Jefa Académica autentica
    const loginAcad = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'academica@cepeige.org', contrasena: 'Acad#2026' }),
      })
    ).json();
    const idSesion = loginAcad.sesion.idSesion;

    // 5. Curso cancelado -> 409
    const resp409 = await fetch(`${baseUrl}/api/cursos/CUR-2026-200002/condiciones`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-sesion-id': idSesion },
      body: JSON.stringify(CONDICIONES_GRATUITAS),
    });
    assert.equal(resp409.status, 409);

    // 6. Curso inexistente -> 404
    const resp404 = await fetch(`${baseUrl}/api/cursos/CUR-2026-NOEXISTE/condiciones`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-sesion-id': idSesion },
      body: JSON.stringify(CONDICIONES_GRATUITAS),
    });
    assert.equal(resp404.status, 404);

    // 7. Datos inválidos -> 400
    const resp400 = await fetch(`${baseUrl}/api/cursos/${CURSO_BORRADOR.codigo}/condiciones`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-sesion-id': idSesion },
      body: JSON.stringify({ ...CONDICIONES_GRATUITAS, cupos: 0, costo: -1 }),
    });
    assert.equal(resp400.status, 400);

    // 8. Configuración válida con costo 0 -> 200 y gratuito = true
    const resp200 = await fetch(`${baseUrl}/api/cursos/${CURSO_BORRADOR.codigo}/condiciones`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-sesion-id': idSesion },
      body: JSON.stringify(CONDICIONES_GRATUITAS),
    });
    assert.equal(resp200.status, 200);
    const body200 = await resp200.json();
    assert.equal(body200.exito, true);
    assert.equal(body200.curso.gratuito, true);
    assert.equal(body200.condicion.cupos, 35);

    // 9. GET /api/cursos/:codigo devuelve el curso con condiciones actualizadas
    const respGet = await fetch(`${baseUrl}/api/cursos/${CURSO_BORRADOR.codigo}`, {
      headers: { 'x-sesion-id': idSesion },
    });
    assert.equal(respGet.status, 200);
    const bodyGet = await respGet.json();
    assert.equal(bodyGet.curso.gratuito, true);
    assert.equal(bodyGet.curso.tieneCondiciones, true);
    assert.equal(bodyGet.curso.condicion.costo, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
