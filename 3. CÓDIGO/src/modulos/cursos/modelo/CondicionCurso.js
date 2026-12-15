/**
 * Entidad CondicionCurso — alineada con `sic-modelado/CU04_GestionarCursos.puml`
 * y tabla `condiciones_curso` (`sql/schema.sql`).
 * Trazabilidad: RF-09, RF-12, RF-14 -> CU-04 -> Sprint 3 | RNF-08, RNF-09, FMT-04
 */

/**
 * Normaliza un valor DATE de PostgreSQL o string a formato ISO corto `YYYY-MM-DD`.
 * @param {Date|string|null|undefined} valor
 * @returns {string|null}
 */
function normalizarFechaISO(valor) {
  if (!valor) {
    return null;
  }
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) {
      return null;
    }
    return valor.toISOString().slice(0, 10);
  }
  const texto = String(valor).trim();
  if (!texto) {
    return null;
  }
  const coincidencia = texto.match(/^(\d{4}-\d{2}-\d{2})/);
  return coincidencia ? coincidencia[1] : texto;
}

class CondicionCurso {
  /**
   * @param {Object} datos
   * @param {number|null} [datos.id=null]
   * @param {string} datos.cursoCodigo Código del curso padre (FK -> cursos.codigo)
   * @param {Date|string} datos.fechaInicioInscripcion
   * @param {Date|string} datos.fechaFinInscripcion
   * @param {Date|string} datos.fechaInicioEjecucion
   * @param {Date|string} datos.fechaFinEjecucion
   * @param {number} datos.cupos Entero positivo (> 0)
   * @param {number|string} datos.costo Decimal no negativo (>= 0)
   * @param {string} datos.requisitos
   * @param {Date|string|null} [datos.creadoEn=null]
   * @param {Date|string|null} [datos.actualizadoEn=null]
   */
  constructor({
    id = null,
    cursoCodigo = '',
    fechaInicioInscripcion = null,
    fechaFinInscripcion = null,
    fechaInicioEjecucion = null,
    fechaFinEjecucion = null,
    cupos = 0,
    costo = 0,
    requisitos = '',
    creadoEn = null,
    actualizadoEn = null,
  } = {}) {
    this.id = id !== null && id !== undefined ? Number(id) : null;
    this.cursoCodigo = typeof cursoCodigo === 'string' ? cursoCodigo.trim() : '';
    this.fechaInicioInscripcion = normalizarFechaISO(fechaInicioInscripcion);
    this.fechaFinInscripcion = normalizarFechaISO(fechaFinInscripcion);
    this.fechaInicioEjecucion = normalizarFechaISO(fechaInicioEjecucion);
    this.fechaFinEjecucion = normalizarFechaISO(fechaFinEjecucion);
    this.cupos = Number.parseInt(cupos, 10);
    this.costo = Number(Number(costo).toFixed(2));
    this.requisitos = typeof requisitos === 'string' ? requisitos.trim() : '';
    this.creadoEn = creadoEn ? new Date(creadoEn) : null;
    this.actualizadoEn = actualizadoEn ? new Date(actualizadoEn) : null;
  }

  /**
   * Crea una instancia de CondicionCurso a partir de una fila de PostgreSQL.
   * Soporta filas directas de `condiciones_curso` y columnas con prefijo `condicion_`.
   * @param {Object|null} fila
   * @returns {CondicionCurso|null}
   */
  static desdeFilaBD(fila) {
    if (!fila) {
      return null;
    }

    const id = fila.condicion_id !== undefined ? fila.condicion_id : fila.id;
    const cursoCodigo =
      fila.condicion_curso_codigo !== undefined
        ? fila.condicion_curso_codigo
        : fila.curso_codigo || fila.codigo;

    if (
      id === null &&
      fila.fecha_inicio_inscripcion === null &&
      fila.condicion_fecha_inicio_inscripcion === undefined
    ) {
      return null;
    }

    const fechaInicioInscripcion =
      fila.condicion_fecha_inicio_inscripcion !== undefined
        ? fila.condicion_fecha_inicio_inscripcion
        : fila.fecha_inicio_inscripcion;

    if (!fechaInicioInscripcion && id === null) {
      return null;
    }

    return new CondicionCurso({
      id,
      cursoCodigo,
      fechaInicioInscripcion,
      fechaFinInscripcion:
        fila.condicion_fecha_fin_inscripcion !== undefined
          ? fila.condicion_fecha_fin_inscripcion
          : fila.fecha_fin_inscripcion,
      fechaInicioEjecucion:
        fila.condicion_fecha_inicio_ejecucion !== undefined
          ? fila.condicion_fecha_inicio_ejecucion
          : fila.fecha_inicio_ejecucion,
      fechaFinEjecucion:
        fila.condicion_fecha_fin_ejecucion !== undefined
          ? fila.condicion_fecha_fin_ejecucion
          : fila.fecha_fin_ejecucion,
      cupos: fila.condicion_cupos !== undefined ? fila.condicion_cupos : fila.cupos,
      costo: fila.condicion_costo !== undefined ? fila.condicion_costo : fila.costo,
      requisitos:
        fila.condicion_requisitos !== undefined ? fila.condicion_requisitos : fila.requisitos,
      creadoEn:
        fila.condicion_creado_en !== undefined ? fila.condicion_creado_en : fila.creado_en,
      actualizadoEn:
        fila.condicion_actualizado_en !== undefined
          ? fila.condicion_actualizado_en
          : fila.actualizado_en,
    });
  }

  /**
   * Indica si las condiciones definen un curso gratuito (`costo === 0`).
   * @returns {boolean}
   */
  esGratuito() {
    return Number.isFinite(this.costo) && this.costo === 0;
  }

  /**
   * Serialización limpia para respuestas REST y registros de auditoría (RNF-11).
   * @returns {Object}
   */
  aDTO() {
    return {
      id: this.id,
      cursoCodigo: this.cursoCodigo,
      fechaInicioInscripcion: this.fechaInicioInscripcion,
      fechaFinInscripcion: this.fechaFinInscripcion,
      fechaInicioEjecucion: this.fechaInicioEjecucion,
      fechaFinEjecucion: this.fechaFinEjecucion,
      cupos: this.cupos,
      costo: this.costo,
      gratuito: this.esGratuito(),
      requisitos: this.requisitos,
      creadoEn: this.creadoEn ? this.creadoEn.toISOString() : null,
      actualizadoEn: this.actualizadoEn ? this.actualizadoEn.toISOString() : null,
    };
  }
}

module.exports = CondicionCurso;
