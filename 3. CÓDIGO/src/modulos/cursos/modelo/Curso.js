/**
 * Entidad Curso — alineada con `sic-modelado/CU04_GestionarCursos.puml`
 * y tabla `cursos` (`sql/schema.sql`).
 * Trazabilidad: RF-08..RF-14 -> CU-04 -> Sprint 3 | FMT-04, RNF-08, RNF-09
 */
const CondicionCurso = require('./CondicionCurso');

class Curso {
  /**
   * @param {Object} datos
   * @param {string} [datos.codigo=''] Código único del curso (PK, ej. CUR-2026-000123)
   * @param {string} datos.nombre Nombre académico del curso
   * @param {string} datos.descripcion Descripción general del curso
   * @param {string} datos.contenido Contenido académico / temario
   * @param {number} datos.horasAcademicas Número de horas académicas (entero > 0)
   * @param {string} datos.modalidad 'Presencial' | 'Virtual' | 'Híbrido'
   * @param {string} datos.tipo Tipo de curso perteneciente al catálogo vigente
   * @param {string} [datos.estado='Borrador'] 'Borrador' | 'Publicado' | 'Reprogramado' | 'Cancelado' | 'Finalizado'
   * @param {boolean} [datos.gratuito=false]
   * @param {CondicionCurso|Object|null} [datos.condicion=null]
   * @param {Date|string|null} [datos.creadoEn=null]
   * @param {Date|string|null} [datos.actualizadoEn=null]
   */
  constructor({
    codigo = '',
    nombre = '',
    descripcion = '',
    contenido = '',
    horasAcademicas = 0,
    modalidad = '',
    tipo = '',
    estado = 'Borrador',
    gratuito = false,
    condicion = null,
    creadoEn = null,
    actualizadoEn = null,
  } = {}) {
    this.codigo = typeof codigo === 'string' ? codigo.trim() : '';
    this.nombre = typeof nombre === 'string' ? nombre.trim() : '';
    this.descripcion = typeof descripcion === 'string' ? descripcion.trim() : '';
    this.contenido = typeof contenido === 'string' ? contenido.trim() : '';
    this.horasAcademicas = Number.parseInt(horasAcademicas, 10);
    this.modalidad = typeof modalidad === 'string' ? modalidad.trim() : '';
    this.tipo = typeof tipo === 'string' ? tipo.trim() : '';
    this.estado = typeof estado === 'string' && estado.trim() ? estado.trim() : 'Borrador';
    this.gratuito = Boolean(gratuito);
    this.condicion = condicion
      ? condicion instanceof CondicionCurso
        ? condicion
        : new CondicionCurso(condicion)
      : null;
    this.creadoEn = creadoEn ? new Date(creadoEn) : null;
    this.actualizadoEn = actualizadoEn ? new Date(actualizadoEn) : null;
  }

  /**
   * Crea una instancia de Curso a partir de una fila de PostgreSQL.
   * Si la fila incluye columnas de `condiciones_curso` (con prefijo `condicion_`),
   * reconstruye automáticamente la entidad `CondicionCurso` asociada.
   * @param {Object|null} fila
   * @returns {Curso|null}
   */
  static desdeFilaBD(fila) {
    if (!fila) {
      return null;
    }

    const tieneCondicion =
      fila.condicion_id !== null &&
      fila.condicion_id !== undefined;

    const condicion = tieneCondicion ? CondicionCurso.desdeFilaBD(fila) : null;

    return new Curso({
      codigo: fila.codigo,
      nombre: fila.nombre,
      descripcion: fila.descripcion,
      contenido: fila.contenido,
      horasAcademicas: fila.horas_academicas,
      modalidad: fila.modalidad,
      tipo: fila.tipo,
      estado: fila.estado,
      gratuito: fila.gratuito,
      condicion,
      creadoEn: fila.creado_en,
      actualizadoEn: fila.actualizado_en,
    });
  }

  /**
   * Indica si el curso se encuentra en estado inicial Borrador (FMT-04).
   * @returns {boolean}
   */
  esBorrador() {
    return this.estado === 'Borrador';
  }

  /**
   * Indica si el curso está publicado.
   * @returns {boolean}
   */
  estaPublicado() {
    return this.estado === 'Publicado';
  }

  /**
   * Indica si el curso cuenta con condiciones de inscripción y ejecución configuradas (RF-09).
   * @returns {boolean}
   */
  tieneCondicionesConfiguradas() {
    return this.condicion !== null;
  }

  /**
   * Serialización limpia para respuestas REST y registros de auditoría (RNF-11).
   * @returns {Object}
   */
  aDTO() {
    return {
      codigo: this.codigo,
      nombre: this.nombre,
      descripcion: this.descripcion,
      contenido: this.contenido,
      horasAcademicas: this.horasAcademicas,
      modalidad: this.modalidad,
      tipo: this.tipo,
      estado: this.estado,
      gratuito: this.gratuito,
      tieneCondiciones: this.tieneCondicionesConfiguradas(),
      condicion: this.condicion ? this.condicion.aDTO() : null,
      creadoEn: this.creadoEn ? this.creadoEn.toISOString() : null,
      actualizadoEn: this.actualizadoEn ? this.actualizadoEn.toISOString() : null,
    };
  }
}

module.exports = Curso;
