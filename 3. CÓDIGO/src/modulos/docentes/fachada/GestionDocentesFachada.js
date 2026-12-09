/**
 * Patrón Fachada — GestionDocentesFachada
 * Punto de entrada único para las rutas REST y pantallas de CU-03 (Gestión de docentes).
 * Evolución arquitectónica de `ControlDocente` (`sic-modelado/CU03_GestionarDocentes.puml`),
 * coordinando:
 *  - ValidadorDocente (FMT-03, FMT-05, algoritmo oficial de cédula ecuatoriana)
 *  - RepositorioDocente envuelto por AuditoriaDocenteDecorador (RNF-11)
 *
 * Responsabilidades por turno (Sprint 2 — CU-03):
 *  - Turno 4 (Andrés Cárdenas — SCRUM-12 / RF-06 y SCRUM-15 / RF-33):
 *      registrarDocente, eliminarDocente (IMPLEMENTADO)
 *  - Turno 5 (Camila Bohórquez — SCRUM-13 / RF-07):
 *      consultarDocentes, obtenerDetalleDocente (CONTRATO PREPARADO)
 *  - Turno 6 (Steven Benalcázar — SCRUM-14 / RF-32):
 *      actualizarDocente (CONTRATO PREPARADO)
 */
const Docente = require('../modelo/Docente');
const ValidadorDocente = require('../logica/ValidadorDocente');
const RepositorioDocente = require('../datos/RepositorioDocente');
const AuditoriaDocenteDecorador = require('../datos/decoradores/AuditoriaDocenteDecorador');

class GestionDocentesFachada {
  /**
   * Permite inyección de dependencias para pruebas unitarias y desacoplamiento (RNF-18).
   * Por defecto envuelve `RepositorioDocente` con `AuditoriaDocenteDecorador` (RNF-11).
   *
   * @param {Object} [dependencias]
   * @param {Object} [dependencias.repositorio]
   * @param {ValidadorDocente} [dependencias.validador]
   */
  constructor({ repositorio = null, validador = new ValidadorDocente() } = {}) {
    this.repositorio =
      repositorio || new AuditoriaDocenteDecorador(new RepositorioDocente());
    this.validador = validador;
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

    // 1. Verificar existencia del docente
    const docente = await this.repositorio.buscarPorIdentificacion(idLimpio);
    if (!docente) {
      await this._auditar({
        usuarioResponsable: responsableLimpio,
        accion: 'ELIMINACION_DOCENTE_NO_ENCONTRADO',
        entidad: 'docentes',
        registroId: idLimpio,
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
        docente: docente.aDTO(),
      };
    }

    // 3. Consultar asignaciones vigentes (`EnEjecucion` o `Programado`) (SCRUM-52 / CA-02)
    const asignacionesVigentes = await this.repositorio.consultarAsignacionesVigentes(
      docente.numeroIdentificacion
    );

    if (Array.isArray(asignacionesVigentes) && asignacionesVigentes.length > 0) {
      const asignacionesDTO = asignacionesVigentes.map((a) =>
        typeof a.aDTO === 'function' ? a.aDTO() : a
      );
      const listadoCursos = asignacionesDTO
        .map((a) => `"${a.curso}" (${a.etiquetaEstado || a.estado})`)
        .join(', ');

      const mensajeBloqueo = `No es posible eliminar al docente porque mantiene asignaciones vigentes en los siguientes cursos: ${listadoCursos}.`;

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
        docente: docente.aDTO(),
      };
    }

    // 4. Aplicar baja lógica cambiando únicamente el estado a `Inactivo` (SCRUM-53 / CA-01 / CA-04 / RNF-10)
    try {
      const docenteInactivado = await this.repositorio.cambiarEstado(
        docente.numeroIdentificacion,
        'Inactivo',
        {
          responsable: responsableLimpio,
          valorAnterior: docente.aDTO(),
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
        docente: docenteInactivado.aDTO(),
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
   * RF-07 / CU-03.2 — Consultar docentes por criterios (Reservado para Turno 5: Camila Bohórquez — SCRUM-13).
   * @param {Object} [_criterios]
   * @returns {Promise<Object>}
   */
  async consultarDocentes(_criterios = {}) {
    return {
      exito: false,
      statusCode: 501,
      codigo: 'NO_IMPLEMENTADO',
      mensaje: 'La consulta de docentes (RF-07) está reservada para el Turno 5 (Camila Bohórquez).',
    };
  }

  /**
   * RF-07 / CU-03.2 — Obtener detalle completo de un docente y su historial (Reservado para Turno 5: Camila Bohórquez — SCRUM-13).
   * @param {string} _identificacion
   * @returns {Promise<Object>}
   */
  async obtenerDetalleDocente(_identificacion) {
    return {
      exito: false,
      statusCode: 501,
      codigo: 'NO_IMPLEMENTADO',
      mensaje:
        'La consulta de detalle de docente (RF-07) está reservada para el Turno 5 (Camila Bohórquez).',
    };
  }

  /**
   * RF-32 / CU-03.3 — Actualizar datos de un docente (Reservado para Turno 6: Steven Benalcázar — SCRUM-14).
   * @param {string} _identificacion
   * @param {Object} _datos
   * @param {string} [_responsable]
   * @returns {Promise<Object>}
   */
  async actualizarDocente(_identificacion, _datos, _responsable = 'sistema') {
    return {
      exito: false,
      statusCode: 501,
      codigo: 'NO_IMPLEMENTADO',
      mensaje:
        'La actualización de docentes (RF-32) está reservada para el Turno 6 (Steven Benalcázar).',
    };
  }
}

module.exports = GestionDocentesFachada;
