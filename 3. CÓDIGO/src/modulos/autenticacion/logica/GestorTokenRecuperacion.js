/**
 * GestorTokenRecuperacion — Subsistema de gestión de tokens de recuperación de un solo uso.
 * Encapsulado tras `AutenticacionFachada` (Patrón Fachada) para RF-27 / SCRUM-11.
 *
 * Responsabilidades:
 *  - Generación criptográficamente segura con `crypto.randomBytes` (256 bits / 64 hex chars).
 *  - Cálculo de caducidad configurable alineada a FMT-02 (`TOKEN_EXPIRACION_MIN = 30`).
 *  - Verificación de existencia, uso único (`usado === false`) y vigencia (`ahora <= fechaExpiracion`).
 */
const crypto = require('crypto');
const TokenRecuperacion = require('../modelo/TokenRecuperacion');
const { TOKEN_EXPIRACION_MIN } = require('./PoliticaAcceso');

const BYTES_TOKEN_DEFECTO = 32;

class GestorTokenRecuperacion {
  /**
   * @param {Object} [opciones]
   * @param {number} [opciones.minutosExpiracion=TOKEN_EXPIRACION_MIN]
   * @param {number} [opciones.bytesLongitud=32]
   */
  constructor({
    minutosExpiracion = TOKEN_EXPIRACION_MIN,
    bytesLongitud = BYTES_TOKEN_DEFECTO,
  } = {}) {
    this.minutosExpiracion = Math.max(1, Number(minutosExpiracion) || TOKEN_EXPIRACION_MIN);
    this.bytesLongitud = Math.max(16, Number(bytesLongitud) || BYTES_TOKEN_DEFECTO);
  }

  /**
   * Normaliza el valor de un token recibido desde formulario o URL.
   * @param {string} valor
   * @returns {string}
   */
  normalizarToken(valor) {
    if (typeof valor !== 'string') {
      return '';
    }
    return valor.trim();
  }

  /**
   * Genera un valor criptográfico único e impredecible mediante `crypto.randomBytes`.
   * @returns {string}
   */
  generarValorSeguro() {
    return crypto.randomBytes(this.bytesLongitud).toString('hex');
  }

  /**
   * Crea una entidad `TokenRecuperacion` lista para persistirse.
   * @param {string} usuarioCorreo Correo normalizado del usuario
   * @param {Object} [opciones]
   * @param {Date} [opciones.ahora=new Date()]
   * @param {number} [opciones.minutosExpiracion]
   * @returns {TokenRecuperacion}
   */
  generarToken(usuarioCorreo, { ahora = new Date(), minutosExpiracion } = {}) {
    const correoLimpio = typeof usuarioCorreo === 'string' ? usuarioCorreo.trim().toLowerCase() : '';
    if (!correoLimpio) {
      throw new Error('Se requiere un correo electrónico válido para emitir un token de recuperación.');
    }

    const duracionMin = Math.max(1, Number(minutosExpiracion) || this.minutosExpiracion);
    const fechaEmision = new Date(ahora.getTime());
    const fechaExpiracion = new Date(fechaEmision.getTime() + duracionMin * 60 * 1000);

    return new TokenRecuperacion({
      valor: this.generarValorSeguro(),
      usuarioCorreo: correoLimpio,
      fechaExpiracion,
      usado: false,
      creadoEn: fechaEmision,
    });
  }

  /**
   * Valida si un token recuperado de base de datos existe, no ha sido usado y sigue vigente.
   * Devuelve mensajes claros y sin códigos técnicos para el usuario final (RNF-02).
   *
   * @param {TokenRecuperacion|null} tokenEntidad
   * @param {Date} [ahora=new Date()]
   * @returns {{ valido: boolean, codigo: string|null, mensaje: string|null }}
   */
  validarToken(tokenEntidad, ahora = new Date()) {
    if (!tokenEntidad) {
      return {
        valido: false,
        codigo: 'TOKEN_INVALIDO',
        mensaje:
          'El enlace o código de recuperación no es válido. Solicite un nuevo enlace para restablecer su contraseña.',
      };
    }

    if (tokenEntidad.usado === true) {
      return {
        valido: false,
        codigo: 'TOKEN_USADO',
        mensaje:
          'Este enlace de recuperación ya fue utilizado. Solicite un nuevo enlace si necesita cambiar su contraseña.',
      };
    }

    const momento = ahora instanceof Date ? ahora : new Date(ahora);
    if (!tokenEntidad.estaVigente(momento)) {
      return {
        valido: false,
        codigo: 'TOKEN_EXPIRADO',
        mensaje:
          'El enlace de recuperación ha expirado. Solicite un nuevo enlace para continuar.',
      };
    }

    return {
      valido: true,
      codigo: null,
      mensaje: null,
    };
  }
}

module.exports = GestorTokenRecuperacion;
