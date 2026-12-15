/**
 * Suite de pruebas unitarias y de integración para Sprint 2 — Turno 5 (Camila Bohórquez):
 *  - SCRUM-13 / RF-07: Consultar docentes y detalle (CA-01..CA-05, FMT-01, FMT-05, RNF-02, RNF-11, RNF-18)
 *  - Subsistema ValidadorCriteriosDocente (validación estricta de estado conservando criterios válidos)
 *  - Patrón Decorador apilado dinámicamente:
 *      MetricasConsultaDocenteDecorador -> AuditoriaDocenteDecorador -> RepositorioDocente
 *  - Integración HTTP Express de RF-07 junto con RF-06 (registro) y RF-33 (baja lógica)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Docente = require('../src/modulos/docentes/modelo/Docente');
const AsignacionDocente = require('../src/modulos/docentes/modelo/AsignacionDocente');
const ValidadorCriteriosDocente = require('../src/modulos/docentes/logica/ValidadorCriteriosDocente');
const ValidadorDocente = require('../src/modulos/docentes/logica/ValidadorDocente');
const RepositorioDocente = require('../src/modulos/docentes/datos/RepositorioDocente');
const AuditoriaDocenteDecorador = require('../src/modulos/docentes/datos/decoradores/AuditoriaDocenteDecorador');
const MetricasConsultaDocenteDecorador = require('../src/modulos/docentes/datos/decoradores/MetricasConsultaDocenteDecorador');
const GestionDocentesFachada = require('../src/modulos/docentes/fachada/GestionDocentesFachada');
const { crearDocentesRouter } = require('../src/modulos/docentes/rutas/docentes.routes');

const Usuario = require('../src/modulos/autenticacion/modelo/Usuario');
const Sesion = require('../src/modulos/autenticacion/modelo/Sesion');
const ServicioHash = require('../src/modulos/autenticacion/logica/ServicioHash');
const AutenticacionFachada = require('../src/modulos/autenticacion/fachada/AutenticacionFachada');
const { crearAuthRouter } = require('../src/modulos/autenticacion/rutas/auth.routes');
const { crearApp } = require('../server');

class RepositorioDocenteMemoriaRF07 {
  constructor(
    docentesIniciales = [],
    asignacionesIniciales = [],
    {
      fallarAlBuscar = false,
      fallarAlBuscarPorId = false,
      fallarAlConsultarHistorial = false,
    } = {}
  ) {
    this.docentes = new Map();
    this.asignaciones = [];
    this.fallarAlBuscar = fallarAlBuscar;
    this.fallarAlBuscarPorId = fallarAlBuscarPorId;
    this.fallarAlConsultarHistorial = fallarAlConsultarHistorial;

    for (const d of docentesIniciales) {
      const entidad = d instanceof Docente ? d : new Docente(d);
      this.docentes.set(entidad.numeroIdentificacion.toLowerCase(), entidad);
    }

    for (const a of asignacionesIniciales) {
      const entidad = a instanceof AsignacionDocente ? a : new AsignacionDocente(a);
      this.asignaciones.push(entidad);
    }
  }

  async buscarPorIdentificacion(identificacion) {
    if (this.fallarAlBuscarPorId) {
      throw new Error('Fallo simulado al recuperar docente por identificación');
    }
    const clave = String(identificacion || '').trim().toLowerCase();
    const encontrado = this.docentes.get(clave);
    return encontrado ? new Docente({ ...encontrado }) : null;
  }

  async existeCorreo(correo, excluirIdentificacion = null) {
    const correoNorm = String(correo || '').trim().toLowerCase();
    const excluir = excluirIdentificacion ? String(excluirIdentificacion).trim().toLowerCase() : null;
    for (const [clave, doc] of this.docentes.entries()) {
      if (doc.correo === correoNorm && clave !== excluir) {
        return true;
      }
    }
    return false;
  }

  async guardar(docente) {
    const entidad = docente instanceof Docente ? docente : new Docente(docente);
    const ahora = new Date();
    const copia = new Docente({
      ...entidad,
      creadoEn: entidad.creadoEn || ahora,
      actualizadoEn: ahora,
    });
    this.docentes.set(copia.numeroIdentificacion.toLowerCase(), copia);
    return new Docente({ ...copia });
  }

  async buscar(criterios = {}) {
    if (this.fallarAlBuscar) {
      throw new Error('Fallo simulado de conexión al consultar docentes');
    }

    let lista = Array.from(this.docentes.values());

    if (criterios.identificacion) {
      const q = String(criterios.identificacion).trim().toLowerCase();
      lista = lista.filter((d) => d.numeroIdentificacion.toLowerCase().includes(q));
    }

    if (criterios.busqueda) {
      const terminos = String(criterios.busqueda)
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      lista = lista.filter((d) => {
        const campos = [
          d.nombres.toLowerCase(),
          d.apellidos.toLowerCase(),
          d.areaConocimiento.toLowerCase(),
        ];
        return terminos.every((t) => campos.some((c) => c.includes(t)));
      });
    }

    if (criterios.nombres) {
      const q = String(criterios.nombres).trim().toLowerCase();
      lista = lista.filter((d) => `${d.nombres} ${d.apellidos}`.toLowerCase().includes(q));
    }

    if (criterios.apellidos) {
      const q = String(criterios.apellidos).trim().toLowerCase();
      lista = lista.filter((d) => d.apellidos.toLowerCase().includes(q));
    }

    if (criterios.areaConocimiento) {
      const q = String(criterios.areaConocimiento).trim().toLowerCase();
      lista = lista.filter((d) => d.areaConocimiento.toLowerCase().includes(q));
    }

    if (criterios.estado) {
      lista = lista.filter((d) => d.estado === criterios.estado);
    }

    lista.sort((a, b) =>
      a.apellidos.localeCompare(b.apellidos) || a.nombres.localeCompare(b.nombres)
    );

    return lista.map((d) => new Docente({ ...d }));
  }

  async actualizar(docente) {
    const clave = docente.numeroIdentificacion.toLowerCase();
    const actual = this.docentes.get(clave);
    if (!actual) return null;
    const actualizado = new Docente({ ...actual, ...docente, actualizadoEn: new Date() });
    this.docentes.set(clave, actualizado);
    return new Docente({ ...actualizado });
  }

  async cambiarEstado(identificacion, estado) {
    const clave = String(identificacion || '').trim().toLowerCase();
    const actual = this.docentes.get(clave);
    if (!actual) return null;
    actual.estado = estado;
    actual.actualizadoEn = new Date();
    return new Docente({ ...actual });
  }

  async consultarAsignacionesVigentes(identificacion) {
    const clave = String(identificacion || '').trim().toLowerCase();
    return this.asignaciones
      .filter((a) => a.docenteIdentificacion.toLowerCase() === clave && a.esVigente())
      .map((a) => new AsignacionDocente({ ...a }));
  }

  async consultarHistorialAsignaciones(identificacion) {
    if (this.fallarAlConsultarHistorial) {
      throw new Error('Fallo simulado al recuperar historial de asignaciones');
    }
    const clave = String(identificacion || '').trim().toLowerCase();
    return this.asignaciones
      .filter((a) => a.docenteIdentificacion.toLowerCase() === clave)
      .map((a) => new AsignacionDocente({ ...a }));
  }
}

const DOCENTES_SEMILLA = [
  {
    tipoIdentificacion: 'Cedula',
    numeroIdentificacion: '1710034065',
    nombres: 'María Fernanda',
    apellidos: 'Paredes Villalba',
    correo: 'maria.paredes@cepeige.org',
    telefono: '+593991234567',
    areaConocimiento: 'Sistemas de Información Geográfica (SIG)',
    estado: 'Activo',
  },
  {
    tipoIdentificacion: 'Cedula',
    numeroIdentificacion: '0926687856',
    nombres: 'Carlos Andrés',
    apellidos: 'Mendoza Cruz',
    correo: 'carlos.mendoza@cepeige.org',
    telefono: null,
    areaConocimiento: 'Cartografía Digital',
    estado: 'Activo',
  },
  {
    tipoIdentificacion: 'Pasaporte',
    numeroIdentificacion: 'AB998877',
    nombres: 'Lucía Elena',
    apellidos: 'Gómez Torres',
    correo: 'lucia.gomez@cepeige.org',
    telefono: '+593987654321',
    areaConocimiento: 'Teledetección Aplicada',
    estado: 'Inactivo',
  },
];

const ASIGNACIONES_SEMILLA = [
  {
    id: 1,
    docenteIdentificacion: '1710034065',
    curso: 'SIG Aplicado a Ordenamiento Territorial',
    fechaAsignacion: '2026-11-15',
    estado: 'EnEjecucion',
  },
  {
    id: 2,
    docenteIdentificacion: '1710034065',
    curso: 'Fundamentos de Cartografía 2025',
    fechaAsignacion: '2025-04-01',
    estado: 'Finalizado',
  },
];

function crearEntornoRF07({
  docentesIniciales = DOCENTES_SEMILLA,
  asignacionesIniciales = ASIGNACIONES_SEMILLA,
  fallarAlBuscar = false,
  fallarAlBuscarPorId = false,
  fallarAlConsultarHistorial = false,
} = {}) {
  const eventosAuditoria = [];
  const metricasRegistradas = [];

  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };
  const observadorMetricas = {
    registrar(metrica) {
      metricasRegistradas.push(metrica);
    },
  };

  const repoBase = new RepositorioDocenteMemoriaRF07(docentesIniciales, asignacionesIniciales, {
    fallarAlBuscar,
    fallarAlBuscarPorId,
    fallarAlConsultarHistorial,
  });

  // Apilamiento dinámico de decoradores: Metricas -> Auditoria -> RepositorioDocente
  const repoAuditado = new AuditoriaDocenteDecorador(repoBase, registradorAuditoria);
  const repoDecorado = new MetricasConsultaDocenteDecorador(repoAuditado, observadorMetricas);
  const fachada = new GestionDocentesFachada({ repositorio: repoDecorado });

  return {
    fachada,
    repoBase,
    repoAuditado,
    repoDecorado,
    eventosAuditoria,
    metricasRegistradas,
  };
}

test('SCRUM-44 / RNF-02 / RNF-18: ValidadorCriteriosDocente valida estado estrictamente y conserva criterios válidos', () => {
  const validadorCriterios = new ValidadorCriteriosDocente();
  const validadorDocente = new ValidadorDocente();

  // Sin criterios -> válido y sin filtros activos
  const vacio = validadorCriterios.validar({});
  assert.equal(vacio.valido, true);
  assert.equal(vacio.tieneFiltros, false);

  // Estado Todos y variantes de mayúsculas/minúsculas
  const todos = validadorCriterios.validar({ estado: 'Todos', busqueda: '  María   Paredes ' });
  assert.equal(todos.valido, true);
  assert.equal(todos.criteriosNormalizados.estado, '');
  assert.equal(todos.criteriosNormalizados.busqueda, 'María Paredes');

  const activoMin = validadorCriterios.validar({ estado: 'activo' });
  assert.equal(activoMin.valido, true);
  assert.equal(activoMin.criteriosNormalizados.estado, 'Activo');

  // Estado inválido -> rechaza indicando corrección y conserva los demás criterios válidos (RNF-02)
  const invalido = validadorCriterios.validar({
    identificacion: '1710034065',
    busqueda: 'SIG',
    estado: 'Suspendido',
  });
  assert.equal(invalido.valido, false);
  assert.equal(invalido.codigo, 'CRITERIOS_CONSULTA_INVALIDOS');
  assert.ok(invalido.erroresCampos.estado);
  assert.equal(invalido.criteriosValidos.identificacion, '1710034065');
  assert.equal(invalido.criteriosValidos.busqueda, 'SIG');
  assert.equal(invalido.criteriosValidos.estado, '');

  // Delegación sin duplicación desde ValidadorDocente
  const delegado = validadorDocente.validarCriteriosConsulta({ estado: 'Invalido' });
  assert.equal(delegado.valido, false);
  assert.ok(delegado.erroresCampos.estado);
});

test('RF-07 CA-01 y CA-02: Consulta general sin criterios y filtros individuales/combinados', async () => {
  const { fachada, repoDecorado } = crearEntornoRF07();

  // CA-01: Sin criterios devuelve todos los docentes registrados
  const general = await fachada.consultarDocentes({}, 'academica@cepeige.org');
  assert.equal(general.exito, true);
  assert.equal(general.statusCode, 200);
  assert.equal(general.codigo, 'CONSULTA_DOCENTES_EXITOSA');
  assert.equal(general.total, 3);
  assert.equal(general.docentes.length, 3);

  // CA-02: Filtro por estado Activo
  const activos = await fachada.consultarDocentes({ estado: 'Activo' });
  assert.equal(activos.exito, true);
  assert.equal(activos.total, 2);
  assert.ok(activos.docentes.every((d) => d.estado === 'Activo'));

  // CA-02: Filtro por identificación parcial
  const porId = await fachada.consultarDocentes({ identificacion: 'AB99' });
  assert.equal(porId.total, 1);
  assert.equal(porId.docentes[0].numeroIdentificacion, 'AB998877');

  // CA-02: Filtro por búsqueda (nombre completo o área de conocimiento)
  const porArea = await fachada.consultarDocentes({ busqueda: 'Cartografía' });
  assert.equal(porArea.total, 1);
  assert.equal(porArea.docentes[0].numeroIdentificacion, '0926687856');

  // CA-02: Filtros combinados (busqueda + estado)
  const combinado = await fachada.consultarDocentes({
    busqueda: 'María Paredes',
    estado: 'Activo',
  });
  assert.equal(combinado.total, 1);
  assert.equal(combinado.docentes[0].correo, 'maria.paredes@cepeige.org');

  // Decorador de métricas contabilizó transparentemente las 5 consultas
  const metricas = repoDecorado.obtenerMetricasConsultas();
  assert.equal(metricas.totalConsultasListado, 5);
  assert.equal(metricas.consultasConError, 0);
});

test('RF-07 CA-03 y criterio inválido: Sin coincidencias informa amablemente y estado inválido rechaza con 400', async () => {
  const { fachada, repoDecorado } = crearEntornoRF07();

  // CA-03: Sin coincidencias (no es error técnico -> 200 + mensaje amable exacto)
  const sinMatch = await fachada.consultarDocentes({
    busqueda: 'Astrofísica Cuántica',
    estado: 'Activo',
  });
  assert.equal(sinMatch.exito, true);
  assert.equal(sinMatch.statusCode, 200);
  assert.equal(sinMatch.codigo, 'SIN_COINCIDENCIAS');
  assert.equal(sinMatch.total, 0);
  assert.deepEqual(sinMatch.docentes, []);
  assert.equal(
    sinMatch.mensaje,
    'No existen docentes que coincidan con los criterios ingresados.'
  );

  // Estado inválido -> 400 conservando criterios válidos
  const estadoInvalido = await fachada.consultarDocentes({
    identificacion: '1710034065',
    estado: 'Pendiente',
  });
  assert.equal(estadoInvalido.exito, false);
  assert.equal(estadoInvalido.statusCode, 400);
  assert.equal(estadoInvalido.codigo, 'CRITERIOS_CONSULTA_INVALIDOS');
  assert.ok(estadoInvalido.erroresCampos.estado);
  assert.equal(estadoInvalido.criteriosConservados.identificacion, '1710034065');

  const metricas = repoDecorado.obtenerMetricasConsultas();
  assert.equal(metricas.totalConsultasListado, 1, 'Criterio inválido no debe ejecutar consulta en repositorio');
  assert.equal(metricas.consultasSinCoincidencias, 1);
});

test('RF-07 CA-04: Consulta detallada devuelve información FMT-05 e historial de asignaciones', async () => {
  const { fachada, repoDecorado } = crearEntornoRF07();

  const detalle = await fachada.obtenerDetalleDocente('1710034065', 'academica@cepeige.org');
  assert.equal(detalle.exito, true);
  assert.equal(detalle.statusCode, 200);
  assert.equal(detalle.codigo, 'DETALLE_DOCENTE_OBTENIDO');
  assert.equal(detalle.docente.numeroIdentificacion, '1710034065');
  assert.equal(detalle.docente.tipoIdentificacion, 'Cedula');
  assert.equal(detalle.docente.correo, 'maria.paredes@cepeige.org');
  assert.equal(detalle.docente.telefono, '+593991234567');
  assert.equal(detalle.docente.areaConocimiento, 'Sistemas de Información Geográfica (SIG)');
  assert.equal(detalle.docente.estado, 'Activo');
  assert.equal(detalle.asignaciones.length, 2);

  // Docente inexistente -> 404
  const noExiste = await fachada.obtenerDetalleDocente('9999999999');
  assert.equal(noExiste.exito, false);
  assert.equal(noExiste.statusCode, 404);
  assert.equal(noExiste.codigo, 'DOCENTE_NO_ENCONTRADO');

  const metricas = repoDecorado.obtenerMetricasConsultas();
  assert.equal(metricas.totalConsultasDetalle, 2);
  assert.equal(metricas.totalConsultasHistorial, 1);
});

test('RF-07 CA-05: Error de recuperación en listado, detalle o historial no devuelve datos parciales y registra métricas + auditoría', async () => {
  // 1. Fallo al consultar listado
  const envListado = crearEntornoRF07({ fallarAlBuscar: true });
  const resListado = await envListado.fachada.consultarDocentes({}, 'academica@cepeige.org');
  assert.equal(resListado.exito, false);
  assert.equal(resListado.statusCode, 500);
  assert.equal(resListado.codigo, 'ERROR_CONSULTA_DOCENTES');
  assert.equal(resListado.docentes, undefined, 'No debe devolver datos parciales');
  assert.equal(envListado.repoDecorado.obtenerMetricasConsultas().consultasConError, 1);
  assert.ok(
    envListado.eventosAuditoria.some(
      (e) => e.accion === 'ERROR_CONSULTA_DOCENTES' && e.resultado === 'Error'
    )
  );

  // 2. Fallo al recuperar docente por identificación
  const envDetalle = crearEntornoRF07({ fallarAlBuscarPorId: true });
  const resDetalle = await envDetalle.fachada.obtenerDetalleDocente(
    '1710034065',
    'academica@cepeige.org'
  );
  assert.equal(resDetalle.exito, false);
  assert.equal(resDetalle.statusCode, 500);
  assert.equal(resDetalle.codigo, 'ERROR_DETALLE_DOCENTE');
  assert.equal(resDetalle.docente, undefined);
  assert.equal(envDetalle.repoDecorado.obtenerMetricasConsultas().consultasConError, 1);

  // 3. Fallo al recuperar historial de asignaciones -> tampoco debe devolver detalle incompleto
  const envHistorial = crearEntornoRF07({ fallarAlConsultarHistorial: true });
  const resHistorial = await envHistorial.fachada.obtenerDetalleDocente(
    '1710034065',
    'academica@cepeige.org'
  );
  assert.equal(resHistorial.exito, false);
  assert.equal(resHistorial.statusCode, 500);
  assert.equal(resHistorial.codigo, 'ERROR_DETALLE_DOCENTE');
  assert.equal(resHistorial.docente, undefined, 'No debe entregar docente si falló su historial');
  assert.equal(resHistorial.asignaciones, undefined);
  assert.ok(
    envHistorial.eventosAuditoria.some(
      (e) => e.accion === 'ERROR_DETALLE_DOCENTE' && e.resultado === 'Error'
    )
  );
});

test('Patrón Decorador apilado: MetricasConsultaDocenteDecorador + AuditoriaDocenteDecorador operan transparentemente sobre escritura y lectura', async () => {
  const { fachada, repoDecorado, eventosAuditoria } = crearEntornoRF07({
    docentesIniciales: [],
    asignacionesIniciales: [],
  });

  // Escritura RF-06 atraviesa Metricas -> Auditoria -> Repo preservando responsable
  const creado = await fachada.registrarDocente(
    {
      tipoIdentificacion: 'Cedula',
      numeroIdentificacion: '1713175071',
      nombres: 'Sofía',
      apellidos: 'Almeida',
      correo: 'sofia.almeida@cepeige.org',
      areaConocimiento: 'Hidrología',
    },
    'academica@cepeige.org'
  );
  assert.equal(creado.statusCode, 201);

  const eventoCrear = eventosAuditoria.find((e) => e.accion === 'CREAR_DOCENTE');
  assert.ok(eventoCrear, 'AuditoriaDocenteDecorador debe auditar aunque esté envuelto por Metricas');
  assert.equal(eventoCrear.usuarioResponsable, 'academica@cepeige.org');

  // Lectura RF-07 atraviesa Metricas -> Auditoria -> Repo
  const consulta = await fachada.consultarDocentes({ busqueda: 'Hidrología' });
  assert.equal(consulta.total, 1);
  assert.equal(repoDecorado.obtenerMetricasConsultas().totalConsultasListado, 1);

  // Baja lógica RF-33 atraviesa ambos decoradores preservando valorAnterior y responsable
  const baja = await fachada.eliminarDocente('1713175071', 'academica@cepeige.org');
  assert.equal(baja.statusCode, 200);
  const eventoBaja = eventosAuditoria.find((e) => e.accion === 'ELIMINAR_DOCENTE_LOGICO');
  assert.ok(eventoBaja);
  assert.equal(eventoBaja.usuarioResponsable, 'academica@cepeige.org');
  assert.equal(eventoBaja.valorAnterior.estado, 'Activo');
  assert.equal(eventoBaja.valorNuevo.estado, 'Inactivo');
});

test('SQL RepositorioDocente.buscar soporta criterio busqueda (nombres, apellidos y área) combinado con identificación y estado', async () => {
  let sqlCapturado = '';
  let paramsCapturados = [];

  const repo = new RepositorioDocente({
    async query(sql, params) {
      sqlCapturado = sql;
      paramsCapturados = params;
      return { rows: [] };
    },
  });

  await repo.buscar({
    identificacion: '1710',
    busqueda: 'María SIG',
    estado: 'Activo',
  });

  assert.ok(sqlCapturado.includes('numero_identificacion ILIKE $1'));
  assert.ok(sqlCapturado.includes('area_conocimiento ILIKE $2'));
  assert.ok(sqlCapturado.includes('area_conocimiento ILIKE $3'));
  assert.ok(sqlCapturado.includes('estado = $4'));
  assert.deepEqual(paramsCapturados, ['%1710%', '%María%', '%SIG%', 'Activo']);
});

test('Integración HTTP Express: GET /api/docentes, GET /api/docentes/:id integrados con RF-06, RF-33, FMT-01 y hook Editar Turno 6', async () => {
  const servicioHash = new ServicioHash();
  const hashAcad = await servicioHash.generarHash('Acad#2026');
  const hashPart = await servicioHash.generarHash('Part#2026');

  const usuarios = new Map([
    [
      'academica@cepeige.org',
      new Usuario({
        id: 1,
        correo: 'academica@cepeige.org',
        contrasenaHash: hashAcad,
        perfil: 'Jefa Académica',
        estado: 'Activo',
      }),
    ],
    [
      'participante@cepeige.org',
      new Usuario({
        id: 2,
        correo: 'participante@cepeige.org',
        contrasenaHash: hashPart,
        perfil: 'Participante',
        estado: 'Activo',
      }),
    ],
  ]);
  const sesiones = new Map();
  const repoAuthMem = {
    async buscarPorCorreo(c) {
      const u = usuarios.get(String(c || '').toLowerCase());
      return u ? new Usuario({ ...u }) : null;
    },
    async crearSesion(s) {
      const copia = new Sesion({ ...s });
      sesiones.set(copia.idSesion, copia);
      return copia;
    },
    async buscarSesionPorId(id) {
      const s = sesiones.get(id);
      return s ? new Sesion({ ...s }) : null;
    },
    async restablecerIntentosFallidos(u) {
      return u;
    },
  };

  const authFachada = new AutenticacionFachada({ repositorio: repoAuthMem, servicioHash });
  const { fachada: docentesFachada } = crearEntornoRF07();

  const app = crearApp({
    authRouter: crearAuthRouter(authFachada),
    docentesRouter: crearDocentesRouter(docentesFachada, { authFachada }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Verificar docentes.html y docentes.js contienen consulta, detalle y hook Editar para Turno 6
    const htmlRes = await fetch(`${baseUrl}/docentes.html`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('form-filtros-docentes'));
    assert.ok(html.includes('tabla-docentes'));
    assert.ok(html.includes('modal-detalle-docente'));

    const jsRes = await fetch(`${baseUrl}/js/docentes.js`);
    assert.equal(jsRes.status, 200);
    const js = await jsRes.text();
    assert.ok(js.includes('abrirModalEditarDocente'));
    assert.ok(js.includes('abrirModalEliminarDocente'));
    assert.ok(js.includes('/api/docentes'));

    // 2. GET sin sesión -> 401
    const sinSesion = await fetch(`${baseUrl}/api/docentes`);
    assert.equal(sinSesion.status, 401);

    // 3. Participante -> 403 (FMT-01)
    const loginPart = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'participante@cepeige.org', contrasena: 'Part#2026' }),
      })
    ).json();

    const prohibido = await fetch(`${baseUrl}/api/docentes`, {
      headers: { 'x-sesion-id': loginPart.sesion.idSesion },
    });
    assert.equal(prohibido.status, 403);

    // 4. Jefa Académica -> acceso autorizado
    const loginAcad = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'academica@cepeige.org', contrasena: 'Acad#2026' }),
      })
    ).json();
    const headersAcad = {
      'Content-Type': 'application/json',
      'x-sesion-id': loginAcad.sesion.idSesion,
    };

    // 5. CA-01: GET /api/docentes sin filtros devuelve los 3 docentes semilla
    const listado1Res = await fetch(`${baseUrl}/api/docentes`, { headers: headersAcad });
    assert.equal(listado1Res.status, 200);
    const listado1 = await listado1Res.json();
    assert.equal(listado1.total, 3);

    // 6. Integración con RF-06: Registrar nuevo docente y verificar que aparece en GET /api/docentes
    const crearRes = await fetch(`${baseUrl}/api/docentes`, {
      method: 'POST',
      headers: headersAcad,
      body: JSON.stringify({
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '1713175071',
        nombres: 'Camila Salomé',
        apellidos: 'Bohórquez Alava',
        correo: 'camila.docente@cepeige.org',
        telefono: '+593994445566',
        areaConocimiento: 'Geomática Aplicada',
      }),
    });
    assert.equal(crearRes.status, 201);

    const filtroNuevoRes = await fetch(
      `${baseUrl}/api/docentes?busqueda=Geom%C3%A1tica&estado=Activo`,
      { headers: headersAcad }
    );
    assert.equal(filtroNuevoRes.status, 200);
    const filtroNuevo = await filtroNuevoRes.json();
    assert.equal(filtroNuevo.total, 1);
    assert.equal(filtroNuevo.docentes[0].numeroIdentificacion, '1713175071');

    // 7. CA-04: GET /api/docentes/1710034065 devuelve detalle + historial
    const detalleRes = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      headers: headersAcad,
    });
    assert.equal(detalleRes.status, 200);
    const detalle = await detalleRes.json();
    assert.equal(detalle.docente.correo, 'maria.paredes@cepeige.org');
    assert.equal(detalle.asignaciones.length, 2);

    // 8. Integración con RF-33: Dar de baja lógica y confirmar con GET /api/docentes?estado=Inactivo
    const bajaRes = await fetch(`${baseUrl}/api/docentes/1713175071`, {
      method: 'DELETE',
      headers: headersAcad,
    });
    assert.equal(bajaRes.status, 200);

    const detalleBajaRes = await fetch(`${baseUrl}/api/docentes/1713175071`, {
      headers: headersAcad,
    });
    assert.equal(detalleBajaRes.status, 200);
    const detalleBaja = await detalleBajaRes.json();
    assert.equal(detalleBaja.docente.estado, 'Inactivo');

    // 9. Estado inválido en query -> 400
    const estadoMaloRes = await fetch(`${baseUrl}/api/docentes?estado=Borrador`, {
      headers: headersAcad,
    });
    assert.equal(estadoMaloRes.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
