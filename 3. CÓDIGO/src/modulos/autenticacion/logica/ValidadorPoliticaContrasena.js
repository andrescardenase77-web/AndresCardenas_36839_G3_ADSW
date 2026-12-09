/**
 * ValidadorPoliticaContrasena — Subsistema reutilizable de validación de contraseñas (FMT-02).
 * Extraído en el Turno 2 (Camila Bohórquez — SCRUM-10 / RF-05) para ser invocado tanto por
 * `AutenticacionFachada.cambiarContrasena` (RF-05) como por `restablecerContrasena` (RF-27, Turno 3)
 * y `ValidadorCredenciales`, eliminando duplicación de reglas de negocio (RNF-18).
 *
 * Política institucional FMT-02 (SRS-120):
 *  - Longitud entre 8 y 64 caracteres (configurados en `PoliticaAcceso.js`).
 *  - Al menos 1 letra mayúscula (A-Z).
 *  - Al menos 1 letra minúscula (a-z).
 *  - Al menos 1 número (0-9).
 *  - Al menos 1 carácter especial (no alfanumérico ni espacio).
 */
const {
  LONGITUD_MIN_CONTRASENA,
  LONGITUD_MAX_CONTRASENA,
} = require('./PoliticaAcceso');

const REGLAS_FMT02 = Object.freeze({
  LONGITUD_MIN: LONGITUD_MIN_CONTRASENA,
  LONGITUD_MAX: LONGITUD_MAX_CONTRASENA,
  REGEX_MAYUSCULA: /[A-Z]/,
  REGEX_MINUSCULA: /[a-z]/,
  REGEX_NUMERO: /[0-9]/,
  REGEX_ESPECIAL: /[^A-Za-z0-9\s]/,
});

class ValidadorPoliticaContrasena {
  /**
   * Evalúa cada regla de FMT-02 de forma individual sobre una contraseña.
   * @param {string} contrasena
   * @returns {{
   *   valida: boolean,
   *   reglas: {
   *     longitud: boolean,
   *     mayuscula: boolean,
   *     minuscula: boolean,
   *     numero: boolean,
   *     especial: boolean
   *   },
   *   errores: string[]
   * }}
   */
  validarPolitica(contrasena) {
    if (typeof contrasena !== 'string' || contrasena.length === 0) {
      return {
        valida: false,
        reglas: {
          longitud: false,
          mayuscula: false,
          minuscula: false,
          numero: false,
          especial: false,
        },
        errores: ['La nueva contraseña es obligatoria.'],
      };
    }

    const reglas = {
      longitud:
        contrasena.length >= REGLAS_FMT02.LONGITUD_MIN &&
        contrasena.length <= REGLAS_FMT02.LONGITUD_MAX,
      mayuscula: REGLAS_FMT02.REGEX_MAYUSCULA.test(contrasena),
      minuscula: REGLAS_FMT02.REGEX_MINUSCULA.test(contrasena),
      numero: REGLAS_FMT02.REGEX_NUMERO.test(contrasena),
      especial: REGLAS_FMT02.REGEX_ESPECIAL.test(contrasena),
    };

    const errores = [];
    if (!reglas.longitud) {
      errores.push(
        `Debe tener entre ${REGLAS_FMT02.LONGITUD_MIN} y ${REGLAS_FMT02.LONGITUD_MAX} caracteres.`
      );
    }
    if (!reglas.mayuscula) {
      errores.push('Debe incluir al menos una letra mayúscula.');
    }
    if (!reglas.minuscula) {
      errores.push('Debe incluir al menos una letra minúscula.');
    }
    if (!reglas.numero) {
      errores.push('Debe incluir al menos un número.');
    }
    if (!reglas.especial) {
      errores.push('Debe incluir al menos un carácter especial.');
    }

    return {
      valida: errores.length === 0,
      reglas,
      errores,
    };
  }

  /**
   * Alias de compatibilidad para invocaciones existentes.
   * @param {string} contrasena
   */
  validarPoliticaContrasena(contrasena) {
    return this.validarPolitica(contrasena);
  }

  /**
   * Verifica que la confirmación coincida exactamente con la nueva contraseña.
   * @param {string} nuevaContrasena
   * @param {string} confirmacion
   * @returns {{ valida: boolean, mensaje: string|null }}
   */
  validarConfirmacion(nuevaContrasena, confirmacion) {
    if (typeof confirmacion !== 'string' || confirmacion.length === 0) {
      return {
        valida: false,
        mensaje: 'La confirmación de la nueva contraseña es obligatoria.',
      };
    }
    if (nuevaContrasena !== confirmacion) {
      return {
        valida: false,
        mensaje: 'La confirmación no coincide con la nueva contraseña.',
      };
    }
    return {
      valida: true,
      mensaje: null,
    };
  }

  /**
   * Valida todos los campos del formulario de cambio de contraseña (RF-05).
   * Retorna errores específicos por campo sin códigos técnicos (RNF-02).
   *
   * @param {Object} entrada
   * @param {string} entrada.contrasenaActual
   * @param {string} entrada.nuevaContrasena
   * @param {string} entrada.confirmacion
   * @returns {{
   *   valido: boolean,
   *   codigo: string|null,
   *   mensajeGeneral: string|null,
   *   erroresCampos: Object,
   *   reglas: Object
   * }}
   */
  validarCamposCambio({ contrasenaActual, nuevaContrasena, confirmacion } = {}) {
    const erroresCampos = {};
    const actualTexto = typeof contrasenaActual === 'string' ? contrasenaActual : '';
    const nuevaTexto = typeof nuevaContrasena === 'string' ? nuevaContrasena : '';
    const confirmacionTexto = typeof confirmacion === 'string' ? confirmacion : '';

    if (!actualTexto) {
      erroresCampos.contrasenaActual = 'Ingrese su contraseña actual.';
    }
    if (!nuevaTexto) {
      erroresCampos.nuevaContrasena = 'Ingrese la nueva contraseña.';
    }
    if (!confirmacionTexto) {
      erroresCampos.confirmacion = 'Confirme la nueva contraseña.';
    }

    const resultadoPolitica = this.validarPolitica(nuevaTexto);

    if (Object.keys(erroresCampos).length > 0) {
      return {
        valido: false,
        codigo: 'CAMPOS_INCOMPLETOS',
        mensajeGeneral: 'Complete todos los campos obligatorios para cambiar su contraseña.',
        erroresCampos,
        reglas: resultadoPolitica.reglas,
      };
    }

    if (!resultadoPolitica.valida) {
      erroresCampos.nuevaContrasena = `La nueva contraseña no cumple los requisitos de seguridad: ${resultadoPolitica.errores.join(' ')}`;
    }

    const resultadoConfirmacion = this.validarConfirmacion(nuevaTexto, confirmacionTexto);
    if (!resultadoConfirmacion.valida) {
      erroresCampos.confirmacion = resultadoConfirmacion.mensaje;
    }

    if (Object.keys(erroresCampos).length > 0) {
      const codigo = !resultadoPolitica.valida
        ? 'POLITICA_CONTRASENA_INCUMPLIDA'
        : 'CONFIRMACION_NO_COINCIDE';
      const mensajeGeneral = !resultadoPolitica.valida
        ? 'La nueva contraseña no cumple con la política de seguridad institucional.'
        : 'La confirmación no coincide con la nueva contraseña ingresada.';

      return {
        valido: false,
        codigo,
        mensajeGeneral,
        erroresCampos,
        reglas: resultadoPolitica.reglas,
      };
    }

    return {
      valido: true,
      codigo: null,
      mensajeGeneral: null,
      erroresCampos: {},
      reglas: resultadoPolitica.reglas,
    };
  }

  /**
   * Valida nueva contraseña y confirmación para restablecimiento sin contraseña actual
   * (contrato reutilizable preparado para Turno 3: Steven Benalcázar — RF-27 / SCRUM-11).
   *
   * @param {Object} entrada
   * @param {string} entrada.nuevaContrasena
   * @param {string} entrada.confirmacion
   * @returns {{
   *   valido: boolean,
   *   codigo: string|null,
   *   mensajeGeneral: string|null,
   *   erroresCampos: Object,
   *   reglas: Object
   * }}
   */
  validarNuevaYConfirmacion({ nuevaContrasena, confirmacion } = {}) {
    const erroresCampos = {};
    const nuevaTexto = typeof nuevaContrasena === 'string' ? nuevaContrasena : '';
    const confirmacionTexto = typeof confirmacion === 'string' ? confirmacion : '';

    if (!nuevaTexto) {
      erroresCampos.nuevaContrasena = 'Ingrese la nueva contraseña.';
    }
    if (!confirmacionTexto) {
      erroresCampos.confirmacion = 'Confirme la nueva contraseña.';
    }

    const resultadoPolitica = this.validarPolitica(nuevaTexto);

    if (Object.keys(erroresCampos).length > 0) {
      return {
        valido: false,
        codigo: 'CAMPOS_INCOMPLETOS',
        mensajeGeneral: 'Complete la nueva contraseña y su confirmación.',
        erroresCampos,
        reglas: resultadoPolitica.reglas,
      };
    }

    if (!resultadoPolitica.valida) {
      erroresCampos.nuevaContrasena = `La nueva contraseña no cumple los requisitos de seguridad: ${resultadoPolitica.errores.join(' ')}`;
    }

    const resultadoConfirmacion = this.validarConfirmacion(nuevaTexto, confirmacionTexto);
    if (!resultadoConfirmacion.valida) {
      erroresCampos.confirmacion = resultadoConfirmacion.mensaje;
    }

    if (Object.keys(erroresCampos).length > 0) {
      const codigo = !resultadoPolitica.valida
        ? 'POLITICA_CONTRASENA_INCUMPLIDA'
        : 'CONFIRMACION_NO_COINCIDE';
      const mensajeGeneral = !resultadoPolitica.valida
        ? 'La nueva contraseña no cumple con la política de seguridad institucional.'
        : 'La confirmación no coincide con la nueva contraseña ingresada.';

      return {
        valido: false,
        codigo,
        mensajeGeneral,
        erroresCampos,
        reglas: resultadoPolitica.reglas,
      };
    }

    return {
      valido: true,
      codigo: null,
      mensajeGeneral: null,
      erroresCampos: {},
      reglas: resultadoPolitica.reglas,
    };
  }
}

module.exports = ValidadorPoliticaContrasena;
module.exports.REGLAS_FMT02 = REGLAS_FMT02;
