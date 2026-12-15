/**
 * Patrón Decorador — AuditoriaUsuarioDecorador.
 * Extiende `RepositorioUsuarioDecorador` para interceptar accesos exitosos/fallidos,
 * cambios de contraseña y operaciones de token, registrando eventos inmutables
 * en `auditoria_eventos` sin modificar `RepositorioUsuario`.
 *
 * Cumple RF-04 y RNF-11 / RNF-15:
 * - Nunca almacena contraseñas, hashes ni tokens en texto plano en auditoría.
 */
const crypto = require('crypto');
const db = require('../../../../../config/db');
const RepositorioUsuarioDecorador = require('./RepositorioUsuarioDecorador');

class AuditoriaUsuarioDecorador extends RepositorioUsuarioDecorador {
  /**
   * @param {import('../RepositorioUsuario')} repositorioEnvuelto
   * @param {Object} [registradorAuditoria] Opcional: objeto con método `registrar(evento)` o `query(sql, params)`
   */
  constructor(repositorioEnvuelto, registradorAuditoria = null) {
    super(repositorioEnvuelto);
    this.registradorAuditoria = registradorAuditoria;
  }

  /**
   * Genera una huella corta irreversible para auditar tokens sin exponer el token real.
   * @param {string} valorToken
   * @returns {string}
   */
  static huellaToken(valorToken) {
    if (!valorToken) {
      return 'token-desconocido';
    }
    return `sha256:${crypto.createHash('sha256').update(String(valorToken)).digest('hex').slice(0, 16)}`;
  }

  /**
   * Registra un evento inmutable en la tabla `auditoria_eventos` (o en un registrador inyectado).
   * @param {Object} evento
   */
  async registrarEventoAuditoria({
    usuarioResponsable = 'anonimo',
    accion,
    entidad,
    registroId = null,
    valorAnterior = null,
    valorNuevo = null,
    resultado = 'Exito',
    detalle = '',
  }) {
    const registro = {
      usuarioResponsable: String(usuarioResponsable || 'anonimo').toLowerCase(),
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
      if (this.registradorAuditoria && typeof this.registradorAuditoria.registrar === 'function') {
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
      // No se expone información sensible; se registra fallo de auditoría en consola del servidor
      console.error(`[AUDITORIA] No se pudo persistir evento ${accion}:`, error.message);
    }
  }

  /**
   * Intercepta el registro de intento fallido y audita intento fallido o bloqueo temporal.
   */
  async registrarIntentoFallido(usuario, politica = {}) {
    const intentosPrevios = typeof usuario === 'object' && usuario ? usuario.intentosFallidos : null;
    const correo = typeof usuario === 'string' ? usuario : usuario.correo;

    const usuarioActualizado = await super.registrarIntentoFallido(usuario, politica);

    if (usuarioActualizado) {
      const bloqueado = usuarioActualizado.estaBloqueado();
      await this.registrarEventoAuditoria({
        usuarioResponsable: correo,
        accion: bloqueado ? 'BLOQUEO_CUENTA_INTENTOS_FALLIDOS' : 'INTENTO_ACCESO_FALLIDO',
        entidad: 'usuarios',
        registroId: usuarioActualizado.correo,
        valorAnterior: intentosPrevios !== null ? { intentosFallidos: intentosPrevios } : null,
        valorNuevo: {
          intentosFallidos: usuarioActualizado.intentosFallidos,
          bloqueadoHasta: usuarioActualizado.bloqueadoHasta
            ? usuarioActualizado.bloqueadoHasta.toISOString()
            : null,
        },
        resultado: bloqueado ? 'Bloqueado' : 'Fallido',
        detalle: bloqueado
          ? `Cuenta bloqueada temporalmente tras alcanzar ${usuarioActualizado.intentosFallidos} intentos fallidos.`
          : `Intento de inicio de sesión fallido (${usuarioActualizado.intentosFallidos}).`,
      });
    }

    return usuarioActualizado;
  }

  /**
   * Intercepta la creación de sesión y registra el acceso exitoso (o error al crear sesión).
   */
  async crearSesion(sesion) {
    try {
      const sesionCreada = await super.crearSesion(sesion);
      await this.registrarEventoAuditoria({
        usuarioResponsable: sesionCreada.usuarioCorreo,
        accion: sesionCreada.restringidaCambioPassword
          ? 'INICIO_SESION_RESTRINGIDO'
          : 'INICIO_SESION_EXITOSO',
        entidad: 'sesiones',
        registroId: sesionCreada.idSesion,
        valorAnterior: null,
        valorNuevo: {
          perfil: sesionCreada.perfil,
          restringidaCambioPassword: sesionCreada.restringidaCambioPassword,
          cantidadPermisos: sesionCreada.permisos.length,
        },
        resultado: 'Exito',
        detalle: sesionCreada.restringidaCambioPassword
          ? 'Sesión restringida creada para cambio obligatorio de contraseña temporal.'
          : `Sesión iniciada correctamente con perfil ${sesionCreada.perfil}.`,
      });
      return sesionCreada;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: sesion ? sesion.usuarioCorreo : 'anonimo',
        accion: 'ERROR_CREACION_SESION',
        entidad: 'sesiones',
        registroId: sesion ? sesion.idSesion : null,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Error',
        detalle: 'Fallo al persistir la sesión durante el inicio de sesión.',
      });
      throw error;
    }
  }

  /**
   * Intercepta el cierre de sesión.
   */
  async cerrarSesion(idSesion) {
    const cerrada = await super.cerrarSesion(idSesion);
    if (cerrada) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: 'sistema',
        accion: 'CIERRE_SESION',
        entidad: 'sesiones',
        registroId: idSesion,
        valorAnterior: { activa: true },
        valorNuevo: { activa: false },
        resultado: 'Exito',
        detalle: 'Sesión cerrada correctamente.',
      });
    }
    return cerrada;
  }

  /**
   * Intercepta actualización de contraseña (RF-05 y RF-27, exitosa o con error de almacenamiento)
   * sin almacenar jamás contraseñas, hashes ni tokens en texto plano (RNF-10, RNF-11, RNF-14, RNF-15).
   */
  async actualizarContrasena(usuario, hash, opciones = {}) {
    const correo = typeof usuario === 'string' ? usuario : usuario.correo;
    const eraTemporal =
      typeof usuario === 'object' && usuario ? Boolean(usuario.contrasenaTemporal) : null;
    const promueveSesion = Boolean(opciones && opciones.sesionActualizacion);
    const tokenInvalidar = opciones && opciones.tokenInvalidar ? opciones.tokenInvalidar : null;
    const valorToken = tokenInvalidar
      ? typeof tokenInvalidar === 'string'
        ? tokenInvalidar
        : tokenInvalidar.valor
      : null;
    const huellaToken = valorToken ? AuditoriaUsuarioDecorador.huellaToken(valorToken) : null;

    try {
      const actualizado = await super.actualizarContrasena(usuario, hash, opciones);

      if (actualizado) {
        if (huellaToken) {
          await this.registrarEventoAuditoria({
            usuarioResponsable: correo,
            accion: 'RESTABLECER_CONTRASENA',
            entidad: 'usuarios',
            registroId: actualizado.correo,
            valorAnterior: eraTemporal !== null ? { contrasenaTemporal: eraTemporal } : null,
            valorNuevo: {
              contrasenaTemporal: actualizado.contrasenaTemporal,
              tokenHuella: huellaToken,
            },
            resultado: 'Exito',
            detalle:
              'Contraseña restablecida mediante token de recuperación de un solo uso (credenciales y token omitidos por RNF-14/RNF-15).',
          });

          await this.registrarEventoAuditoria({
            usuarioResponsable: correo,
            accion: 'INVALIDAR_TOKEN_RECUPERACION',
            entidad: 'tokens_recuperacion',
            registroId: huellaToken,
            valorAnterior: { usado: false },
            valorNuevo: { usado: true },
            resultado: 'Exito',
            detalle:
              'Token de recuperación invalidado atómicamente tras restablecer la contraseña (valor protegido mediante huella SHA-256).',
          });
        } else {
          await this.registrarEventoAuditoria({
            usuarioResponsable: correo,
            accion: 'CAMBIO_CONTRASENA',
            entidad: 'usuarios',
            registroId: actualizado.correo,
            valorAnterior: eraTemporal !== null ? { contrasenaTemporal: eraTemporal } : null,
            valorNuevo: {
              contrasenaTemporal: actualizado.contrasenaTemporal,
              sesionHabilitada: promueveSesion,
            },
            resultado: 'Exito',
            detalle: promueveSesion
              ? 'Contraseña actualizada y sesión restringida promovida a acceso normal (credenciales omitidas por política RNF-15).'
              : 'Contraseña actualizada de forma segura (credenciales omitidas por política RNF-15).',
          });
        }
      }

      return actualizado;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: correo || 'sistema',
        accion: huellaToken ? 'ERROR_RESTABLECER_CONTRASENA' : 'ERROR_CAMBIO_CONTRASENA',
        entidad: 'usuarios',
        registroId: correo || null,
        valorAnterior: eraTemporal !== null ? { contrasenaTemporal: eraTemporal } : null,
        valorNuevo: huellaToken ? { tokenHuella: huellaToken } : null,
        resultado: 'Error',
        detalle: huellaToken
          ? 'Fallo de almacenamiento al restablecer la contraseña; se revirtió la transacción conservando el estado anterior y el token vigente (RNF-10).'
          : 'Fallo de almacenamiento al actualizar la contraseña; se conservó íntegramente el estado anterior (RNF-10).',
      });
      throw error;
    }
  }

  /**
   * Intercepta guardado de token de recuperación sin almacenar el token en texto plano (RNF-11 / RNF-14).
   */
  async guardarToken(token) {
    try {
      const guardado = await super.guardarToken(token);
      await this.registrarEventoAuditoria({
        usuarioResponsable: guardado.usuarioCorreo,
        accion: 'GENERAR_TOKEN_RECUPERACION',
        entidad: 'tokens_recuperacion',
        registroId: AuditoriaUsuarioDecorador.huellaToken(guardado.valor),
        valorAnterior: null,
        valorNuevo: {
          fechaExpiracion: guardado.fechaExpiracion.toISOString(),
          usado: guardado.usado,
        },
        resultado: 'Exito',
        detalle: 'Token de recuperación emitido (valor protegido mediante huella SHA-256).',
      });
      return guardado;
    } catch (error) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: token && token.usuarioCorreo ? token.usuarioCorreo : 'sistema',
        accion: 'ERROR_GENERAR_TOKEN_RECUPERACION',
        entidad: 'tokens_recuperacion',
        registroId: token && token.valor ? AuditoriaUsuarioDecorador.huellaToken(token.valor) : null,
        valorAnterior: null,
        valorNuevo: null,
        resultado: 'Error',
        detalle: 'Fallo al persistir el token de recuperación en la base de datos.',
      });
      throw error;
    }
  }

  /**
   * Intercepta invalidación de token sin almacenar el token en texto plano.
   */
  async invalidarToken(token) {
    const valor = typeof token === 'string' ? token : token.valor;
    const correo = typeof token === 'object' && token ? token.usuarioCorreo : 'sistema';
    const invalidado = await super.invalidarToken(token);

    if (invalidado) {
      await this.registrarEventoAuditoria({
        usuarioResponsable: correo,
        accion: 'INVALIDAR_TOKEN_RECUPERACION',
        entidad: 'tokens_recuperacion',
        registroId: AuditoriaUsuarioDecorador.huellaToken(valor),
        valorAnterior: { usado: false },
        valorNuevo: { usado: true },
        resultado: 'Exito',
        detalle: 'Token de recuperación marcado como utilizado.',
      });
    }

    return invalidado;
  }
}

module.exports = AuditoriaUsuarioDecorador;
