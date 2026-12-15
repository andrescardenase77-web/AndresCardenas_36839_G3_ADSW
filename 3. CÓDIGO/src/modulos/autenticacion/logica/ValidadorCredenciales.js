/**
 * ValidadorCredenciales — Subsistema de validación de entradas y políticas.
 * Trazabilidad: FMT-02 (política de contraseñas), FMT-03 (formato correo en minúsculas),
 *               RF-04 flujos 4.a y 4.b, y soporte listo para RF-05 / RF-27.
 */
const ValidadorPoliticaContrasena = require('./ValidadorPoliticaContrasena');

// Formato usuario@dominio (FMT-03)
const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

class ValidadorCredenciales {
  /**
   * @param {ValidadorPoliticaContrasena} [validadorPolitica]
   */
  constructor(validadorPolitica = new ValidadorPoliticaContrasena()) {
    this.validadorPolitica = validadorPolitica;
  }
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
   * Delega la validación de la política de contraseñas FMT-02 al subsistema
   * reutilizable `ValidadorPoliticaContrasena` para evitar duplicación de reglas (RNF-18).
   * @param {string} contrasena
   * @returns {{ valida: boolean, reglas: Object, errores: string[] }}
   */
  validarPoliticaContrasena(contrasena) {
    return this.validadorPolitica.validarPolitica(contrasena);
  }
}

module.exports = ValidadorCredenciales;
