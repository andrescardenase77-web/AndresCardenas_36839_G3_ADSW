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
   * Actualiza el hash de contraseña del usuario (contrato listo para Turno 2 RF-05 y Turno 3 RF-27).
   * @param {Usuario|string} usuario Instancia de Usuario o correo
   * @param {string} hash Hash derivado criptográficamente (RNF-15)
   * @param {Object} [opciones]
   * @param {boolean} [opciones.contrasenaTemporal=false]
   * @returns {Promise<Usuario|null>}
   */
  async actualizarContrasena(usuario, hash, opciones = {}) {
    const correo = typeof usuario === 'string' ? usuario.trim().toLowerCase() : usuario.correo;
    const contrasenaTemporal =
      typeof opciones.contrasenaTemporal === 'boolean' ? opciones.contrasenaTemporal : false;

    const sql = `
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
    const resultado = await this.db.query(sql, [hash, contrasenaTemporal, correo]);
    return Usuario.desdeFilaBD(resultado.rows[0] || null);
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
