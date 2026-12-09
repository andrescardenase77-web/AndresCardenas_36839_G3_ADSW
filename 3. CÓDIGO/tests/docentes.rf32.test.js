/**
 * Suite de pruebas unitarias y de integración para Sprint 2 — Turno 6 (Steven Daniel Benalcázar Paspuel):
 *  - SCRUM-14 / RF-32: Actualizar información del docente (SCRUM-47..SCRUM-50)
 *  - Subsistema DetectorCambiosDocente (protección de campos inmutables + detección de sin cambios)
 *  - Reutilización de ValidadorDocente (FMT-03/FMT-05) dentro de GestionDocentesFachada (Patrón Fachada)
 *  - Patrón Decorador apilado:
 *      MetricasConsultaDocenteDecorador -> AuditoriaDocenteDecorador -> RepositorioDocente (RNF-11)
 *  - Criterios de aceptación CA-01, CA-02, CA-03, CA-04, atomicidad RNF-10 y control FMT-01
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Docente = require('../src/modulos/docentes/modelo/Docente');
const AsignacionDocente = require('../src/modulos/docentes/modelo/AsignacionDocente');
const DetectorCambiosDocente = require('../src/modulos/docentes/logica/DetectorCambiosDocente');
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

class RepositorioDocenteMemoriaRF32 {
  constructor(
    docentesIniciales = [],
    asignacionesIniciales = [],
    { fallarAlActualizar = false } = {}
  ) {
    this.docentes = new Map();
    this.asignaciones = [];
    this.fallarAlActualizar = fallarAlActualizar;
    this.llamadasActualizar = 0;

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
    let lista = Array.from(this.docentes.values());
    if (criterios.identificacion) {
      const q = String(criterios.identificacion).trim().toLowerCase();
      lista = lista.filter((d) => d.numeroIdentificacion.toLowerCase().includes(q));
    }
    if (criterios.busqueda) {
      const terminos = String(criterios.busqueda).trim().toLowerCase().split(/\s+/).filter(Boolean);
      lista = lista.filter((d) => {
        const campos = [d.nombres.toLowerCase(), d.apellidos.toLowerCase(), d.areaConocimiento.toLowerCase()];
        return terminos.every((t) => campos.some((c) => c.includes(t)));
      });
    }
    if (criterios.estado) {
      lista = lista.filter((d) => d.estado === criterios.estado);
    }
    return lista.map((d) => new Docente({ ...d }));
  }

  async actualizar(docente) {
    this.llamadasActualizar += 1;
    if (this.fallarAlActualizar) {
      throw new Error('Fallo simulado de almacenamiento en UPDATE docentes');
    }
    const clave = String(docente.numeroIdentificacion || '').trim().toLowerCase();
    const actual = this.docentes.get(clave);
    if (!actual) return null;

    // Simula exactamente RepositorioDocente.actualizar: solo campos editables
    const actualizado = new Docente({
      tipoIdentificacion: actual.tipoIdentificacion,
      numeroIdentificacion: actual.numeroIdentificacion,
      nombres: docente.nombres,
      apellidos: docente.apellidos,
      correo: docente.correo,
      telefono: docente.telefono,
      areaConocimiento: docente.areaConocimiento,
      estado: actual.estado,
      creadoEn: actual.creadoEn,
      actualizadoEn: new Date(),
    });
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
    const clave = String(identificacion || '').trim().toLowerCase();
    return this.asignaciones
      .filter((a) => a.docenteIdentificacion.toLowerCase() === clave)
      .map((a) => new AsignacionDocente({ ...a }));
  }
}

const DOCENTES_BASE = [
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
    estado: 'Inactivo',
  },
];

const ASIGNACIONES_BASE = [
  {
    id: 1,
    docenteIdentificacion: '1710034065',
    curso: 'SIG Aplicado a Ordenamiento Territorial',
    fechaAsignacion: '2026-09-15',
    estado: 'EnEjecucion',
  },
  {
    id: 2,
    docenteIdentificacion: '1710034065',
    curso: 'Cartografía Temática 2025',
    fechaAsignacion: '2025-05-10',
    estado: 'Finalizado',
  },
];

function crearEntornoRF32({
  docentesIniciales = DOCENTES_BASE,
  asignacionesIniciales = ASIGNACIONES_BASE,
  fallarAlActualizar = false,
} = {}) {
  const eventosAuditoria = [];
  const repoBase = new RepositorioDocenteMemoriaRF32(docentesIniciales, asignacionesIniciales, {
    fallarAlActualizar,
  });
  const auditor = new AuditoriaDocenteDecorador(repoBase, {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  });
  const metricas = new MetricasConsultaDocenteDecorador(auditor);
  const fachada = new GestionDocentesFachada({ repositorio: metricas });

  return { fachada, repoBase, auditor, metricas, eventosAuditoria };
}

test('SCRUM-49: DetectorCambiosDocente valida campos inmutables y detecta ausencia de cambios reales', () => {
  const detector = new DetectorCambiosDocente();
  const actual = new Docente(DOCENTES_BASE[0]);

  // Sin campos inmutables -> válido
  const ok = detector.validarCamposInmutables(
    {
      nombres: 'María Elena',
      apellidos: 'Paredes Villalba',
      correo: 'maria.paredes@cepeige.org',
      telefono: '+593991234567',
      areaConocimiento: 'SIG Avanzado',
    },
    actual
  );
  assert.equal(ok.valido, true);

  // Intento de alterar tipoIdentificacion, numeroIdentificacion, estado y asignaciones -> rechazado
  const rechazo = detector.validarCamposInmutables(
    {
      tipoIdentificacion: 'Pasaporte',
      numeroIdentificacion: 'AB123456',
      estado: 'Inactivo',
      asignaciones: [],
      nombres: 'María Fernanda',
    },
    actual
  );
  assert.equal(rechazo.valido, false);
  assert.equal(rechazo.codigo, 'MODIFICACION_CAMPOS_INMUTABLES');
  assert.deepEqual(rechazo.camposBloqueados, [
    'tipoIdentificacion',
    'numeroIdentificacion',
    'estado',
    'asignaciones',
  ]);

  // Detección de sin cambios (incluso con espacios extra o mayúsculas en correo)
  const sinCambios = detector.detectarCambios(actual, {
    nombres: '  María   Fernanda ',
    apellidos: 'Paredes Villalba',
    correo: 'MARIA.PAREDES@CEPEIGE.ORG',
    telefono: '+593991234567',
    areaConocimiento: 'Sistemas de Información Geográfica (SIG)',
  });
  assert.equal(sinCambios.hayCambios, false);
  assert.deepEqual(sinCambios.camposModificados, []);

  // Detección de cambios reales
  const conCambios = detector.detectarCambios(actual, {
    nombres: 'María Fernanda',
    apellidos: 'Paredes Villalba',
    correo: 'maria.paredes@cepeige.org',
    telefono: null,
    areaConocimiento: 'Teledetección y SIG',
  });
  assert.equal(conCambios.hayCambios, true);
  assert.deepEqual(conCambios.camposModificados, ['telefono', 'areaConocimiento']);
});

test('RF-32 CA-01: Actualización correcta conserva identificación, estado e historial de asignaciones y audita valorAnterior/valorNuevo', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoRF32();

  const res = await fachada.actualizarDocente(
    '1710034065',
    {
      nombres: 'María Elena',
      apellidos: 'Paredes Villalba',
      correo: 'MARIA.ELENA@CEPEIGE.ORG',
      telefono: '+593987654321',
      areaConocimiento: 'Teledetección y SIG Aplicado',
    },
    'academica@cepeige.org'
  );

  assert.equal(res.exito, true);
  assert.equal(res.sinCambios, false);
  assert.equal(res.statusCode, 200);
  assert.equal(res.codigo, 'DOCENTE_ACTUALIZADO');
  assert.equal(res.docente.tipoIdentificacion, 'Cedula');
  assert.equal(res.docente.numeroIdentificacion, '1710034065');
  assert.equal(res.docente.estado, 'Activo');
  assert.equal(res.docente.nombres, 'María Elena');
  assert.equal(res.docente.correo, 'maria.elena@cepeige.org');
  assert.equal(res.docente.telefono, '+593987654321');
  assert.equal(res.docente.areaConocimiento, 'Teledetección y SIG Aplicado');

  // Historial de asignaciones completamente preservado
  const historial = await repoBase.consultarHistorialAsignaciones('1710034065');
  assert.equal(historial.length, 2);
  assert.equal(historial[0].curso, 'SIG Aplicado a Ordenamiento Territorial');

  // Auditoría transparente vía AuditoriaDocenteDecorador (RNF-11)
  const evento = eventosAuditoria.find((e) => e.accion === 'ACTUALIZAR_DOCENTE');
  assert.ok(evento, 'Debe registrarse evento ACTUALIZAR_DOCENTE');
  assert.equal(evento.usuarioResponsable, 'academica@cepeige.org');
  assert.equal(evento.registroId, '1710034065');
  assert.ok(evento.fechaHora);
  assert.equal(evento.valorAnterior.nombres, 'María Fernanda');
  assert.equal(evento.valorAnterior.correo, 'maria.paredes@cepeige.org');
  assert.equal(evento.valorNuevo.nombres, 'María Elena');
  assert.equal(evento.valorNuevo.correo, 'maria.elena@cepeige.org');
});

test('RF-32 CA-02: Rechaza explícitamente intentos de modificar identificación, estado o asignaciones conservando intactos los datos', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoRF32();

  // Intento de alterar número de identificación y estado
  const resIdEstado = await fachada.actualizarDocente(
    '1710034065',
    {
      tipoIdentificacion: 'Pasaporte',
      numeroIdentificacion: 'EC998877',
      estado: 'Inactivo',
      nombres: 'María Elena',
      apellidos: 'Paredes Villalba',
      correo: 'maria.paredes@cepeige.org',
      areaConocimiento: 'SIG',
    },
    'academica@cepeige.org'
  );

  assert.equal(resIdEstado.exito, false);
  assert.equal(resIdEstado.statusCode, 400);
  assert.equal(resIdEstado.codigo, 'MODIFICACION_CAMPOS_INMUTABLES');
  assert.ok(resIdEstado.camposBloqueados.includes('tipoIdentificacion'));
  assert.ok(resIdEstado.camposBloqueados.includes('numeroIdentificacion'));
  assert.ok(resIdEstado.camposBloqueados.includes('estado'));
  assert.equal(repoBase.llamadasActualizar, 0);

  // Intento de alterar asignaciones
  const resAsig = await fachada.actualizarDocente(
    '1710034065',
    {
      nombres: 'María Elena',
      apellidos: 'Paredes Villalba',
      correo: 'maria.paredes@cepeige.org',
      areaConocimiento: 'SIG',
      asignaciones: [],
    },
    'academica@cepeige.org'
  );
  assert.equal(resAsig.exito, false);
  assert.equal(resAsig.statusCode, 400);
  assert.equal(resAsig.codigo, 'MODIFICACION_CAMPOS_INMUTABLES');
  assert.deepEqual(resAsig.camposBloqueados, ['asignaciones']);

  // Confirmar datos e historial intactos en BD
  const intacto = await repoBase.buscarPorIdentificacion('1710034065');
  assert.equal(intacto.tipoIdentificacion, 'Cedula');
  assert.equal(intacto.numeroIdentificacion, '1710034065');
  assert.equal(intacto.estado, 'Activo');
  assert.equal(intacto.nombres, 'María Fernanda');
  assert.equal((await repoBase.consultarHistorialAsignaciones('1710034065')).length, 2);

  assert.ok(
    eventosAuditoria.some(
      (e) => e.accion === 'ACTUALIZACION_DOCENTE_CAMPOS_INMUTABLES' && e.resultado === 'Bloqueado'
    )
  );
});

test('RF-32 CA-03: Impide correo duplicado de otro docente, pero permite conservar el propio correo del docente', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoRF32();

  // 1. Intentar asignar correo de Carlos (0926687856) a María (1710034065) -> 409
  const resDup = await fachada.actualizarDocente(
    '1710034065',
    {
      nombres: 'María Fernanda',
      apellidos: 'Paredes Villalba',
      correo: 'CARLOS.MENDOZA@CEPEIGE.ORG',
      telefono: '+593991234567',
      areaConocimiento: 'SIG',
    },
    'academica@cepeige.org'
  );

  assert.equal(resDup.exito, false);
  assert.equal(resDup.statusCode, 409);
  assert.equal(resDup.codigo, 'CORREO_DUPLICADO');
  assert.ok(resDup.erroresCampos.correo);
  assert.equal(repoBase.llamadasActualizar, 0);
  assert.ok(
    eventosAuditoria.some((e) => e.accion === 'ACTUALIZACION_DOCENTE_CORREO_DUPLICADO')
  );

  // 2. Conservar el propio correo cambiando otro campo -> 200 permitido
  const resPropio = await fachada.actualizarDocente(
    '1710034065',
    {
      nombres: 'María Fernanda',
      apellidos: 'Paredes Villalba',
      correo: 'MARIA.PAREDES@CEPEIGE.ORG',
      telefono: '+593991234567',
      areaConocimiento: 'Geomática y SIG',
    },
    'academica@cepeige.org'
  );

  assert.equal(resPropio.exito, true);
  assert.equal(resPropio.statusCode, 200);
  assert.equal(resPropio.docente.correo, 'maria.paredes@cepeige.org');
  assert.equal(resPropio.docente.areaConocimiento, 'Geomática y SIG');
});

test('RF-32 CA-04: Detecta "No existen cambios para guardar." sin actualizar ni auditar, y garantiza integridad ante error de almacenamiento (RNF-10)', async () => {
  // Parte A: Caso alternativo sin cambios
  const entornoSinCambios = crearEntornoRF32();
  const resSinCambios = await entornoSinCambios.fachada.actualizarDocente(
    '1710034065',
    {
      nombres: 'María Fernanda',
      apellidos: 'Paredes Villalba',
      correo: 'MARIA.PAREDES@CEPEIGE.ORG',
      telefono: '+593991234567',
      areaConocimiento: 'Sistemas de Información Geográfica (SIG)',
    },
    'academica@cepeige.org'
  );

  assert.equal(resSinCambios.exito, true);
  assert.equal(resSinCambios.sinCambios, true);
  assert.equal(resSinCambios.statusCode, 200);
  assert.equal(resSinCambios.codigo, 'SIN_CAMBIOS_DOCENTE');
  assert.match(resSinCambios.mensaje, /No existen cambios para guardar/i);
  assert.equal(entornoSinCambios.repoBase.llamadasActualizar, 0);
  assert.equal(entornoSinCambios.eventosAuditoria.length, 0);

  // Parte B: Error de almacenamiento -> conserva íntegros los datos anteriores y audita error
  const entornoError = crearEntornoRF32({ fallarAlActualizar: true });
  const resError = await entornoError.fachada.actualizarDocente(
    '1710034065',
    {
      nombres: 'María Modificada',
      apellidos: 'Paredes Villalba',
      correo: 'maria.modificada@cepeige.org',
      telefono: '+593990000000',
      areaConocimiento: 'Geodesia',
    },
    'academica@cepeige.org'
  );

  assert.equal(resError.exito, false);
  assert.equal(resError.statusCode, 500);
  assert.equal(resError.codigo, 'ERROR_ACTUALIZACION_DOCENTE');

  const datosConservados = await entornoError.repoBase.buscarPorIdentificacion('1710034065');
  assert.equal(datosConservados.nombres, 'María Fernanda');
  assert.equal(datosConservados.correo, 'maria.paredes@cepeige.org');
  assert.equal(datosConservados.areaConocimiento, 'Sistemas de Información Geográfica (SIG)');
  assert.ok(
    entornoError.eventosAuditoria.some(
      (e) => e.accion === 'ERROR_ACTUALIZAR_DOCENTE' && e.resultado === 'Error'
    )
  );
});

test('RF-32 Validaciones FMT-03/FMT-05 y docente inexistente (400 / 404)', async () => {
  const { fachada } = crearEntornoRF32();

  const resInexistente = await fachada.actualizarDocente(
    '9999999999',
    {
      nombres: 'Juan',
      apellidos: 'Pérez',
      correo: 'juan@cepeige.org',
      areaConocimiento: 'SIG',
    },
    'academica@cepeige.org'
  );
  assert.equal(resInexistente.exito, false);
  assert.equal(resInexistente.statusCode, 404);
  assert.equal(resInexistente.codigo, 'DOCENTE_NO_ENCONTRADO');

  const resInvalido = await fachada.actualizarDocente(
    '1710034065',
    {
      nombres: '',
      apellidos: '12345',
      correo: 'correo-invalido',
      telefono: 'abc',
      areaConocimiento: '',
    },
    'academica@cepeige.org'
  );
  assert.equal(resInvalido.exito, false);
  assert.equal(resInvalido.statusCode, 400);
  assert.ok(resInvalido.erroresCampos.nombres);
  assert.ok(resInvalido.erroresCampos.apellidos);
  assert.ok(resInvalido.erroresCampos.correo);
  assert.ok(resInvalido.erroresCampos.telefono);
  assert.ok(resInvalido.erroresCampos.areaConocimiento);
});

test('RNF-10 (PostgreSQL): RepositorioDocente.actualizar ejecuta BEGIN/ROLLBACK al fallar UPDATE', async () => {
  const sentencias = [];
  let liberado = false;

  const clienteBDMock = {
    async getClient() {
      return {
        async query(sql) {
          const cmd = sql.trim().split(/\s+/)[0].toUpperCase();
          sentencias.push(cmd);
          if (cmd === 'UPDATE') {
            throw new Error('Error simulado en UPDATE PostgreSQL');
          }
          return { rows: [], rowCount: 0 };
        },
        release() {
          liberado = true;
        },
      };
    },
  };

  const repo = new RepositorioDocente(clienteBDMock);
  await assert.rejects(
    () => repo.actualizar(new Docente(DOCENTES_BASE[0])),
    /Error simulado en UPDATE PostgreSQL/
  );
  assert.deepEqual(sentencias, ['BEGIN', 'UPDATE', 'ROLLBACK']);
  assert.equal(liberado, true);
});

test('Integración HTTP Express: /docentes.html (modal edición readonly/disabled), PUT /api/docentes/:id (RF-32) y control FMT-01', async () => {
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
  const { fachada: docentesFachada, eventosAuditoria } = crearEntornoRF32();

  const app = crearApp({
    authRouter: crearAuthRouter(authFachada),
    docentesRouter: crearDocentesRouter(docentesFachada, { authFachada }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Verificar modal de edición y campos readonly/disabled en docentes.html y docentes.js
    const html = await (await fetch(`${baseUrl}/docentes.html`)).text();
    assert.ok(html.includes('form-editar-docente'));
    assert.ok(html.includes('editar-tipo-identificacion'));
    assert.ok(html.includes('editar-numero-identificacion'));
    assert.ok(html.includes('editar-estado'));
    assert.ok(html.includes('readonly'));
    assert.ok(html.includes('disabled'));

    const js = await (await fetch(`${baseUrl}/js/docentes.js`)).text();
    assert.ok(js.includes('window.abrirModalEditarDocente'));
    assert.ok(js.includes('sic:docente-actualizado'));

    // 2. PUT sin sesión -> 401
    const sinSesion = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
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

    const prohibido = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-sesion-id': loginPart.sesion.idSesion,
      },
      body: JSON.stringify({}),
    });
    assert.equal(prohibido.status, 403);

    // 4. Jefa Académica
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

    // 5. CA-04 Sin cambios -> 200 SIN_CAMBIOS_DOCENTE
    const resSinCambios = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      method: 'PUT',
      headers: headersAcad,
      body: JSON.stringify({
        nombres: 'María Fernanda',
        apellidos: 'Paredes Villalba',
        correo: 'maria.paredes@cepeige.org',
        telefono: '+593991234567',
        areaConocimiento: 'Sistemas de Información Geográfica (SIG)',
      }),
    });
    assert.equal(resSinCambios.status, 200);
    const bodySinCambios = await resSinCambios.json();
    assert.equal(bodySinCambios.sinCambios, true);
    assert.match(bodySinCambios.mensaje, /No existen cambios para guardar/i);

    // 6. CA-02 Intento de cambiar estado -> 400
    const resInmutable = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      method: 'PUT',
      headers: headersAcad,
      body: JSON.stringify({
        estado: 'Inactivo',
        nombres: 'María Fernanda',
        apellidos: 'Paredes Villalba',
        correo: 'maria.paredes@cepeige.org',
        areaConocimiento: 'SIG',
      }),
    });
    assert.equal(resInmutable.status, 400);
    assert.equal((await resInmutable.json()).codigo, 'MODIFICACION_CAMPOS_INMUTABLES');

    // 7. CA-03 Correo duplicado de otro docente -> 409
    const resDup = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      method: 'PUT',
      headers: headersAcad,
      body: JSON.stringify({
        nombres: 'María Fernanda',
        apellidos: 'Paredes Villalba',
        correo: 'carlos.mendoza@cepeige.org',
        areaConocimiento: 'SIG',
      }),
    });
    assert.equal(resDup.status, 409);
    assert.equal((await resDup.json()).codigo, 'CORREO_DUPLICADO');

    // 8. CA-01 Actualización exitosa incluso sobre docente Inactivo (conservando estado Inactivo)
    const resOk = await fetch(`${baseUrl}/api/docentes/0926687856`, {
      method: 'PUT',
      headers: headersAcad,
      body: JSON.stringify({
        nombres: 'Carlos Alberto',
        apellidos: 'Mendoza Cruz',
        correo: 'carlos.mendoza@cepeige.org',
        telefono: '+593998887766',
        areaConocimiento: 'Cartografía Digital y Geodesia',
      }),
    });
    assert.equal(resOk.status, 200);
    const bodyOk = await resOk.json();
    assert.equal(bodyOk.exito, true);
    assert.equal(bodyOk.docente.nombres, 'Carlos Alberto');
    assert.equal(bodyOk.docente.estado, 'Inactivo');
    assert.equal(bodyOk.docente.numeroIdentificacion, '0926687856');

    assert.ok(
      eventosAuditoria.some(
        (e) =>
          e.accion === 'ACTUALIZAR_DOCENTE' &&
          e.registroId === '0926687856' &&
          e.valorAnterior.nombres === 'Carlos Andrés' &&
          e.valorNuevo.nombres === 'Carlos Alberto'
      )
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
