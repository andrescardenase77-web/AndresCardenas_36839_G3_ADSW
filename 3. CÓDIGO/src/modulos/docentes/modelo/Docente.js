/**
 * Entidad Docente — alineada con `sic-modelado/CU03_GestionarDocentes.puml` y tabla `docentes` (`schema.sql`).
 * Trazabilidad: RF-06, RF-07, RF-32, RF-33 -> CU-03 -> Sprint 2 | FMT-03, FMT-05
 */
class Docente {
  /**
   * @param {Object} datos
   * @param {string} datos.tipoIdentificacion 'Cedula' | 'Pasaporte'
   * @param {string} datos.numeroIdentificacion Identificador único (PK)
   * @param {string} datos.nombres
   * @param {string} datos.apellidos
   * @param {string} datos.correo Normalizado en minúsculas (FMT-03)
   * @param {string|null} [datos.telefono=null] Opcional (7-15 dígitos con prefijo opcional +)
   * @param {string} datos.areaConocimiento
   * @param {string} [datos.estado='Activo'] 'Activo' | 'Inactivo'
   * @param {Date|string|null} [datos.creadoEn=null]
   * @param {Date|string|null} [datos.actualizadoEn=null]
   */
  constructor({
    tipoIdentificacion,
    numeroIdentificacion,
    nombres,
    apellidos,
    correo,
    telefono = null,
    areaConocimiento,
    estado = 'Activo',
    creadoEn = null,
    actualizadoEn = null,
  }) {
    this.tipoIdentificacion =
      typeof tipoIdentificacion === 'string' ? tipoIdentificacion.trim() : '';
    this.numeroIdentificacion =
      typeof numeroIdentificacion === 'string' ? numeroIdentificacion.trim() : '';
    this.nombres = typeof nombres === 'string' ? nombres.trim() : '';
    this.apellidos = typeof apellidos === 'string' ? apellidos.trim() : '';
    this.correo = typeof correo === 'string' ? correo.trim().toLowerCase() : '';
    this.telefono =
      typeof telefono === 'string' && telefono.trim().length > 0 ? telefono.trim() : null;
    this.areaConocimiento = typeof areaConocimiento === 'string' ? areaConocimiento.trim() : '';
    this.estado = estado || 'Activo';
    this.creadoEn = creadoEn ? new Date(creadoEn) : null;
    this.actualizadoEn = actualizadoEn ? new Date(actualizadoEn) : null;
  }

  /**
   * Crea una instancia de Docente a partir de una fila de PostgreSQL.
   * @param {Object|null} fila
   * @returns {Docente|null}
   */
  static desdeFilaBD(fila) {
    if (!fila) {
      return null;
    }
    return new Docente({
      tipoIdentificacion: fila.tipo_identificacion,
      numeroIdentificacion: fila.numero_identificacion,
      nombres: fila.nombres,
      apellidos: fila.apellidos,
      correo: fila.correo,
      telefono: fila.telefono,
      areaConocimiento: fila.area_conocimiento,
      estado: fila.estado,
      creadoEn: fila.creado_en,
      actualizadoEn: fila.actualizado_en,
    });
  }

  /**
   * Indica si el docente se encuentra en estado Activo (disponible para nuevas asignaciones).
   * @returns {boolean}
   */
  estaActivo() {
    return this.estado === 'Activo';
  }

  /**
   * Indica si el docente fue dado de baja lógicamente (estado Inactivo).
   * @returns {boolean}
   */
  estaInactivo() {
    return this.estado === 'Inactivo';
  }

  /**
   * Devuelve el nombre completo del docente.
   * @returns {string}
   */
  nombreCompleto() {
    return `${this.nombres} ${this.apellidos}`.trim();
  }

  /**
   * Serialización limpia para respuestas REST y registros de auditoría (RNF-11).
   * @returns {Object}
   */
  aDTO() {
    return {
      tipoIdentificacion: this.tipoIdentificacion,
      numeroIdentificacion: this.numeroIdentificacion,
      nombres: this.nombres,
      apellidos: this.apellidos,
      nombreCompleto: this.nombreCompleto(),
      correo: this.correo,
      telefono: this.telefono,
      areaConocimiento: this.areaConocimiento,
      estado: this.estado,
      creadoEn: this.creadoEn ? this.creadoEn.toISOString() : null,
      actualizadoEn: this.actualizadoEn ? this.actualizadoEn.toISOString() : null,
    };
  }
}

module.exports = Docente;
