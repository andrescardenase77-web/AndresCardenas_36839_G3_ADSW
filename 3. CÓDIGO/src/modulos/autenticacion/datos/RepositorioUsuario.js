/**
 * RepositorioUsuario — Implementación concreta sobre PostgreSQL / Supabase.
 * Alineado con `sic-modelado/CU01_AccederSistema.puml` y preparado para ser
 * envuelto por el patrón Decorador (`AuditoriaUsuarioDecorador`).
 *
 * Contrato compartido para Turnos 1, 2 y 3:
 *  - buscarPorCorreo(correo)
 *  - actualizarContrasena(usuario, hash, opciones)
 *  - registrarIntentoFallido(usuario, politica)
 *  - restablecerIntentosFallidos(usuario)
 *  - crearSesion(sesion)
 *  - buscarSesionPorId(idSesion)
 *  - cerrarSesion(idSesion)
 *  - guardarToken(token)
 *  - buscarToken(valor)
 *  - invalidarToken(token)
 */
const db = require('../../../../config/db');
const Usuario = require('../modelo/Usuario');
const Sesion = require('../modelo/Sesion');
const TokenRecuperacion = require('../modelo/TokenRecuperacion');

class RepositorioUsuario {
  /**
   * @param {Object} [clienteBD] Dependencia inyectable compatible con `config/db.js`
   */
  constructor(clienteBD = db) {
    this.db = clienteBD;
  }

  /**
   * Busca un usuario por su correo normalizado en minúsculas (FMT-03).
   * @param {string} correo
   * @returns {Promise<Usuario|null>}
   */
  async buscarPorCorreo(correo) {
    const correoNormalizado = String(correo || '').trim().toLowerCase();
    const sql = `
      SELECT id, correo, contrasena_hash, perfil, estado,
             intentos_fallidos, bloqueado_hasta, contrasena_temporal,
             creado_en, actualizado_en
      FROM usuarios
      WHERE correo = $1
      LIMIT 1
    `;
    const resultado = await this.db.query(sql, [correoNormalizado]);
    return Usuario.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Actualiza el hash de contraseña del usuario de forma atómica (RF-05 Turno 2 y RF-27 Turno 3).
   * Cuando se provee `opciones.sesionActualizacion` o `opciones.tokenInvalidar`, ejecuta todas las
   * escrituras dentro de una única transacción SQL (`BEGIN` / `COMMIT` / `ROLLBACK`)
   * para garantizar atomicidad (RNF-10 / CA-03).
   *
   * @param {Usuario|string} usuario Instancia de Usuario o correo
   * @param {string} hash Hash derivado criptográficamente (RNF-15)
   * @param {Object} [opciones]
   * @param {boolean} [opciones.contrasenaTemporal=false]
   * @param {{ idSesion: string, permisos: Array<Object> }|null} [opciones.sesionActualizacion=null]
   * @param {TokenRecuperacion|string|null} [opciones.tokenInvalidar=null]
   * @returns {Promise<Usuario|null>}
   */
  async actualizarContrasena(usuario, hash, opciones = {}) {
    const correo = typeof usuario === 'string' ? usuario.trim().toLowerCase() : usuario.correo;
    const contrasenaTemporal =
      typeof opciones.contrasenaTemporal === 'boolean' ? opciones.contrasenaTemporal : false;
    const sesionActualizacion = opciones.sesionActualizacion || null;
    const tokenInvalidar = opciones.tokenInvalidar || null;
    const valorToken = tokenInvalidar
      ? typeof tokenInvalidar === 'string'
        ? tokenInvalidar
        : tokenInvalidar.valor
      : null;

    const sqlUsuario = `
      UPDATE usuarios
      SET contrasena_hash = $1,
          contrasena_temporal = $2,
          intentos_fallidos = 0,
          bloqueado_hasta = NULL,
          actualizado_en = NOW()
      WHERE correo = $3
      RETURNING id, correo, contrasena_hash, perfil, estado,
                intentos_fallidos, bloqueado_hasta, contrasena_temporal,
                creado_en, actualizado_en
    `;

    // Operación atómica compuesta (usuario + promoción de sesión y/o invalidación de token) con transacción SQL
    if ((sesionActualizacion || valorToken) && typeof this.db.getClient === 'function') {
      const cliente = await this.db.getClient();
      try {
        await cliente.query('BEGIN');

        const resultadoUsuario = await cliente.query(sqlUsuario, [
          hash,
          contrasenaTemporal,
          correo,
        ]);
        const filaUsuario = resultadoUsuario.rows[0] || null;
        if (!filaUsuario) {
          await cliente.query('ROLLBACK');
          return null;
        }

        if (sesionActualizacion) {
          const sqlSesion = `
            UPDATE sesiones
            SET restringida_cambio_password = FALSE,
                permisos = $2::jsonb
            WHERE id_sesion = $1
              AND usuario_correo = $3
              AND activa = TRUE
            RETURNING id_sesion
          `;
          await cliente.query(sqlSesion, [
            sesionActualizacion.idSesion,
            JSON.stringify(sesionActualizacion.permisos || []),
            correo,
          ]);
        }

        if (valorToken) {
          const sqlToken = `
            UPDATE tokens_recuperacion
            SET usado = TRUE
            WHERE valor = $1
              AND usuario_correo = $2
              AND usado = FALSE
              AND fecha_expiracion >= NOW()
            RETURNING valor
          `;
          const resultadoToken = await cliente.query(sqlToken, [valorToken, correo]);
          if (!resultadoToken || resultadoToken.rowCount === 0) {
            await cliente.query('ROLLBACK');
            const errorToken = new Error(
              'El token de recuperación ya fue utilizado o expiró durante la operación.'
            );
            errorToken.code = 'TOKEN_NO_DISPONIBLE';
            errorToken.statusCode = 400;
            throw errorToken;
          }
        }

        await cliente.query('COMMIT');
        return Usuario.desdeFilaBD(filaUsuario);
      } catch (error) {
        try {
          await cliente.query('ROLLBACK');
        } catch (_rollbackError) {
          // El error original de almacenamiento se propaga al invocador
        }
        throw error;
      } finally {
        if (typeof cliente.release === 'function') {
          cliente.release();
        }
      }
    }

    const resultado = await this.db.query(sqlUsuario, [hash, contrasenaTemporal, correo]);
    const actualizado = Usuario.desdeFilaBD(resultado.rows[0] || null);
    if (actualizado && valorToken) {
      await this.invalidarToken(valorToken);
    }
    return actualizado;
  }

  /**
   * Incrementa el contador de intentos fallidos y aplica bloqueo temporal si alcanza el límite (FMT-02).
   * @param {Usuario|string} usuario
   * @param {Object} [politica]
   * @param {number} [politica.maxIntentos=3]
   * @param {number} [politica.minutosBloqueo=15]
   * @returns {Promise<Usuario|null>}
   */
  async registrarIntentoFallido(usuario, { maxIntentos = 3, minutosBloqueo = 15 } = {}) {
    const correo = typeof usuario === 'string' ? usuario.trim().toLowerCase() : usuario.correo;
    const sql = `
      UPDATE usuarios
      SET intentos_fallidos = intentos_fallidos + 1,
          bloqueado_hasta = CASE
            WHEN intentos_fallidos + 1 >= $2
              THEN NOW() + ($3 * INTERVAL '1 minute')
            ELSE bloqueado_hasta
          END,
          actualizado_en = NOW()
      WHERE correo = $1
      RETURNING id, correo, contrasena_hash, perfil, estado,
                intentos_fallidos, bloqueado_hasta, contrasena_temporal,
                creado_en, actualizado_en
    `;
    const resultado = await this.db.query(sql, [correo, maxIntentos, minutosBloqueo]);
    return Usuario.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Restablece el contador de intentos fallidos y limpia cualquier bloqueo expirado.
   * @param {Usuario|string} usuario
   * @returns {Promise<Usuario|null>}
   */
  async restablecerIntentosFallidos(usuario) {
    const correo = typeof usuario === 'string' ? usuario.trim().toLowerCase() : usuario.correo;
    const sql = `
      UPDATE usuarios
      SET intentos_fallidos = 0,
          bloqueado_hasta = NULL,
          actualizado_en = NOW()
      WHERE correo = $1
      RETURNING id, correo, contrasena_hash, perfil, estado,
                intentos_fallidos, bloqueado_hasta, contrasena_temporal,
                creado_en, actualizado_en
    `;
    const resultado = await this.db.query(sql, [correo]);
    return Usuario.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Persiste una nueva sesión en PostgreSQL.
   * @param {Sesion} sesion
   * @returns {Promise<Sesion>}
   */
  async crearSesion(sesion) {
    const sql = `
      INSERT INTO sesiones (
        id_sesion,
        usuario_correo,
        perfil,
        permisos,
        restringida_cambio_password,
        fecha_inicio,
        activa
      )
      VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
      RETURNING id_sesion, usuario_correo, perfil, permisos,
                restringida_cambio_password, fecha_inicio, activa
    `;
    const resultado = await this.db.query(sql, [
      sesion.idSesion,
      sesion.usuarioCorreo,
      sesion.perfil,
      JSON.stringify(sesion.permisos),
      sesion.restringidaCambioPassword,
      sesion.fechaInicio,
      sesion.activa,
    ]);
    return Sesion.desdeFilaBD(resultado.rows[0]);
  }

  /**
   * Consulta una sesión activa por su identificador.
   * @param {string} idSesion
   * @returns {Promise<Sesion|null>}
   */
  async buscarSesionPorId(idSesion) {
    const sql = `
      SELECT id_sesion, usuario_correo, perfil, permisos,
             restringida_cambio_password, fecha_inicio, activa
      FROM sesiones
      WHERE id_sesion = $1
      LIMIT 1
    `;
    const resultado = await this.db.query(sql, [idSesion]);
    return Sesion.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Consulta la sesión activa más reciente asociada a un correo electrónico.
   * @param {string} correo
   * @returns {Promise<Sesion|null>}
   */
  async buscarSesionActivaPorCorreo(correo) {
    const correoNormalizado = String(correo || '').trim().toLowerCase();
    const sql = `
      SELECT id_sesion, usuario_correo, perfil, permisos,
             restringida_cambio_password, fecha_inicio, activa
      FROM sesiones
      WHERE usuario_correo = $1 AND activa = TRUE
      ORDER BY fecha_inicio DESC
      LIMIT 1
    `;
    const resultado = await this.db.query(sql, [correoNormalizado]);
    return Sesion.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Marca una sesión como inactiva (cierre de sesión).
   * @param {string} idSesion
   * @returns {Promise<boolean>}
   */
  async cerrarSesion(idSesion) {
    const sql = `
      UPDATE sesiones
      SET activa = FALSE
      WHERE id_sesion = $1 AND activa = TRUE
      RETURNING id_sesion
    `;
    const resultado = await this.db.query(sql, [idSesion]);
    return resultado.rowCount > 0;
  }

  /**
   * Guarda un token de recuperación de contraseña (contrato listo para Turno 3 RF-27).
   * @param {TokenRecuperacion} token
   * @returns {Promise<TokenRecuperacion>}
   */
  async guardarToken(token) {
    const sql = `
      INSERT INTO tokens_recuperacion (valor, usuario_correo, fecha_expiracion, usado)
      VALUES ($1, $2, $3, $4)
      RETURNING valor, usuario_correo, fecha_expiracion, usado, creado_en
    `;
    const resultado = await this.db.query(sql, [
      token.valor,
      token.usuarioCorreo,
      token.fechaExpiracion,
      token.usado,
    ]);
    return TokenRecuperacion.desdeFilaBD(resultado.rows[0]);
  }

  /**
   * Busca un token de recuperación por su valor (contrato listo para Turno 3 RF-27).
   * @param {string} valor
   * @returns {Promise<TokenRecuperacion|null>}
   */
  async buscarToken(valor) {
    const sql = `
      SELECT valor, usuario_correo, fecha_expiracion, usado, creado_en
      FROM tokens_recuperacion
      WHERE valor = $1
      LIMIT 1
    `;
    const resultado = await this.db.query(sql, [valor]);
    return TokenRecuperacion.desdeFilaBD(resultado.rows[0] || null);
  }

  /**
   * Invalida un token marcándolo como usado (contrato listo para Turno 3 RF-27).
   * @param {TokenRecuperacion|string} token
   * @returns {Promise<boolean>}
   */
  async invalidarToken(token) {
    const valor = typeof token === 'string' ? token : token.valor;
    const sql = `
      UPDATE tokens_recuperacion
      SET usado = TRUE
      WHERE valor = $1 AND usado = FALSE
      RETURNING valor
    `;
    const resultado = await this.db.query(sql, [valor]);
    return resultado.rowCount > 0;
  }
}

module.exports = RepositorioUsuario;
