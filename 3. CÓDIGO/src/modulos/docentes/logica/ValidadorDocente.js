/**
 * ValidadorDocente — Subsistema reutilizable de validación y normalización para CU-03.
 * Diseñado para ser compartido por:
 *  - Turno 4 (Andrés Cárdenas — RF-06 Registrar docente / RF-33 Eliminar docente)
 *  - Turno 5 (Camila Bohórquez — RF-07 Consultar docentes)
 *  - Turno 6 (Steven Benalcázar — RF-32 Actualizar docente)
 *
 * Trazabilidad: FMT-03 (correo normalizado en minúsculas), FMT-05 (datos de docente,
 * cédula ecuatoriana de 10 dígitos con dígito verificador módulo 10, pasaporte 5-20 alfanumérico,
 * nombres/apellidos válidos, teléfono opcional 7-15 dígitos con prefijo +), RNF-02, RNF-18.
 */

const TIPOS_IDENTIFICACION_MAP = Object.freeze({
  cedula: 'Cedula',
  'cédula': 'Cedula',
  pasaporte: 'Pasaporte',
});

const ESTADOS_DOCENTE_VALIDOS = Object.freeze(['Activo', 'Inactivo']);

// FMT-03: estructura usuario@dominio
const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// FMT-05: pasaporte alfanumérico de 5 a 20 caracteres
const REGEX_PASAPORTE = /^[A-Za-z0-9]{5,20}$/;

// FMT-05: nombres y apellidos con letras (incluyendo acentos/ñ/ü), espacios, apóstrofes y guiones
const REGEX_NOMBRE_APELLIDO =
  /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+(?:[\s'-][A-Za-zÁÉÍÓÚáéíóúÑñÜü]+)*$/;

// FMT-05: teléfono opcional de 7 a 15 dígitos con prefijo opcional '+'
const REGEX_TELEFONO = /^\+?[0-9]{7,15}$/;

// Área de conocimiento: letras, números, espacios y signos académicos frecuentes
const REGEX_AREA_CONOCIMIENTO =
  /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü0-9][A-Za-zÁÉÍÓÚáéíóúÑñÜü0-9\s.,/()\-:&+]{1,119}$/;

class ValidadorDocente {
  /**
   * Normaliza espacios extremos y colapsa múltiples espacios internos a uno solo.
   * @param {string} valor
   * @returns {string}
   */
  normalizarTexto(valor) {
    if (typeof valor !== 'string') {
      return '';
    }
    return valor.trim().replace(/\s+/g, ' ');
  }

  /**
   * Normaliza el tipo de identificación al valor canónico de BD (`Cedula` | `Pasaporte`).
   * @param {string} tipo
   * @returns {string}
   */
  normalizarTipoIdentificacion(tipo) {
    if (typeof tipo !== 'string') {
      return '';
    }
    const clave = tipo.trim().toLowerCase();
    return TIPOS_IDENTIFICACION_MAP[clave] || '';
  }

  /**
   * Normaliza el número de identificación:
   *  - Cedula: elimina espacios extremos (se esperan 10 dígitos)
   *  - Pasaporte: elimina espacios extremos y convierte a mayúsculas
   * @param {string} tipoNormalizado
   * @param {string} numero
   * @returns {string}
   */
  normalizarNumeroIdentificacion(tipoNormalizado, numero) {
    if (typeof numero !== 'string' && typeof numero !== 'number') {
      return '';
    }
    const limpio = String(numero).trim();
    if (tipoNormalizado === 'Pasaporte') {
      return limpio.toUpperCase();
    }
    return limpio;
  }

  /**
   * Normaliza el correo electrónico en minúsculas sin espacios extremos (FMT-03).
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
   * Normaliza el teléfono opcional eliminando espacios extremos.
   * Devuelve `null` si está vacío o no fue proporcionado.
   * @param {string|null|undefined} telefono
   * @returns {string|null}
   */
  normalizarTelefono(telefono) {
    if (telefono === null || telefono === undefined) {
      return null;
    }
    const limpio = String(telefono).trim();
    return limpio.length > 0 ? limpio : null;
  }

  /**
   * Valida una cédula de ciudadanía ecuatoriana de 10 dígitos mediante el algoritmo
   * oficial del Registro Civil (provincia 01-24 o 30, tercer dígito 0-5, dígito verificador Módulo 10).
   * @param {string} cedula
   * @returns {boolean}
   */
  validarCedulaEcuatoriana(cedula) {
    const valor = typeof cedula === 'string' ? cedula.trim() : '';
    if (!/^\d{10}$/.test(valor)) {
      return false;
    }

    const provincia = Number.parseInt(valor.slice(0, 2), 10);
    const provinciaValida = (provincia >= 1 && provincia <= 24) || provincia === 30;
    if (!provinciaValida) {
      return false;
    }

    const tercerDigito = Number.parseInt(valor[2], 10);
    if (tercerDigito < 0 || tercerDigito > 5) {
      return false;
    }

    const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
    let suma = 0;

    for (let i = 0; i < 9; i += 1) {
      let producto = Number.parseInt(valor[i], 10) * coeficientes[i];
      if (producto >= 10) {
        producto -= 9;
      }
      suma += producto;
    }

    const residuo = suma % 10;
    const digitoVerificadorEsperado = residuo === 0 ? 0 : 10 - residuo;
    const digitoVerificadorIngresado = Number.parseInt(valor[9], 10);

    return digitoVerificadorEsperado === digitoVerificadorIngresado;
  }

  /**
   * Valida un número de pasaporte (5 a 20 caracteres alfanuméricos — FMT-05).
   * @param {string} pasaporte
   * @returns {boolean}
   */
  validarPasaporte(pasaporte) {
    const valor = typeof pasaporte === 'string' ? pasaporte.trim() : '';
    return REGEX_PASAPORTE.test(valor);
  }

  /**
   * Valida el par (tipoIdentificacion, numeroIdentificacion) según FMT-05.
   * @param {string} tipoNormalizado 'Cedula' | 'Pasaporte'
   * @param {string} numeroNormalizado
   * @returns {{ valido: boolean, mensaje: string|null }}
   */
  validarIdentificacion(tipoNormalizado, numeroNormalizado) {
    if (!tipoNormalizado) {
      return {
        valido: false,
        mensaje: 'Seleccione un tipo de identificación válido (Cédula o Pasaporte).',
      };
    }

    if (!numeroNormalizado) {
      return {
        valido: false,
        mensaje: 'El número de identificación es obligatorio.',
      };
    }

    if (tipoNormalizado === 'Cedula') {
      if (!/^\d{10}$/.test(numeroNormalizado)) {
        return {
          valido: false,
          mensaje: 'La cédula ecuatoriana debe contener exactamente 10 dígitos numéricos.',
        };
      }
      if (!this.validarCedulaEcuatoriana(numeroNormalizado)) {
        return {
          valido: false,
          mensaje: 'La cédula ecuatoriana ingresada no es válida (dígito verificador o provincia incorrectos).',
        };
      }
      return { valido: true, mensaje: null };
    }

    if (!this.validarPasaporte(numeroNormalizado)) {
      return {
        valido: false,
        mensaje: 'El pasaporte debe contener entre 5 y 20 caracteres alfanuméricos sin espacios.',
      };
    }

    return { valido: true, mensaje: null };
  }

  /**
   * Valida nombres o apellidos (2 a 100 caracteres alfabéticos válidos — FMT-05).
   * @param {string} valor
   * @returns {boolean}
   */
  validarNombreOApellido(valor) {
    const limpio = this.normalizarTexto(valor);
    if (limpio.length < 2 || limpio.length > 100) {
      return false;
    }
    return REGEX_NOMBRE_APELLIDO.test(limpio);
  }

  /**
   * Valida el correo electrónico según FMT-03 (`usuario@dominio`, máx. 150 chars).
   * @param {string} correo
   * @returns {boolean}
   */
  validarCorreo(correo) {
    const normalizado = this.normalizarCorreo(correo);
    if (!normalizado || normalizado.length > 150) {
      return false;
    }
    return REGEX_CORREO.test(normalizado);
  }

  /**
   * Valida el teléfono opcional: si se proporciona, debe tener de 7 a 15 dígitos con prefijo `+` opcional.
   * @param {string|null|undefined} telefono
   * @returns {boolean}
   */
  validarTelefono(telefono) {
    const normalizado = this.normalizarTelefono(telefono);
    if (normalizado === null) {
      return true;
    }
    if (normalizado.length > 20) {
      return false;
    }
    return REGEX_TELEFONO.test(normalizado);
  }

  /**
   * Valida el área de conocimiento (obligatoria, 2 a 120 caracteres).
   * @param {string} area
   * @returns {boolean}
   */
  validarAreaConocimiento(area) {
    const limpio = this.normalizarTexto(area);
    if (limpio.length < 2 || limpio.length > 120) {
      return false;
    }
    return REGEX_AREA_CONOCIMIENTO.test(limpio);
  }

  /**
   * Valida íntegramente los datos de registro de un docente (RF-06 / SCRUM-40).
   * Devuelve `erroresCampos` detallados por campo para conservar datos válidos en pantalla (RNF-02).
   *
   * @param {Object} datos
   * @returns {{
   *   valido: boolean,
   *   codigo: string|null,
   *   mensajeGeneral: string|null,
   *   erroresCampos: Object<string, string>,
   *   datosNormalizados: Object
   * }}
   */
  validarDatosRegistro(datos = {}) {
    const entrada = datos && typeof datos === 'object' ? datos : {};
    const erroresCampos = {};

    const tipoCrudo = typeof entrada.tipoIdentificacion === 'string' ? entrada.tipoIdentificacion.trim() : '';
    const tipoIdentificacion = this.normalizarTipoIdentificacion(tipoCrudo);
    const numeroIdentificacion = this.normalizarNumeroIdentificacion(
      tipoIdentificacion,
      entrada.numeroIdentificacion
    );
    const nombres = this.normalizarTexto(entrada.nombres);
    const apellidos = this.normalizarTexto(entrada.apellidos);
    const correo = this.normalizarCorreo(entrada.correo);
    const telefono = this.normalizarTelefono(entrada.telefono);
    const areaConocimiento = this.normalizarTexto(entrada.areaConocimiento);

    let hayFaltantes = false;
    let hayFormatoInvalido = false;

    // 1. Tipo de identificación (obligatorio)
    if (!tipoCrudo) {
      erroresCampos.tipoIdentificacion = 'El tipo de identificación es obligatorio.';
      hayFaltantes = true;
    } else if (!tipoIdentificacion) {
      erroresCampos.tipoIdentificacion =
        'El tipo de identificación debe ser Cédula o Pasaporte.';
      hayFormatoInvalido = true;
    }

    // 2. Número de identificación (obligatorio + algoritmo cédula / pasaporte FMT-05)
    if (!numeroIdentificacion) {
      erroresCampos.numeroIdentificacion = 'El número de identificación es obligatorio.';
      hayFaltantes = true;
    } else if (tipoIdentificacion) {
      const resId = this.validarIdentificacion(tipoIdentificacion, numeroIdentificacion);
      if (!resId.valido) {
        erroresCampos.numeroIdentificacion = resId.mensaje;
        hayFormatoInvalido = true;
      }
    }

    // 3. Nombres (obligatorio + formato)
    if (!nombres) {
      erroresCampos.nombres = 'Los nombres del docente son obligatorios.';
      hayFaltantes = true;
    } else if (!this.validarNombreOApellido(nombres)) {
      erroresCampos.nombres =
        'Ingrese nombres válidos (entre 2 y 100 caracteres, solo letras y espacios).';
      hayFormatoInvalido = true;
    }

    // 4. Apellidos (obligatorio + formato)
    if (!apellidos) {
      erroresCampos.apellidos = 'Los apellidos del docente son obligatorios.';
      hayFaltantes = true;
    } else if (!this.validarNombreOApellido(apellidos)) {
      erroresCampos.apellidos =
        'Ingrese apellidos válidos (entre 2 y 100 caracteres, solo letras y espacios).';
      hayFormatoInvalido = true;
    }

    // 5. Correo electrónico (obligatorio + FMT-03)
    if (!correo) {
      erroresCampos.correo = 'El correo electrónico es obligatorio.';
      hayFaltantes = true;
    } else if (!this.validarCorreo(correo)) {
      erroresCampos.correo =
        'El correo electrónico no cumple el formato requerido (usuario@dominio).';
      hayFormatoInvalido = true;
    }

    // 6. Teléfono (opcional + 7 a 15 dígitos con prefijo '+')
    if (telefono !== null && !this.validarTelefono(telefono)) {
      erroresCampos.telefono =
        'El teléfono debe tener entre 7 y 15 dígitos y puede iniciar con el prefijo +.';
      hayFormatoInvalido = true;
    }

    // 7. Área de conocimiento (obligatorio)
    if (!areaConocimiento) {
      erroresCampos.areaConocimiento = 'El área de conocimiento es obligatoria.';
      hayFaltantes = true;
    } else if (!this.validarAreaConocimiento(areaConocimiento)) {
      erroresCampos.areaConocimiento =
        'El área de conocimiento debe contener entre 2 y 120 caracteres válidos.';
      hayFormatoInvalido = true;
    }

    const datosNormalizados = {
      tipoIdentificacion,
      numeroIdentificacion,
      nombres,
      apellidos,
      correo,
      telefono,
      areaConocimiento,
    };

    if (Object.keys(erroresCampos).length > 0) {
      const codigo =
        hayFaltantes && !hayFormatoInvalido ? 'CAMPOS_INCOMPLETOS' : 'DATOS_DOCENTE_INVALIDOS';
      const mensajeGeneral =
        codigo === 'CAMPOS_INCOMPLETOS'
          ? 'Complete todos los campos obligatorios marcados antes de registrar al docente.'
          : 'Revise los campos señalados; algunos datos no cumplen el formato institucional requerido.';

      return {
        valido: false,
        codigo,
        mensajeGeneral,
        erroresCampos,
        datosNormalizados,
      };
    }

    return {
      valido: true,
      codigo: null,
      mensajeGeneral: null,
      erroresCampos: {},
      datosNormalizados,
    };
  }

  /**
   * Contrato reutilizable preparado para Turno 6 (Steven Benalcázar — RF-32 Actualizar docente).
   * Valida los campos editables de un docente (nombres, apellidos, correo, teléfono, área de conocimiento)
   * sin exigir modificación de la identificación.
   *
   * @param {Object} datos
   * @returns {{ valido: boolean, codigo: string|null, mensajeGeneral: string|null, erroresCampos: Object, datosNormalizados: Object }}
   */
  validarDatosActualizacion(datos = {}) {
    const entrada = datos && typeof datos === 'object' ? datos : {};
    const erroresCampos = {};

    const nombres = this.normalizarTexto(entrada.nombres);
    const apellidos = this.normalizarTexto(entrada.apellidos);
    const correo = this.normalizarCorreo(entrada.correo);
    const telefono = this.normalizarTelefono(entrada.telefono);
    const areaConocimiento = this.normalizarTexto(entrada.areaConocimiento);

    let hayFaltantes = false;
    let hayFormatoInvalido = false;

    if (!nombres) {
      erroresCampos.nombres = 'Los nombres del docente son obligatorios.';
      hayFaltantes = true;
    } else if (!this.validarNombreOApellido(nombres)) {
      erroresCampos.nombres =
        'Ingrese nombres válidos (entre 2 y 100 caracteres, solo letras y espacios).';
      hayFormatoInvalido = true;
    }

    if (!apellidos) {
      erroresCampos.apellidos = 'Los apellidos del docente son obligatorios.';
      hayFaltantes = true;
    } else if (!this.validarNombreOApellido(apellidos)) {
      erroresCampos.apellidos =
        'Ingrese apellidos válidos (entre 2 y 100 caracteres, solo letras y espacios).';
      hayFormatoInvalido = true;
    }

    if (!correo) {
      erroresCampos.correo = 'El correo electrónico es obligatorio.';
      hayFaltantes = true;
    } else if (!this.validarCorreo(correo)) {
      erroresCampos.correo =
        'El correo electrónico no cumple el formato requerido (usuario@dominio).';
      hayFormatoInvalido = true;
    }

    if (telefono !== null && !this.validarTelefono(telefono)) {
      erroresCampos.telefono =
        'El teléfono debe tener entre 7 y 15 dígitos y puede iniciar con el prefijo +.';
      hayFormatoInvalido = true;
    }

    if (!areaConocimiento) {
      erroresCampos.areaConocimiento = 'El área de conocimiento es obligatoria.';
      hayFaltantes = true;
    } else if (!this.validarAreaConocimiento(areaConocimiento)) {
      erroresCampos.areaConocimiento =
        'El área de conocimiento debe contener entre 2 y 120 caracteres válidos.';
      hayFormatoInvalido = true;
    }

    const datosNormalizados = {
      nombres,
      apellidos,
      correo,
      telefono,
      areaConocimiento,
    };

    if (Object.keys(erroresCampos).length > 0) {
      const codigo =
        hayFaltantes && !hayFormatoInvalido ? 'CAMPOS_INCOMPLETOS' : 'DATOS_DOCENTE_INVALIDOS';
      return {
        valido: false,
        codigo,
        mensajeGeneral:
          codigo === 'CAMPOS_INCOMPLETOS'
            ? 'Complete todos los campos obligatorios antes de guardar los cambios.'
            : 'Revise los campos señalados; algunos datos no cumplen el formato institucional requerido.',
        erroresCampos,
        datosNormalizados,
      };
    }

    return {
      valido: true,
      codigo: null,
      mensajeGeneral: null,
      erroresCampos: {},
      datosNormalizados,
    };
  }

  /**
   * Contrato reutilizable preparado para Turno 5 (Camila Bohórquez — RF-07 Consultar docentes).
   * Normaliza y valida los criterios de búsqueda sin acoplar SQL al controlador.
   *
   * @param {Object} [criterios]
   * @returns {{ valido: boolean, criteriosNormalizados: Object, mensajeGeneral: string|null }}
   */
  validarCriteriosConsulta(criterios = {}) {
    const entrada = criterios && typeof criterios === 'object' ? criterios : {};
    const identificacion =
      typeof entrada.identificacion === 'string' ? entrada.identificacion.trim() : '';
    const nombres = this.normalizarTexto(entrada.nombres);
    const apellidos = this.normalizarTexto(entrada.apellidos);
    const texto = this.normalizarTexto(entrada.texto || entrada.q);
    const areaConocimiento = this.normalizarTexto(entrada.areaConocimiento);
    const estadoCrudo = typeof entrada.estado === 'string' ? entrada.estado.trim() : '';

    let estado = '';
    if (estadoCrudo && estadoCrudo.toLowerCase() !== 'todos') {
      const coincidencia = ESTADOS_DOCENTE_VALIDOS.find(
        (e) => e.toLowerCase() === estadoCrudo.toLowerCase()
      );
      if (!coincidencia) {
        return {
          valido: false,
          criteriosNormalizados: {},
          mensajeGeneral: 'El filtro de estado debe ser Activo, Inactivo o Todos.',
        };
      }
      estado = coincidencia;
    }

    return {
      valido: true,
      criteriosNormalizados: {
        identificacion,
        nombres,
        apellidos,
        texto,
        areaConocimiento,
        estado,
      },
      mensajeGeneral: null,
    };
  }
}

module.exports = ValidadorDocente;
