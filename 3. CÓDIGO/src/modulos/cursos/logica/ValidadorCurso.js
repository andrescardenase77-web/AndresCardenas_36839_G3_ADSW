/**
 * ValidadorCurso — Subsistema reutilizable de catálogos vigentes y validación para CU-04.
 * Centraliza los catálogos institucionales (RNF-18 / FMT-04) y las reglas de validación
 * para evitar duplicación entre turnos del Sprint 3:
 *  - Turno 1 (Camila Bohórquez — SCRUM-16 / RF-08): validarInformacionAcademica
 *  - Turno 2 (Steven Benalcázar — RF-09): espacio reservado para validarCondiciones y validarCronologia
 *  - Turnos siguientes (RF-10..RF-14): reutilización de catálogos y reglas académicas
 *
 * Trazabilidad: RF-08 (SCRUM-56), FMT-04, RNF-02, RNF-18
 */

const CATALOGO_MODALIDADES = Object.freeze(['Presencial', 'Virtual', 'Híbrido']);

const CATALOGO_TIPOS_CURSO = Object.freeze([
  'Curso Panamericano',
  'Taller',
  'Seminario',
  'Diplomado',
  'Capacitación',
]);

const ESTADOS_CURSO_VALIDOS = Object.freeze([
  'Borrador',
  'Publicado',
  'Reprogramado',
  'Cancelado',
  'Finalizado',
]);

const LONGITUD_MIN_NOMBRE = 3;
const LONGITUD_MAX_NOMBRE = 150;
const LONGITUD_MIN_DESCRIPCION = 5;
const LONGITUD_MAX_DESCRIPCION = 2000;
const LONGITUD_MIN_CONTENIDO = 5;
const LONGITUD_MAX_CONTENIDO = 5000;

class ValidadorCurso {
  /**
   * Devuelve una copia limpia de los catálogos vigentes institucionales (RNF-18 / FMT-04).
   * @returns {{ modalidades: string[], tiposCurso: string[], estados: string[] }}
   */
  static obtenerCatalogos() {
    return {
      modalidades: [...CATALOGO_MODALIDADES],
      tiposCurso: [...CATALOGO_TIPOS_CURSO],
      estados: [...ESTADOS_CURSO_VALIDOS],
    };
  }

  /**
   * Instancia delegada a `ValidadorCurso.obtenerCatalogos()`.
   * @returns {{ modalidades: string[], tiposCurso: string[], estados: string[] }}
   */
  obtenerCatalogos() {
    return ValidadorCurso.obtenerCatalogos();
  }

  /**
   * Normaliza espacios extremos y colapsa múltiples espacios en texto de una línea.
   * @param {*} valor
   * @returns {string}
   */
  normalizarTextoLinea(valor) {
    if (typeof valor !== 'string') {
      return '';
    }
    return valor.trim().replace(/\s+/g, ' ');
  }

  /**
   * Normaliza textos multilínea (descripción, contenido académico) preservando saltos de línea útiles.
   * @param {*} valor
   * @returns {string}
   */
  normalizarTextoMultilinea(valor) {
    if (typeof valor !== 'string') {
      return '';
    }
    return valor
      .replace(/\r\n/g, '\n')
      .trim();
  }

  /**
   * Parsea y valida estrictamente un número entero positivo para horas académicas (> 0).
   * Rechaza decimales, texto no numérico, booleanos, cero y negativos.
   * @param {*} valor
   * @returns {{ presente: boolean, valido: boolean, valor: number|null }}
   */
  parsearHorasAcademicas(valor) {
    if (valor === null || valor === undefined) {
      return { presente: false, valido: false, valor: null };
    }

    if (typeof valor === 'boolean') {
      return { presente: true, valido: false, valor: null };
    }

    if (typeof valor === 'number') {
      if (!Number.isFinite(valor) || !Number.isInteger(valor) || valor <= 0) {
        return { presente: true, valido: false, valor: null };
      }
      return { presente: true, valido: true, valor };
    }

    if (typeof valor === 'string') {
      const limpio = valor.trim();
      if (!limpio) {
        return { presente: false, valido: false, valor: null };
      }
      if (!/^\d+$/.test(limpio)) {
        return { presente: true, valido: false, valor: null };
      }
      const entero = Number.parseInt(limpio, 10);
      if (!Number.isSafeInteger(entero) || entero <= 0) {
        return { presente: true, valido: false, valor: null };
      }
      return { presente: true, valido: true, valor: entero };
    }

    return { presente: true, valido: false, valor: null };
  }

  /**
   * Verifica pertenencia estricta al catálogo vigente de modalidades (FMT-04).
   * @param {string} modalidad
   * @returns {boolean}
   */
  esModalidadValida(modalidad) {
    return typeof modalidad === 'string' && CATALOGO_MODALIDADES.includes(modalidad.trim());
  }

  /**
   * Verifica pertenencia estricta al catálogo vigente de tipos de curso (FMT-04).
   * @param {string} tipo
   * @returns {boolean}
   */
  esTipoCursoValido(tipo) {
    return typeof tipo === 'string' && CATALOGO_TIPOS_CURSO.includes(tipo.trim());
  }

  /**
   * RF-08 / SCRUM-56 — Valida íntegramente la información académica básica del curso.
   * Verifica obligatoriedad de todos los campos académicos, horas académicas enteras > 0
   * y pertenencia estricta de modalidad y tipo a los catálogos vigentes (FMT-04).
   * Devuelve `erroresCampos` detallados por campo para conservar datos válidos en pantalla (RNF-02).
   *
   * @param {Object} [datos]
   * @returns {{
   *   valido: boolean,
   *   codigo: string|null,
   *   mensajeGeneral: string|null,
   *   erroresCampos: Object<string, string>,
   *   datosNormalizados: Object
   * }}
   */
  validarInformacionAcademica(datos = {}) {
    const entrada = datos && typeof datos === 'object' ? datos : {};
    const erroresCampos = {};

    const nombre = this.normalizarTextoLinea(entrada.nombre);
    const descripcion = this.normalizarTextoMultilinea(entrada.descripcion);
    const contenido = this.normalizarTextoMultilinea(entrada.contenido);
    const modalidad = typeof entrada.modalidad === 'string' ? entrada.modalidad.trim() : '';
    const tipo = typeof entrada.tipo === 'string' ? entrada.tipo.trim() : '';
    const horasRes = this.parsearHorasAcademicas(entrada.horasAcademicas);

    let hayFaltantes = false;
    let hayInvalidos = false;

    // 1. Nombre del curso (obligatorio, 3..150 caracteres)
    if (!nombre) {
      erroresCampos.nombre = 'El nombre del curso es obligatorio.';
      hayFaltantes = true;
    } else if (nombre.length < LONGITUD_MIN_NOMBRE || nombre.length > LONGITUD_MAX_NOMBRE) {
      erroresCampos.nombre = `El nombre del curso debe contener entre ${LONGITUD_MIN_NOMBRE} y ${LONGITUD_MAX_NOMBRE} caracteres.`;
      hayInvalidos = true;
    }

    // 2. Descripción (obligatoria, 5..2000 caracteres)
    if (!descripcion) {
      erroresCampos.descripcion = 'La descripción del curso es obligatoria.';
      hayFaltantes = true;
    } else if (
      descripcion.length < LONGITUD_MIN_DESCRIPCION ||
      descripcion.length > LONGITUD_MAX_DESCRIPCION
    ) {
      erroresCampos.descripcion = `La descripción del curso debe contener entre ${LONGITUD_MIN_DESCRIPCION} y ${LONGITUD_MAX_DESCRIPCION} caracteres.`;
      hayInvalidos = true;
    }

    // 3. Contenido académico (obligatorio, 5..5000 caracteres)
    if (!contenido) {
      erroresCampos.contenido = 'El contenido académico del curso es obligatorio.';
      hayFaltantes = true;
    } else if (
      contenido.length < LONGITUD_MIN_CONTENIDO ||
      contenido.length > LONGITUD_MAX_CONTENIDO
    ) {
      erroresCampos.contenido = `El contenido académico debe contener entre ${LONGITUD_MIN_CONTENIDO} y ${LONGITUD_MAX_CONTENIDO} caracteres.`;
      hayInvalidos = true;
    }

    // 4. Horas académicas (obligatorio, entero mayor que cero)
    if (!horasRes.presente) {
      erroresCampos.horasAcademicas = 'El número de horas académicas es obligatorio.';
      hayFaltantes = true;
    } else if (!horasRes.valido) {
      erroresCampos.horasAcademicas =
        'El número de horas académicas debe ser un número entero mayor que cero.';
      hayInvalidos = true;
    }

    // 5. Modalidad (obligatoria y perteneciente al catálogo vigente FMT-04)
    if (!modalidad) {
      erroresCampos.modalidad = 'La modalidad del curso es obligatoria.';
      hayFaltantes = true;
    } else if (!this.esModalidadValida(modalidad)) {
      erroresCampos.modalidad = `La modalidad seleccionada no pertenece al catálogo vigente (${CATALOGO_MODALIDADES.join(', ')}).`;
      hayInvalidos = true;
    }

    // 6. Tipo de curso (obligatorio y perteneciente al catálogo vigente FMT-04)
    if (!tipo) {
      erroresCampos.tipo = 'El tipo de curso es obligatorio.';
      hayFaltantes = true;
    } else if (!this.esTipoCursoValido(tipo)) {
      erroresCampos.tipo = `El tipo de curso seleccionado no pertenece al catálogo vigente (${CATALOGO_TIPOS_CURSO.join(', ')}).`;
      hayInvalidos = true;
    }

    const datosNormalizados = {
      nombre,
      descripcion,
      contenido,
      horasAcademicas: horasRes.valido ? horasRes.valor : null,
      modalidad,
      tipo,
    };

    if (Object.keys(erroresCampos).length > 0) {
      const codigo =
        hayFaltantes && !hayInvalidos ? 'CAMPOS_INCOMPLETOS' : 'DATOS_CURSO_INVALIDOS';
      const mensajeGeneral =
        codigo === 'CAMPOS_INCOMPLETOS'
          ? 'Complete todos los campos académicos obligatorios antes de registrar el curso.'
          : 'Revise los campos señalados; algunos datos académicos son inválidos o están fuera del catálogo vigente.';

      return {
        valido: false,
        codigo,
        mensajeGeneral,
        erroresCampos,
        datosNormalizados,
      };
    }

    return {
      valido: true,
      codigo: null,
      mensajeGeneral: null,
      erroresCampos: {},
      datosNormalizados,
    };
  }

  // ============================================================================
  // ESPACIO RESERVADO PARA TURNO 2 (STEVEN BENALCÁZAR — RF-09)
  // Aquí se agregarán `validarCondiciones(condiciones)` y `validarCronologia(fechas)`
  // cumpliendo `fechaInicioInscripcion <= fechaFinInscripcion < fechaInicioEjecucion <= fechaFinEjecucion`,
  // `cupos > 0`, `costo >= 0` y `requisitos` obligatorios.
  // ============================================================================
}

ValidadorCurso.CATALOGO_MODALIDADES = CATALOGO_MODALIDADES;
ValidadorCurso.CATALOGO_TIPOS_CURSO = CATALOGO_TIPOS_CURSO;
ValidadorCurso.ESTADOS_CURSO_VALIDOS = ESTADOS_CURSO_VALIDOS;

module.exports = ValidadorCurso;
