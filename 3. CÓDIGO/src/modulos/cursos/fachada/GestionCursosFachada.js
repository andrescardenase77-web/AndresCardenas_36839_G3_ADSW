/**
 * Patrón Fachada — GestionCursosFachada
 * Punto de entrada único para las rutas REST y pantallas de CU-04 (Gestión de cursos).
 * Evolución arquitectónica de `ControlCurso` (`sic-modelado/CU04_GestionarCursos.puml`),
 * coordinando:
 *  - ValidadorCurso (catálogos vigentes RNF-18 / FMT-04 y reglas académicas)
 *  - ValidadorCondicionesCurso (cronología, cupos, costo/gratuidad y requisitos — RNF-18)
 *  - RepositorioCurso envuelto por `AuditoriaCursoDecorador` (RNF-10 / RNF-11)
 *
 * Responsabilidades por turno (Sprint 3 — CU-04):
 *  - Turno 1 (Camila Bohórquez — SCRUM-16 / RF-08):
 *      registrarInformacionAcademica, listarCursos, obtenerCatalogos, obtenerCursoPorCodigo (IMPLEMENTADO)
 *  - Turno 2 (Steven Benalcázar — SCRUM-17 / RF-09):
 *      configurarCondiciones, validarCronologia (IMPLEMENTADO)
 *  - Turnos siguientes (RF-10..RF-14):
 *      asignarDocente, actualizarInformacionAcademica, actualizarCondiciones, reasignarDocente, reprogramarCurso
 */
const Curso = require('../modelo/Curso');
const CondicionCurso = require('../modelo/CondicionCurso');
const ValidadorCurso = require('../logica/ValidadorCurso');
const ValidadorCondicionesCurso = require('../logica/ValidadorCondicionesCurso');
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
   * @param {ValidadorCondicionesCurso} [dependencias.validadorCondiciones]
   * @param {() => string} [dependencias.generadorCodigo]
   */
  constructor({
    repositorio = null,
    validador = new ValidadorCurso(),
    validadorCondiciones = new ValidadorCondicionesCurso(),
    generadorCodigo = () => RepositorioCurso.generarCodigoCurso(),
  } = {}) {
    this.repositorio =
      repositorio || new AuditoriaCursoDecorador(new RepositorioCurso());
    this.validador = validador;
    this.validadorCondiciones = validadorCondiciones;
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
  // TURNO 2 (STEVEN BENALCÁZAR — SCRUM-17 / RF-09: CONFIGURAR CONDICIONES)
  // ============================================================================

  /**
   * Delega la validación cronológica al subsistema `ValidadorCondicionesCurso`
   * (alineado con `ControlCurso.validarCronologia(fechas)` en `CU04_GestionarCursos.puml`).
   *
   * @param {Object} fechas
   * @returns {Object}
   */
  validarCronologia(fechas) {
    return this.validadorCondiciones.validarCronologia(fechas);
  }

  /**
   * RF-09 / CU-04.2 — Configurar condiciones de inscripción y ejecución del curso
   * (Turno 2: Steven Daniel Benalcázar Paspuel — SCRUM-17, SCRUM-60, SCRUM-61).
   *
   * Verifica existencia del curso (`404`) y estado permitido (`Borrador` según FMT-04; `409` en
   * `Cancelado`, `Finalizado` u otros estados no iniciales), valida cronología estricta, cupos > 0,
   * costo >= 0 (derivando automáticamente `gratuito = true` si `costo === 0`) y requisitos obligatorios,
   * persiste atómicamente en `condiciones_curso` + `cursos.gratuito` (RNF-10) y audita vía
   * `AuditoriaCursoDecorador` con `valor_anterior` y `valor_nuevo` (RNF-11).
   *
   * @param {string} codigoCurso
   * @param {Object} condiciones
   * @param {string} [responsable='sistema']
   * @returns {Promise<Object>}
   */
  async configurarCondiciones(codigoCurso, condiciones, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    const codigoLimpio = typeof codigoCurso === 'string' ? codigoCurso.trim() : '';
    if (!codigoLimpio) {
      return {
        exito: false,
        statusCode: 400,
        codigo: 'CODIGO_CURSO_REQUERIDO',
        mensaje: 'Debe seleccionar el curso al cual desea configurar las condiciones de inscripción.',
        erroresCampos: {
          cursoCodigo: 'Seleccione un curso registrado.',
        },
      };
    }

    // 1. Verificar existencia del curso (404 si no existe)
    let cursoExistente;
    try {
      cursoExistente = await this.repositorio.buscarPorCodigo(codigoLimpio);
    } catch (_error) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ERROR_CONFIGURAR_CONDICIONES_CURSO',
        entidad: 'condiciones_curso',
        registroId: codigoLimpio,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Error',
        detalle: 'Error de almacenamiento al consultar el curso antes de configurar condiciones.',
      });
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_CONFIGURAR_CONDICIONES',
        mensaje:
          'No fue posible consultar el curso debido a un error de almacenamiento. Intente nuevamente.',
      };
    }

    if (!cursoExistente) {
      return {
        exito: false,
        statusCode: 404,
        codigo: 'CURSO_NO_ENCONTRADO',
        mensaje: 'No se encontró ningún curso registrado con el código proporcionado.',
      };
    }

    // 2. Verificar que el curso se encuentre en un estado permitido (Borrador; 409 en Cancelado/Finalizado)
    const estadoValidacion = this.validadorCondiciones.validarEstadoParaConfiguracionInicial(
      cursoExistente.estado
    );
    if (!estadoValidacion.permitido) {
      return {
        exito: false,
        statusCode: 409,
        codigo: 'ESTADO_CURSO_NO_PERMITE_CONDICIONES',
        mensaje: estadoValidacion.mensaje,
      };
    }

    // 3. Validar cronología estricta, cupos > 0, costo >= 0 y requisitos obligatorios (CA-02)
    const validacion = this.validadorCondiciones.validarCondiciones(condiciones);
    if (!validacion.valido) {
      return {
        exito: false,
        statusCode: 400,
        codigo: validacion.codigo,
        mensaje: validacion.mensajeGeneral,
        erroresCampos: validacion.erroresCampos,
      };
    }

    const norm = validacion.datosNormalizados;
    const esGratuito = Boolean(norm.esGratuito);

    const nuevaCondicion = new CondicionCurso({
      cursoCodigo: cursoExistente.codigo,
      fechaInicioInscripcion: norm.fechaInicioInscripcion,
      fechaFinInscripcion: norm.fechaFinInscripcion,
      fechaInicioEjecucion: norm.fechaInicioEjecucion,
      fechaFinEjecucion: norm.fechaFinEjecucion,
      cupos: norm.cupos,
      costo: norm.costo,
      requisitos: norm.requisitos,
    });

    const valorAnterior = {
      codigo: cursoExistente.codigo,
      gratuito: Boolean(cursoExistente.gratuito),
      condicion: cursoExistente.condicion
        ? typeof cursoExistente.condicion.aDTO === 'function'
          ? cursoExistente.condicion.aDTO()
          : { ...cursoExistente.condicion }
        : null,
    };

    // 4. Persistencia atómica (RNF-10) + auditoría transparente vía AuditoriaCursoDecorador (RNF-11)
    try {
      const resultadoGuardado = await this.repositorio.guardarCondicion(
        cursoExistente.codigo,
        nuevaCondicion,
        esGratuito,
        {
          responsable: responsableLimpio,
          valorAnterior,
        }
      );

      if (!resultadoGuardado) {
        return {
          exito: false,
          statusCode: 404,
          codigo: 'CURSO_NO_ENCONTRADO',
          mensaje: 'No se encontró ningún curso registrado con el código proporcionado.',
        };
      }

      const cursoDTO =
        typeof resultadoGuardado.curso.aDTO === 'function'
          ? resultadoGuardado.curso.aDTO()
          : resultadoGuardado.curso;
      const condicionDTO =
        typeof resultadoGuardado.condicion.aDTO === 'function'
          ? resultadoGuardado.condicion.aDTO()
          : resultadoGuardado.condicion;

      return {
        exito: true,
        statusCode: 200,
        codigo: 'CONDICIONES_CONFIGURADAS',
        mensaje: cursoDTO.gratuito
          ? `Condiciones configuradas correctamente para el curso ${cursoDTO.codigo}. El curso fue marcado automáticamente como Gratuito.`
          : `Condiciones configuradas correctamente para el curso ${cursoDTO.codigo} con un costo de $${Number(condicionDTO.costo).toFixed(2)} USD.`,
        curso: cursoDTO,
        condicion: condicionDTO,
      };
    } catch (_error) {
      // CA-03 / RNF-08 / RNF-10: Ante fallo de almacenamiento se hace ROLLBACK y se conserva el estado previo
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_CONFIGURAR_CONDICIONES',
        mensaje:
          'No fue posible guardar las condiciones del curso debido a un error de almacenamiento. Se conservó el estado anterior sin crear registros parciales; intente nuevamente.',
      };
    }
  }
}

module.exports = GestionCursosFachada;
