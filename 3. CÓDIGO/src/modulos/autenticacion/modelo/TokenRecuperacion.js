/**
 * Entidad TokenRecuperacion — alineada con `sic-modelado/CU01_AccederSistema.puml`
 * Trazabilidad: RF-27 -> CU-01.3, FMT-02 (un solo uso, caducidad 30 minutos)
 */
class TokenRecuperacion {
  /**
   * @param {Object} datos
   * @param {string} datos.valor
   * @param {string} datos.usuarioCorreo
   * @param {Date|string} datos.fechaExpiracion
   * @param {boolean} [datos.usado=false]
   * @param {Date|string} [datos.creadoEn=new Date()]
   */
  constructor({
    valor,
    usuarioCorreo,
    fechaExpiracion,
    usado = false,
    creadoEn = new Date(),
  }) {
    this.valor = valor;
    this.usuarioCorreo = typeof usuarioCorreo === 'string' ? usuarioCorreo.trim().toLowerCase() : '';
    this.fechaExpiracion = fechaExpiracion ? new Date(fechaExpiracion) : new Date();
    this.usado = Boolean(usado);
    this.creadoEn = creadoEn ? new Date(creadoEn) : new Date();
  }

  /**
   * Crea una instancia de TokenRecuperacion a partir de una fila de PostgreSQL.
   * @param {Object|null} fila
   * @returns {TokenRecuperacion|null}
   */
  static desdeFilaBD(fila) {
    if (!fila) {
      return null;
    }
    return new TokenRecuperacion({
      valor: fila.valor,
      usuarioCorreo: fila.usuario_correo,
      fechaExpiracion: fila.fecha_expiracion,
      usado: fila.usado,
      creadoEn: fila.creado_en,
    });
  }

  /**
   * Verifica si el token no ha sido usado y aún no ha expirado (ahora <= fechaExpiracion).
   * @param {Date} [ahora=new Date()]
   * @returns {boolean}
   */
  estaVigente(ahora = new Date()) {
    return !this.usado && ahora.getTime() <= this.fechaExpiracion.getTime();
  }
}

module.exports = TokenRecuperacion;
