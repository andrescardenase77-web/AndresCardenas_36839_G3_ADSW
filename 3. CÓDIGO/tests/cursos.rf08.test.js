/**
 * Suite de pruebas unitarias y de integración para Sprint 3 — Turno 1 (Camila Bohórquez):
 *  - Base modular CU-04 (`Curso`, `CondicionCurso`, `ValidadorCurso`, `RepositorioCurso`,
 *    `RepositorioCursoDecorador`, `AuditoriaCursoDecorador`, `GestionCursosFachada`, `cursos.routes.js`)
 *  - SCRUM-16 (SCRUM-55..SCRUM-58) / RF-08: Registrar información académica del curso
 *    (CA-01 registro en Borrador, CA-02 protección ante datos inválidos/fuera de catálogo,
 *     CA-03 integridad transaccional RNF-10 ante fallo de almacenamiento, auditoría RNF-11, FMT-01, FMT-04)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Curso = require('../src/modulos/cursos/modelo/Curso');
const CondicionCurso = require('../src/modulos/cursos/modelo/CondicionCurso');
const ValidadorCurso = require('../src/modulos/cursos/logica/ValidadorCurso');
const RepositorioCurso = require('../src/modulos/cursos/datos/RepositorioCurso');
const AuditoriaCursoDecorador = require('../src/modulos/cursos/datos/decoradores/AuditoriaCursoDecorador');
const GestionCursosFachada = require('../src/modulos/cursos/fachada/GestionCursosFachada');
const { crearCursosRouter } = require('../src/modulos/cursos/rutas/cursos.routes');

const { GestorSesionPermisos } = require('../src/modulos/autenticacion/logica/GestorSesionPermisos');
const Usuario = require('../src/modulos/autenticacion/modelo/Usuario');
const Sesion = require('../src/modulos/autenticacion/modelo/Sesion');
const ServicioHash = require('../src/modulos/autenticacion/logica/ServicioHash');
const AutenticacionFachada = require('../src/modulos/autenticacion/fachada/AutenticacionFachada');
const { crearAuthRouter } = require('../src/modulos/autenticacion/rutas/auth.routes');
const { crearApp } = require('../server');

class RepositorioCursoMemoria {
  constructor(cursosIniciales = [], { fallarAlGuardar = false, fallarAlListar = false } = {}) {
    this.cursos = new Map();
    this.fallarAlGuardar = fallarAlGuardar;
    this.fallarAlListar = fallarAlListar;

    for (const c of cursosIniciales) {
      const entidad = c instanceof Curso ? c : new Curso(c);
      this.cursos.set(entidad.codigo.toLowerCase(), entidad);
    }
  }

  async guardar(curso) {
    if (this.fallarAlGuardar) {
      throw new Error('Fallo simulado de almacenamiento en tabla cursos');
    }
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
    return encontrado ? new Curso({ ...encontrado }) : null;
  }

  async listarCursos(filtros = {}) {
    if (this.fallarAlListar) {
      throw new Error('Fallo simulado al listar cursos');
    }
    let lista = Array.from(this.cursos.values());
    if (filtros.estado) {
      lista = lista.filter((c) => c.estado === filtros.estado);
    }
    if (filtros.modalidad) {
      lista = lista.filter((c) => c.modalidad === filtros.modalidad);
    }
    if (filtros.tipo) {
      lista = lista.filter((c) => c.tipo === filtros.tipo);
    }
    return lista.map((c) => new Curso({ ...c }));
  }

  async guardarCondicion(codigoCurso, condicion, esGratuito = false) {
    const clave = String(codigoCurso || '').trim().toLowerCase();
    const actual = this.cursos.get(clave);
    if (!actual) return null;
    const condicionEntidad =
      condicion instanceof CondicionCurso
        ? condicion
        : new CondicionCurso({ ...condicion, id: 1, cursoCodigo: actual.codigo });
    actual.gratuito = Boolean(esGratuito);
    actual.condicion = condicionEntidad;
    actual.actualizadoEn = new Date();
    return {
      curso: new Curso({ ...actual }),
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
  async cerrarSesion(idSesion) {
    const s = this.sesiones.get(idSesion);
    if (!s || !s.activa) return false;
    s.activa = false;
    return true;
  }
}

function crearEntornoCursos({ fallarAlGuardar = false, fallarAlListar = false } = {}) {
  const eventosAuditoria = [];
  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };
  const repoBase = new RepositorioCursoMemoria([], { fallarAlGuardar, fallarAlListar });
  const repoDecorado = new AuditoriaCursoDecorador(repoBase, registradorAuditoria);
  const fachada = new GestionCursosFachada({
    repositorio: repoDecorado,
    generadorCodigo: () => 'CUR-2026-100001',
  });
  return { fachada, repoBase, repoDecorado, eventosAuditoria };
}

const CURSO_VALIDO = {
  nombre: 'Sistemas de Información Geográfica para Ordenamiento Territorial',
  descripcion: 'Curso práctico de análisis espacial y cartografía temática con QGIS.',
  contenido: 'Módulo 1: Fundamentos SIG. Módulo 2: Análisis vectorial y ráster. Módulo 3: Mapas.',
  horasAcademicas: 40,
  modalidad: 'Híbrido',
  tipo: 'Curso Panamericano',
};

test('FMT-01: GestorSesionPermisos habilita ruta /cursos.html para el perfil Jefa Académica', () => {
  const gestor = new GestorSesionPermisos();
  const permisos = gestor.obtenerPermisosPorPerfil('Jefa Académica');
  const permisoCursos = permisos.find((p) => p.modulo === 'cursos');
  assert.ok(permisoCursos, 'Jefa Académica debe tener el módulo cursos');
  assert.equal(permisoCursos.ruta, '/cursos.html');
});

test('FMT-04 / RNF-18: ValidadorCurso expone catálogos centralizados y valida estrictamente RF-08', () => {
  const validador = new ValidadorCurso();
  assert.deepEqual(ValidadorCurso.CATALOGO_MODALIDADES, ['Presencial', 'Virtual', 'Híbrido']);
  assert.deepEqual(ValidadorCurso.CATALOGO_TIPOS_CURSO, [
    'Curso Panamericano',
    'Taller',
    'Seminario',
    'Diplomado',
    'Capacitación',
  ]);

  const ok = validador.validarInformacionAcademica(CURSO_VALIDO);
  assert.equal(ok.valido, true);
  assert.equal(ok.datosNormalizados.horasAcademicas, 40);

  // Horas inválidas (0, negativo, decimal, texto) y catálogos fuera de catálogo vigente
  const invalido = validador.validarInformacionAcademica({
    ...CURSO_VALIDO,
    horasAcademicas: 0,
    modalidad: 'Semipresencial',
    tipo: 'Masterclass',
  });
  assert.equal(invalido.valido, false);
  assert.equal(invalido.codigo, 'DATOS_CURSO_INVALIDOS');
  assert.ok(invalido.erroresCampos.horasAcademicas);
  assert.ok(invalido.erroresCampos.modalidad);
  assert.ok(invalido.erroresCampos.tipo);
  assert.equal(invalido.erroresCampos.nombre, undefined);

  const decimales = validador.validarInformacionAcademica({
    ...CURSO_VALIDO,
    horasAcademicas: 12.5,
  });
  assert.equal(decimales.valido, false);
  assert.ok(decimales.erroresCampos.horasAcademicas);

  const vacios = validador.validarInformacionAcademica({});
  assert.equal(vacios.valido, false);
  assert.equal(vacios.codigo, 'CAMPOS_INCOMPLETOS');
  assert.equal(Object.keys(vacios.erroresCampos).length, 6);
});

test('RF-08 CA-01: Registrar información académica guarda curso en estado Borrador con código único y audita CREAR_CURSO', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoCursos();

  const res = await fachada.registrarInformacionAcademica(CURSO_VALIDO, 'academica@cepeige.org');

  assert.equal(res.exito, true);
  assert.equal(res.statusCode, 201);
  assert.equal(res.codigo, 'CURSO_REGISTRADO');
  assert.equal(res.curso.codigo, 'CUR-2026-100001');
  assert.equal(res.curso.estado, 'Borrador');
  assert.equal(res.curso.gratuito, false);
  assert.equal(res.curso.horasAcademicas, 40);
  assert.equal(res.curso.modalidad, 'Híbrido');
  assert.equal(res.curso.tipo, 'Curso Panamericano');
  assert.equal(repoBase.cursos.size, 1);

  assert.equal(eventosAuditoria.length, 1);
  assert.equal(eventosAuditoria[0].accion, 'CREAR_CURSO');
  assert.equal(eventosAuditoria[0].entidad, 'cursos');
  assert.equal(eventosAuditoria[0].registroId, 'CUR-2026-100001');
  assert.equal(eventosAuditoria[0].usuarioResponsable, 'academica@cepeige.org');
  assert.equal(eventosAuditoria[0].valorAnterior, null);
  assert.equal(eventosAuditoria[0].valorNuevo.estado, 'Borrador');
  assert.equal(eventosAuditoria[0].resultado, 'Exito');
});

test('RF-08 CA-02: Rechaza campos faltantes, horas <= 0 o catálogos inválidos sin persistir el curso', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoCursos();

  const res = await fachada.registrarInformacionAcademica(
    {
      nombre: 'Curso de Cartografía',
      descripcion: '',
      contenido: 'Unidad 1: Proyecciones cartográficas',
      horasAcademicas: -8,
      modalidad: 'Remoto',
      tipo: 'Otro',
    },
    'academica@cepeige.org'
  );

  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 400);
  assert.ok(res.erroresCampos.descripcion);
  assert.ok(res.erroresCampos.horasAcademicas);
  assert.ok(res.erroresCampos.modalidad);
  assert.ok(res.erroresCampos.tipo);
  assert.equal(res.erroresCampos.nombre, undefined);
  assert.equal(repoBase.cursos.size, 0, 'No debe guardar curso con datos inválidos');
  assert.equal(eventosAuditoria.length, 0);
});

test('RF-08 CA-03 (RNF-10): Fallo de almacenamiento cancela operación, no crea registros parciales y audita ERROR_CREAR_CURSO', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoCursos({ fallarAlGuardar: true });

  const res = await fachada.registrarInformacionAcademica(CURSO_VALIDO, 'academica@cepeige.org');

  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 500);
  assert.equal(res.codigo, 'ERROR_REGISTRO_CURSO');
  assert.equal(repoBase.cursos.size, 0);
  assert.equal(eventosAuditoria.length, 1);
  assert.equal(eventosAuditoria[0].accion, 'ERROR_CREAR_CURSO');
  assert.equal(eventosAuditoria[0].resultado, 'Error');
});

test('RNF-10 (PostgreSQL): RepositorioCurso ejecuta BEGIN/COMMIT en éxito y BEGIN/ROLLBACK ante error', async () => {
  const comandos = [];
  const clienteExito = {
    async query(sql) {
      comandos.push(sql.trim().split(/\s+/)[0].toUpperCase());
      if (sql.trim().toUpperCase().startsWith('INSERT')) {
        return {
          rows: [
            {
              codigo: 'CUR-2026-222222',
              nombre: CURSO_VALIDO.nombre,
              descripcion: CURSO_VALIDO.descripcion,
              contenido: CURSO_VALIDO.contenido,
              horas_academicas: 40,
              modalidad: 'Híbrido',
              tipo: 'Curso Panamericano',
              estado: 'Borrador',
              gratuito: false,
              creado_en: new Date().toISOString(),
              actualizado_en: new Date().toISOString(),
            },
          ],
        };
      }
      return { rows: [] };
    },
    release() {
      comandos.push('RELEASE');
    },
  };

  const repoOk = new RepositorioCurso({ getClient: async () => clienteExito });
  const guardado = await repoOk.guardar({ ...CURSO_VALIDO, codigo: 'CUR-2026-222222' });
  assert.equal(guardado.estado, 'Borrador');
  assert.deepEqual(comandos, ['BEGIN', 'INSERT', 'COMMIT', 'RELEASE']);

  const comandosFallo = [];
  const clienteFallo = {
    async query(sql) {
      const verbo = sql.trim().split(/\s+/)[0].toUpperCase();
      comandosFallo.push(verbo);
      if (verbo === 'INSERT') {
        throw new Error('Error simulado en INSERT cursos');
      }
      return { rows: [] };
    },
    release() {
      comandosFallo.push('RELEASE');
    },
  };

  const repoError = new RepositorioCurso({ getClient: async () => clienteFallo });
  await assert.rejects(() => repoError.guardar(CURSO_VALIDO), /Error simulado en INSERT cursos/);
  assert.deepEqual(comandosFallo, ['BEGIN', 'INSERT', 'ROLLBACK', 'RELEASE']);
});

test('Patrón Decorador (Turno 2 RF-09): AuditoriaCursoDecorador intercepta guardarCondicion registrando valorAnterior y valorNuevo', async () => {
  const { fachada, repoDecorado, eventosAuditoria } = crearEntornoCursos();
  await fachada.registrarInformacionAcademica(CURSO_VALIDO, 'academica@cepeige.org');

  const resCond = await repoDecorado.guardarCondicion(
    'CUR-2026-100001',
    {
      fechaInicioInscripcion: '2027-01-10',
      fechaFinInscripcion: '2027-01-25',
      fechaInicioEjecucion: '2027-02-01',
      fechaFinEjecucion: '2027-02-28',
      cupos: 30,
      costo: 0,
      requisitos: 'Conocimientos básicos de geografía.',
    },
    true,
    { responsable: 'academica@cepeige.org' }
  );

  assert.ok(resCond);
  assert.equal(resCond.curso.gratuito, true);
  assert.equal(resCond.condicion.cupos, 30);

  const eventoCond = eventosAuditoria.find((e) => e.accion === 'CONFIGURAR_CONDICIONES_CURSO');
  assert.ok(eventoCond, 'Debe auditar guardarCondicion');
  assert.equal(eventoCond.entidad, 'condiciones_curso');
  assert.equal(eventoCond.registroId, 'CUR-2026-100001');
  assert.equal(eventoCond.valorAnterior.condicion, null);
  assert.equal(eventoCond.valorNuevo.gratuito, true);
  assert.equal(eventoCond.valorNuevo.condicion.cupos, 30);
});

test('Integración HTTP Express: /cursos.html, control FMT-01, GET /api/cursos/catalogos, POST /api/cursos y GET /api/cursos', async () => {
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
  const { fachada: cursosFachada } = crearEntornoCursos();

  const app = crearApp({
    authRouter: crearAuthRouter(authFachada),
    cursosRouter: crearCursosRouter(cursosFachada, { authFachada }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Página cursos.html se sirve correctamente e incluye contenedor reservado RF-09
    const htmlRes = await fetch(`${baseUrl}/cursos.html`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('id="form-registrar-curso"'));
    assert.ok(html.includes('id="seccion-condiciones-curso"'));
    assert.ok(html.includes('data-turno="2"'));
    assert.ok(html.includes('data-rf="RF-09"'));

    // 2. Acceso sin sesión retorna 401
    const sinSesion = await fetch(`${baseUrl}/api/cursos`);
    assert.equal(sinSesion.status, 401);

    // 3. Acceso con perfil no autorizado (Participante) retorna 403 (FMT-01)
    const loginPart = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'participante@cepeige.org', contrasena: 'Part#2026' }),
      })
    ).json();

    const prohibido = await fetch(`${baseUrl}/api/cursos`, {
      headers: { 'x-sesion-id': loginPart.sesion.idSesion },
    });
    assert.equal(prohibido.status, 403);

    // 4. Inicio de sesión con Jefa Académica
    const loginAcad = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'academica@cepeige.org', contrasena: 'Acad#2026' }),
      })
    ).json();
    const idSesionAcad = loginAcad.sesion.idSesion;

    // 5. GET /api/cursos/catalogos
    const catRes = await fetch(`${baseUrl}/api/cursos/catalogos`, {
      headers: { 'x-sesion-id': idSesionAcad },
    });
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    assert.deepEqual(catBody.catalogos.modalidades, ['Presencial', 'Virtual', 'Híbrido']);

    // 6. POST /api/cursos (CA-01)
    const postRes = await fetch(`${baseUrl}/api/cursos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sesion-id': idSesionAcad,
      },
      body: JSON.stringify(CURSO_VALIDO),
    });
    assert.equal(postRes.status, 201);
    const postBody = await postRes.json();
    assert.equal(postBody.exito, true);
    assert.equal(postBody.curso.estado, 'Borrador');
    assert.equal(postBody.curso.codigo, 'CUR-2026-100001');

    // 7. GET /api/cursos devuelve el curso recién creado
    const listRes = await fetch(`${baseUrl}/api/cursos`, {
      headers: { 'x-sesion-id': idSesionAcad },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.total, 1);
    assert.equal(listBody.cursos[0].codigo, 'CUR-2026-100001');
    assert.equal(listBody.cursos[0].estado, 'Borrador');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
