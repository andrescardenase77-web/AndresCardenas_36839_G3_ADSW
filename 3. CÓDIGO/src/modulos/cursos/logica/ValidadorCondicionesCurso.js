/**
 * ValidadorCondicionesCurso — Subsistema cohesivo y reutilizable de validación
 * cronológica y de condiciones de inscripción/ejecución para CU-04 (Gestión de cursos).
 *
 * Centraliza `validarCronologia(fechas)` (alineado con `CU04_GestionarCursos.puml`)
 * y `validarCondiciones(condiciones)` para su reutilización en:
 *  - RF-09 (SCRUM-17 / SCRUM-60): Configurar condiciones de inscripción
 *  - RF-12: Actualizar condiciones de inscripción y ejecución
 *  - RF-14: Reprogramar curso
 *
 * Trazabilidad: RF-09 (SCRUM-60), FMT-04, RNF-02, RNF-18
 */

const ESTADOS_NO_CONFIGURABLES = Object.freeze(['Cancelado', 'Finalizado']);
const ESTADOS_PERMITIDOS_CONFIGURACION_INICIAL = Object.freeze(['Borrador']);
const MAX_CUPOS_ENTEROS = 2147483647;
const MAX_COSTO_USD = 99999999.99;
const LONGITUD_MAX_REQUISITOS = 3000;

class ValidadorCondicionesCurso {
  /**
   * Normaliza texto multilínea de requisitos preservando saltos de línea útiles.
   * @param {*} valor
   * @returns {string}
   */
  normalizarTextoMultilinea(valor) {
    if (typeof valor !== 'string') {
      return '';
    }
    return valor.replace(/\r\n/g, '\n').trim();
  }

  /**
   * Parsea y valida estrictamente una fecha calendario en formato `YYYY-MM-DD` (o `Date` válido).
   * Rechaza fechas inexistentes como `2027-02-30` o `2027-13-01`.
   *
   * @param {*} valor
   * @returns {{ presente: boolean, valido: boolean, valor: string|null, timestamp: number|null }}
   */
  parsearFechaISO(valor) {
    if (valor === null || valor === undefined) {
      return { presente: false, valido: false, valor: null, timestamp: null };
    }

    if (valor instanceof Date) {
      if (Number.isNaN(valor.getTime())) {
        return { presente: true, valido: false, valor: null, timestamp: null };
      }
      const iso = valor.toISOString().slice(0, 10);
      const [anio, mes, dia] = iso.split('-').map((n) => Number.parseInt(n, 10));
      return {
        presente: true,
        valido: true,
        valor: iso,
        timestamp: Date.UTC(anio, mes - 1, dia),
      };
    }

    if (typeof valor !== 'string') {
      return { presente: true, valido: false, valor: null, timestamp: null };
    }

    const limpio = valor.trim();
    if (!limpio) {
      return { presente: false, valido: false, valor: null, timestamp: null };
    }

    const coincidencia = limpio.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!coincidencia) {
      return { presente: true, valido: false, valor: null, timestamp: null };
    }

    const anio = Number.parseInt(coincidencia[1], 10);
    const mes = Number.parseInt(coincidencia[2], 10);
    const dia = Number.parseInt(coincidencia[3], 10);

    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) {
      return { presente: true, valido: false, valor: null, timestamp: null };
    }

    const fechaUTC = new Date(Date.UTC(anio, mes - 1, dia));
    const coincideCalendario =
      fechaUTC.getUTCFullYear() === anio &&
      fechaUTC.getUTCMonth() === mes - 1 &&
      fechaUTC.getUTCDate() === dia;

    if (!coincideCalendario) {
      return { presente: true, valido: false, valor: null, timestamp: null };
    }

    return {
      presente: true,
      valido: true,
      valor: `${coincidencia[1]}-${coincidencia[2]}-${coincidencia[3]}`,
      timestamp: fechaUTC.getTime(),
    };
  }

  /**
   * Valida la secuencia cronológica estricta del curso (alineada con `CU04_GestionarCursos.puml`
   * y reutilizable en RF-09, RF-12 y RF-14 — RNF-18):
   *  1. Todas las fechas deben ser fechas válidas.
   *  2. `fechaInicioInscripcion <= fechaFinInscripcion`.
   *  3. `fechaFinInscripcion < fechaInicioEjecucion` (inscripción termina antes del inicio del curso).
   *  4. `fechaInicioEjecucion <= fechaFinEjecucion`.
   *
   * @param {Object} [fechas]
   * @returns {{
   *   valido: boolean,
   *   hayFaltantes: boolean,
   *   hayInvalidos: boolean,
   *   erroresCampos: Object<string, string>,
   *   fechasNormalizadas: {
   *     fechaInicioInscripcion: string|null,
   *     fechaFinInscripcion: string|null,
   *     fechaInicioEjecucion: string|null,
   *     fechaFinEjecucion: string|null
   *   }
   * }}
   */
  validarCronologia(fechas = {}) {
    const entrada = fechas && typeof fechas === 'object' ? fechas : {};
    const erroresCampos = {};
    let hayFaltantes = false;
    let hayInvalidos = false;

    const definiciones = [
      {
        clave: 'fechaInicioInscripcion',
        etiqueta: 'La fecha inicial de inscripción',
      },
      {
        clave: 'fechaFinInscripcion',
        etiqueta: 'La fecha final de inscripción',
      },
      {
        clave: 'fechaInicioEjecucion',
        etiqueta: 'La fecha inicial de ejecución',
      },
      {
        clave: 'fechaFinEjecucion',
        etiqueta: 'La fecha final de ejecución',
      },
    ];

    const parseadas = {};

    for (const def of definiciones) {
      const res = this.parsearFechaISO(entrada[def.clave]);
      parseadas[def.clave] = res;
      if (!res.presente) {
        erroresCampos[def.clave] = `${def.etiqueta} es obligatoria.`;
        hayFaltantes = true;
      } else if (!res.valido) {
        erroresCampos[def.clave] = `${def.etiqueta} debe ser una fecha válida (AAAA-MM-DD).`;
        hayInvalidos = true;
      }
    }

    const iniInsc = parseadas.fechaInicioInscripcion;
    const finInsc = parseadas.fechaFinInscripcion;
    const iniEjec = parseadas.fechaInicioEjecucion;
    const finEjec = parseadas.fechaFinEjecucion;

    if (iniInsc.valido && finInsc.valido && iniInsc.timestamp > finInsc.timestamp) {
      erroresCampos.fechaFinInscripcion =
        'La fecha final de inscripción debe ser igual o posterior a la fecha inicial de inscripción.';
      hayInvalidos = true;
    }

    if (finInsc.valido && iniEjec.valido && finInsc.timestamp >= iniEjec.timestamp) {
      erroresCampos.fechaInicioEjecucion =
        'El periodo de inscripción debe terminar antes de la fecha inicial de ejecución del curso.';
      hayInvalidos = true;
    }

    if (iniEjec.valido && finEjec.valido && iniEjec.timestamp > finEjec.timestamp) {
      erroresCampos.fechaFinEjecucion =
        'La fecha final de ejecución debe ser igual o posterior a la fecha inicial de ejecución.';
      hayInvalidos = true;
    }

    return {
      valido: Object.keys(erroresCampos).length === 0,
      hayFaltantes,
      hayInvalidos,
      erroresCampos,
      fechasNormalizadas: {
        fechaInicioInscripcion: iniInsc.valido ? iniInsc.valor : null,
        fechaFinInscripcion: finInsc.valido ? finInsc.valor : null,
        fechaInicioEjecucion: iniEjec.valido ? iniEjec.valor : null,
        fechaFinEjecucion: finEjec.valido ? finEjec.valor : null,
      },
    };
  }

  /**
   * Parsea y valida estrictamente el número de cupos disponibles (entero > 0).
   * Rechaza decimales, cero, negativos, booleanos y texto no numérico.
   *
   * @param {*} valor
   * @returns {{ presente: boolean, valido: boolean, valor: number|null }}
   */
  parsearCupos(valor) {
    if (valor === null || valor === undefined) {
      return { presente: false, valido: false, valor: null };
    }

    if (typeof valor === 'boolean') {
      return { presente: true, valido: false, valor: null };
    }

    if (typeof valor === 'number') {
      if (
        !Number.isFinite(valor) ||
        !Number.isInteger(valor) ||
        valor <= 0 ||
        valor > MAX_CUPOS_ENTEROS
      ) {
        return { presente: true, valido: false, valor: null };
      }
      return { presente: true, valido: true, valor };
    }

    if (typeof valor === 'string') {
      const limpio = valor.trim();
      if (!limpio) {
        return { presente: false, valido: false, valor: null };
      }
      if (!/^\d+$/.test(limpio)) {
        return { presente: true, valido: false, valor: null };
      }
      const entero = Number.parseInt(limpio, 10);
      if (!Number.isSafeInteger(entero) || entero <= 0 || entero > MAX_CUPOS_ENTEROS) {
        return { presente: true, valido: false, valor: null };
      }
      return { presente: true, valido: true, valor: entero };
    }

    return { presente: true, valido: false, valor: null };
  }

  /**
   * Parsea y valida estrictamente el costo del curso en USD (decimal >= 0, máximo 2 decimales).
   *
   * @param {*} valor
   * @returns {{ presente: boolean, valido: boolean, valor: number|null, razon: string|null }}
   */
  parsearCosto(valor) {
    if (valor === null || valor === undefined) {
      return { presente: false, valido: false, valor: null, razon: 'faltante' };
    }

    if (typeof valor === 'boolean') {
      return { presente: true, valido: false, valor: null, razon: 'formato' };
    }

    if (typeof valor === 'number') {
      if (!Number.isFinite(valor)) {
        return { presente: true, valido: false, valor: null, razon: 'formato' };
      }
      if (valor < 0) {
        return { presente: true, valido: false, valor: null, razon: 'negativo' };
      }
      if (valor > MAX_COSTO_USD) {
        return { presente: true, valido: false, valor: null, razon: 'maximo' };
      }
      const textoNum = String(valor);
      const partesDecimales = textoNum.includes('.') ? textoNum.split('.')[1] : '';
      if (partesDecimales.length > 2) {
        return { presente: true, valido: false, valor: null, razon: 'decimales' };
      }
      const normalizado = Number(valor.toFixed(2));
      return {
        presente: true,
        valido: true,
        valor: Object.is(normalizado, -0) ? 0 : normalizado,
        razon: null,
      };
    }

    if (typeof valor === 'string') {
      const limpio = valor.trim();
      if (!limpio) {
        return { presente: false, valido: false, valor: null, razon: 'faltante' };
      }
      if (/^-\d+(\.\d+)?$/.test(limpio)) {
        return { presente: true, valido: false, valor: null, razon: 'negativo' };
      }
      if (/^\d+\.\d{3,}$/.test(limpio)) {
        return { presente: true, valido: false, valor: null, razon: 'decimales' };
      }
      if (!/^\d+(\.\d{1,2})?$/.test(limpio)) {
        return { presente: true, valido: false, valor: null, razon: 'formato' };
      }
      const numero = Number(limpio);
      if (!Number.isFinite(numero) || numero < 0) {
        return { presente: true, valido: false, valor: null, razon: 'formato' };
      }
      if (numero > MAX_COSTO_USD) {
        return { presente: true, valido: false, valor: null, razon: 'maximo' };
      }
      const normalizado = Number(numero.toFixed(2));
      return {
        presente: true,
        valido: true,
        valor: Object.is(normalizado, -0) ? 0 : normalizado,
        razon: null,
      };
    }

    return { presente: true, valido: false, valor: null, razon: 'formato' };
  }

  /**
   * Verifica si el estado actual del curso permite configurar condiciones iniciales (RF-09 / FMT-04).
   * Permite `Borrador`; rechaza explícitamente `Cancelado`, `Finalizado` y otros estados no iniciales.
   *
   * @param {string} estado
   * @returns {{ permitido: boolean, mensaje: string|null }}
   */
  validarEstadoParaConfiguracionInicial(estado) {
    const estadoLimpio = typeof estado === 'string' ? estado.trim() : '';

    if (ESTADOS_PERMITIDOS_CONFIGURACION_INICIAL.includes(estadoLimpio)) {
      return { permitido: true, mensaje: null };
    }

    if (ESTADOS_NO_CONFIGURABLES.includes(estadoLimpio)) {
      return {
        permitido: false,
        mensaje: `No es posible configurar condiciones porque el curso se encuentra en estado ${estadoLimpio}.`,
      };
    }

    return {
      permitido: false,
      mensaje: `La configuración inicial de condiciones solo está permitida para cursos en estado Borrador (estado actual: ${estadoLimpio || 'Desconocido'}).`,
    };
  }

  /**
   * RF-09 / SCRUM-60 — Valida íntegramente las condiciones de inscripción y ejecución de un curso:
   *  - Cronología estricta (`validarCronologia`)
   *  - Cupos > 0 (entero)
   *  - Costo >= 0 (decimal, máx. 2 decimales) y derivación automática de `esGratuito = (costo === 0)`
   *  - Requisitos de participación obligatorios no vacíos
   *
   * @param {Object} [condiciones]
   * @returns {{
   *   valido: boolean,
   *   codigo: string|null,
   *   mensajeGeneral: string|null,
   *   erroresCampos: Object<string, string>,
   *   datosNormalizados: {
   *     fechaInicioInscripcion: string|null,
   *     fechaFinInscripcion: string|null,
   *     fechaInicioEjecucion: string|null,
   *     fechaFinEjecucion: string|null,
   *     cupos: number|null,
   *     costo: number|null,
   *     esGratuito: boolean,
   *     requisitos: string
   *   }
   * }}
   */
  validarCondiciones(condiciones = {}) {
    const entrada = condiciones && typeof condiciones === 'object' ? condiciones : {};
    const cronologia = this.validarCronologia(entrada);

    const erroresCampos = { ...cronologia.erroresCampos };
    let hayFaltantes = cronologia.hayFaltantes;
    let hayInvalidos = cronologia.hayInvalidos;

    // Cupos disponibles (entero estrictamente mayor que cero)
    const cuposRes = this.parsearCupos(entrada.cupos);
    if (!cuposRes.presente) {
      erroresCampos.cupos = 'El número de cupos disponibles es obligatorio.';
      hayFaltantes = true;
    } else if (!cuposRes.valido) {
      erroresCampos.cupos = 'El número de cupos disponibles debe ser un número entero mayor que cero.';
      hayInvalidos = true;
    }

    // Costo en USD (decimal >= 0, máximo 2 decimales; 0 => curso gratuito)
    const costoRes = this.parsearCosto(entrada.costo);
    if (!costoRes.presente) {
      erroresCampos.costo = 'El costo del curso en USD es obligatorio (ingrese 0 si es gratuito).';
      hayFaltantes = true;
    } else if (!costoRes.valido) {
      if (costoRes.razon === 'negativo') {
        erroresCampos.costo = 'El costo del curso no puede ser negativo; ingrese 0 si es gratuito.';
      } else if (costoRes.razon === 'decimales') {
        erroresCampos.costo = 'El costo del curso debe tener como máximo 2 decimales.';
      } else if (costoRes.razon === 'maximo') {
        erroresCampos.costo = `El costo del curso excede el monto máximo permitido ($${MAX_COSTO_USD.toFixed(2)} USD).`;
      } else {
        erroresCampos.costo =
          'El costo del curso debe ser un valor numérico mayor o igual a cero (máximo 2 decimales).';
      }
      hayInvalidos = true;
    }

    // Requisitos de participación (obligatorio, no vacío)
    const requisitos = this.normalizarTextoMultilinea(entrada.requisitos);
    if (!requisitos) {
      erroresCampos.requisitos = 'Los requisitos de participación son obligatorios.';
      hayFaltantes = true;
    } else if (requisitos.length > LONGITUD_MAX_REQUISITOS) {
      erroresCampos.requisitos = `Los requisitos de participación no pueden superar ${LONGITUD_MAX_REQUISITOS} caracteres.`;
      hayInvalidos = true;
    }

    const esGratuito = costoRes.valido ? costoRes.valor === 0 : false;

    const datosNormalizados = {
      ...cronologia.fechasNormalizadas,
      cupos: cuposRes.valido ? cuposRes.valor : null,
      costo: costoRes.valido ? costoRes.valor : null,
      esGratuito,
      requisitos,
    };

    if (Object.keys(erroresCampos).length > 0) {
      const codigo =
        hayFaltantes && !hayInvalidos
          ? 'CAMPOS_CONDICIONES_INCOMPLETOS'
          : 'CONDICIONES_CURSO_INVALIDAS';
      const mensajeGeneral =
        codigo === 'CAMPOS_CONDICIONES_INCOMPLETOS'
          ? 'Complete todos los campos obligatorios de las condiciones de inscripción y ejecución antes de guardar.'
          : 'Revise los campos señalados; existen fechas incoherentes o valores inválidos en las condiciones del curso.';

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
}

ValidadorCondicionesCurso.ESTADOS_NO_CONFIGURABLES = ESTADOS_NO_CONFIGURABLES;
ValidadorCondicionesCurso.ESTADOS_PERMITIDOS_CONFIGURACION_INICIAL =
  ESTADOS_PERMITIDOS_CONFIGURACION_INICIAL;

module.exports = ValidadorCondicionesCurso;
