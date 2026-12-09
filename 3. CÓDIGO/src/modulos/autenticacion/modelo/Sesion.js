/**
 * Entidad Sesion — alineada con `sic-modelado/CU01_AccederSistema.puml`
 * Trazabilidad: RF-04 -> CU-01.1, FMT-01, FMT-02
 */
class Sesion {
  /**
   * @param {Object} datos
   * @param {string} datos.idSesion
   * @param {string} datos.usuarioCorreo
   * @param {string} datos.perfil
   * @param {Array<Object>} [datos.permisos=[]]
   * @param {boolean} [datos.restringidaCambioPassword=false]
   * @param {Date|string} [datos.fechaInicio=new Date()]
   * @param {boolean} [datos.activa=true]
   */
  constructor({
    idSesion,
    usuarioCorreo,
    perfil,
    permisos = [],
    restringidaCambioPassword = false,
    fechaInicio = new Date(),
    activa = true,
  }) {
    this.idSesion = idSesion;
    this.usuarioCorreo = typeof usuarioCorreo === 'string' ? usuarioCorreo.trim().toLowerCase() : '';
    this.perfil = perfil;
    this.permisos = Array.isArray(permisos) ? permisos : [];
    this.restringidaCambioPassword = Boolean(restringidaCambioPassword);
    this.fechaInicio = fechaInicio ? new Date(fechaInicio) : new Date();
    this.activa = Boolean(activa);
  }

  /**
   * Crea una instancia de Sesion a partir de una fila de PostgreSQL.
   * @param {Object|null} fila
   * @returns {Sesion|null}
   */
  static desdeFilaBD(fila) {
    if (!fila) {
      return null;
    }
    const permisosParseados =
      typeof fila.permisos === 'string' ? JSON.parse(fila.permisos) : fila.permisos || [];

    return new Sesion({
      idSesion: fila.id_sesion,
      usuarioCorreo: fila.usuario_correo,
      perfil: fila.perfil,
      permisos: permisosParseados,
      restringidaCambioPassword: fila.restringida_cambio_password,
      fechaInicio: fila.fecha_inicio,
      activa: fila.activa,
    });
  }

  /**
   * Serialización limpia para respuestas HTTP JSON.
   */
  aDTO() {
    return {
      idSesion: this.idSesion,
      usuarioCorreo: this.usuarioCorreo,
      perfil: this.perfil,
      permisos: this.permisos,
      restringidaCambioPassword: this.restringidaCambioPassword,
      fechaInicio: this.fechaInicio.toISOString(),
      activa: this.activa,
    };
  }
}

module.exports = Sesion;
