/**
 * Patrón Decorador — MetricasConsultaDocenteDecorador (Turno 5: Camila Bohórquez — SCRUM-13 / RF-07).
 * Extiende `RepositorioDocenteDecorador` para interceptar consultas de listado (`buscar`) y
 * detalle (`buscarPorIdentificacion` / `consultarHistorialAsignaciones`), contabilizando
 * ejecuciones, resultados sin coincidencias, tiempos de respuesta y errores de recuperación
 * sin alterar `RepositorioDocente` ni acoplarse a `GestionDocentesFachada`.
 *
 * Diseñado para apilarse dinámicamente junto a `AuditoriaDocenteDecorador`:
 *   new MetricasConsultaDocenteDecorador(
 *     new AuditoriaDocenteDecorador(new RepositorioDocente())
 *   )
 *
 * Trazabilidad: RF-07 -> CU-03 -> Sprint 2 | RNF-18
 */
const RepositorioDocenteDecorador = require('./RepositorioDocenteDecorador');

const MAX_HISTORIAL_RECIENTE = 50;

class MetricasConsultaDocenteDecorador extends RepositorioDocenteDecorador {
  /**
   * @param {import('../RepositorioDocente')|RepositorioDocenteDecorador} repositorioEnvuelto
   * @param {Object|null} [observadorMetricas] Opcional: objeto con método `registrar(metrica)` para pruebas o telemetría
   */
  constructor(repositorioEnvuelto, observadorMetricas = null) {
    super(repositorioEnvuelto);
    this.observadorMetricas = observadorMetricas;
    this.reiniciarMetricas();
  }

  /**
   * Inicializa o reinicia los contadores de métricas de consulta.
   */
  reiniciarMetricas() {
    this._metricas = {
      totalConsultasListado: 0,
      totalConsultasDetalle: 0,
      totalConsultasHistorial: 0,
      consultasSinCoincidencias: 0,
      consultasConError: 0,
      duracionTotalMs: 0,
      ultimaConsulta: null,
      historialReciente: [],
    };
  }

  /**
   * Devuelve una instantánea inmutable de las métricas recopiladas.
   * @returns {Object}
   */
  obtenerMetricasConsultas() {
    const totalConsultas =
      this._metricas.totalConsultasListado +
      this._metricas.totalConsultasDetalle +
      this._metricas.totalConsultasHistorial;

    const duracionPromedioMs =
      totalConsultas > 0
        ? Number((this._metricas.duracionTotalMs / totalConsultas).toFixed(2))
        : 0;

    return {
      totalConsultas,
      totalConsultasListado: this._metricas.totalConsultasListado,
      totalConsultasDetalle: this._metricas.totalConsultasDetalle,
      totalConsultasHistorial: this._metricas.totalConsultasHistorial,
      consultasSinCoincidencias: this._metricas.consultasSinCoincidencias,
      consultasConError: this._metricas.consultasConError,
      duracionTotalMs: Number(this._metricas.duracionTotalMs.toFixed(2)),
      duracionPromedioMs,
      ultimaConsulta: this._metricas.ultimaConsulta
        ? { ...this._metricas.ultimaConsulta }
        : null,
      historialReciente: this._metricas.historialReciente.map((item) => ({ ...item })),
    };
  }

  /**
   * Registra una métrica de consulta internamente y la notifica al observador opcional sin fallar la consulta.
   * @param {Object} entrada
   */
  _registrarMetrica(entrada) {
    const registro = {
      ...entrada,
      duracionMs: Number((entrada.duracionMs || 0).toFixed(2)),
      fechaHora: new Date().toISOString(),
    };

    this._metricas.duracionTotalMs += registro.duracionMs;
    this._metricas.ultimaConsulta = registro;
    this._metricas.historialReciente.push(registro);
    if (this._metricas.historialReciente.length > MAX_HISTORIAL_RECIENTE) {
      this._metricas.historialReciente.shift();
    }

    if (
      this.observadorMetricas &&
      typeof this.observadorMetricas.registrar === 'function'
    ) {
      try {
        this.observadorMetricas.registrar(registro);
      } catch (_err) {
        // Las métricas nunca deben interferir con el flujo de negocio
      }
    }
  }

  /**
   * Resume los criterios activos sin incluir valores vacíos.
   * @param {Object} criterios
   * @returns {Object}
   */
  static resumirCriterios(criterios) {
    if (!criterios || typeof criterios !== 'object') {
      return {};
    }
    const resumen = {};
    for (const [clave, valor] of Object.entries(criterios)) {
      if (valor !== undefined && valor !== null && String(valor).trim() !== '') {
        resumen[clave] = String(valor).trim();
      }
    }
    return resumen;
  }

  /**
   * Intercepta la consulta de listado de docentes (`buscar`) registrando métricas transparentemente.
   * @param {Object} [criterios]
   * @returns {Promise<Array>}
   */
  async buscar(criterios = {}) {
    const inicio = process.hrtime.bigint();
    const resumenCriterios = MetricasConsultaDocenteDecorador.resumirCriterios(criterios);
    this._metricas.totalConsultasListado += 1;

    try {
      const resultados = await super.buscar(criterios);
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1e6;
      const cantidad = Array.isArray(resultados) ? resultados.length : 0;

      if (cantidad === 0) {
        this._metricas.consultasSinCoincidencias += 1;
      }

      this._registrarMetrica({
        tipo: 'LISTADO_DOCENTES',
        criterios: resumenCriterios,
        cantidadResultados: cantidad,
        exito: true,
        duracionMs,
      });

      return resultados;
    } catch (error) {
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1e6;
      this._metricas.consultasConError += 1;
      this._registrarMetrica({
        tipo: 'LISTADO_DOCENTES',
        criterios: resumenCriterios,
        cantidadResultados: 0,
        exito: false,
        duracionMs,
      });
      throw error;
    }
  }

  /**
   * Intercepta la consulta por identificación (`buscarPorIdentificacion`) registrando métricas de detalle.
   * @param {string} identificacion
   * @returns {Promise<Object|null>}
   */
  async buscarPorIdentificacion(identificacion) {
    const inicio = process.hrtime.bigint();
    const idLimpio = String(identificacion || '').trim();
    this._metricas.totalConsultasDetalle += 1;

    try {
      const docente = await super.buscarPorIdentificacion(identificacion);
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1e6;

      if (!docente) {
        this._metricas.consultasSinCoincidencias += 1;
      }

      this._registrarMetrica({
        tipo: 'DETALLE_DOCENTE',
        identificacion: idLimpio,
        cantidadResultados: docente ? 1 : 0,
        exito: true,
        duracionMs,
      });

      return docente;
    } catch (error) {
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1e6;
      this._metricas.consultasConError += 1;
      this._registrarMetrica({
        tipo: 'DETALLE_DOCENTE',
        identificacion: idLimpio,
        cantidadResultados: 0,
        exito: false,
        duracionMs,
      });
      throw error;
    }
  }

  /**
   * Intercepta la consulta del historial de asignaciones registrando métricas de recuperación.
   * @param {string} identificacion
   * @returns {Promise<Array>}
   */
  async consultarHistorialAsignaciones(identificacion) {
    const inicio = process.hrtime.bigint();
    const idLimpio = String(identificacion || '').trim();
    this._metricas.totalConsultasHistorial += 1;

    try {
      const historial = await super.consultarHistorialAsignaciones(identificacion);
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1e6;

      this._registrarMetrica({
        tipo: 'HISTORIAL_ASIGNACIONES',
        identificacion: idLimpio,
        cantidadResultados: Array.isArray(historial) ? historial.length : 0,
        exito: true,
        duracionMs,
      });

      return historial;
    } catch (error) {
      const duracionMs = Number(process.hrtime.bigint() - inicio) / 1e6;
      this._metricas.consultasConError += 1;
      this._registrarMetrica({
        tipo: 'HISTORIAL_ASIGNACIONES',
        identificacion: idLimpio,
        cantidadResultados: 0,
        exito: false,
        duracionMs,
      });
      throw error;
    }
  }
}

module.exports = MetricasConsultaDocenteDecorador;
