/**
 * Patrón Fachada — AutenticacionFachada
 * Punto de entrada único para las rutas y pantallas de CU-01 (Acceder al sistema).
 * Reemplaza el acoplamiento directo de `ControlAutenticacion` coordinando los subsistemas:
 *  - ValidadorCredenciales
 *  - ServicioHash
 *  - GestorSesionPermisos
 *  - RepositorioUsuario envuelto por AuditoriaUsuarioDecorador
 *
 * Responsabilidades por turno:
 *  - Turno 1 (Andrés Cárdenas — SCRUM-9 / RF-04): iniciarSesion, obtenerSesion, cerrarSesion (IMPLEMENTADO)
 *  - Turno 2 (Camila Bohórquez — SCRUM-10 / RF-05): cambiarContrasena (CONTRATO/STUB LISTO)
 *  - Turno 3 (Steven Benalcázar — SCRUM-11 / RF-27): recuperarContrasena, restablecerContrasena (CONTRATO/STUB LISTO)
 */
const RepositorioUsuario = require('../datos/RepositorioUsuario');
const AuditoriaUsuarioDecorador = require('../datos/decoradores/AuditoriaUsuarioDecorador');
const ValidadorCredenciales = require('../logica/ValidadorCredenciales');
const ServicioHash = require('../logica/ServicioHash');
const { GestorSesionPermisos } = require('../logica/GestorSesionPermisos');
const politicaDefecto = require('../logica/PoliticaAcceso');

const MENSAJE_CREDENCIALES_INCORRECTAS =
  'El correo electrónico o la contraseña son incorrectos.';

class AutenticacionFachada {
  /**
   * Permite inyección de dependencias para pruebas unitarias y desacoplamiento (RNF-18).
   * Por defecto instancia `AuditoriaUsuarioDecorador(new RepositorioUsuario())`.
   */
  constructor({
    repositorio = null,
    validador = new ValidadorCredenciales(),
    servicioHash = new ServicioHash(),
    gestorSesion = new GestorSesionPermisos(),
    politica = politicaDefecto,
  } = {}) {
    this.repositorio =
      repositorio || new AuditoriaUsuarioDecorador(new RepositorioUsuario());
    this.validador = validador;
    this.servicioHash = servicioHash;
    this.gestorSesion = gestorSesion;
    this.politica = {
      MAX_INTENTOS_FALLIDOS: politica.MAX_INTENTOS_FALLIDOS || 3,
      MINUTOS_BLOQUEO: politica.MINUTOS_BLOQUEO || 15,
      TOKEN_RECUPERACION_MINUTOS: politica.TOKEN_RECUPERACION_MINUTOS || 30,
    };
  }

  /**
   * Helper seguro para registrar eventos en el decorador de auditoría cuando está presente.
   */
  async _auditar(evento) {
    if (typeof this.repositorio.registrarEventoAuditoria === 'function') {
      await this.repositorio.registrarEventoAuditoria(evento);
    }
  }

  /**
   * RF-04 / CU-01.1 — Iniciar sesión (SCRUM-9, SCRUM-28, SCRUM-29).
   * Cumple flujos 4.a, 4.b, 4.c, 4.d, 7.a, 7.b, 8.a y criterios CA-01 a CA-05.
   *
   * @param {string} correo
   * @param {string} contrasena
   * @returns {Promise<Object>}
   */
  async iniciarSesion(correo, contrasena) {
    // 1. Validación de obligatoriedad y formato de correo (Flujos 4.a y 4.b / FMT-03)
    const validacion = this.validador.validarCamposLogin(correo, contrasena);
    if (!validacion.valido) {
      return {
        exito: false,
        statusCode: 400,
        codigo: validacion.codigoFlujo === '4.a' ? 'CAMPOS_INCOMPLETOS' : 'CORREO_INVALIDO',
        mensaje: validacion.mensajeGeneral,
        erroresCampos: validacion.erroresCampos,
      };
    }

    const correoNormalizado = validacion.correoNormalizado;

    // 2. Búsqueda de cuenta en repositorio
    const usuario = await this.repositorio.buscarPorCorreo(correoNormalizado);

    // 3. Cuenta inexistente o inactiva -> error genérico sin revelar qué dato falló (4.c / CA-02)
    if (!usuario || !usuario.estaActivo()) {
      await this._auditar({
        usuarioResponsable: correoNormalizado,
        accion: 'INTENTO_ACCESO_FALLIDO',
        entidad: 'usuarios',
        registroId: correoNormalizado,
        resultado: 'Fallido',
        detalle: usuario
          ? 'Intento de inicio de sesión sobre cuenta inactiva.'
          : 'Intento de inicio de sesión con cuenta no registrada.',
      });

      return {
        exito: false,
        statusCode: 401,
        codigo: 'CREDENCIALES_INCORRECTAS',
        mensaje: MENSAJE_CREDENCIALES_INCORRECTAS,
      };
    }

    // 4. Verificación de bloqueo temporal activo (Flujo 4.d / FMT-02 / CA-03)
    const ahora = new Date();
    if (usuario.estaBloqueado(ahora)) {
      const minutosRestantes = usuario.minutosBloqueoRestantes(ahora);
      await this._auditar({
        usuarioResponsable: usuario.correo,
        accion: 'INTENTO_ACCESO_CUENTA_BLOQUEADA',
        entidad: 'usuarios',
        registroId: usuario.correo,
        resultado: 'Bloqueado',
        detalle: `Acceso denegado: cuenta bloqueada temporalmente (${minutosRestantes} min restantes).`,
      });

      return {
        exito: false,
        statusCode: 423,
        codigo: 'CUENTA_BLOQUEADA',
        mensaje: `La cuenta se encuentra bloqueada temporalmente por superar el límite de ${this.politica.MAX_INTENTOS_FALLIDOS} intentos fallidos. Intente nuevamente en aproximadamente ${minutosRestantes} minuto(s) o recupere su contraseña.`,
        bloqueadoHasta: usuario.bloqueadoHasta.toISOString(),
        minutosRestantes,
      };
    }

    // 5. Verificación criptográfica de contraseña (RNF-15)
    const contrasenaValida = await this.servicioHash.verificarContrasena(
      contrasena,
      usuario.contrasenaHash
    );

    if (!contrasenaValida) {
      // Flujo 4.c / CA-02 / CA-03: Incrementar intentos fallidos y aplicar bloqueo al llegar al límite
      const usuarioActualizado = await this.repositorio.registrarIntentoFallido(usuario, {
        maxIntentos: this.politica.MAX_INTENTOS_FALLIDOS,
        minutosBloqueo: this.politica.MINUTOS_BLOQUEO,
      });

      if (usuarioActualizado && usuarioActualizado.estaBloqueado()) {
        return {
          exito: false,
          statusCode: 423,
          codigo: 'CUENTA_BLOQUEADA',
          mensaje: `Se alcanzó el límite de ${this.politica.MAX_INTENTOS_FALLIDOS} intentos fallidos. Su cuenta ha sido bloqueada temporalmente durante ${this.politica.MINUTOS_BLOQUEO} minutos conforme a la política institucional (FMT-02).`,
          bloqueadoHasta: usuarioActualizado.bloqueadoHasta.toISOString(),
          minutosRestantes: this.politica.MINUTOS_BLOQUEO,
        };
      }

      return {
        exito: false,
        statusCode: 401,
        codigo: 'CREDENCIALES_INCORRECTAS',
        mensaje: MENSAJE_CREDENCIALES_INCORRECTAS,
      };
    }

    // 6. Validación de perfil activo asignado (Flujo 8.a / FMT-01)
    if (!usuario.tienePerfilAsignado() || !this.gestorSesion.esPerfilActivo(usuario.perfil)) {
      await this._auditar({
        usuarioResponsable: usuario.correo,
        accion: 'INTENTO_ACCESO_SIN_PERFIL',
        entidad: 'usuarios',
        registroId: usuario.correo,
        resultado: 'Fallido',
        detalle: 'El usuario no tiene un perfil de acceso activo asignado en FMT-01.',
      });

      return {
        exito: false,
        statusCode: 403,
        codigo: 'SIN_PERFIL_ACTIVO',
        mensaje:
          'El usuario no tiene un perfil de acceso activo asignado. Comuníquese con el Jefe TICS.',
      };
    }

    // 7. Construcción y persistencia de la sesión (Normal CA-01 o Restringida 7.a/CA-04)
    let sesionTemporal = null;
    try {
      sesionTemporal = this.gestorSesion.construirSesion(usuario);
      const sesionCreada = await this.repositorio.crearSesion(sesionTemporal);

      // 8. Restablecer contador de intentos fallidos únicamente tras crear la sesión con éxito
      await this.repositorio.restablecerIntentosFallidos(usuario);

      const esRestringida = sesionCreada.restringidaCambioPassword;
      return {
        exito: true,
        statusCode: 200,
        codigo: esRestringida ? 'CAMBIO_PASSWORD_OBLIGATORIO' : 'SESION_INICIADA',
        mensaje: esRestringida
          ? 'Inicio de sesión verificado con contraseña temporal. Debe cambiar su contraseña para habilitar las demás funciones.'
          : 'Inicio de sesión exitoso.',
        sesion: sesionCreada.aDTO(),
        redirigirA: esRestringida ? '/cambiar-password.html' : '/panel.html',
      };
    } catch (_error) {
      // Flujo 7.b / CA-05: Error al crear sesión -> no conceder acceso ni dejar sesión parcial
      sesionTemporal = null;
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_CREACION_SESION',
        mensaje:
          'No fue posible iniciar sesión debido a un problema al crear la sesión. Intente nuevamente.',
      };
    }
  }

  /**
   * Consulta una sesión activa por id para validar navegación en pantallas protegidas.
   * @param {string} idSesion
   * @returns {Promise<Object>}
   */
  async obtenerSesion(idSesion) {
    if (!idSesion || typeof idSesion !== 'string') {
      return {
        exito: false,
        statusCode: 400,
        codigo: 'SESION_REQUERIDA',
        mensaje: 'Identificador de sesión requerido.',
      };
    }

    const sesion = await this.repositorio.buscarSesionPorId(idSesion.trim());
    if (!sesion || !sesion.activa) {
      return {
        exito: false,
        statusCode: 401,
        codigo: 'SESION_INVALIDA',
        mensaje: 'La sesión no existe o ha finalizado.',
      };
    }

    return {
      exito: true,
      statusCode: 200,
      sesion: sesion.aDTO(),
    };
  }

  /**
   * Cierra una sesión activa.
   * @param {string} idSesion
   * @returns {Promise<Object>}
   */
  async cerrarSesion(idSesion) {
    if (!idSesion || typeof idSesion !== 'string') {
      return {
        exito: false,
        statusCode: 400,
        codigo: 'SESION_REQUERIDA',
        mensaje: 'Identificador de sesión requerido.',
      };
    }
    await this.repositorio.cerrarSesion(idSesion.trim());
    return {
      exito: true,
      statusCode: 200,
      mensaje: 'Sesión cerrada correctamente.',
    };
  }

  // ============================================================================
  // CONTRATOS PREPARADOS PARA TURNO 2 (CAMILA BOHÓRQUEZ) Y TURNO 3 (STEVEN BENALCÁZAR)
  // ============================================================================

  /**
   * RF-05 / CU-01.2 — Cambiar contraseña (Turno 2: Camila Bohórquez — SCRUM-10).
   * Subsistemas listos para usar:
   *  - `this.validador.validarPoliticaContrasena(nueva)` (FMT-02)
   *  - `this.servicioHash.verificarContrasena(actual, usuario.contrasenaHash)`
   *  - `this.servicioHash.generarHash(nueva)`
   *  - `this.repositorio.actualizarContrasena(usuario, nuevoHash, { contrasenaTemporal: false })`
   *
   * @param {string} correo
   * @param {string} actual
   * @param {string} nueva
   * @param {string} confirmacion
   * @returns {Promise<Object>}
   */
  async cambiarContrasena(correo, actual, nueva, confirmacion) {
    const error = new Error(
      'Operación cambiarContrasena (RF-05) reservada para implementación en Turno 2.'
    );
    error.statusCode = 501;
    error.code = 'NO_IMPLEMENTADO_TURNO_2';
    throw error;
  }

  /**
   * RF-27 / CU-01.3 — Solicitar enlace de recuperación de contraseña (Turno 3: Steven Benalcázar — SCRUM-11).
   * Subsistemas listos para usar:
   *  - `this.validador.validarFormatoCorreo(correo)`
   *  - `this.repositorio.buscarPorCorreo(correo)`
   *  - `this.repositorio.guardarToken(new TokenRecuperacion(...))` (expira en `this.politica.TOKEN_RECUPERACION_MINUTOS`)
   *
   * @param {string} correo
   * @returns {Promise<Object>}
   */
  async recuperarContrasena(correo) {
    const error = new Error(
      'Operación recuperarContrasena (RF-27) reservada para implementación en Turno 3.'
    );
    error.statusCode = 501;
    error.code = 'NO_IMPLEMENTADO_TURNO_3';
    throw error;
  }

  /**
   * RF-27 / CU-01.3 — Restablecer contraseña mediante token (Turno 3: Steven Benalcázar — SCRUM-11).
   * Subsistemas listos para usar:
   *  - `this.repositorio.buscarToken(token)` y `tokenEntidad.estaVigente()`
   *  - `this.validador.validarPoliticaContrasena(nueva)`
   *  - `this.servicioHash.generarHash(nueva)`
   *  - `this.repositorio.actualizarContrasena(usuario, nuevoHash, { contrasenaTemporal: false })`
   *  - `this.repositorio.invalidarToken(tokenEntidad)`
   *
   * @param {string} token
   * @param {string} nueva
   * @param {string} confirmacion
   * @returns {Promise<Object>}
   */
  async restablecerContrasena(token, nueva, confirmacion) {
    const error = new Error(
      'Operación restablecerContrasena (RF-27) reservada para implementación en Turno 3.'
    );
    error.statusCode = 501;
    error.code = 'NO_IMPLEMENTADO_TURNO_3';
    throw error;
  }
}

module.exports = AutenticacionFachada;
