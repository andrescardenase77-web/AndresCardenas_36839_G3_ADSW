/**
 * RepositorioDocente — Implementación concreta sobre PostgreSQL / Supabase.
 * Opera sobre las tablas `docentes` y `asignaciones_docente` de `sql/schema.sql`.
 * Alineado con `sic-modelado/CU03_GestionarDocentes.puml` y diseñado para ser envuelto
 * por el patrón Decorador (`AuditoriaDocenteDecorador`).
 *
 * Contrato compartido obligatorio para Turnos 4, 5 y 6 (CU-03):
 *  - buscarPorIdentificacion(identificacion)
 *  - existeCorreo(correo, excluirIdentificacion?)
 *  - guardar(docente)
 *  - buscar(criterios)
 *  - actualizar(docente)
 *  - cambiarEstado(identificacion, estado)
 *  - consultarAsignacionesVigentes(identificacion)
 */
const db = require('../../../../config/db');
const Docente = require('../modelo/Docente');
const AsignacionDocente = require('../modelo/AsignacionDocente');

const COLUMNAS_DOCENTE = `
  numero_identificacion,
  tipo_identificacion,
  nombres,
  apellidos,
  correo,
  telefono,
  area_conocimiento,
  estado,
  creado_en,
  actualizado_en
`;

class RepositorioDocente {
  /**
   * @param {Object} [clienteBD] Dependencia inyectable compatible con `config/db.js`
   */
  constructor(clienteBD = db) {
    this.db = clienteBD;
  }

  /**
   * Ejecuta una operación de escritura dentro de una transacción SQL (`BEGIN`/`COMMIT`/`ROLLBACK`)
   * cuando el cliente de base de datos soporta `getClient()`, garantizando atomicidad (RNF-10).
   * @param {(ejecutor: { query: Function }) => Promise<*>} operacion
   * @returns {Promise<*>}
   */
  async _ejecutarEnTransaccion(operacion) {
    if (typeof this.db.getClient !== 'function') {
      return operacion(this.db);
    }

    const cliente = await this.db.getClient();
    try {
      await cliente.query('BEGIN');
      const resultado = await operacion(cliente);
      await cliente.query('COMMIT');
      return resultado;
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch (_rollbackError) {
        // Se propaga el error original de almacenamiento
      }
      throw error;
    } finally {
      if (typeof cliente.release === 'function') {
        cliente.release();
      }
    }
  }

  /**
   * Busca un docente por su número de identificación (PK).
   * @param {string} identificacion
   * @returns {Promise<Docente|null>}
   */
  async buscarPorIdentificacion(identificacion) {
    const idLimpio = String(identificacion || '').trim();
    if (!idLimpio) {
      return null;
    }
    const sql = `
      SELECT ${COLUMNAS_DOCENTE}
      FROM docentes
      WHERE LOWER(numero_identificacion) = LOWER($1)
      LIMIT 1
    `;
    const resultado = await this.db.query(sql, [idLimpio]);
    return Docente.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Verifica si un correo electrónico ya pertenece a algún docente registrado (RNF-09).
   * Permite excluir una identificación específica para reutilización en RF-32 (Actualizar docente).
   * @param {string} correo
   * @param {string|null} [excluirIdentificacion=null]
   * @returns {Promise<boolean>}
   */
  async existeCorreo(correo, excluirIdentificacion = null) {
    const correoNormalizado = String(correo || '').trim().toLowerCase();
    if (!correoNormalizado) {
      return false;
    }

    const excluir =
      typeof excluirIdentificacion === 'string' && excluirIdentificacion.trim().length > 0
        ? excluirIdentificacion.trim()
        : null;

    if (excluir) {
      const sql = `
        SELECT 1
        FROM docentes
        WHERE correo = $1
          AND LOWER(numero_identificacion) <> LOWER($2)
        LIMIT 1
      `;
      const resultado = await this.db.query(sql, [correoNormalizado, excluir]);
      return resultado.rowCount > 0;
    }

    const sql = `
      SELECT 1
      FROM docentes
      WHERE correo = $1
      LIMIT 1
    `;
    const resultado = await this.db.query(sql, [correoNormalizado]);
    return resultado.rowCount > 0;
  }

  /**
   * Persiste un nuevo docente de forma atómica con estado `Activo` por defecto (RF-06 / RNF-10).
   * @param {Docente} docente
   * @returns {Promise<Docente>}
   */
  async guardar(docente) {
    const entidad = docente instanceof Docente ? docente : new Docente(docente);
    const sql = `
      INSERT INTO docentes (
        numero_identificacion,
        tipo_identificacion,
        nombres,
        apellidos,
        correo,
        telefono,
        area_conocimiento,
        estado
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING ${COLUMNAS_DOCENTE}
    `;

    return this._ejecutarEnTransaccion(async (ejecutor) => {
      const resultado = await ejecutor.query(sql, [
        entidad.numeroIdentificacion,
        entidad.tipoIdentificacion,
        entidad.nombres,
        entidad.apellidos,
        entidad.correo,
        entidad.telefono,
        entidad.areaConocimiento,
        entidad.estado || 'Activo',
      ]);
      return Docente.desdeFilaBD(resultado.rows[0]);
    });
  }

  /**
   * Consulta docentes aplicando criterios combinables (Turno 5 — RF-07 / SCRUM-13).
   * @param {Object} [criterios]
   * @param {string} [criterios.identificacion]
   * @param {string} [criterios.busqueda] Búsqueda por nombres, apellidos o área de conocimiento
   * @param {string} [criterios.nombres]
   * @param {string} [criterios.apellidos]
   * @param {string} [criterios.texto] Búsqueda libre en identificación, nombres, apellidos, correo o área
   * @param {string} [criterios.areaConocimiento]
   * @param {string} [criterios.estado] 'Activo' | 'Inactivo'
   * @returns {Promise<Docente[]>}
   */
  async buscar(criterios = {}) {
    const filtros = criterios && typeof criterios === 'object' ? criterios : {};
    const condiciones = [];
    const parametros = [];

    if (filtros.identificacion) {
      parametros.push(`%${String(filtros.identificacion).trim()}%`);
      condiciones.push(`numero_identificacion ILIKE $${parametros.length}`);
    }

    if (filtros.busqueda) {
      const terminos = String(filtros.busqueda)
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      for (const termino of terminos) {
        parametros.push(`%${termino}%`);
        const idx = parametros.length;
        condiciones.push(
          `(nombres ILIKE $${idx} OR apellidos ILIKE $${idx} OR area_conocimiento ILIKE $${idx})`
        );
      }
    }

    if (filtros.nombres) {
      parametros.push(`%${String(filtros.nombres).trim()}%`);
      condiciones.push(`(nombres ILIKE $${parametros.length} OR apellidos ILIKE $${parametros.length} OR (nombres || ' ' || apellidos) ILIKE $${parametros.length})`);
    }

    if (filtros.apellidos) {
      parametros.push(`%${String(filtros.apellidos).trim()}%`);
      condiciones.push(`apellidos ILIKE $${parametros.length}`);
    }

    if (filtros.texto) {
      parametros.push(`%${String(filtros.texto).trim()}%`);
      const idx = parametros.length;
      condiciones.push(
        `(numero_identificacion ILIKE $${idx} OR nombres ILIKE $${idx} OR apellidos ILIKE $${idx} OR correo ILIKE $${idx} OR area_conocimiento ILIKE $${idx})`
      );
    }

    if (filtros.areaConocimiento) {
      parametros.push(`%${String(filtros.areaConocimiento).trim()}%`);
      condiciones.push(`area_conocimiento ILIKE $${parametros.length}`);
    }

    if (filtros.estado) {
      parametros.push(String(filtros.estado).trim());
      condiciones.push(`estado = $${parametros.length}`);
    }

    const clausulaWhere = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';
    const sql = `
      SELECT ${COLUMNAS_DOCENTE}
      FROM docentes
      ${clausulaWhere}
      ORDER BY apellidos ASC, nombres ASC, numero_identificacion ASC
    `;

    const resultado = await this.db.query(sql, parametros);
    return (resultado.rows || []).map((fila) => Docente.desdeFilaBD(fila));
  }

  /**
   * Actualiza los datos editables de un docente de forma atómica (contrato listo para Turno 6 — RF-32).
   * Conserva intactos el tipo/número de identificación y el estado.
   * @param {Docente} docente
   * @returns {Promise<Docente|null>}
   */
  async actualizar(docente) {
    const entidad = docente instanceof Docente ? docente : new Docente(docente);
    const sql = `
      UPDATE docentes
      SET nombres = $2,
          apellidos = $3,
          correo = $4,
          telefono = $5,
          area_conocimiento = $6,
          actualizado_en = NOW()
      WHERE LOWER(numero_identificacion) = LOWER($1)
      RETURNING ${COLUMNAS_DOCENTE}
    `;

    return this._ejecutarEnTransaccion(async (ejecutor) => {
      const resultado = await ejecutor.query(sql, [
        entidad.numeroIdentificacion,
        entidad.nombres,
        entidad.apellidos,
        entidad.correo,
        entidad.telefono,
        entidad.areaConocimiento,
      ]);
      return Docente.desdeFilaBD(resultado.rows[0] || null);
    });
  }

  /**
   * Cambia únicamente el estado del docente (`Activo` / `Inactivo`) de forma atómica (RF-33 / RNF-10).
   * Conserva íntegros sus datos personales/profesionales y todo su historial en `asignaciones_docente`.
   * @param {string} identificacion
   * @param {string} estado 'Activo' | 'Inactivo'
   * @returns {Promise<Docente|null>}
   */
  async cambiarEstado(identificacion, estado) {
    const idLimpio = String(identificacion || '').trim();
    const estadoLimpio = String(estado || '').trim();

    const sql = `
      UPDATE docentes
      SET estado = $2,
          actualizado_en = NOW()
      WHERE LOWER(numero_identificacion) = LOWER($1)
      RETURNING ${COLUMNAS_DOCENTE}
    `;

    return this._ejecutarEnTransaccion(async (ejecutor) => {
      const resultado = await ejecutor.query(sql, [idLimpio, estadoLimpio]);
      return Docente.desdeFilaBD(resultado.rows[0] || null);
    });
  }

  /**
   * Consulta las asignaciones vigentes de un docente (`EnEjecucion` o `Programado`)
   * para validar la regla de integridad antes de la baja lógica (RF-33 / SCRUM-52).
   * @param {string} identificacion
   * @returns {Promise<AsignacionDocente[]>}
   */
  async consultarAsignacionesVigentes(identificacion) {
    const idLimpio = String(identificacion || '').trim();
    if (!idLimpio) {
      return [];
    }

    const sql = `
      SELECT id, docente_identificacion, curso, fecha_asignacion, estado
      FROM asignaciones_docente
      WHERE LOWER(docente_identificacion) = LOWER($1)
        AND estado IN ('EnEjecucion', 'Programado')
      ORDER BY fecha_asignacion ASC, id ASC
    `;
    const resultado = await this.db.query(sql, [idLimpio]);
    return (resultado.rows || []).map((fila) => AsignacionDocente.desdeFilaBD(fila));
  }

  /**
   * Consulta el historial completo de asignaciones de un docente (vigentes y finalizadas),
   * útil para verificación de preservación histórica y detalle en RF-07 (Turno 5).
   * @param {string} identificacion
   * @returns {Promise<AsignacionDocente[]>}
   */
  async consultarHistorialAsignaciones(identificacion) {
    const idLimpio = String(identificacion || '').trim();
    if (!idLimpio) {
      return [];
    }

    const sql = `
      SELECT id, docente_identificacion, curso, fecha_asignacion, estado
      FROM asignaciones_docente
      WHERE LOWER(docente_identificacion) = LOWER($1)
      ORDER BY fecha_asignacion DESC, id DESC
    `;
    const resultado = await this.db.query(sql, [idLimpio]);
    return (resultado.rows || []).map((fila) => AsignacionDocente.desdeFilaBD(fila));
  }
}

module.exports = RepositorioDocente;
