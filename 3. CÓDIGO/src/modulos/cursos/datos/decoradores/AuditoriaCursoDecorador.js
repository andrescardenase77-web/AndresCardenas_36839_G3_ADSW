/**
 * Patrón Decorador — AuditoriaCursoDecorador.
 * Extiende `RepositorioCursoDecorador` para interceptar automáticamente `guardar` (RF-08)
 * y `guardarCondicion` (RF-09), registrando eventos inmutables en `auditoria_eventos`
 * con responsable, `valor_anterior`, `valor_nuevo`, resultado y fecha/hora (RNF-11)
 * sin modificar `RepositorioCurso`.
 *
 * Trazabilidad: RF-08 (SCRUM-57), RF-09 -> CU-04 -> Sprint 3 | RNF-11, RNF-18
 */
const db = require('../../../../../config/db');
const RepositorioCursoDecorador = require('./RepositorioCursoDecorador');

class AuditoriaCursoDecorador extends RepositorioCursoDecorador {
  /**
   * @param {import('../RepositorioCurso')} repositorioEnvuelto
   * @param {Object} [registradorAuditoria] Opcional: objeto con `registrar(evento)` o `query(sql, params)`
   */
  constructor(repositorioEnvuelto, registradorAuditoria = null) {
    super(repositorioEnvuelto);
    this.registradorAuditoria = registradorAuditoria;
  }

  /**
   * Serializa de forma segura una entidad Curso, CondicionCurso o DTO para el campo JSONB de auditoría.
   * @param {Object|null} entidad
   * @returns {Object|null}
   */
  static serializar(entidad) {
    if (!entidad) {
      return null;
    }
    if (typeof entidad.aDTO === 'function') {
      return entidad.aDTO();
    }
    return { ...entidad };
  }

  /**
   * Persiste un evento inmutable en `auditoria_eventos` (o en el registrador inyectado en pruebas).
   * @param {Object} evento
   */
  async registrarEventoAuditoria({
    usuarioResponsable = 'sistema',
    accion,
    entidad = 'cursos',
    registroId = null,
    valorAnterior = null,
    valorNuevo = null,
    resultado = 'Exito',
    detalle = '',
  }) {
    const registro = {
      usuarioResponsable: String(usuarioResponsable || 'sistema').trim().toLowerCase(),
      accion,
      entidad,
      registroId: registroId ? String(registroId) : null,
      valorAnterior,
      valorNuevo,
      resultado,
      detalle,
      fechaHora: new Date().toISOString(),
    };

    try {
      if (
        this.registradorAuditoria &&
        typeof this.registradorAuditoria.registrar === 'function'
      ) {
        await this.registradorAuditoria.registrar(registro);
        return;
      }

      const cliente = this.registradorAuditoria || db;
      const sql = `
        INSERT INTO auditoria_eventos (
          usuario_responsable,
          accion,
          entidad,
          registro_id,
          valor_anterior,
          valor_nuevo,
          resultado,
          detalle
        )
        VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)
      `;
      await cliente.query(sql, [
        registro.usuarioResponsable,
        registro.accion,
        registro.entidad,
        registro.registroId,
        registro.valorAnterior ? JSON.stringify(registro.valorAnterior) : null,
        registro.valorNuevo ? JSON.stringify(registro.valorNuevo) : null,
        registro.resultado,
        registro.detalle,
      ]);
    } catch (error) {
      console.error(`[AUDITORIA-CURSOS] No se pudo persistir evento ${accion}:`, error.message);
    }
  }

  /**
   * Intercepta la creación de un curso (RF-08 / SCRUM-57) y registra el evento en `auditoria_eventos`.
   * @param {import('../../modelo/Curso')} curso
   * @param {{ responsable?: string }} [contextoAuditoria]
   */
  async guardar(curso, contextoAuditoria = {}) {
    const responsable = contextoAuditoria.responsable || 'sistema';
    try {
      const cursoGuardado = await super.guardar(curso);
      await this.registrarEventoAuditoria({
        usuarioResponsable: responsable,
        accion: 'CREAR_CURSO',
        entidad: 'cursos',
        registroId: cursoGuardado ? cursoGuardado.codigo : null,
        valorAnterior: null,
        valorNuevo: AuditoriaCursoDecorador.serializar(cursoGuardado),
        resultado: 'Exito',
        detalle: `Curso "${cursoGuardado.nombre}" (${cursoGuardado.codigo}) registrado en estado ${cursoGuardado.estado}.`,
      });
      return cursoGuardado;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: responsable,
        accion: 'ERROR_CREAR_CURSO',
        entidad: 'cursos',
        registroId: curso ? curso.codigo || null : null,
        valorAnterior: null,
        valorNuevo: AuditoriaCursoDecorador.serializar(curso),
        resultado: 'Error',
        detalle: 'Error de almacenamiento al intentar registrar la información académica del curso (RNF-10).',
      });
      throw error;
    }
  }

  /**
   * Intercepta la configuración/actualización de condiciones del curso (RF-09 — Turno 2)
   * registrando `valor_anterior` y `valor_nuevo` en `auditoria_eventos` (RNF-11).
   * @param {string} codigoCurso
   * @param {import('../../modelo/CondicionCurso')|Object} condicion
   * @param {boolean} [esGratuito=false]
   * @param {{ responsable?: string, valorAnterior?: Object }} [contextoAuditoria]
   */
  async guardarCondicion(codigoCurso, condicion, esGratuito = false, contextoAuditoria = {}) {
    const responsable = contextoAuditoria.responsable || 'sistema';
    const codigoLimpio = typeof codigoCurso === 'string' ? codigoCurso.trim() : '';

    let valorAnterior = contextoAuditoria.valorAnterior
      ? AuditoriaCursoDecorador.serializar(contextoAuditoria.valorAnterior)
      : null;

    try {
      if (!valorAnterior && codigoLimpio) {
        const cursoPrevio = await super.buscarPorCodigo(codigoLimpio);
        valorAnterior = cursoPrevio
          ? {
              codigo: cursoPrevio.codigo,
              gratuito: cursoPrevio.gratuito,
              condicion: cursoPrevio.condicion
                ? AuditoriaCursoDecorador.serializar(cursoPrevio.condicion)
                : null,
            }
          : null;
      }

      const resultadoGuardado = await super.guardarCondicion(codigoLimpio, condicion, esGratuito);
      if (resultadoGuardado) {
        const cursoResultado = resultadoGuardado.curso || resultadoGuardado;
        const condicionResultado =
          resultadoGuardado.condicion || (cursoResultado ? cursoResultado.condicion : null);

        await this.registrarEventoAuditoria({
          usuarioResponsable: responsable,
          accion: 'CONFIGURAR_CONDICIONES_CURSO',
          entidad: 'condiciones_curso',
          registroId: cursoResultado ? cursoResultado.codigo : codigoLimpio,
          valorAnterior,
          valorNuevo: {
            codigo: cursoResultado ? cursoResultado.codigo : codigoLimpio,
            gratuito: cursoResultado ? Boolean(cursoResultado.gratuito) : Boolean(esGratuito),
            condicion: AuditoriaCursoDecorador.serializar(condicionResultado),
          },
          resultado: 'Exito',
          detalle: `Condiciones de inscripción y ejecución configuradas para el curso ${codigoLimpio} (gratuito=${Boolean(esGratuito)}).`,
        });
      }
      return resultadoGuardado;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: responsable,
        accion: 'ERROR_CONFIGURAR_CONDICIONES_CURSO',
        entidad: 'condiciones_curso',
        registroId: codigoLimpio || null,
        valorAnterior,
        valorNuevo: {
          codigo: codigoLimpio || null,
          gratuito: Boolean(esGratuito),
          condicion: AuditoriaCursoDecorador.serializar(condicion),
        },
        resultado: 'Error',
        detalle:
          'Error de almacenamiento al guardar las condiciones de inscripción y ejecución del curso (RNF-10).',
      });
      throw error;
    }
  }
}

module.exports = AuditoriaCursoDecorador;
