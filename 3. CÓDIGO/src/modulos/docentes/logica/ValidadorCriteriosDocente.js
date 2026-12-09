/**
 * ValidadorCriteriosDocente — Subsistema reutilizable de validación y normalización
 * de criterios de consulta y detalle para CU-03 / RF-07 (Turno 5: Camila Bohórquez — SCRUM-13).
 *
 * Responsabilidades:
 *  - Normalizar criterios opcionales (`identificacion`, `busqueda`, `estado` y alias compatibles).
 *  - Validar estrictamente que `estado` (cuando se envía y no es `Todos`) sea `Activo` o `Inactivo`.
 *  - Ante un criterio inválido, devolver errores claros por campo sin códigos técnicos (RNF-02)
 *    conservando intactos los demás criterios válidos ingresados por la Jefa Académica.
 *  - Validar el identificador recibido en consultas de detalle (`obtenerDetalleDocente`).
 */
const ESTADOS_DOCENTE_VALIDOS = Object.freeze(['Activo', 'Inactivo']);

const LONGITUD_MAX_IDENTIFICACION = 20;
const LONGITUD_MAX_BUSQUEDA = 120;

class ValidadorCriteriosDocente {
  /**
   * Normaliza espacios extremos y colapsa espacios múltiples internos.
   * @param {string} valor
   * @returns {string}
   */
  normalizarTexto(valor) {
    if (typeof valor !== 'string') {
      return '';
    }
    return valor.trim().replace(/\s+/g, ' ');
  }

  /**
   * Valida y normaliza los criterios de búsqueda de docentes (SCRUM-44 / CA-01..CA-03 / RNF-02).
   * Soporta criterios individuales o combinados:
   *  - `identificacion`: búsqueda parcial o exacta por cédula/pasaporte (máx. 20 chars)
   *  - `busqueda`: búsqueda por nombres, apellidos o área de conocimiento (máx. 120 chars)
   *  - `estado`: vacío/`Todos` (sin filtro), `Activo` o `Inactivo`
   *  - Alias compatibles: `nombres`, `apellidos`, `areaConocimiento`, `texto`, `q`
   *
   * @param {Object} [criterios]
   * @returns {{
   *   valido: boolean,
   *   codigo: string|null,
   *   mensajeGeneral: string|null,
   *   erroresCampos: Object<string, string>,
   *   criteriosNormalizados: Object,
   *   criteriosValidos: Object,
   *   tieneFiltros: boolean
   * }}
   */
  validar(criterios = {}) {
    const entrada = criterios && typeof criterios === 'object' ? criterios : {};
    const erroresCampos = {};

    const identificacionCruda =
      entrada.identificacion !== undefined && entrada.identificacion !== null
        ? String(entrada.identificacion).trim()
        : '';

    const busquedaCruda = this.normalizarTexto(
      typeof entrada.busqueda === 'string'
        ? entrada.busqueda
        : typeof entrada.q === 'string'
          ? entrada.q
          : ''
    );

    const nombres = this.normalizarTexto(entrada.nombres);
    const apellidos = this.normalizarTexto(entrada.apellidos);
    const areaConocimiento = this.normalizarTexto(entrada.areaConocimiento);
    const texto = this.normalizarTexto(entrada.texto);

    const estadoCrudo =
      entrada.estado !== undefined && entrada.estado !== null
        ? String(entrada.estado).trim()
        : '';

    // 1. Validar identificación (si fue provista)
    let identificacionValida = '';
    if (identificacionCruda) {
      if (identificacionCruda.length > LONGITUD_MAX_IDENTIFICACION) {
        erroresCampos.identificacion =
          'El número de identificación para búsqueda no puede superar los 20 caracteres.';
      } else {
        identificacionValida = identificacionCruda;
      }
    }

    // 2. Validar búsqueda libre por nombres, apellidos o área de conocimiento
    let busquedaValida = '';
    if (busquedaCruda) {
      if (busquedaCruda.length > LONGITUD_MAX_BUSQUEDA) {
        erroresCampos.busqueda =
          'El texto de búsqueda no puede superar los 120 caracteres.';
      } else {
        busquedaValida = busquedaCruda;
      }
    }

    // 3. Validar estrictamente `estado` si fue provisto (solo `Activo`, `Inactivo` o `Todos`)
    let estadoValido = '';
    if (estadoCrudo && estadoCrudo.toLowerCase() !== 'todos') {
      const coincidencia = ESTADOS_DOCENTE_VALIDOS.find(
        (estadoPermitido) => estadoPermitido.toLowerCase() === estadoCrudo.toLowerCase()
      );
      if (!coincidencia) {
        erroresCampos.estado =
          'El estado seleccionado no es válido. Seleccione Activo, Inactivo o Todos.';
      } else {
        estadoValido = coincidencia;
      }
    }

    const criteriosValidos = {
      identificacion: identificacionValida,
      busqueda: busquedaValida,
      nombres,
      apellidos,
      areaConocimiento,
      texto,
      estado: estadoValido,
    };

    const tieneFiltros = Boolean(
      criteriosValidos.identificacion ||
        criteriosValidos.busqueda ||
        criteriosValidos.nombres ||
        criteriosValidos.apellidos ||
        criteriosValidos.areaConocimiento ||
        criteriosValidos.texto ||
        criteriosValidos.estado
    );

    if (Object.keys(erroresCampos).length > 0) {
      const mensajeGeneral = erroresCampos.estado
        ? 'El criterio de estado ingresado no es válido. Corrija el estado a Activo o Inactivo; los demás criterios válidos se conservan.'
        : 'Revise los criterios de búsqueda señalados; los demás criterios válidos se conservan.';

      return {
        valido: false,
        codigo: 'CRITERIOS_CONSULTA_INVALIDOS',
        mensajeGeneral,
        erroresCampos,
        criteriosNormalizados: criteriosValidos,
        criteriosValidos,
        tieneFiltros,
      };
    }

    return {
      valido: true,
      codigo: null,
      mensajeGeneral: null,
      erroresCampos: {},
      criteriosNormalizados: criteriosValidos,
      criteriosValidos,
      tieneFiltros,
    };
  }

  /**
   * Valida la identificación recibida para recuperar el detalle de un docente (SCRUM-45 / CA-04).
   * @param {string} identificacion
   * @returns {{ valido: boolean, identificacionNormalizada: string, mensaje: string|null }}
   */
  validarIdentificacionDetalle(identificacion) {
    const limpia =
      typeof identificacion === 'string' || typeof identificacion === 'number'
        ? String(identificacion).trim()
        : '';

    if (!limpia) {
      return {
        valido: false,
        identificacionNormalizada: '',
        mensaje: 'Debe proporcionar el número de identificación del docente a consultar.',
      };
    }

    if (limpia.length > LONGITUD_MAX_IDENTIFICACION) {
      return {
        valido: false,
        identificacionNormalizada: '',
        mensaje: 'El número de identificación proporcionado excede la longitud permitida.',
      };
    }

    return {
      valido: true,
      identificacionNormalizada: limpia,
      mensaje: null,
    };
  }
}

ValidadorCriteriosDocente.ESTADOS_VALIDOS = ESTADOS_DOCENTE_VALIDOS;

module.exports = ValidadorCriteriosDocente;
