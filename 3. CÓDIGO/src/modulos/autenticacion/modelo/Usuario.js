/**
 * Entidad Usuario — alineada con `sic-modelado/CU01_AccederSistema.puml`
 * Trazabilidad: RF-04, RF-05, RF-27 -> CU-01
 */
class Usuario {
  /**
   * @param {Object} datos
   * @param {number|null} [datos.id]
   * @param {string} datos.correo
   * @param {string} datos.contrasenaHash
   * @param {string|null} [datos.perfil]
   * @param {string} [datos.estado='Activo']
   * @param {number} [datos.intentosFallidos=0]
   * @param {Date|string|null} [datos.bloqueadoHasta=null]
   * @param {boolean} [datos.contrasenaTemporal=false]
   * @param {Date|string|null} [datos.creadoEn=null]
   * @param {Date|string|null} [datos.actualizadoEn=null]
   */
  constructor({
    id = null,
    correo,
    contrasenaHash,
    perfil = null,
    estado = 'Activo',
    intentosFallidos = 0,
    bloqueadoHasta = null,
    contrasenaTemporal = false,
    creadoEn = null,
    actualizadoEn = null,
  }) {
    this.id = id;
    this.correo = typeof correo === 'string' ? correo.trim().toLowerCase() : '';
    this.contrasenaHash = contrasenaHash || '';
    this.perfil = perfil || null;
    this.estado = estado || 'Activo';
    this.intentosFallidos = Number(intentosFallidos) || 0;
    this.bloqueadoHasta = bloqueadoHasta ? new Date(bloqueadoHasta) : null;
    this.contrasenaTemporal = Boolean(contrasenaTemporal);
    this.creadoEn = creadoEn ? new Date(creadoEn) : null;
    this.actualizadoEn = actualizadoEn ? new Date(actualizadoEn) : null;
  }

  /**
   * Crea una instancia de Usuario a partir de una fila de PostgreSQL.
   * @param {Object|null} fila
   * @returns {Usuario|null}
   */
  static desdeFilaBD(fila) {
    if (!fila) {
      return null;
    }
    return new Usuario({
      id: fila.id,
      correo: fila.correo,
      contrasenaHash: fila.contrasena_hash,
      perfil: fila.perfil,
      estado: fila.estado,
      intentosFallidos: fila.intentos_fallidos,
      bloqueadoHasta: fila.bloqueado_hasta,
      contrasenaTemporal: fila.contrasena_temporal,
      creadoEn: fila.creado_en,
      actualizadoEn: fila.actualizado_en,
    });
  }

  /**
   * Indica si la cuenta está en estado Activo.
   * @returns {boolean}
   */
  estaActivo() {
    return this.estado === 'Activo';
  }

  /**
   * Indica si la cuenta se encuentra temporalmente bloqueada (FMT-02).
   * @param {Date} [ahora=new Date()]
   * @returns {boolean}
   */
  estaBloqueado(ahora = new Date()) {
    if (!this.bloqueadoHasta) {
      return false;
    }
    return this.bloqueadoHasta.getTime() > ahora.getTime();
  }

  /**
   * Calcula los minutos restantes de bloqueo temporal (redondeo hacia arriba).
   * @param {Date} [ahora=new Date()]
   * @returns {number}
   */
  minutosBloqueoRestantes(ahora = new Date()) {
    if (!this.estaBloqueado(ahora)) {
      return 0;
    }
    const diffMs = this.bloqueadoHasta.getTime() - ahora.getTime();
    return Math.max(1, Math.ceil(diffMs / 60000));
  }

  /**
   * Indica si el usuario posee un perfil asignado no vacío.
   * @returns {boolean}
   */
  tienePerfilAsignado() {
    return typeof this.perfil === 'string' && this.perfil.trim().length > 0;
  }

  /**
   * Representación segura sin incluir el hash de la contraseña (RNF-15).
   * @returns {Object}
   */
  aDTO() {
    return {
      id: this.id,
      correo: this.correo,
      perfil: this.perfil,
      estado: this.estado,
      intentosFallidos: this.intentosFallidos,
      bloqueadoHasta: this.bloqueadoHasta ? this.bloqueadoHasta.toISOString() : null,
      contrasenaTemporal: this.contrasenaTemporal,
    };
  }
}

module.exports = Usuario;
