/**
 * Patrón Fachada — GestionDocentesFachada
 * Punto de entrada único para las rutas REST y pantallas de CU-03 (Gestión de docentes).
 * Evolución arquitectónica de `ControlDocente` (`sic-modelado/CU03_GestionarDocentes.puml`),
 * coordinando:
 *  - ValidadorDocente (FMT-03, FMT-05, algoritmo oficial de cédula ecuatoriana)
 *  - ValidadorCriteriosDocente (validación y normalización de criterios RF-07)
 *  - DetectorCambiosDocente (protección de campos inmutables y detección de cambios reales RF-32)
 *  - RepositorioDocente envuelto dinámicamente por decoradores apilados:
 *      MetricasConsultaDocenteDecorador(AuditoriaDocenteDecorador(RepositorioDocente))
 *
 * Responsabilidades por turno (Sprint 2 — CU-03):
 *  - Turno 4 (Andrés Cárdenas — SCRUM-12 / RF-06 y SCRUM-15 / RF-33):
 *      registrarDocente, eliminarDocente (IMPLEMENTADO)
 *  - Turno 5 (Camila Bohórquez — SCRUM-13 / RF-07):
 *      consultarDocentes, obtenerDetalleDocente (IMPLEMENTADO)
 *  - Turno 6 (Steven Benalcázar — SCRUM-14 / RF-32):
 *      actualizarDocente (IMPLEMENTADO)
 */
const Docente = require('../modelo/Docente');
const AsignacionDocente = require('../modelo/AsignacionDocente');
const ValidadorDocente = require('../logica/ValidadorDocente');
const ValidadorCriteriosDocente = require('../logica/ValidadorCriteriosDocente');
const DetectorCambiosDocente = require('../logica/DetectorCambiosDocente');
const RepositorioDocente = require('../datos/RepositorioDocente');
const AuditoriaDocenteDecorador = require('../datos/decoradores/AuditoriaDocenteDecorador');
const MetricasConsultaDocenteDecorador = require('../datos/decoradores/MetricasConsultaDocenteDecorador');

class GestionDocentesFachada {
  /**
   * Permite inyección de dependencias para pruebas unitarias y desacoplamiento (RNF-18).
   * Por defecto apila `MetricasConsultaDocenteDecorador` sobre `AuditoriaDocenteDecorador`
   * envolviendo `RepositorioDocente` de forma 100 % transparente.
   *
   * @param {Object} [dependencias]
   * @param {Object} [dependencias.repositorio]
   * @param {ValidadorDocente} [dependencias.validador]
   * @param {ValidadorCriteriosDocente} [dependencias.validadorCriterios]
   * @param {DetectorCambiosDocente} [dependencias.detectorCambios]
   */
  constructor({
    repositorio = null,
    validador = new ValidadorDocente(),
    validadorCriterios = new ValidadorCriteriosDocente(),
    detectorCambios = null,
  } = {}) {
    this.repositorio =
      repositorio ||
      new MetricasConsultaDocenteDecorador(
        new AuditoriaDocenteDecorador(new RepositorioDocente())
      );
    this.validador = validador;
    this.validadorCriterios = validadorCriterios;
    this.detectorCambios = detectorCambios || new DetectorCambiosDocente(validador);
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
   * RF-06 / CU-03.1 — Registrar docente (Turno 4: Andrés Cárdenas — SCRUM-12, SCRUM-40, SCRUM-41).
   * Cumple FMT-03, FMT-05, unicidad de identificación y correo (RNF-09), atomicidad (RNF-10),
   * auditoría automática (RNF-11) y conservación de datos válidos ante errores (RNF-02).
   *
   * @param {Object} datos
   * @param {string} [responsable='sistema'] Correo de la Jefa Académica responsable
   * @returns {Promise<Object>}
   */
  async registrarDocente(datos, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    // 1. Validación integral de obligatoriedad y formatos FMT-03 / FMT-05 (SCRUM-40)
    const validacion = this.validador.validarDatosRegistro(datos);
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

    // 2. Verificar unicidad de número de identificación y correo electrónico (SCRUM-41 / RNF-09)
    const [docenteExistente, correoYaRegistrado] = await Promise.all([
      this.repositorio.buscarPorIdentificacion(datosNorm.numeroIdentificacion),
      this.repositorio.existeCorreo(datosNorm.correo),
    ]);

    if (docenteExistente || correoYaRegistrado) {
      const erroresCampos = {};
      if (docenteExistente) {
        erroresCampos.numeroIdentificacion =
          'Ya existe un docente registrado con este número de identificación.';
      }
      if (correoYaRegistrado) {
        erroresCampos.correo =
          'Ya existe un docente registrado con este correo electrónico.';
      }

      const codigo =
        docenteExistente && correoYaRegistrado
          ? 'DOCENTE_DUPLICADO'
          : docenteExistente
            ? 'IDENTIFICACION_DUPLICADA'
            : 'CORREO_DUPLICADO';

      const mensaje =
        docenteExistente && correoYaRegistrado
          ? 'Ya existe un docente registrado con el número de identificación y el correo electrónico ingresados.'
          : docenteExistente
            ? 'Ya existe un docente registrado con el número de identificación ingresado.'
            : 'Ya existe un docente registrado con el correo electrónico ingresado.';

      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'REGISTRO_DOCENTE_DUPLICADO',
        entidad: 'docentes',
        registroId: datosNorm.numeroIdentificacion,
        valorAnterior: null,
        valorNuevo: {
          numeroIdentificacion: datosNorm.numeroIdentificacion,
          correo: datosNorm.correo,
        },
        resultado: 'Fallido',
        detalle: mensaje,
      });

      return {
        exito: false,
        statusCode: 409,
        codigo,
        mensaje,
        erroresCampos,
      };
    }

    // 3. Construir entidad Docente con estado inicial obligatorio `Activo` (CA-01 / SCRUM-41)
    const nuevoDocente = new Docente({
      tipoIdentificacion: datosNorm.tipoIdentificacion,
      numeroIdentificacion: datosNorm.numeroIdentificacion,
      nombres: datosNorm.nombres,
      apellidos: datosNorm.apellidos,
      correo: datosNorm.correo,
      telefono: datosNorm.telefono,
      areaConocimiento: datosNorm.areaConocimiento,
      estado: 'Activo',
    });

    // 4. Persistencia atómica (RNF-10) + auditoría automática vía AuditoriaDocenteDecorador (RNF-11)
    try {
      const docenteGuardado = await this.repositorio.guardar(nuevoDocente, {
        responsable: responsableLimpio,
      });

      return {
        exito: true,
        statusCode: 201,
        codigo: 'DOCENTE_REGISTRADO',
        mensaje: 'Docente registrado correctamente con estado Activo.',
        docente: docenteGuardado.aDTO(),
      };
    } catch (error) {
      // Manejo defensivo ante condiciones de carrera sobre restricciones UNIQUE en PostgreSQL (23505)
      if (error && error.code === '23505') {
        const detalleError = `${error.constraint || ''} ${error.detail || ''}`.toLowerCase();
        const esCorreo = detalleError.includes('correo');
        return {
          exito: false,
          statusCode: 409,
          codigo: esCorreo ? 'CORREO_DUPLICADO' : 'IDENTIFICACION_DUPLICADA',
          mensaje: esCorreo
            ? 'Ya existe un docente registrado con el correo electrónico ingresado.'
            : 'Ya existe un docente registrado con el número de identificación ingresado.',
          erroresCampos: esCorreo
            ? { correo: 'Ya existe un docente registrado con este correo electrónico.' }
            : {
                numeroIdentificacion:
                  'Ya existe un docente registrado con este número de identificación.',
              },
        };
      }

      // CA-04 / RNF-10: Ante error de almacenamiento no se guardan registros incompletos
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_REGISTRO_DOCENTE',
        mensaje:
          'No fue posible completar el registro del docente debido a un error de almacenamiento. No se guardaron registros incompletos; intente nuevamente.',
      };
    }
  }

  /**
   * RF-33 / CU-03.4 — Eliminar docente (baja lógica) (Turno 4: Andrés Cárdenas — SCRUM-15, SCRUM-52, SCRUM-53).
   * Verifica existencia y estado Activo, rechaza si existen asignaciones vigentes (`EnEjecucion` o
   * `Programado`) informando exactamente qué cursos lo impiden, cambia únicamente el estado a `Inactivo`
   * conservando datos e historial, y preserva el estado `Activo` ante fallos de almacenamiento (RNF-10).
   *
   * @param {string} identificacion
   * @param {string} [responsable='sistema'] Correo de la Jefa Académica responsable
   * @returns {Promise<Object>}
   */
  async eliminarDocente(identificacion, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    const idLimpio = typeof identificacion === 'string' ? identificacion.trim() : '';
    if (!idLimpio) {
      return {
        exito: false,
        statusCode: 400,
        codigo: 'IDENTIFICACION_REQUERIDA',
        mensaje: 'Debe proporcionar el número de identificación del docente a eliminar.',
      };
    }

    // 1. Verificar existencia del docente (SCRUM-52)
    let docenteEncontrado;
    try {
      docenteEncontrado = await this.repositorio.buscarPorIdentificacion(idLimpio);
    } catch (_error) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ERROR_ELIMINAR_DOCENTE',
        entidad: 'docentes',
        registroId: idLimpio,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Error',
        detalle:
          'Error de almacenamiento al verificar la existencia del docente previo a la baja lógica (RNF-10).',
      });

      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_ELIMINACION_DOCENTE',
        mensaje:
          'No fue posible consultar la información del docente debido a un error de almacenamiento. No se modificó ningún dato; intente nuevamente.',
      };
    }

    if (!docenteEncontrado) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ELIMINACION_DOCENTE_NO_ENCONTRADO',
        entidad: 'docentes',
        registroId: idLimpio,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Fallido',
        detalle: 'Intento de baja lógica sobre una identificación de docente inexistente.',
      });

      return {
        exito: false,
        statusCode: 404,
        codigo: 'DOCENTE_NO_ENCONTRADO',
        mensaje: 'No se encontró ningún docente registrado con la identificación proporcionada.',
      };
    }

    const docente =
      docenteEncontrado instanceof Docente ? docenteEncontrado : new Docente(docenteEncontrado);
    const docenteDTO = docente.aDTO();

    // 2. Verificar que el docente esté en estado Activo (SCRUM-52 / CA-03)
    if (!docente.estaActivo()) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ELIMINACION_DOCENTE_YA_INACTIVO',
        entidad: 'docentes',
        registroId: docente.numeroIdentificacion,
        valorAnterior: { estado: docente.estado },
        valorNuevo: null,
        resultado: 'Fallido',
        detalle: 'El docente ya se encontraba en estado Inactivo (baja lógica previa).',
      });

      return {
        exito: false,
        statusCode: 409,
        codigo: 'DOCENTE_YA_INACTIVO',
        mensaje: 'El docente ya fue eliminado lógicamente.',
        docente: docenteDTO,
      };
    }

    // 3. Consultar asignaciones vigentes (`EnEjecucion` o `Programado`) (SCRUM-52 / CA-02)
    let asignacionesConsultadas;
    try {
      asignacionesConsultadas = await this.repositorio.consultarAsignacionesVigentes(
        docente.numeroIdentificacion
      );
    } catch (_error) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ERROR_ELIMINAR_DOCENTE',
        entidad: 'docentes',
        registroId: docente.numeroIdentificacion,
        valorAnterior: docenteDTO,
        valorNuevo: null,
        resultado: 'Error',
        detalle:
          'Error de almacenamiento al consultar las asignaciones vigentes del docente; conserva estado Activo (RNF-10).',
      });

      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_ELIMINACION_DOCENTE',
        mensaje:
          'No fue posible verificar las asignaciones vigentes del docente debido a un error de almacenamiento. El docente conserva su estado Activo; intente nuevamente.',
      };
    }

    // Defensa en profundidad: filtrar estrictamente asignaciones con estado `EnEjecucion` o `Programado`
    const asignacionesVigentes = (Array.isArray(asignacionesConsultadas)
      ? asignacionesConsultadas
      : []
    )
      .map((a) => {
        if (a instanceof AsignacionDocente) {
          return a;
        }
        if (a && a.docenteIdentificacion === undefined && a.docente_identificacion !== undefined) {
          return AsignacionDocente.desdeFilaBD(a);
        }
        return new AsignacionDocente(a || {});
      })
      .filter((a) => a && a.esVigente());

    if (asignacionesVigentes.length > 0) {
      const asignacionesDTO = asignacionesVigentes.map((a) => a.aDTO());
      const listadoCursos = asignacionesDTO
        .map((a) => `"${a.curso}" (${a.etiquetaEstado || a.estado})`)
        .join(', ');

      const mensajeBloqueo =
        asignacionesDTO.length === 1
          ? `No es posible eliminar al docente porque mantiene una asignación vigente en el curso: ${listadoCursos}.`
          : `No es posible eliminar al docente porque mantiene asignaciones vigentes en los siguientes cursos: ${listadoCursos}.`;

      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ELIMINACION_DOCENTE_BLOQUEADA_ASIGNACIONES',
        entidad: 'docentes',
        registroId: docente.numeroIdentificacion,
        valorAnterior: { estado: docente.estado },
        valorNuevo: { asignacionesVigentes: asignacionesDTO },
        resultado: 'Bloqueado',
        detalle: mensajeBloqueo,
      });

      return {
        exito: false,
        statusCode: 409,
        codigo: 'DOCENTE_CON_ASIGNACIONES_VIGENTES',
        mensaje: mensajeBloqueo,
        asignacionesVigentes: asignacionesDTO,
        docente: docenteDTO,
      };
    }

    // 4. Aplicar baja lógica cambiando únicamente el estado a `Inactivo` (SCRUM-53 / CA-01 / CA-04 / RNF-10)
    try {
      const docenteInactivado = await this.repositorio.cambiarEstado(
        docente.numeroIdentificacion,
        'Inactivo',
        {
          responsable: responsableLimpio,
          valorAnterior: docenteDTO,
        }
      );

      if (!docenteInactivado) {
        return {
          exito: false,
          statusCode: 500,
          codigo: 'ERROR_ELIMINACION_DOCENTE',
          mensaje:
            'No fue posible confirmar la baja lógica del docente. El docente conserva su estado Activo.',
        };
      }

      return {
        exito: true,
        statusCode: 200,
        codigo: 'DOCENTE_ELIMINADO',
        mensaje:
          'El docente fue dado de baja lógicamente (estado Inactivo). Sus datos e historial de asignaciones se conservaron íntegros y queda excluido de nuevas asignaciones.',
        docente:
          typeof docenteInactivado.aDTO === 'function'
            ? docenteInactivado.aDTO()
            : docenteInactivado,
      };
    } catch (_error) {
      // CA-04 / RNF-10: Ante error de almacenamiento, conservar íntegramente el estado Activo
      // AuditoriaDocenteDecorador ya registró el evento `ERROR_ELIMINAR_DOCENTE`.
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_ELIMINACION_DOCENTE',
        mensaje:
          'No fue posible completar la baja lógica debido a un error de almacenamiento. El docente conserva su estado Activo; intente nuevamente.',
      };
    }
  }

  // ============================================================================
  // CONTRATOS PREPARADOS PARA TURNO 5 (CAMILA BOHÓRQUEZ) Y TURNO 6 (STEVEN BENALCÁZAR)
  // ============================================================================

  /**
   * RF-07 / CU-03.2 — Consultar docentes por criterios (Turno 5: Camila Bohórquez — SCRUM-13, SCRUM-44).
   * Cumple CA-01 (consulta general sin criterios), CA-02 (filtros individuales o combinados),
   * CA-03 (sin coincidencias con mensaje amable sin error técnico), CA-05 (protección ante error
   * de recuperación sin datos parciales) y RNF-02 (conserva criterios válidos ante estado inválido).
   *
   * @param {Object} [criterios]
   * @param {string} [responsable='sistema']
   * @returns {Promise<Object>}
   */
  async consultarDocentes(criterios = {}, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    // 1. Validar y normalizar criterios mediante el subsistema ValidadorCriteriosDocente (SCRUM-44)
    const validacion = this.validadorCriterios.validar(criterios);
    if (!validacion.valido) {
      return {
        exito: false,
        statusCode: 400,
        codigo: validacion.codigo,
        mensaje: validacion.mensajeGeneral,
        erroresCampos: validacion.erroresCampos,
        criteriosConservados: validacion.criteriosValidos,
      };
    }

    // 2. Ejecutar consulta a través del repositorio decorado (métricas + auditoría transparentes)
    try {
      const docentes = await this.repositorio.buscar(validacion.criteriosNormalizados);
      const docentesDTO = (Array.isArray(docentes) ? docentes : []).map((doc) =>
        typeof doc.aDTO === 'function' ? doc.aDTO() : doc
      );

      const sinCoincidencias = docentesDTO.length === 0;
      let mensaje;
      if (sinCoincidencias) {
        mensaje = validacion.tieneFiltros
          ? 'No existen docentes que coincidan con los criterios ingresados.'
          : 'Aún no existen docentes registrados en el sistema.';
      } else {
        mensaje = validacion.tieneFiltros
          ? `Se encontraron ${docentesDTO.length} docente(s) que coinciden con los criterios ingresados.`
          : `Se recuperaron ${docentesDTO.length} docente(s) registrados.`;
      }

      return {
        exito: true,
        statusCode: 200,
        codigo: sinCoincidencias ? 'SIN_COINCIDENCIAS' : 'CONSULTA_DOCENTES_EXITOSA',
        mensaje,
        total: docentesDTO.length,
        criteriosAplicados: validacion.criteriosNormalizados,
        docentes: docentesDTO,
      };
    } catch (_error) {
      // CA-05: Error de recuperación -> informar sin devolver datos parciales ni desactualizados
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ERROR_CONSULTA_DOCENTES',
        entidad: 'docentes',
        registroId: null,
        valorAnterior: null,
        valorNuevo: validacion.criteriosNormalizados,
        resultado: 'Error',
        detalle: 'Error de almacenamiento al recuperar el listado de docentes (RF-07 / CA-05).',
      });

      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_CONSULTA_DOCENTES',
        mensaje:
          'No fue posible recuperar el listado de docentes debido a un problema de almacenamiento. Intente nuevamente.',
      };
    }
  }

  /**
   * RF-07 / CU-03.2 — Obtener detalle completo de un docente y su historial (Turno 5: Camila Bohórquez — SCRUM-13, SCRUM-45).
   * Cumple CA-04 (información personal, contacto, área de conocimiento, estado actual FMT-05 e historial)
   * y CA-05 (ante error de recuperación, no devuelve datos incompletos ni desactualizados).
   *
   * @param {string} identificacion
   * @param {string} [responsable='sistema']
   * @returns {Promise<Object>}
   */
  async obtenerDetalleDocente(identificacion, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    const validacion = this.validadorCriterios.validarIdentificacionDetalle(identificacion);
    if (!validacion.valido) {
      return {
        exito: false,
        statusCode: 400,
        codigo: 'IDENTIFICACION_REQUERIDA',
        mensaje: validacion.mensaje,
      };
    }

    try {
      const docente = await this.repositorio.buscarPorIdentificacion(
        validacion.identificacionNormalizada
      );

      if (!docente) {
        return {
          exito: false,
          statusCode: 404,
          codigo: 'DOCENTE_NO_ENCONTRADO',
          mensaje: 'No se encontró ningún docente registrado con la identificación solicitada.',
        };
      }

      const historial = await this.repositorio.consultarHistorialAsignaciones(
        docente.numeroIdentificacion
      );
      const asignacionesDTO = (Array.isArray(historial) ? historial : []).map((asig) =>
        typeof asig.aDTO === 'function' ? asig.aDTO() : asig
      );

      return {
        exito: true,
        statusCode: 200,
        codigo: 'DETALLE_DOCENTE_OBTENIDO',
        mensaje: 'Información detallada del docente recuperada correctamente.',
        docente: typeof docente.aDTO === 'function' ? docente.aDTO() : docente,
        asignaciones: asignacionesDTO,
      };
    } catch (_error) {
      // CA-05: Ante error al recuperar docente o historial, no entregar datos incompletos
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ERROR_DETALLE_DOCENTE',
        entidad: 'docentes',
        registroId: validacion.identificacionNormalizada,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Error',
        detalle: 'Error de almacenamiento al recuperar el detalle completo del docente (RF-07 / CA-05).',
      });

      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_DETALLE_DOCENTE',
        mensaje:
          'No fue posible recuperar la información detallada del docente debido a un problema de almacenamiento. Intente nuevamente.',
      };
    }
  }

  /**
   * RF-32 / CU-03.3 — Actualizar información del docente (Turno 6: Steven Benalcázar — SCRUM-14, SCRUM-48, SCRUM-49).
   * Verifica existencia del docente, bloquea alteraciones sobre campos inmutables (`tipoIdentificacion`,
   * `numeroIdentificacion`, `estado`, `asignaciones`), valida formatos FMT-03/FMT-05 mediante `ValidadorDocente`,
   * detecta la ausencia de cambios reales sin escribir ni auditar innecesariamente, garantiza unicidad de correo
   * excluyendo al propio docente (`existeCorreo(correo, identificacion)`) y persiste de forma atómica (RNF-10)
   * con auditoría automática de valores anteriores y nuevos vía `AuditoriaDocenteDecorador` (RNF-11).
   *
   * @param {string} identificacion Número de identificación del docente a actualizar
   * @param {Object} datosNuevos Campos permitidos (nombres, apellidos, correo, telefono, areaConocimiento)
   * @param {string} [responsable='sistema'] Correo de la Jefa Académica responsable
   * @returns {Promise<Object>}
   */
  async actualizarDocente(identificacion, datosNuevos = {}, responsable = 'sistema') {
    const responsableLimpio =
      typeof responsable === 'string' && responsable.trim().length > 0
        ? responsable.trim().toLowerCase()
        : 'sistema';

    const idLimpio = typeof identificacion === 'string' ? identificacion.trim() : '';
    if (!idLimpio) {
      return {
        exito: false,
        statusCode: 400,
        codigo: 'IDENTIFICACION_REQUERIDA',
        mensaje: 'Debe proporcionar el número de identificación del docente a actualizar.',
      };
    }

    // 1. Verificar que el docente exista (SCRUM-48)
    let docenteActual;
    try {
      docenteActual = await this.repositorio.buscarPorIdentificacion(idLimpio);
    } catch (_error) {
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_ACTUALIZACION_DOCENTE',
        mensaje:
          'No fue posible consultar la información actual del docente debido a un error de almacenamiento. Intente nuevamente.',
      };
    }

    if (!docenteActual) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ACTUALIZACION_DOCENTE_NO_ENCONTRADO',
        entidad: 'docentes',
        registroId: idLimpio,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Fallido',
        detalle: 'Intento de actualización sobre una identificación de docente inexistente.',
      });

      return {
        exito: false,
        statusCode: 404,
        codigo: 'DOCENTE_NO_ENCONTRADO',
        mensaje: 'No se encontró ningún docente registrado con la identificación proporcionada.',
      };
    }

    const dtoActual = typeof docenteActual.aDTO === 'function' ? docenteActual.aDTO() : { ...docenteActual };

    // 2. Protección de campos inmutables (SCRUM-49 / CA-02)
    const verificacionInmutables = this.detectorCambios.validarCamposInmutables(
      datosNuevos,
      docenteActual
    );
    if (!verificacionInmutables.valido) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ACTUALIZACION_DOCENTE_CAMPOS_INMUTABLES',
        entidad: 'docentes',
        registroId: docenteActual.numeroIdentificacion,
        valorAnterior: dtoActual,
        valorNuevo: {
          camposBloqueados: verificacionInmutables.camposBloqueados,
        },
        resultado: 'Bloqueado',
        detalle: verificacionInmutables.mensaje,
      });

      return {
        exito: false,
        statusCode: 400,
        codigo: verificacionInmutables.codigo,
        mensaje: verificacionInmutables.mensaje,
        camposBloqueados: verificacionInmutables.camposBloqueados,
        erroresCampos: verificacionInmutables.erroresCampos,
        docente: dtoActual,
      };
    }

    // 3. Validar completitud y formato FMT-03 / FMT-05 de los campos editables (SCRUM-48 / RNF-02)
    const validacion = this.validador.validarDatosActualizacion(datosNuevos);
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

    // 4. Detección de sin cambios (SCRUM-49 / CA-04): evita UPDATE y auditoría redundantes
    const deteccion = this.detectorCambios.detectarCambios(docenteActual, datosNorm);
    if (!deteccion.hayCambios) {
      return {
        exito: true,
        sinCambios: true,
        statusCode: 200,
        codigo: 'SIN_CAMBIOS_DOCENTE',
        mensaje: 'No existen cambios para guardar.',
        docente: dtoActual,
      };
    }

    // 5. Validar unicidad del correo electrónico excluyendo al propio docente (SCRUM-48 / CA-03 / RNF-09)
    let correoDeOtroDocente = false;
    try {
      correoDeOtroDocente = await this.repositorio.existeCorreo(
        datosNorm.correo,
        docenteActual.numeroIdentificacion
      );
    } catch (_error) {
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_ACTUALIZACION_DOCENTE',
        mensaje:
          'No fue posible validar la disponibilidad del correo electrónico debido a un error de almacenamiento. Se conservaron íntegramente los datos anteriores; intente nuevamente.',
      };
    }

    if (correoDeOtroDocente) {
      const mensajeDuplicado =
        'Ya existe otro docente registrado con el correo electrónico ingresado.';

      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ACTUALIZACION_DOCENTE_CORREO_DUPLICADO',
        entidad: 'docentes',
        registroId: docenteActual.numeroIdentificacion,
        valorAnterior: { correo: docenteActual.correo },
        valorNuevo: { correo: datosNorm.correo },
        resultado: 'Fallido',
        detalle: mensajeDuplicado,
      });

      return {
        exito: false,
        statusCode: 409,
        codigo: 'CORREO_DUPLICADO',
        mensaje: mensajeDuplicado,
        erroresCampos: {
          correo: 'Ya existe otro docente registrado con este correo electrónico.',
        },
      };
    }

    // 6. Construir entidad preservando estrictamente identificación y estado originales (CA-01)
    const docenteAActualizar = new Docente({
      tipoIdentificacion: docenteActual.tipoIdentificacion,
      numeroIdentificacion: docenteActual.numeroIdentificacion,
      nombres: datosNorm.nombres,
      apellidos: datosNorm.apellidos,
      correo: datosNorm.correo,
      telefono: datosNorm.telefono,
      areaConocimiento: datosNorm.areaConocimiento,
      estado: docenteActual.estado,
      creadoEn: docenteActual.creadoEn,
    });

    // 7. Persistencia atómica (RNF-10) + auditoría transparente de valorAnterior/valorNuevo vía Decorador (RNF-11)
    try {
      const docenteActualizado = await this.repositorio.actualizar(docenteAActualizar, {
        responsable: responsableLimpio,
        valorAnterior: dtoActual,
      });

      if (!docenteActualizado) {
        return {
          exito: false,
          statusCode: 500,
          codigo: 'ERROR_ACTUALIZACION_DOCENTE',
          mensaje:
            'No fue posible confirmar la actualización del docente. Se conservaron los datos anteriores; intente nuevamente.',
        };
      }

      return {
        exito: true,
        sinCambios: false,
        statusCode: 200,
        codigo: 'DOCENTE_ACTUALIZADO',
        mensaje: 'Información del docente actualizada correctamente.',
        camposModificados: deteccion.camposModificados,
        docente: typeof docenteActualizado.aDTO === 'function'
          ? docenteActualizado.aDTO()
          : docenteActualizado,
      };
    } catch (error) {
      // Manejo defensivo ante condición de carrera sobre restricción UNIQUE de correo (23505)
      if (error && error.code === '23505') {
        return {
          exito: false,
          statusCode: 409,
          codigo: 'CORREO_DUPLICADO',
          mensaje: 'Ya existe otro docente registrado con el correo electrónico ingresado.',
          erroresCampos: {
            correo: 'Ya existe otro docente registrado con este correo electrónico.',
          },
        };
      }

      // CA-04 / RNF-10: Ante error de almacenamiento, conservar íntegramente los datos anteriores
      // AuditoriaDocenteDecorador ya registró `ERROR_ACTUALIZAR_DOCENTE`.
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_ACTUALIZACION_DOCENTE',
        mensaje:
          'No fue posible guardar los cambios del docente debido a un error de almacenamiento. Se conservaron íntegramente los datos anteriores; intente nuevamente.',
      };
    }
  }
}

module.exports = GestionDocentesFachada;
