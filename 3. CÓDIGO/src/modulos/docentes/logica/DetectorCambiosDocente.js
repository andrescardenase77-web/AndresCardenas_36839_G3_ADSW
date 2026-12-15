/**
 * DetectorCambiosDocente — Subsistema cohesivo de reglas de actualización para RF-32 (Turno 6).
 * Complementa a `ValidadorDocente` dentro de `GestionDocentesFachada` (Patrón Fachada)
 * con dos responsabilidades claras y desacopladas (RNF-18):
 *  1. Protección de campos inmutables (SCRUM-49 / CA-02): rechaza explícitamente cualquier
 *     intento de alterar `tipoIdentificacion`, `numeroIdentificacion`, `estado` o `asignaciones`
 *     mediante la operación de actualización de datos del docente.
 *  2. Detección de cambios reales (SCRUM-49 / CA-04): compara los campos editables normalizados
 *     contra el registro vigente para informar "No existen cambios para guardar." sin ejecutar
 *     una escritura innecesaria ni disparar auditoría redundante.
 *
 * Trazabilidad: SCRUM-14 (SCRUM-49) -> RF-32 Actualizar información del docente -> CU-03 -> Sprint 2
 */
const ValidadorDocente = require('./ValidadorDocente');

const CAMPOS_EDITABLES = Object.freeze([
  'nombres',
  'apellidos',
  'correo',
  'telefono',
  'areaConocimiento',
]);

const ETIQUETAS_INMUTABLES = Object.freeze({
  tipoIdentificacion: 'tipo de identificación',
  numeroIdentificacion: 'número de identificación',
  estado: 'estado',
  asignaciones: 'historial de asignaciones',
});

class DetectorCambiosDocente {
  /**
   * @param {ValidadorDocente} [validador] Instancia reutilizada para normalización consistente (FMT-03/FMT-05)
   */
  constructor(validador = new ValidadorDocente()) {
    this.validador = validador;
  }

  /**
   * Verifica si la solicitud intenta alterar campos inmutables del docente (CA-02 / SCRUM-49).
   * Regla de negocio: en RF-32 no se permite modificar tipo de identificación, número de
   * identificación, estado ni el historial de asignaciones.
   *
   * Nota: si el cliente reenvía un campo inmutable con el MISMO valor vigente (por compatibilidad),
   * no se considera alteración; si envía un valor distinto —o si envía el atributo `asignaciones`—
   * la operación es rechazada explícitamente conservando intactos los datos y el historial.
   *
   * @param {Object} datosSolicitados Payload recibido en `PUT /api/docentes/:identificacion`
   * @param {Object} docenteActual Entidad `Docente` o DTO vigente en persistencia
   * @returns {{
   *   valido: boolean,
   *   codigo: string|null,
   *   mensaje: string|null,
   *   camposBloqueados: string[],
   *   erroresCampos: Object<string, string>
   * }}
   */
  validarCamposInmutables(datosSolicitados = {}, docenteActual = {}) {
    const entrada = datosSolicitados && typeof datosSolicitados === 'object' ? datosSolicitados : {};
    const actual = docenteActual && typeof docenteActual === 'object' ? docenteActual : {};

    const camposBloqueados = [];
    const erroresCampos = {};

    // 1. tipoIdentificacion (soporta alias snake_case defensivamente)
    const valorTipoSolicitado =
      entrada.tipoIdentificacion !== undefined
        ? entrada.tipoIdentificacion
        : entrada.tipo_identificacion;

    if (valorTipoSolicitado !== undefined) {
      const tipoActual = this.validador.normalizarTipoIdentificacion(actual.tipoIdentificacion || '');
      const tipoNuevoNorm =
        valorTipoSolicitado === null
          ? ''
          : this.validador.normalizarTipoIdentificacion(
              typeof valorTipoSolicitado === 'string'
                ? valorTipoSolicitado
                : String(valorTipoSolicitado)
            );
      const tipoCrudo = valorTipoSolicitado === null ? '' : String(valorTipoSolicitado).trim();
      const difiereTipo =
        tipoCrudo.length === 0 ||
        !tipoNuevoNorm ||
        (tipoActual && tipoNuevoNorm !== tipoActual);

      if (difiereTipo) {
        camposBloqueados.push('tipoIdentificacion');
        erroresCampos.tipoIdentificacion =
          'El tipo de identificación es inmutable y no puede modificarse mediante esta operación.';
      }
    }

    // 2. numeroIdentificacion (soporta alias snake_case defensivamente)
    const valorNumeroSolicitado =
      entrada.numeroIdentificacion !== undefined
        ? entrada.numeroIdentificacion
        : entrada.numero_identificacion;

    if (valorNumeroSolicitado !== undefined) {
      const numeroActual = String(actual.numeroIdentificacion || '').trim().toLowerCase();
      const numeroSolicitado =
        valorNumeroSolicitado === null ? '' : String(valorNumeroSolicitado).trim().toLowerCase();
      if (!numeroSolicitado || numeroSolicitado !== numeroActual) {
        camposBloqueados.push('numeroIdentificacion');
        erroresCampos.numeroIdentificacion =
          'El número de identificación es inmutable y no puede modificarse mediante esta operación.';
      }
    }

    // 3. estado
    if (entrada.estado !== undefined) {
      const estadoActual = String(actual.estado || '').trim().toLowerCase();
      const estadoSolicitado =
        entrada.estado === null ? '' : String(entrada.estado).trim().toLowerCase();
      if (!estadoSolicitado || estadoSolicitado !== estadoActual) {
        camposBloqueados.push('estado');
        erroresCampos.estado =
          'El estado del docente no puede modificarse desde esta operación; utilice la opción correspondiente de gestión de estado.';
      }
    }

    // 4. asignaciones / historial de asignaciones (nunca editable desde RF-32)
    const intentaTocarAsignaciones =
      (Object.prototype.hasOwnProperty.call(entrada, 'asignaciones') &&
        entrada.asignaciones !== undefined) ||
      (Object.prototype.hasOwnProperty.call(entrada, 'historialAsignaciones') &&
        entrada.historialAsignaciones !== undefined);

    if (intentaTocarAsignaciones) {
      camposBloqueados.push('asignaciones');
      erroresCampos.asignaciones =
        'El historial de asignaciones del docente no puede alterarse mediante esta operación.';
    }

    if (camposBloqueados.length > 0) {
      const etiquetas = camposBloqueados.map((campo) => ETIQUETAS_INMUTABLES[campo] || campo);
      const listaLegible =
        etiquetas.length === 1
          ? etiquetas[0]
          : `${etiquetas.slice(0, -1).join(', ')} ni ${etiquetas[etiquetas.length - 1]}`;

      return {
        valido: false,
        codigo: 'MODIFICACION_CAMPOS_INMUTABLES',
        mensaje: `No está permitido modificar ${listaLegible} mediante la actualización de datos del docente. Los valores registrados y el historial se conservan intactos.`,
        camposBloqueados,
        erroresCampos,
      };
    }

    return {
      valido: true,
      codigo: null,
      mensaje: null,
      camposBloqueados: [],
      erroresCampos: {},
    };
  }

  /**
   * Compara los 5 campos editables normalizados contra los datos actuales del docente
   * para determinar si existen modificaciones reales que ameriten persistencia y auditoría.
   *
   * @param {Object} docenteActual Entidad `Docente` o DTO vigente
   * @param {Object} datosNormalizados Salida de `ValidadorDocente.validarDatosActualizacion`
   * @returns {{
   *   hayCambios: boolean,
   *   camposModificados: string[],
   *   cambios: Object<string, { anterior: string|null, nuevo: string|null }>
   * }}
   */
  detectarCambios(docenteActual = {}, datosNormalizados = {}) {
    const actual = docenteActual && typeof docenteActual === 'object' ? docenteActual : {};
    const nuevos = datosNormalizados && typeof datosNormalizados === 'object' ? datosNormalizados : {};

    const estadoActualNormalizado = {
      nombres: this.validador.normalizarTexto(actual.nombres),
      apellidos: this.validador.normalizarTexto(actual.apellidos),
      correo: this.validador.normalizarCorreo(actual.correo),
      telefono: this.validador.normalizarTelefono(actual.telefono),
      areaConocimiento: this.validador.normalizarTexto(actual.areaConocimiento),
    };

    const estadoNuevoNormalizado = {
      nombres: this.validador.normalizarTexto(nuevos.nombres),
      apellidos: this.validador.normalizarTexto(nuevos.apellidos),
      correo: this.validador.normalizarCorreo(nuevos.correo),
      telefono: this.validador.normalizarTelefono(nuevos.telefono),
      areaConocimiento: this.validador.normalizarTexto(nuevos.areaConocimiento),
    };

    const camposModificados = [];
    const cambios = {};

    for (const campo of CAMPOS_EDITABLES) {
      const valorAnterior = estadoActualNormalizado[campo];
      const valorNuevo = estadoNuevoNormalizado[campo];
      if (valorAnterior !== valorNuevo) {
        camposModificados.push(campo);
        cambios[campo] = {
          anterior: valorAnterior,
          nuevo: valorNuevo,
        };
      }
    }

    return {
      hayCambios: camposModificados.length > 0,
      camposModificados,
      cambios,
    };
  }
}

module.exports = DetectorCambiosDocente;
module.exports.CAMPOS_EDITABLES = CAMPOS_EDITABLES;
