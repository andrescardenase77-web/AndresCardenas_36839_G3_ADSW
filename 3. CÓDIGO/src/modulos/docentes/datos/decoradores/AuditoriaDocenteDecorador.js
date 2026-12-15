/**
 * Patrón Decorador — AuditoriaDocenteDecorador.
 * Extiende `RepositorioDocenteDecorador` para interceptar automáticamente toda creación,
 * actualización (con valores anterior y nuevo) y baja lógica / cambio de estado de docentes,
 * registrando eventos inmutables en `auditoria_eventos` (RNF-11) sin modificar `RepositorioDocente`.
 *
 * Trazabilidad: RF-06, RF-32, RF-33 -> CU-03 -> Sprint 2 | RNF-11, RNF-18
 */
const db = require('../../../../../config/db');
const RepositorioDocenteDecorador = require('./RepositorioDocenteDecorador');

class AuditoriaDocenteDecorador extends RepositorioDocenteDecorador {
  /**
   * @param {import('../RepositorioDocente')} repositorioEnvuelto
   * @param {Object} [registradorAuditoria] Opcional: objeto con `registrar(evento)` o `query(sql, params)`
   */
  constructor(repositorioEnvuelto, registradorAuditoria = null) {
    super(repositorioEnvuelto);
    this.registradorAuditoria = registradorAuditoria;
  }

  /**
   * Serializa de forma segura una entidad Docente o DTO para el campo JSONB de auditoría.
   * @param {Object|null} docente
   * @returns {Object|null}
   */
  static serializarDocente(docente) {
    if (!docente) {
      return null;
    }
    if (typeof docente.aDTO === 'function') {
      return docente.aDTO();
    }
    return { ...docente };
  }

  /**
   * Persiste un evento inmutable en `auditoria_eventos` (o en el registrador inyectado en pruebas).
   * @param {Object} evento
   */
  async registrarEventoAuditoria({
    usuarioResponsable = 'sistema',
    accion,
    entidad = 'docentes',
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
      console.error(`[AUDITORIA-DOCENTES] No se pudo persistir evento ${accion}:`, error.message);
    }
  }

  /**
   * Intercepta la creación de un docente (RF-06) y registra el evento en `auditoria_eventos`.
   * @param {import('../../modelo/Docente')} docente
   * @param {{ responsable?: string }} [contextoAuditoria]
   */
  async guardar(docente, contextoAuditoria = {}) {
    const responsable = contextoAuditoria.responsable || 'sistema';
    try {
      const docenteGuardado = await super.guardar(docente);
      await this.registrarEventoAuditoria({
        usuarioResponsable: responsable,
        accion: 'CREAR_DOCENTE',
        entidad: 'docentes',
        registroId: docenteGuardado ? docenteGuardado.numeroIdentificacion : null,
        valorAnterior: null,
        valorNuevo: AuditoriaDocenteDecorador.serializarDocente(docenteGuardado),
        resultado: 'Exito',
        detalle: `Docente ${docenteGuardado.nombreCompleto()} (${docenteGuardado.numeroIdentificacion}) registrado con estado ${docenteGuardado.estado}.`,
      });
      return docenteGuardado;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: responsable,
        accion: 'ERROR_CREAR_DOCENTE',
        entidad: 'docentes',
        registroId: docente ? docente.numeroIdentificacion : null,
        valorAnterior: null,
        valorNuevo: AuditoriaDocenteDecorador.serializarDocente(docente),
        resultado: 'Error',
        detalle: 'Error de almacenamiento al intentar registrar un nuevo docente (RNF-10).',
      });
      throw error;
    }
  }

  /**
   * Intercepta la actualización de un docente (RF-32) registrando automáticamente
   * `valorAnterior` y `valorNuevo` en `auditoria_eventos` (RNF-11).
   * @param {import('../../modelo/Docente')} docente
   * @param {{ responsable?: string, valorAnterior?: Object }} [contextoAuditoria]
   */
  async actualizar(docente, contextoAuditoria = {}) {
    const responsable = contextoAuditoria.responsable || 'sistema';
    const identificacion = docente ? docente.numeroIdentificacion : null;

    let valorAnterior = contextoAuditoria.valorAnterior
      ? AuditoriaDocenteDecorador.serializarDocente(contextoAuditoria.valorAnterior)
      : null;

    if (!valorAnterior && identificacion) {
      const docentePrevio = await super.buscarPorIdentificacion(identificacion);
      valorAnterior = AuditoriaDocenteDecorador.serializarDocente(docentePrevio);
    }

    try {
      const docenteActualizado = await super.actualizar(docente);
      if (docenteActualizado) {
        await this.registrarEventoAuditoria({
          usuarioResponsable: responsable,
          accion: 'ACTUALIZAR_DOCENTE',
          entidad: 'docentes',
          registroId: docenteActualizado.numeroIdentificacion,
          valorAnterior,
          valorNuevo: AuditoriaDocenteDecorador.serializarDocente(docenteActualizado),
          resultado: 'Exito',
          detalle: `Datos del docente ${docenteActualizado.nombreCompleto()} (${docenteActualizado.numeroIdentificacion}) actualizados correctamente.`,
        });
      }
      return docenteActualizado;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: responsable,
        accion: 'ERROR_ACTUALIZAR_DOCENTE',
        entidad: 'docentes',
        registroId: identificacion,
        valorAnterior,
        valorNuevo: AuditoriaDocenteDecorador.serializarDocente(docente),
        resultado: 'Error',
        detalle: 'Error de almacenamiento al actualizar los datos del docente (RNF-10).',
      });
      throw error;
    }
  }

  /**
   * Intercepta el cambio de estado / baja lógica de un docente (RF-33) registrando
   * automáticamente `valorAnterior` y `valorNuevo` en `auditoria_eventos` (RNF-11).
   * @param {string} identificacion
   * @param {string} estado
   * @param {{ responsable?: string, valorAnterior?: Object }} [contextoAuditoria]
   */
  async cambiarEstado(identificacion, estado, contextoAuditoria = {}) {
    const responsable = contextoAuditoria.responsable || 'sistema';
    const esBajaLogica = estado === 'Inactivo';

    let valorAnterior = contextoAuditoria.valorAnterior
      ? AuditoriaDocenteDecorador.serializarDocente(contextoAuditoria.valorAnterior)
      : null;

    try {
      if (!valorAnterior && identificacion) {
        const docentePrevio = await super.buscarPorIdentificacion(identificacion);
        valorAnterior = AuditoriaDocenteDecorador.serializarDocente(docentePrevio);
      }

      const docenteActualizado = await super.cambiarEstado(identificacion, estado);
      if (docenteActualizado) {
        const nombreDocente =
          typeof docenteActualizado.nombreCompleto === 'function'
            ? docenteActualizado.nombreCompleto()
            : `${docenteActualizado.nombres || ''} ${docenteActualizado.apellidos || ''}`.trim();

        await this.registrarEventoAuditoria({
          usuarioResponsable: responsable,
          accion: esBajaLogica ? 'ELIMINAR_DOCENTE_LOGICO' : 'CAMBIAR_ESTADO_DOCENTE',
          entidad: 'docentes',
          registroId: docenteActualizado.numeroIdentificacion,
          valorAnterior,
          valorNuevo: AuditoriaDocenteDecorador.serializarDocente(docenteActualizado),
          resultado: 'Exito',
          detalle: esBajaLogica
            ? `Baja lógica aplicada al docente ${nombreDocente} (${docenteActualizado.numeroIdentificacion}): estado cambiado a Inactivo conservando datos e historial.`
            : `Estado del docente ${docenteActualizado.numeroIdentificacion} cambiado a ${docenteActualizado.estado}.`,
        });
      }
      return docenteActualizado;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: responsable,
        accion: esBajaLogica ? 'ERROR_ELIMINAR_DOCENTE' : 'ERROR_CAMBIAR_ESTADO_DOCENTE',
        entidad: 'docentes',
        registroId: identificacion || null,
        valorAnterior,
        valorNuevo: { estadoSolicitado: estado },
        resultado: 'Error',
        detalle: esBajaLogica
          ? 'Error de almacenamiento al aplicar la baja lógica; el docente conserva su estado anterior (RNF-10).'
          : 'Error de almacenamiento al cambiar el estado del docente (RNF-10).',
      });
      throw error;
    }
  }
}

module.exports = AuditoriaDocenteDecorador;
