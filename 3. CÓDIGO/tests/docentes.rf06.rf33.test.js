/**
 * Suite de pruebas unitarias y de integración para Sprint 2 — Turno 4 (Andrés Cárdenas):
 *  - SCRUM-12 / RF-06: Registrar docente (CA-01..CA-04, FMT-03, FMT-05, RNF-02, RNF-09, RNF-10, RNF-11)
 *  - SCRUM-15 / RF-33: Eliminar docente — baja lógica (CA-01..CA-04, RNF-08, RNF-10, RNF-11)
 *  - Patrones obligatorios: Fachada (`GestionDocentesFachada`) y Decorador (`AuditoriaDocenteDecorador`)
 *  - Integración HTTP Express con control de acceso FMT-01 (`Jefa Académica`) sin romper Sprint 1
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const Docente = require('../src/modulos/docentes/modelo/Docente');
const AsignacionDocente = require('../src/modulos/docentes/modelo/AsignacionDocente');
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

/**
 * Repositorio de docentes en memoria compatible con el contrato de `RepositorioDocente`.
 */
class RepositorioDocenteMemoria {
  constructor(
    docentesIniciales = [],
    asignacionesIniciales = [],
    { fallarAlGuardar = false, fallarAlCambiarEstado = false } = {}
  ) {
    this.docentes = new Map();
    this.asignaciones = [];
    this.fallarAlGuardar = fallarAlGuardar;
    this.fallarAlCambiarEstado = fallarAlCambiarEstado;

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
    if (this.fallarAlGuardar) {
      throw new Error('Fallo simulado de almacenamiento en tabla docentes');
    }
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
    if (criterios.estado) {
      lista = lista.filter((d) => d.estado === criterios.estado);
    }
    if (criterios.identificacion) {
      const q = criterios.identificacion.toLowerCase();
      lista = lista.filter((d) => d.numeroIdentificacion.toLowerCase().includes(q));
    }
    return lista.map((d) => new Docente({ ...d }));
  }

  async actualizar(docente) {
    const clave = docente.numeroIdentificacion.toLowerCase();
    const actual = this.docentes.get(clave);
    if (!actual) return null;
    const actualizado = new Docente({
      ...actual,
      nombres: docente.nombres,
      apellidos: docente.apellidos,
      correo: docente.correo,
      telefono: docente.telefono,
      areaConocimiento: docente.areaConocimiento,
      actualizadoEn: new Date(),
    });
    this.docentes.set(clave, actualizado);
    return new Docente({ ...actualizado });
  }

  async cambiarEstado(identificacion, estado) {
    if (this.fallarAlCambiarEstado) {
      throw new Error('Fallo simulado de almacenamiento al cambiar estado del docente');
    }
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

function crearEntornoDocentes({
  docentesIniciales = [],
  asignacionesIniciales = [],
  fallarAlGuardar = false,
  fallarAlCambiarEstado = false,
} = {}) {
  const eventosAuditoria = [];
  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };

  const repoBase = new RepositorioDocenteMemoria(docentesIniciales, asignacionesIniciales, {
    fallarAlGuardar,
    fallarAlCambiarEstado,
  });
  const repoDecorado = new AuditoriaDocenteDecorador(repoBase, registradorAuditoria);
  const fachada = new GestionDocentesFachada({ repositorio: repoDecorado });

  return { fachada, repoBase, repoDecorado, eventosAuditoria };
}

test('FMT-03 / FMT-05: ValidadorDocente valida cédula ecuatoriana oficial (Módulo 10), pasaporte, correo y teléfono opcional', () => {
  const validador = new ValidadorDocente();

  // Cédulas ecuatorianas válidas conocidas
  assert.equal(validador.validarCedulaEcuatoriana('1710034065'), true);
  assert.equal(validador.validarCedulaEcuatoriana('0926687856'), true);
  assert.equal(validador.validarCedulaEcuatoriana('1713175071'), true);

  // Cédulas inválidas: dígito verificador incorrecto, provincia fuera de rango, tercer dígito >= 6, longitud incorrecta
  assert.equal(validador.validarCedulaEcuatoriana('1710034064'), false);
  assert.equal(validador.validarCedulaEcuatoriana('0010034065'), false);
  assert.equal(validador.validarCedulaEcuatoriana('2510034065'), false);
  assert.equal(validador.validarCedulaEcuatoriana('1760034065'), false);
  assert.equal(validador.validarCedulaEcuatoriana('171003406'), false);
  assert.equal(validador.validarCedulaEcuatoriana('171003406A'), false);

  // Pasaporte 5-20 alfanumérico
  assert.equal(validador.validarPasaporte('AB123456'), true);
  assert.equal(validador.validarPasaporte('A1234'), true);
  assert.equal(validador.validarPasaporte('A123'), false);
  assert.equal(validador.validarPasaporte('AB-12345'), false);

  // Teléfono opcional: vacío válido, 7-15 dígitos con o sin '+' válido, inválido rechazado
  assert.equal(validador.validarTelefono(null), true);
  assert.equal(validador.validarTelefono(''), true);
  assert.equal(validador.validarTelefono('+593991234567'), true);
  assert.equal(validador.validarTelefono('022555123'), true);
  assert.equal(validador.validarTelefono('123456'), false);
  assert.equal(validador.validarTelefono('+59399ABC123'), false);

  // Correo FMT-03 normalizado en minúsculas
  const resValido = validador.validarDatosRegistro({
    tipoIdentificacion: 'Cédula',
    numeroIdentificacion: '1710034065',
    nombres: 'María   Fernanda',
    apellidos: 'Paredes Villalba',
    correo: '  MARIA.PAREDES@CEPEIGE.ORG ',
    telefono: '+593991234567',
    areaConocimiento: 'Sistemas de Información Geográfica (SIG)',
  });
  assert.equal(resValido.valido, true);
  assert.equal(resValido.datosNormalizados.tipoIdentificacion, 'Cedula');
  assert.equal(resValido.datosNormalizados.nombres, 'María Fernanda');
  assert.equal(resValido.datosNormalizados.correo, 'maria.paredes@cepeige.org');
});

test('RF-06 CA-01: Registrar docente con cédula y pasaporte guarda estado Activo y audita CREAR_DOCENTE', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoDocentes();

  const resCedula = await fachada.registrarDocente(
    {
      tipoIdentificacion: 'Cedula',
      numeroIdentificacion: '1710034065',
      nombres: 'Carlos Andrés',
      apellidos: 'Mendoza Cruz',
      correo: 'Carlos.Mendoza@cepeige.org',
      telefono: '+593987654321',
      areaConocimiento: 'Cartografía Digital',
    },
    'academica@cepeige.org'
  );

  assert.equal(resCedula.exito, true);
  assert.equal(resCedula.statusCode, 201);
  assert.equal(resCedula.codigo, 'DOCENTE_REGISTRADO');
  assert.equal(resCedula.docente.estado, 'Activo');
  assert.equal(resCedula.docente.correo, 'carlos.mendoza@cepeige.org');

  // Registro con pasaporte y teléfono opcional omitido
  const resPasaporte = await fachada.registrarDocente(
    {
      tipoIdentificacion: 'Pasaporte',
      numeroIdentificacion: 'ec987654',
      nombres: 'Lucía',
      apellidos: 'Gómez',
      correo: 'lucia.gomez@cepeige.org',
      telefono: '',
      areaConocimiento: 'Teledetección Aplicada',
    },
    'academica@cepeige.org'
  );

  assert.equal(resPasaporte.exito, true);
  assert.equal(resPasaporte.statusCode, 201);
  assert.equal(resPasaporte.docente.numeroIdentificacion, 'EC987654');
  assert.equal(resPasaporte.docente.telefono, null);
  assert.equal(resPasaporte.docente.estado, 'Activo');

  assert.equal(repoBase.docentes.size, 2);
  assert.equal(eventosAuditoria.length, 2);
  assert.equal(eventosAuditoria[0].accion, 'CREAR_DOCENTE');
  assert.equal(eventosAuditoria[0].usuarioResponsable, 'academica@cepeige.org');
  assert.equal(eventosAuditoria[0].valorAnterior, null);
  assert.equal(eventosAuditoria[0].valorNuevo.estado, 'Activo');
});

test('RF-06 CA-02 y CA-03: Rechaza campos inválidos y duplicidad de identificación/correo sin guardar registros', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoDocentes({
    docentesIniciales: [
      {
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '1710034065',
        nombres: 'Ana',
        apellidos: 'Salazar',
        correo: 'ana.salazar@cepeige.org',
        telefono: null,
        areaConocimiento: 'Geografía Humana',
        estado: 'Activo',
      },
    ],
  });

  // CA-02: Campos vacíos e inválidos
  const resInvalido = await fachada.registrarDocente({
    tipoIdentificacion: 'Cedula',
    numeroIdentificacion: '1710034064', // dígito verificador incorrecto
    nombres: '',
    apellidos: '1234',
    correo: 'correo-invalido',
    telefono: '123',
    areaConocimiento: '',
  });
  assert.equal(resInvalido.exito, false);
  assert.equal(resInvalido.statusCode, 400);
  assert.ok(resInvalido.erroresCampos.numeroIdentificacion);
  assert.ok(resInvalido.erroresCampos.nombres);
  assert.ok(resInvalido.erroresCampos.apellidos);
  assert.ok(resInvalido.erroresCampos.correo);
  assert.ok(resInvalido.erroresCampos.telefono);
  assert.ok(resInvalido.erroresCampos.areaConocimiento);

  // CA-03: Duplicidad de identificación
  const resDupId = await fachada.registrarDocente(
    {
      tipoIdentificacion: 'Cedula',
      numeroIdentificacion: '1710034065',
      nombres: 'Pedro',
      apellidos: 'Vega',
      correo: 'pedro.vega@cepeige.org',
      areaConocimiento: 'Geomática',
    },
    'academica@cepeige.org'
  );
  assert.equal(resDupId.exito, false);
  assert.equal(resDupId.statusCode, 409);
  assert.equal(resDupId.codigo, 'IDENTIFICACION_DUPLICADA');
  assert.ok(resDupId.erroresCampos.numeroIdentificacion);

  // CA-03: Duplicidad de correo (sin importar mayúsculas)
  const resDupCorreo = await fachada.registrarDocente(
    {
      tipoIdentificacion: 'Cedula',
      numeroIdentificacion: '0926687856',
      nombres: 'Pedro',
      apellidos: 'Vega',
      correo: 'ANA.SALAZAR@CEPEIGE.ORG',
      areaConocimiento: 'Geomática',
    },
    'academica@cepeige.org'
  );
  assert.equal(resDupCorreo.exito, false);
  assert.equal(resDupCorreo.statusCode, 409);
  assert.equal(resDupCorreo.codigo, 'CORREO_DUPLICADO');
  assert.ok(resDupCorreo.erroresCampos.correo);

  assert.equal(repoBase.docentes.size, 1, 'No debe insertar duplicados ni registros inválidos');
  assert.ok(eventosAuditoria.some((e) => e.accion === 'REGISTRO_DOCENTE_DUPLICADO'));
});

test('RF-06 CA-04 (RNF-10): Fallo de almacenamiento en registro no guarda datos incompletos y audita ERROR_CREAR_DOCENTE', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoDocentes({
    fallarAlGuardar: true,
  });

  const res = await fachada.registrarDocente(
    {
      tipoIdentificacion: 'Cedula',
      numeroIdentificacion: '1710034065',
      nombres: 'Elena',
      apellidos: 'Torres',
      correo: 'elena.torres@cepeige.org',
      areaConocimiento: 'Ordenamiento Territorial',
    },
    'academica@cepeige.org'
  );

  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 500);
  assert.equal(res.codigo, 'ERROR_REGISTRO_DOCENTE');
  assert.equal(repoBase.docentes.size, 0);
  assert.ok(eventosAuditoria.some((e) => e.accion === 'ERROR_CREAR_DOCENTE' && e.resultado === 'Error'));
});

test('RF-33 CA-01: Baja lógica cambia únicamente el estado a Inactivo, conserva datos e historial Finalizado y audita valorAnterior/valorNuevo', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoDocentes({
    docentesIniciales: [
      {
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '1710034065',
        nombres: 'Roberto',
        apellidos: 'Cevallos',
        correo: 'roberto.cevallos@cepeige.org',
        telefono: '+593991112233',
        areaConocimiento: 'Sensores Remotos',
        estado: 'Activo',
      },
    ],
    asignacionesIniciales: [
      {
        id: 10,
        docenteIdentificacion: '1710034065',
        curso: 'Introducción a QGIS 2025',
        fechaAsignacion: '2025-05-10',
        estado: 'Finalizado',
      },
    ],
  });

  const res = await fachada.eliminarDocente('1710034065', 'academica@cepeige.org');
  assert.equal(res.exito, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.codigo, 'DOCENTE_ELIMINADO');
  assert.equal(res.docente.estado, 'Inactivo');

  // Verificar conservación íntegra de datos e historial de asignaciones
  const guardado = await repoBase.buscarPorIdentificacion('1710034065');
  assert.equal(guardado.estado, 'Inactivo');
  assert.equal(guardado.nombres, 'Roberto');
  assert.equal(guardado.apellidos, 'Cevallos');
  assert.equal(guardado.correo, 'roberto.cevallos@cepeige.org');
  assert.equal(guardado.telefono, '+593991112233');
  assert.equal(guardado.areaConocimiento, 'Sensores Remotos');

  const historial = await repoBase.consultarHistorialAsignaciones('1710034065');
  assert.equal(historial.length, 1);
  assert.equal(historial[0].curso, 'Introducción a QGIS 2025');

  const eventoBaja = eventosAuditoria.find((e) => e.accion === 'ELIMINAR_DOCENTE_LOGICO');
  assert.ok(eventoBaja, 'Debe auditar ELIMINAR_DOCENTE_LOGICO');
  assert.equal(eventoBaja.valorAnterior.estado, 'Activo');
  assert.equal(eventoBaja.valorNuevo.estado, 'Inactivo');
  assert.equal(eventoBaja.usuarioResponsable, 'academica@cepeige.org');
});

test('RF-33 CA-02: Rechaza eliminación si existen asignaciones vigentes (EnEjecucion o Programado) detallando los cursos', async () => {
  const { fachada, repoBase, eventosAuditoria } = crearEntornoDocentes({
    docentesIniciales: [
      {
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '0926687856',
        nombres: 'Patricia',
        apellidos: 'Morales',
        correo: 'patricia.morales@cepeige.org',
        areaConocimiento: 'Análisis Espacial',
        estado: 'Activo',
      },
    ],
    asignacionesIniciales: [
      {
        id: 1,
        docenteIdentificacion: '0926687856',
        curso: 'SIG Avanzado para Gestión de Riesgos',
        fechaAsignacion: '2026-11-01',
        estado: 'EnEjecucion',
      },
      {
        id: 2,
        docenteIdentificacion: '0926687856',
        curso: 'Cartografía Temática 2027',
        fechaAsignacion: '2027-01-15',
        estado: 'Programado',
      },
      {
        id: 3,
        docenteIdentificacion: '0926687856',
        curso: 'Curso Histórico 2024',
        fechaAsignacion: '2024-03-01',
        estado: 'Finalizado',
      },
    ],
  });

  const res = await fachada.eliminarDocente('0926687856', 'academica@cepeige.org');
  assert.equal(res.exito, false);
  assert.equal(res.statusCode, 409);
  assert.equal(res.codigo, 'DOCENTE_CON_ASIGNACIONES_VIGENTES');
  assert.equal(res.asignacionesVigentes.length, 2);
  assert.ok(res.mensaje.includes('SIG Avanzado para Gestión de Riesgos'));
  assert.ok(res.mensaje.includes('Cartografía Temática 2027'));
  assert.ok(!res.mensaje.includes('Curso Histórico 2024'));

  // El docente debe permanecer Activo
  const docenteBD = await repoBase.buscarPorIdentificacion('0926687856');
  assert.equal(docenteBD.estado, 'Activo');
  assert.ok(
    eventosAuditoria.some(
      (e) => e.accion === 'ELIMINACION_DOCENTE_BLOQUEADA_ASIGNACIONES' && e.resultado === 'Bloqueado'
    )
  );
});

test('RF-33 CA-03 y CA-04: Rechaza docente ya Inactivo/inexistente y conserva estado Activo ante fallo de almacenamiento (RNF-10)', async () => {
  // CA-03: Ya inactivo e inexistente
  const entorno1 = crearEntornoDocentes({
    docentesIniciales: [
      {
        tipoIdentificacion: 'Pasaporte',
        numeroIdentificacion: 'AB998877',
        nombres: 'Jorge',
        apellidos: 'Herrera',
        correo: 'jorge.herrera@cepeige.org',
        areaConocimiento: 'Geodesia',
        estado: 'Inactivo',
      },
    ],
  });

  const resYaInactivo = await entorno1.fachada.eliminarDocente('AB998877', 'academica@cepeige.org');
  assert.equal(resYaInactivo.exito, false);
  assert.equal(resYaInactivo.statusCode, 409);
  assert.equal(resYaInactivo.codigo, 'DOCENTE_YA_INACTIVO');
  assert.equal(resYaInactivo.mensaje, 'El docente ya fue eliminado lógicamente.');

  const resInexistente = await entorno1.fachada.eliminarDocente('9999999999', 'academica@cepeige.org');
  assert.equal(resInexistente.exito, false);
  assert.equal(resInexistente.statusCode, 404);
  assert.equal(resInexistente.codigo, 'DOCENTE_NO_ENCONTRADO');

  // CA-04: Fallo de almacenamiento -> conserva estado Activo
  const entorno2 = crearEntornoDocentes({
    docentesIniciales: [
      {
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '1713175071',
        nombres: 'Sofía',
        apellidos: 'Almeida',
        correo: 'sofia.almeida@cepeige.org',
        areaConocimiento: 'Hidrología',
        estado: 'Activo',
      },
    ],
    fallarAlCambiarEstado: true,
  });

  const resFallo = await entorno2.fachada.eliminarDocente('1713175071', 'academica@cepeige.org');
  assert.equal(resFallo.exito, false);
  assert.equal(resFallo.statusCode, 500);
  assert.equal(resFallo.codigo, 'ERROR_ELIMINACION_DOCENTE');

  const sigueActivo = await entorno2.repoBase.buscarPorIdentificacion('1713175071');
  assert.equal(sigueActivo.estado, 'Activo');
  assert.ok(
    entorno2.eventosAuditoria.some((e) => e.accion === 'ERROR_ELIMINAR_DOCENTE' && e.resultado === 'Error')
  );
});

test('RNF-10 (PostgreSQL): RepositorioDocente ejecuta BEGIN/ROLLBACK al fallar guardar o cambiarEstado', async () => {
  const sentencias = [];
  let liberado = false;

  const clienteBDMock = {
    async getClient() {
      return {
        async query(sql) {
          const cmd = sql.trim().split(/\s+/)[0].toUpperCase();
          sentencias.push(cmd);
          if (cmd === 'INSERT' || cmd === 'UPDATE') {
            throw new Error('Error simulado en PostgreSQL');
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
    () =>
      repo.guardar(
        new Docente({
          tipoIdentificacion: 'Cedula',
          numeroIdentificacion: '1710034065',
          nombres: 'Test',
          apellidos: 'Atomicidad',
          correo: 'test@cepeige.org',
          areaConocimiento: 'SIG',
        })
      ),
    /Error simulado en PostgreSQL/
  );
  assert.deepEqual(sentencias, ['BEGIN', 'INSERT', 'ROLLBACK']);
  assert.equal(liberado, true);

  sentencias.length = 0;
  liberado = false;

  await assert.rejects(
    () => repo.cambiarEstado('1710034065', 'Inactivo'),
    /Error simulado en PostgreSQL/
  );
  assert.deepEqual(sentencias, ['BEGIN', 'UPDATE', 'ROLLBACK']);
  assert.equal(liberado, true);
});

test('Patrón Decorador + Contratos Turno 5/6: AuditoriaDocenteDecorador registra valorAnterior/valorNuevo en actualizar y operaciones CU-03 responden', async () => {
  const { fachada, repoDecorado, eventosAuditoria } = crearEntornoDocentes({
    docentesIniciales: [
      {
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '1710034065',
        nombres: 'Diana',
        apellidos: 'Rojas',
        correo: 'diana.rojas@cepeige.org',
        areaConocimiento: 'Climatología',
        estado: 'Activo',
      },
    ],
  });

  const actualizado = await repoDecorado.actualizar(
    new Docente({
      tipoIdentificacion: 'Cedula',
      numeroIdentificacion: '1710034065',
      nombres: 'Diana Carolina',
      apellidos: 'Rojas',
      correo: 'diana.rojas@cepeige.org',
      areaConocimiento: 'Climatología y Riesgos',
    }),
    { responsable: 'academica@cepeige.org' }
  );

  assert.equal(actualizado.nombres, 'Diana Carolina');
  const eventoAct = eventosAuditoria.find((e) => e.accion === 'ACTUALIZAR_DOCENTE');
  assert.ok(eventoAct);
  assert.equal(eventoAct.valorAnterior.nombres, 'Diana');
  assert.equal(eventoAct.valorNuevo.nombres, 'Diana Carolina');

  // Turno 5 (Camila — RF-07) y Turno 6 (Steven — RF-32) implementados y operativos
  assert.equal((await fachada.consultarDocentes({})).statusCode, 200);
  assert.equal((await fachada.obtenerDetalleDocente('1710034065')).statusCode, 200);
  assert.equal((await fachada.actualizarDocente('1710034065', {}, 'academica@cepeige.org')).statusCode, 400);
});

test('Integración HTTP Express: /docentes.html, POST /api/docentes (RF-06), DELETE /api/docentes/:id (RF-33) y control FMT-01', async () => {
  const servicioHash = new ServicioHash();
  const hashAcad = await servicioHash.generarHash('Acad#2026');
  const hashPart = await servicioHash.generarHash('Part#2026');

  // Repositorio de autenticación mínimo en memoria para validar login + sesiones reales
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
  const { fachada: docentesFachada } = crearEntornoDocentes({
    docentesIniciales: [
      {
        tipoIdentificacion: '0926687856'.length === 10 ? 'Cedula' : 'Pasaporte',
        numeroIdentificacion: '0926687856',
        nombres: 'Docente',
        apellidos: 'Con Curso Activo',
        correo: 'activo@cepeige.org',
        areaConocimiento: 'Geografía Física',
        estado: 'Activo',
      },
    ],
    asignacionesIniciales: [
      {
        id: 99,
        docenteIdentificacion: '0926687856',
        curso: 'Curso Activo SIG 2026',
        fechaAsignacion: '2026-12-01',
        estado: 'EnEjecucion',
      },
    ],
  });

  const app = crearApp({
    authRouter: crearAuthRouter(authFachada),
    docentesRouter: crearDocentesRouter(docentesFachada, { authFachada }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Servir docentes.html y docentes.js
    const htmlRes = await fetch(`${baseUrl}/docentes.html`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('form-registrar-docente'));
    assert.ok(html.includes('modal-eliminar-docente'));
    assert.ok(html.includes('contenedor-tabla-docentes'));
    assert.ok(html.includes('modal-editar-docente'));

    const jsRes = await fetch(`${baseUrl}/js/docentes.js`);
    assert.equal(jsRes.status, 200);
    const js = await jsRes.text();
    assert.ok(js.includes('abrirModalEliminarDocente'));

    // 2. Solicitud sin sesión -> 401
    const sinSesionRes = await fetch(`${baseUrl}/api/docentes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(sinSesionRes.status, 401);

    // 3. Login como Participante -> 403 al intentar gestionar docentes (FMT-01)
    const loginPartRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'participante@cepeige.org', contrasena: 'Part#2026' }),
    });
    const loginPart = await loginPartRes.json();

    const prohibidoRes = await fetch(`${baseUrl}/api/docentes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sesion-id': loginPart.sesion.idSesion,
      },
      body: JSON.stringify({}),
    });
    assert.equal(prohibidoRes.status, 403);

    // 4. Login como Jefa Académica -> verifica enlace a /docentes.html en permisos FMT-01
    const loginAcadRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo: 'academica@cepeige.org', contrasena: 'Acad#2026' }),
    });
    const loginAcad = await loginAcadRes.json();
    assert.ok(
      loginAcad.sesion.permisos.some((p) => p.modulo === 'docentes' && p.ruta === '/docentes.html'),
      'El perfil Jefa Académica debe enlazar a /docentes.html'
    );

    const headersAcad = {
      'Content-Type': 'application/json',
      'x-sesion-id': loginAcad.sesion.idSesion,
    };

    // 5. POST /api/docentes (RF-06) exitoso -> 201
    const crearRes = await fetch(`${baseUrl}/api/docentes`, {
      method: 'POST',
      headers: headersAcad,
      body: JSON.stringify({
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '1710034065',
        nombres: 'Andrés',
        apellidos: 'Cárdenas',
        correo: 'andres.docente@cepeige.org',
        telefono: '+593991234567',
        areaConocimiento: 'Ingeniería de Software Geoespacial',
      }),
    });
    assert.equal(crearRes.status, 201);
    const creado = await crearRes.json();
    assert.equal(creado.exito, true);
    assert.equal(creado.docente.estado, 'Activo');

    // 6. DELETE /api/docentes/0926687856 (con curso en ejecución) -> 409
    const delBloqueadoRes = await fetch(`${baseUrl}/api/docentes/0926687856`, {
      method: 'DELETE',
      headers: headersAcad,
    });
    assert.equal(delBloqueadoRes.status, 409);
    const delBloqueado = await delBloqueadoRes.json();
    assert.equal(delBloqueado.codigo, 'DOCENTE_CON_ASIGNACIONES_VIGENTES');
    assert.ok(delBloqueado.mensaje.includes('Curso Activo SIG 2026'));

    // 7. DELETE /api/docentes/1710034065 (sin cursos vigentes) -> 200
    const delOkRes = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      method: 'DELETE',
      headers: headersAcad,
    });
    assert.equal(delOkRes.status, 200);
    const delOk = await delOkRes.json();
    assert.equal(delOk.exito, true);
    assert.equal(delOk.docente.estado, 'Inactivo');

    // 8. Reintentar DELETE sobre el mismo docente ya inactivo -> 409
    const delRepRes = await fetch(`${baseUrl}/api/docentes/1710034065`, {
      method: 'DELETE',
      headers: headersAcad,
    });
    assert.equal(delRepRes.status, 409);
    const delRep = await delRepRes.json();
    assert.equal(delRep.mensaje, 'El docente ya fue eliminado lógicamente.');

    // 9. SCRUM-52: DELETE con identificación vacía (/, /%20) -> 400; inexistente -> 404; sin sesión -> 401; Participante -> 403
    const delSinIdRes = await fetch(`${baseUrl}/api/docentes/`, {
      method: 'DELETE',
      headers: headersAcad,
    });
    assert.equal(delSinIdRes.status, 400);
    const delSinId = await delSinIdRes.json();
    assert.equal(delSinId.codigo, 'IDENTIFICACION_REQUERIDA');

    const delEspaciosRes = await fetch(`${baseUrl}/api/docentes/%20%20`, {
      method: 'DELETE',
      headers: headersAcad,
    });
    assert.equal(delEspaciosRes.status, 400);
    const delEspacios = await delEspaciosRes.json();
    assert.equal(delEspacios.codigo, 'IDENTIFICACION_REQUERIDA');

    const delInexistenteRes = await fetch(`${baseUrl}/api/docentes/9999999999`, {
      method: 'DELETE',
      headers: headersAcad,
    });
    assert.equal(delInexistenteRes.status, 404);
    const delInexistente = await delInexistenteRes.json();
    assert.equal(delInexistente.codigo, 'DOCENTE_NO_ENCONTRADO');

    const delSinSesionRes = await fetch(`${baseUrl}/api/docentes/0926687856`, {
      method: 'DELETE',
    });
    assert.equal(delSinSesionRes.status, 401);

    const delPerfilProhibidoRes = await fetch(`${baseUrl}/api/docentes/0926687856`, {
      method: 'DELETE',
      headers: { 'x-sesion-id': loginPart.sesion.idSesion },
    });
    assert.equal(delPerfilProhibidoRes.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('SCRUM-52 (RF-33-2): Cadena apilada Metricas(Auditoria(Repo)) audita rechazos (404, 409 inactivo, 409 asignaciones) y valida DTOs', async () => {
  const eventosAuditoria = [];
  const registradorAuditoria = {
    async registrar(evento) {
      eventosAuditoria.push(evento);
    },
  };

  const repoBase = new RepositorioDocenteMemoria(
    [
      {
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '1710034065',
        nombres: 'Laura',
        apellidos: 'Benítez',
        correo: 'laura.benitez@cepeige.org',
        areaConocimiento: 'Cartografía',
        estado: 'Inactivo',
      },
      {
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '0926687856',
        nombres: 'Marco',
        apellidos: 'Silva',
        correo: 'marco.silva@cepeige.org',
        areaConocimiento: 'SIG',
        estado: 'Activo',
      },
    ],
    [
      {
        id: 11,
        docenteIdentificacion: '0926687856',
        curso: 'Análisis Geoespacial 2026',
        fechaAsignacion: '2026-10-15',
        estado: 'Programado',
      },
    ]
  );

  const repoApilado = new MetricasConsultaDocenteDecorador(
    new AuditoriaDocenteDecorador(repoBase, registradorAuditoria)
  );
  const fachada = new GestionDocentesFachada({ repositorio: repoApilado });

  // 1. Identificación vacía -> 400 sin auditar modificación
  const resVacio = await fachada.eliminarDocente('   ', 'academica@cepeige.org');
  assert.equal(resVacio.statusCode, 400);
  assert.equal(resVacio.codigo, 'IDENTIFICACION_REQUERIDA');

  // 2. Docente inexistente -> 404 + auditoría ELIMINACION_DOCENTE_NO_ENCONTRADO
  const res404 = await fachada.eliminarDocente('0000000000', 'academica@cepeige.org');
  assert.equal(res404.statusCode, 404);
  assert.equal(res404.codigo, 'DOCENTE_NO_ENCONTRADO');
  assert.ok(
    eventosAuditoria.some(
      (e) =>
        e.accion === 'ELIMINACION_DOCENTE_NO_ENCONTRADO' &&
        e.resultado === 'Fallido' &&
        e.usuarioResponsable === 'academica@cepeige.org'
    )
  );

  // 3. Docente ya inactivo -> 409 + auditoría ELIMINACION_DOCENTE_YA_INACTIVO
  const resInactivo = await fachada.eliminarDocente('1710034065', 'academica@cepeige.org');
  assert.equal(resInactivo.statusCode, 409);
  assert.equal(resInactivo.codigo, 'DOCENTE_YA_INACTIVO');
  assert.equal(resInactivo.mensaje, 'El docente ya fue eliminado lógicamente.');
  assert.ok(
    eventosAuditoria.some(
      (e) =>
        e.accion === 'ELIMINACION_DOCENTE_YA_INACTIVO' &&
        e.resultado === 'Fallido' &&
        e.usuarioResponsable === 'academica@cepeige.org'
    )
  );

  // 4. Bloqueo por asignación vigente (Programado) -> 409 + listado DTO + auditoría Bloqueado
  const resBloqueado = await fachada.eliminarDocente('0926687856', 'academica@cepeige.org');
  assert.equal(resBloqueado.statusCode, 409);
  assert.equal(resBloqueado.codigo, 'DOCENTE_CON_ASIGNACIONES_VIGENTES');
  assert.equal(resBloqueado.asignacionesVigentes.length, 1);
  assert.equal(resBloqueado.asignacionesVigentes[0].curso, 'Análisis Geoespacial 2026');
  assert.equal(resBloqueado.asignacionesVigentes[0].estado, 'Programado');
  assert.equal(resBloqueado.asignacionesVigentes[0].fechaAsignacion, '2026-10-15');
  assert.ok(resBloqueado.mensaje.includes('Análisis Geoespacial 2026'));
  assert.ok(
    eventosAuditoria.some(
      (e) =>
        e.accion === 'ELIMINACION_DOCENTE_BLOQUEADA_ASIGNACIONES' &&
        e.resultado === 'Bloqueado' &&
        e.usuarioResponsable === 'academica@cepeige.org'
    )
  );

  // Las métricas del decorador exterior también registraron las consultas previas
  assert.equal(repoApilado.obtenerMetricasConsultas().totalConsultasDetalle, 3);
});

test('SCRUM-52 (RF-33-2): SQL de consultarAsignacionesVigentes, filtrado defensivo Finalizado y resiliencia ante errores de BD', async () => {
  // 1. Verificar consulta SQL exacta en RepositorioDocente.consultarAsignacionesVigentes
  let sqlCapturado = '';
  let paramsCapturados = [];
  const repoSQL = new RepositorioDocente({
    async query(sql, params) {
      sqlCapturado = sql;
      paramsCapturados = params;
      return {
        rows: [
          {
            id: 5,
            docente_identificacion: '1710034065',
            curso: 'Teledetección Satelital',
            fecha_asignacion: '2026-11-20',
            estado: 'EnEjecucion',
          },
        ],
      };
    },
  });

  const vigentesSQL = await repoSQL.consultarAsignacionesVigentes('1710034065');
  assert.ok(sqlCapturado.includes("estado IN ('EnEjecucion', 'Programado')"));
  assert.deepEqual(paramsCapturados, ['1710034065']);
  assert.equal(vigentesSQL.length, 1);
  assert.equal(vigentesSQL[0].aDTO().curso, 'Teledetección Satelital');
  assert.equal(vigentesSQL[0].aDTO().estado, 'EnEjecucion');
  assert.equal(vigentesSQL[0].aDTO().fechaAsignacion, '2026-11-20');

  // 2. AsignacionDocente tolera fecha inválida sin lanzar excepción en aDTO()
  const asigFechaInvalida = new AsignacionDocente({
    docenteIdentificacion: '1710034065',
    curso: 'Curso Prueba',
    fechaAsignacion: 'fecha-invalida',
    estado: 'Finalizado',
  });
  assert.equal(asigFechaInvalida.aDTO().fechaAsignacion, null);
  assert.equal(asigFechaInvalida.esVigente(), false);

  // 3. Defensa en profundidad: si un repositorio devuelve asignaciones Finalizado, la fachada permite continuar
  const eventos = [];
  const docenteActivo = new Docente({
    tipoIdentificacion: 'Cedula',
    numeroIdentificacion: '1710034065',
    nombres: 'Gabriel',
    apellidos: 'Vargas',
    correo: 'gabriel.vargas@cepeige.org',
    areaConocimiento: 'Geomática',
    estado: 'Activo',
  });

  const repoConFinalizado = {
    async buscarPorIdentificacion() {
      return new Docente({ ...docenteActivo });
    },
    async consultarAsignacionesVigentes() {
      return [
        {
          id: 77,
          docenteIdentificacion: '1710034065',
          curso: 'Curso Concluido 2024',
          fechaAsignacion: '2024-04-01',
          estado: 'Finalizado',
        },
      ];
    },
    async cambiarEstado(_id, nuevoEstado) {
      docenteActivo.estado = nuevoEstado;
      return new Docente({ ...docenteActivo });
    },
  };

  const fachadaDefensiva = new GestionDocentesFachada({
    repositorio: new AuditoriaDocenteDecorador(repoConFinalizado, {
      async registrar(ev) {
        eventos.push(ev);
      },
    }),
  });

  const resPermite = await fachadaDefensiva.eliminarDocente('1710034065', 'academica@cepeige.org');
  assert.equal(resPermite.exito, true);
  assert.equal(resPermite.statusCode, 200);
  assert.equal(resPermite.docente.estado, 'Inactivo');

  // 4. Error de almacenamiento durante consultarAsignacionesVigentes -> 500, audita ERROR_ELIMINAR_DOCENTE y conserva Activo
  const eventosError = [];
  const repoFalloAsignaciones = {
    async buscarPorIdentificacion() {
      return new Docente({
        tipoIdentificacion: 'Cedula',
        numeroIdentificacion: '0926687856',
        nombres: 'Nadia',
        apellidos: 'Paz',
        correo: 'nadia.paz@cepeige.org',
        areaConocimiento: 'Climatología',
        estado: 'Activo',
      });
    },
    async consultarAsignacionesVigentes() {
      throw new Error('Error de conexión con tabla asignaciones_docente');
    },
  };

  const fachadaFallo = new GestionDocentesFachada({
    repositorio: new MetricasConsultaDocenteDecorador(
      new AuditoriaDocenteDecorador(repoFalloAsignaciones, {
        async registrar(ev) {
          eventosError.push(ev);
        },
      })
    ),
  });

  const resErrorAsig = await fachadaFallo.eliminarDocente('0926687856', 'academica@cepeige.org');
  assert.equal(resErrorAsig.exito, false);
  assert.equal(resErrorAsig.statusCode, 500);
  assert.equal(resErrorAsig.codigo, 'ERROR_ELIMINACION_DOCENTE');
  assert.ok(
    eventosError.some((e) => e.accion === 'ERROR_ELIMINAR_DOCENTE' && e.resultado === 'Error')
  );
});

test('SCRUM-53 (RF-33-3): RepositorioDocente.cambiarEstado ejecuta exclusivamente UPDATE en transacción BEGIN/COMMIT (nunca DELETE físico)', async () => {
  const sentencias = [];
  const sqlsEjecutados = [];
  let paramsUpdate = [];
  let liberado = false;

  const clienteBDMock = {
    async getClient() {
      return {
        async query(sql, params = []) {
          const cmd = sql.trim().split(/\s+/)[0].toUpperCase();
          sentencias.push(cmd);
          sqlsEjecutados.push(sql);
          if (cmd === 'UPDATE') {
            paramsUpdate = params;
            return {
              rows: [
                {
                  numero_identificacion: '1710034065',
                  tipo_identificacion: 'Cedula',
                  nombres: 'María Fernanda',
                  apellidos: 'Paredes Villalba',
                  correo: 'maria.paredes@cepeige.org',
                  telefono: '+593991234567',
                  area_conocimiento: 'Sistemas de Información Geográfica (SIG)',
                  estado: 'Inactivo',
                  creado_en: '2026-12-01T10:00:00.000Z',
                  actualizado_en: '2026-12-15T08:00:00.000Z',
                },
              ],
              rowCount: 1,
            };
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
  const inactivado = await repo.cambiarEstado('1710034065', 'Inactivo');

  assert.deepEqual(sentencias, ['BEGIN', 'UPDATE', 'COMMIT']);
  assert.equal(liberado, true);
  assert.deepEqual(paramsUpdate, ['1710034065', 'Inactivo']);
  assert.ok(
    sqlsEjecutados.every((sql) => !/\bDELETE\b/i.test(sql)),
    'Nunca debe ejecutar un DELETE físico sobre docentes ni asignaciones_docente'
  );
  assert.ok(sqlsEjecutados[1].includes('SET estado = $2'));
  assert.ok(sqlsEjecutados[1].includes('actualizado_en = NOW()'));
  assert.equal(inactivado.estado, 'Inactivo');
  assert.equal(inactivado.nombres, 'María Fernanda');
  assert.equal(inactivado.correo, 'maria.paredes@cepeige.org');
});
