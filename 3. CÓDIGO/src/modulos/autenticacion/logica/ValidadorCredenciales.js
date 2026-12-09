/**
 * ValidadorCredenciales — Subsistema de validación de entradas y políticas.
 * Trazabilidad: FMT-02 (política de contraseñas), FMT-03 (formato correo en minúsculas),
 *               RF-04 flujos 4.a y 4.b, y soporte listo para RF-05 / RF-27.
 */
const {
  LONGITUD_MIN_CONTRASENA,
  LONGITUD_MAX_CONTRASENA,
} = require('./PoliticaAcceso');

// Formato usuario@dominio (FMT-03)
const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

class ValidadorCredenciales {
  /**
   * Normaliza el correo eliminando espacios extremos y convirtiéndolo a minúsculas (FMT-03).
   * @param {string} correo
   * @returns {string}
   */
  normalizarCorreo(correo) {
    if (typeof correo !== 'string') {
      return '';
    }
    return correo.trim().toLowerCase();
  }

  /**
   * Valida si el correo cumple la estructura usuario@dominio (FMT-03).
   * @param {string} correo
   * @returns {boolean}
   */
  validarFormatoCorreo(correo) {
    const normalizado = this.normalizarCorreo(correo);
    if (!normalizado || normalizado.length > 150) {
      return false;
    }
    return REGEX_CORREO.test(normalizado);
  }

  /**
   * Valida campos obligatorios y formato de entrada para RF-04 (flujos 4.a y 4.b).
   * Devuelve errores por campo para cumplir RNF-02.
   * @param {string} correo
   * @param {string} contrasena
   * @returns {{ valido: boolean, correoNormalizado: string, erroresCampos: Object, mensajeGeneral: string|null, codigoFlujo: string|null }}
   */
  validarCamposLogin(correo, contrasena) {
    const erroresCampos = {};
    const correoLimpio = typeof correo === 'string' ? correo.trim() : '';
    const contrasenaTexto = typeof contrasena === 'string' ? contrasena : '';

    if (!correoLimpio) {
      erroresCampos.correo = 'El correo electrónico institucional es obligatorio.';
    }
    if (!contrasenaTexto) {
      erroresCampos.contrasena = 'La contraseña de acceso es obligatoria.';
    }

    // Flujo alternativo 4.a: Campos obligatorios incompletos
    if (Object.keys(erroresCampos).length > 0) {
      return {
        valido: false,
        correoNormalizado: this.normalizarCorreo(correoLimpio),
        erroresCampos,
        mensajeGeneral: 'Complete todos los campos obligatorios para iniciar sesión.',
        codigoFlujo: '4.a',
      };
    }

    const correoNormalizado = this.normalizarCorreo(correoLimpio);

    // Flujo alternativo 4.b: Formato de correo electrónico inválido (FMT-03)
    if (!this.validarFormatoCorreo(correoNormalizado)) {
      erroresCampos.correo =
        'El correo electrónico no cumple el formato requerido (usuario@dominio).';
      return {
        valido: false,
        correoNormalizado,
        erroresCampos,
        mensajeGeneral: 'El correo electrónico no cumple el formato requerido.',
        codigoFlujo: '4.b',
      };
    }

    return {
      valido: true,
      correoNormalizado,
      erroresCampos: {},
      mensajeGeneral: null,
      codigoFlujo: null,
    };
  }

  /**
   * Valida la política de contraseñas establecida en FMT-02 (listo para Turno 2 RF-05 y Turno 3 RF-27):
   * 8 a 64 caracteres, al menos 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial.
   * @param {string} contrasena
   * @returns {{ valida: boolean, errores: string[] }}
   */
  validarPoliticaContrasena(contrasena) {
    const errores = [];
    if (typeof contrasena !== 'string') {
      return { valida: false, errores: ['La contraseña es obligatoria.'] };
    }
    if (contrasena.length < LONGITUD_MIN_CONTRASENA || contrasena.length > LONGITUD_MAX_CONTRASENA) {
      errores.push(
        `La contraseña debe tener entre ${LONGITUD_MIN_CONTRASENA} y ${LONGITUD_MAX_CONTRASENA} caracteres.`
      );
    }
    if (!/[A-Z]/.test(contrasena)) {
      errores.push('La contraseña debe incluir al menos una letra mayúscula.');
    }
    if (!/[a-z]/.test(contrasena)) {
      errores.push('La contraseña debe incluir al menos una letra minúscula.');
    }
    if (!/[0-9]/.test(contrasena)) {
      errores.push('La contraseña debe incluir al menos un número.');
    }
    if (!/[^A-Za-z0-9\s]/.test(contrasena)) {
      errores.push('La contraseña debe incluir al menos un carácter especial.');
    }

    return {
      valida: errores.length === 0,
      errores,
    };
  }
}

module.exports = ValidadorCredenciales;
