/**
 * RepositorioCurso — Implementación concreta sobre PostgreSQL / Supabase.
 * Opera sobre las tablas `cursos` y `condiciones_curso` de `sql/schema.sql`.
 * Alineado con `sic-modelado/CU04_GestionarCursos.puml` y diseñado para ser envuelto
 * por el patrón Decorador (`AuditoriaCursoDecorador`).
 *
 * Contrato compartido para Sprint 3 (CU-04):
 *  - Turno 1 (Camila Bohórquez — SCRUM-16 / RF-08):
 *      guardar(curso), buscarPorCodigo(codigo), listarCursos(filtros)
 *  - Turno 2 (Steven Benalcázar — SCRUM-17 / RF-09 / SCRUM-61):
 *      guardarCondicion(codigoCurso, condicion, esGratuito) (persistencia atómica transaccional)
 *
 * Trazabilidad: RF-08 (SCRUM-57), RF-09 (SCRUM-61) | RNF-08, RNF-09, RNF-10, FMT-04
 */
const crypto = require('crypto');
const db = require('../../../../config/db');
const Curso = require('../modelo/Curso');
const CondicionCurso = require('../modelo/CondicionCurso');

const COLUMNAS_CURSO = `
  codigo,
  nombre,
  descripcion,
  contenido,
  horas_academicas,
  modalidad,
  tipo,
  estado,
  gratuito,
  creado_en,
  actualizado_en
`;

const COLUMNAS_CURSO_CON_CONDICION = `
  c.codigo,
  c.nombre,
  c.descripcion,
  c.contenido,
  c.horas_academicas,
  c.modalidad,
  c.tipo,
  c.estado,
  c.gratuito,
  c.creado_en,
  c.actualizado_en,
  cc.id AS condicion_id,
  cc.curso_codigo AS condicion_curso_codigo,
  cc.fecha_inicio_inscripcion AS condicion_fecha_inicio_inscripcion,
  cc.fecha_fin_inscripcion AS condicion_fecha_fin_inscripcion,
  cc.fecha_inicio_ejecucion AS condicion_fecha_inicio_ejecucion,
  cc.fecha_fin_ejecucion AS condicion_fecha_fin_ejecucion,
  cc.cupos AS condicion_cupos,
  cc.costo AS condicion_costo,
  cc.requisitos AS condicion_requisitos,
  cc.creado_en AS condicion_creado_en,
  cc.actualizado_en AS condicion_actualizado_en
`;

class RepositorioCurso {
  /**
   * @param {Object} [clienteBD] Dependencia inyectable compatible con `config/db.js`
   */
  constructor(clienteBD = db) {
    this.db = clienteBD;
  }

  /**
   * Genera un código institucional único y legible con formato `CUR-YYYY-NNNNNN`.
   * @param {Date} [fecha=new Date()]
   * @returns {string}
   */
  static generarCodigoCurso(fecha = new Date()) {
    const anio = fecha instanceof Date ? fecha.getUTCFullYear() : new Date().getUTCFullYear();
    const sufijo = String(crypto.randomInt(100000, 1000000));
    return `CUR-${anio}-${sufijo}`;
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
   * Persiste un nuevo curso de forma atómica en estado inicial `Borrador` (RF-08 / SCRUM-57 / RNF-10).
   * Si el curso no incluye código, genera automáticamente uno único con formato `CUR-YYYY-NNNNNN`.
   * @param {Curso|Object} curso
   * @returns {Promise<Curso>}
   */
  async guardar(curso) {
    const entidad = curso instanceof Curso ? curso : new Curso(curso);
    const codigoFinal = entidad.codigo || RepositorioCurso.generarCodigoCurso();
    const estadoInicial = entidad.estado || 'Borrador';

    const sql = `
      INSERT INTO cursos (
        codigo,
        nombre,
        descripcion,
        contenido,
        horas_academicas,
        modalidad,
        tipo,
        estado,
        gratuito
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING ${COLUMNAS_CURSO}
    `;

    return this._ejecutarEnTransaccion(async (ejecutor) => {
      const resultado = await ejecutor.query(sql, [
        codigoFinal,
        entidad.nombre,
        entidad.descripcion,
        entidad.contenido,
        entidad.horasAcademicas,
        entidad.modalidad,
        entidad.tipo,
        estadoInicial,
        Boolean(entidad.gratuito),
      ]);
      return Curso.desdeFilaBD(resultado.rows[0]);
    });
  }

  /**
   * Busca un curso por su código único (PK), incluyendo su `CondicionCurso` si existe.
   * @param {string} codigo
   * @returns {Promise<Curso|null>}
   */
  async buscarPorCodigo(codigo) {
    const codigoLimpio = String(codigo || '').trim();
    if (!codigoLimpio) {
      return null;
    }

    const sql = `
      SELECT ${COLUMNAS_CURSO_CON_CONDICION}
      FROM cursos c
      LEFT JOIN condiciones_curso cc ON cc.curso_codigo = c.codigo
      WHERE LOWER(c.codigo) = LOWER($1)
      LIMIT 1
    `;
    const resultado = await this.db.query(sql, [codigoLimpio]);
    return Curso.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Lista cursos registrados aplicando filtros opcionales (útil para RF-08 y selector de RF-09).
   * @param {Object} [filtros]
   * @param {string} [filtros.estado]
   * @param {string} [filtros.modalidad]
   * @param {string} [filtros.tipo]
   * @param {string} [filtros.texto]
   * @returns {Promise<Curso[]>}
   */
  async listarCursos(filtros = {}) {
    const criterios = filtros && typeof filtros === 'object' ? filtros : {};
    const condiciones = [];
    const parametros = [];

    if (criterios.estado && String(criterios.estado).trim()) {
      parametros.push(String(criterios.estado).trim());
      condiciones.push(`c.estado = $${parametros.length}`);
    }

    if (criterios.modalidad && String(criterios.modalidad).trim()) {
      parametros.push(String(criterios.modalidad).trim());
      condiciones.push(`c.modalidad = $${parametros.length}`);
    }

    if (criterios.tipo && String(criterios.tipo).trim()) {
      parametros.push(String(criterios.tipo).trim());
      condiciones.push(`c.tipo = $${parametros.length}`);
    }

    if (criterios.texto && String(criterios.texto).trim()) {
      parametros.push(`%${String(criterios.texto).trim()}%`);
      const idx = parametros.length;
      condiciones.push(`(c.codigo ILIKE $${idx} OR c.nombre ILIKE $${idx})`);
    }

    const clausulaWhere = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';
    const sql = `
      SELECT ${COLUMNAS_CURSO_CON_CONDICION}
      FROM cursos c
      LEFT JOIN condiciones_curso cc ON cc.curso_codigo = c.codigo
      ${clausulaWhere}
      ORDER BY c.creado_en DESC, c.codigo DESC
    `;

    const resultado = await this.db.query(sql, parametros);
    return (resultado.rows || []).map((fila) => Curso.desdeFilaBD(fila));
  }

  /**
   * RF-09 / SCRUM-61 — Persistencia atómica en una sola transacción PostgreSQL (`BEGIN`/`COMMIT`/`ROLLBACK`, RNF-10).
   * Inserta o actualiza (`ON CONFLICT (curso_codigo) DO UPDATE`) el registro en `condiciones_curso`
   * y sincroniza `cursos.gratuito` + `cursos.actualizado_en = NOW()` en la misma transacción.
   * Ante cualquier fallo de almacenamiento ejecuta `ROLLBACK`, conservando el estado anterior
   * sin crear condiciones huérfanas ni dejar `gratuito` desincronizado (RNF-08, CA-03).
   *
   * @param {string} codigoCurso Código único del curso existente
   * @param {CondicionCurso|Object} condicion Condiciones validadas del curso
   * @param {boolean} [esGratuito] Indica si el curso tiene costo 0 (si se omite, se deriva de `condicion.esGratuito()`)
   * @returns {Promise<{ curso: Curso, condicion: CondicionCurso }|null>}
   */
  async guardarCondicion(codigoCurso, condicion, esGratuito) {
    const codigoLimpio = String(codigoCurso || '').trim();
    if (!codigoLimpio) {
      return null;
    }

    const entidadCondicion =
      condicion instanceof CondicionCurso
        ? condicion
        : new CondicionCurso({ ...condicion, cursoCodigo: codigoLimpio });

    const gratuitoFinal =
      typeof esGratuito === 'boolean' ? esGratuito : entidadCondicion.esGratuito();

    const sqlUpsertCondicion = `
      INSERT INTO condiciones_curso (
        curso_codigo,
        fecha_inicio_inscripcion,
        fecha_fin_inscripcion,
        fecha_inicio_ejecucion,
        fecha_fin_ejecucion,
        cupos,
        costo,
        requisitos
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (curso_codigo) DO UPDATE SET
        fecha_inicio_inscripcion = EXCLUDED.fecha_inicio_inscripcion,
        fecha_fin_inscripcion = EXCLUDED.fecha_fin_inscripcion,
        fecha_inicio_ejecucion = EXCLUDED.fecha_inicio_ejecucion,
        fecha_fin_ejecucion = EXCLUDED.fecha_fin_ejecucion,
        cupos = EXCLUDED.cupos,
        costo = EXCLUDED.costo,
        requisitos = EXCLUDED.requisitos,
        actualizado_en = NOW()
      RETURNING
        id,
        curso_codigo,
        fecha_inicio_inscripcion,
        fecha_fin_inscripcion,
        fecha_inicio_ejecucion,
        fecha_fin_ejecucion,
        cupos,
        costo,
        requisitos,
        creado_en,
        actualizado_en
    `;

    const sqlActualizarCurso = `
      UPDATE cursos
      SET gratuito = $2,
          actualizado_en = NOW()
      WHERE LOWER(codigo) = LOWER($1)
      RETURNING ${COLUMNAS_CURSO}
    `;

    return this._ejecutarEnTransaccion(async (ejecutor) => {
      const resCurso = await ejecutor.query(sqlActualizarCurso, [
        codigoLimpio,
        gratuitoFinal,
      ]);
      if (!resCurso.rows || resCurso.rows.length === 0) {
        return null;
      }

      const cursoActualizado = Curso.desdeFilaBD(resCurso.rows[0]);
      const resCondicion = await ejecutor.query(sqlUpsertCondicion, [
        cursoActualizado.codigo,
        entidadCondicion.fechaInicioInscripcion,
        entidadCondicion.fechaFinInscripcion,
        entidadCondicion.fechaInicioEjecucion,
        entidadCondicion.fechaFinEjecucion,
        entidadCondicion.cupos,
        entidadCondicion.costo,
        entidadCondicion.requisitos,
      ]);

      const condicionGuardada = CondicionCurso.desdeFilaBD(resCondicion.rows[0]);
      cursoActualizado.condicion = condicionGuardada;

      return {
        curso: cursoActualizado,
        condicion: condicionGuardada,
      };
    });
  }
}

module.exports = RepositorioCurso;
