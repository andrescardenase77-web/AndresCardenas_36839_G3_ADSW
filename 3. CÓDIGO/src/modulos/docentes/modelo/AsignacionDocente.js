/**
 * Entidad AsignacionDocente — alineada con `sic-modelado/CU03_GestionarDocentes.puml`
 * y tabla `asignaciones_docente` (`schema.sql`).
 * Trazabilidad: RF-07, RF-33 -> CU-03 -> Sprint 2 | RNF-08 (Integridad referencial)
 */
const ESTADOS_ASIGNACION_VIGENTES = Object.freeze(['EnEjecucion', 'Programado']);
const ESTADOS_ASIGNACION_VALIDOS = Object.freeze(['EnEjecucion', 'Programado', 'Finalizado']);

class AsignacionDocente {
  /**
   * @param {Object} datos
   * @param {number|null} [datos.id=null]
   * @param {string} datos.docenteIdentificacion
   * @param {string} datos.curso
   * @param {Date|string|null} [datos.fechaAsignacion=null]
   * @param {string} datos.estado 'EnEjecucion' | 'Programado' | 'Finalizado'
   */
  constructor({
    id = null,
    docenteIdentificacion,
    curso,
    fechaAsignacion = null,
    estado = 'Programado',
  }) {
    this.id = id !== null && id !== undefined ? Number(id) : null;
    this.docenteIdentificacion =
      typeof docenteIdentificacion === 'string' ? docenteIdentificacion.trim() : '';
    this.curso = typeof curso === 'string' ? curso.trim() : '';
    if (fechaAsignacion instanceof Date) {
      this.fechaAsignacion = Number.isNaN(fechaAsignacion.getTime())
        ? null
        : new Date(fechaAsignacion.getTime());
    } else if (typeof fechaAsignacion === 'string' && fechaAsignacion.trim().length > 0) {
      const fechaParseada = new Date(fechaAsignacion.trim());
      this.fechaAsignacion = Number.isNaN(fechaParseada.getTime()) ? null : fechaParseada;
    } else {
      this.fechaAsignacion = null;
    }
    this.estado = typeof estado === 'string' ? estado.trim() : '';
  }

  /**
   * Crea una instancia de AsignacionDocente a partir de una fila de PostgreSQL.
   * @param {Object|null} fila
   * @returns {AsignacionDocente|null}
   */
  static desdeFilaBD(fila) {
    if (!fila) {
      return null;
    }
    return new AsignacionDocente({
      id: fila.id,
      docenteIdentificacion: fila.docente_identificacion,
      curso: fila.curso,
      fechaAsignacion: fila.fecha_asignacion,
      estado: fila.estado,
    });
  }

  /**
   * Indica si la asignación está vigente (`EnEjecucion` o `Programado`) e impide la baja lógica (RF-33).
   * @returns {boolean}
   */
  esVigente() {
    return ESTADOS_ASIGNACION_VIGENTES.includes(this.estado);
  }

  /**
   * Etiqueta legible del estado de asignación para mensajes al usuario (RNF-02).
   * @returns {string}
   */
  etiquetaEstado() {
    if (this.estado === 'EnEjecucion') {
      return 'En ejecución';
    }
    if (this.estado === 'Programado') {
      return 'Programado';
    }
    if (this.estado === 'Finalizado') {
      return 'Finalizado';
    }
    return this.estado;
  }

  /**
   * Serialización limpia para respuestas REST y mensajes de detalle.
   * @returns {Object}
   */
  aDTO() {
    return {
      id: this.id,
      docenteIdentificacion: this.docenteIdentificacion,
      curso: this.curso,
      fechaAsignacion: this.fechaAsignacion
        ? this.fechaAsignacion.toISOString().slice(0, 10)
        : null,
      estado: this.estado,
      etiquetaEstado: this.etiquetaEstado(),
      vigente: this.esVigente(),
    };
  }
}

AsignacionDocente.ESTADOS_VIGENTES = ESTADOS_ASIGNACION_VIGENTES;
AsignacionDocente.ESTADOS_VALIDOS = ESTADOS_ASIGNACION_VALIDOS;

module.exports = AsignacionDocente;
