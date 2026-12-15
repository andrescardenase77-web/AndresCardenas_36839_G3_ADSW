/**
 * Patrón Fachada — GestionCursosFachada
 * Punto de entrada único para las rutas REST y pantallas de CU-04 (Gestión de cursos).
 * Evolución arquitectónica de `ControlCurso` (`sic-modelado/CU04_GestionarCursos.puml`),
 * coordinando:
 *  - ValidadorCurso (catálogos vigentes RNF-18 / FMT-04 y reglas académicas)
 *  - RepositorioCurso envuelto por `AuditoriaCursoDecorador` (RNF-10 / RNF-11)
 *
 * Responsabilidades por turno (Sprint 3 — CU-04):
 *  - Turno 1 (Camila Bohórquez — SCRUM-16 / RF-08):
 *      registrarInformacionAcademica, listarCursos, obtenerCatalogos, obtenerCursoPorCodigo (IMPLEMENTADO)
 *  - Turno 2 (Steven Benalcázar — RF-09):
 *      configurarCondiciones (contrato preparado)
 *  - Turnos siguientes (RF-10..RF-14):
 *      asignarDocente, actualizarInformacionAcademica, actualizarCondiciones, reasignarDocente, reprogramarCurso
 */
const Curso = require('../modelo/Curso');
const ValidadorCurso = require('../logica/ValidadorCurso');
const RepositorioCurso = require('../datos/RepositorioCurso');
const AuditoriaCursoDecorador = require('../datos/decoradores/AuditoriaCursoDecorador');

class GestionCursosFachada {
  /**
   * Permite inyección de dependencias para pruebas unitarias y desacoplamiento (RNF-18).
   * Por defecto envuelve `RepositorioCurso` con `AuditoriaCursoDecorador`.
   *
   * @param {Object} [dependencias]
   * @param {Object} [dependencias.repositorio]
   * @param {ValidadorCurso} [dependencias.validador]
   * @param {() => string} [dependencias.generadorCodigo]
   */
  constructor({
    repositorio = null,
    validador = new ValidadorCurso(),
    generadorCodigo = () => RepositorioCurso.generarCodigoCurso(),
  } = {}) {
    this.repositorio =
      repositorio || new AuditoriaCursoDecorador(new RepositorioCurso());
    this.validador = validador;
    this.generadorCodigo = generadorCodigo;
  }

  /**
   * Helper seguro para registrar eventos de negocio en el decorador de auditoría.
   * @param {Object} evento
   */
  async _auditar(evento) {
    if (typeof this.repositorio.registrarEventoAuditoria === 'function') {
      await this.repositorio.registrarEventoAuditoria(evento);
    }
  }

  /**
   * Devuelve los catálogos institucionales vigentes (modalidades, tipos de curso y estados — RNF-18 / FMT-04).
   * @returns {Object}
   */
  obtenerCatalogos() {
    const catalogos = this.validador.obtenerCatalogos();
    return {
      exito: true,
      statusCode: 200,
      codigo: 'CATALOGOS_CURSOS_OBTENIDOS',
      mensaje: 'Catálogos vigentes de cursos obtenidos correctamente.',
      catalogos,
    };
  }

  /**
   * RF-08 / CU-04.1 — Registrar información académica del curso (Turno 1: Camila Bohórquez — SCRUM-16, SCRUM-56, SCRUM-57).
   * Valida obligatoriedad de campos académicos, horas enteras > 0 y pertenencia estricta a catálogos vigentes (FMT-04),
   * genera código único, persiste en estado inicial `Borrador` dentro de una transacción (RNF-10)
   * y audita automáticamente vía `AuditoriaCursoDecorador` (RNF-11).
   *
   * @param {Object} datos
   * @param {string} [responsable='sistema'] Correo de la Jefa Académica responsable
   * @returns {Promise<Object>}
   */
  async registrarInformacionAcademica(datos, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    // 1. Validar información académica y pertenencia a catálogos vigentes (SCRUM-56 / CA-02 / FMT-04)
    const validacion = this.validador.validarInformacionAcademica(datos);
    if (!validacion.valido) {
      return {
        exito: false,
        statusCode: 400,
        codigo: validacion.codigo,
        mensaje: validacion.mensajeGeneral,
        erroresCampos: validacion.erroresCampos,
      };
    }

    const datosNorm = validacion.datosNormalizados;

    // 2. Construir entidad Curso en estado inicial obligatorio `Borrador` con código único (SCRUM-57 / CA-01 / FMT-04)
    const codigoUnico = this.generadorCodigo();
    const nuevoCurso = new Curso({
      codigo: codigoUnico,
      nombre: datosNorm.nombre,
      descripcion: datosNorm.descripcion,
      contenido: datosNorm.contenido,
      horasAcademicas: datosNorm.horasAcademicas,
      modalidad: datosNorm.modalidad,
      tipo: datosNorm.tipo,
      estado: 'Borrador',
      gratuito: false,
    });

    // 3. Persistencia atómica (RNF-10) + auditoría automática vía AuditoriaCursoDecorador (RNF-11)
    try {
      const cursoGuardado = await this.repositorio.guardar(nuevoCurso, {
        responsable: responsableLimpio,
      });

      const cursoDTO =
        typeof cursoGuardado.aDTO === 'function' ? cursoGuardado.aDTO() : cursoGuardado;

      return {
        exito: true,
        statusCode: 201,
        codigo: 'CURSO_REGISTRADO',
        mensaje: `Información académica del curso registrada correctamente en estado ${cursoDTO.estado}.`,
        curso: cursoDTO,
      };
    } catch (_error) {
      // CA-03 / RNF-10: Ante fallo de almacenamiento se cancela la operación sin crear registros parciales ni huérfanos
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_REGISTRO_CURSO',
        mensaje:
          'No fue posible completar el registro del curso debido a un error de almacenamiento. No se guardaron registros parciales ni relaciones huérfanas; intente nuevamente.',
      };
    }
  }

  /**
   * Lista los cursos registrados (útil para el listado resumido de RF-08 y selector de cursos en RF-09).
   * @param {Object} [filtros]
   * @param {string} [responsable='sistema']
   * @returns {Promise<Object>}
   */
  async listarCursos(filtros = {}, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    try {
      const cursos = await this.repositorio.listarCursos(filtros || {});
      const cursosDTO = (Array.isArray(cursos) ? cursos : []).map((curso) =>
        typeof curso.aDTO === 'function' ? curso.aDTO() : curso
      );

      return {
        exito: true,
        statusCode: 200,
        codigo: cursosDTO.length === 0 ? 'SIN_CURSOS' : 'LISTADO_CURSOS_OBTENIDO',
        mensaje:
          cursosDTO.length === 0
            ? 'Aún no existen cursos registrados en el sistema.'
            : `Se recuperaron ${cursosDTO.length} curso(s) registrado(s).`,
        total: cursosDTO.length,
        cursos: cursosDTO,
      };
    } catch (_error) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ERROR_LISTAR_CURSOS',
        entidad: 'cursos',
        registroId: null,
        valorAnterior: null,
        valorNuevo: filtros || {},
        resultado: 'Error',
        detalle: 'Error de almacenamiento al consultar el listado de cursos.',
      });

      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_LISTAR_CURSOS',
        mensaje:
          'No fue posible recuperar el listado de cursos debido a un error de almacenamiento. Intente nuevamente.',
      };
    }
  }

  /**
   * Recupera un curso específico por su código único junto con sus condiciones si existen.
   * @param {string} codigo
   * @param {string} [responsable='sistema']
   * @returns {Promise<Object>}
   */
  async obtenerCursoPorCodigo(codigo, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    const codigoLimpio = typeof codigo === 'string' ? codigo.trim() : '';
    if (!codigoLimpio) {
      return {
        exito: false,
        statusCode: 400,
        codigo: 'CODIGO_CURSO_REQUERIDO',
        mensaje: 'Debe proporcionar el código del curso.',
      };
    }

    try {
      const curso = await this.repositorio.buscarPorCodigo(codigoLimpio);
      if (!curso) {
        return {
          exito: false,
          statusCode: 404,
          codigo: 'CURSO_NO_ENCONTRADO',
          mensaje: 'No se encontró ningún curso registrado con el código proporcionado.',
        };
      }

      return {
        exito: true,
        statusCode: 200,
        codigo: 'CURSO_OBTENIDO',
        mensaje: 'Curso recuperado correctamente.',
        curso: typeof curso.aDTO === 'function' ? curso.aDTO() : curso,
      };
    } catch (_error) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ERROR_OBTENER_CURSO',
        entidad: 'cursos',
        registroId: codigoLimpio,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Error',
        detalle: 'Error de almacenamiento al consultar un curso por código.',
      });

      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_OBTENER_CURSO',
        mensaje:
          'No fue posible consultar el curso debido a un error de almacenamiento. Intente nuevamente.',
      };
    }
  }

  // ============================================================================
  // CONTRATO PREPARADO PARA TURNO 2 (STEVEN BENALCÁZAR — RF-09)
  // ============================================================================

  /**
   * RF-09 / CU-04.2 — Configurar condiciones de inscripción y ejecución del curso.
   * Contrato reservado para el Turno 2 (Steven Benalcázar).
   * Consumirá `this.validador.validarCondiciones(condiciones)` y
   * `this.repositorio.guardarCondicion(codigoCurso, condicion, esGratuito, { responsable })`.
   *
   * @param {string} _codigoCurso
   * @param {Object} _condiciones
   * @param {string} [_responsable='sistema']
   * @returns {Promise<Object>}
   */
  async configurarCondiciones(_codigoCurso, _condiciones, _responsable = 'sistema') {
    return {
      exito: false,
      statusCode: 501,
      codigo: 'RF09_PENDIENTE_TURNO_2',
      mensaje:
        'La configuración de condiciones de inscripción y ejecución (RF-09) está reservada para el Turno 2 del Sprint 3.',
    };
  }
}

module.exports = GestionCursosFachada;
