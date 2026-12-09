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
 *  - Turno 2 (Camila Bohórquez — SCRUM-10 / RF-05): cambiarContrasena (IMPLEMENTADO)
 *  - Turno 3 (Steven Benalcázar — SCRUM-11 / RF-27): recuperarContrasena, restablecerContrasena (CONTRATO/STUB LISTO)
 */
const RepositorioUsuario = require('../datos/RepositorioUsuario');
const AuditoriaUsuarioDecorador = require('../datos/decoradores/AuditoriaUsuarioDecorador');
const ValidadorCredenciales = require('../logica/ValidadorCredenciales');
const ValidadorPoliticaContrasena = require('../logica/ValidadorPoliticaContrasena');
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
    validador = null,
    validadorPolitica = new ValidadorPoliticaContrasena(),
    servicioHash = new ServicioHash(),
    gestorSesion = new GestorSesionPermisos(),
    politica = politicaDefecto,
  } = {}) {
    this.repositorio =
      repositorio || new AuditoriaUsuarioDecorador(new RepositorioUsuario());
    this.validadorPolitica = validadorPolitica;
    this.validador = validador || new ValidadorCredenciales(validadorPolitica);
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
   * RF-05 / CU-01.2 — Cambiar contraseña (Turno 2: Camila Bohórquez — SCRUM-10, SCRUM-32, SCRUM-33).
   * Cumple FMT-02, RNF-02, RNF-10 (atomicidad), RNF-11 (auditoría sin secretos), RNF-15 (sal + scrypt)
   * y criterios de aceptación CA-01, CA-02 y CA-03.
   *
   * @param {string} correo
   * @param {string} contrasenaActual
   * @param {string} nuevaContrasena
   * @param {string} confirmacion
   * @param {Object} [opciones]
   * @param {string} [opciones.idSesion] Identificador de la sesión autenticada (normal o restringida)
   * @param {boolean} [opciones.requerirIdSesion=false] Si es true, exige `idSesion` explícito (capa HTTP)
   * @returns {Promise<Object>}
   */
  async cambiarContrasena(
    correo,
    contrasenaActual,
    nuevaContrasena,
    confirmacion,
    opciones = {}
  ) {
    const idSesion = typeof opciones.idSesion === 'string' ? opciones.idSesion.trim() : '';
    const requerirIdSesion = Boolean(opciones.requerirIdSesion);
    const correoNormalizado = this.validador.normalizarCorreo(correo);

    // 1. Verificar que el usuario esté autenticado con una sesión vigente (normal o restringida)
    let sesionActiva = null;
    let correoEfectivo = correoNormalizado;

    if (idSesion) {
      sesionActiva = await this.repositorio.buscarSesionPorId(idSesion);
      if (!sesionActiva || !sesionActiva.activa) {
        await this._auditar({
          usuarioResponsable: correoNormalizado || 'anonimo',
          accion: 'CAMBIO_CONTRASENA_FALLIDO',
          entidad: 'usuarios',
          registroId: correoNormalizado || null,
          resultado: 'Fallido',
          detalle: 'Intento de cambio de contraseña con sesión inexistente o finalizada.',
        });

        return {
          exito: false,
          statusCode: 401,
          codigo: 'SESION_INVALIDA',
          mensaje: 'Su sesión no es válida o ha finalizado. Inicie sesión nuevamente.',
        };
      }

      if (correoNormalizado && correoNormalizado !== sesionActiva.usuarioCorreo) {
        await this._auditar({
          usuarioResponsable: sesionActiva.usuarioCorreo,
          accion: 'CAMBIO_CONTRASENA_FALLIDO',
          entidad: 'usuarios',
          registroId: correoNormalizado,
          resultado: 'Fallido',
          detalle: 'Intento de cambio de contraseña para un correo distinto al de la sesión activa.',
        });

        return {
          exito: false,
          statusCode: 403,
          codigo: 'SESION_NO_AUTORIZADA',
          mensaje: 'No tiene autorización para modificar la contraseña de otra cuenta.',
        };
      }

      correoEfectivo = sesionActiva.usuarioCorreo;
    } else {
      if (requerirIdSesion) {
        await this._auditar({
          usuarioResponsable: correoNormalizado || 'anonimo',
          accion: 'CAMBIO_CONTRASENA_FALLIDO',
          entidad: 'usuarios',
          registroId: correoNormalizado || null,
          resultado: 'Fallido',
          detalle: 'Intento de cambio de contraseña sin identificador de sesión.',
        });

        return {
          exito: false,
          statusCode: 401,
          codigo: 'SESION_REQUERIDA',
          mensaje: 'Debe iniciar sesión para cambiar su contraseña.',
        };
      }

      if (!correoNormalizado || !this.validador.validarFormatoCorreo(correoNormalizado)) {
        return {
          exito: false,
          statusCode: 400,
          codigo: 'CORREO_INVALIDO',
          mensaje: 'El correo electrónico institucional no es válido.',
          erroresCampos: {
            correo: 'El correo electrónico institucional no cumple el formato requerido.',
          },
        };
      }

      if (typeof this.repositorio.buscarSesionActivaPorCorreo === 'function') {
        sesionActiva = await this.repositorio.buscarSesionActivaPorCorreo(correoNormalizado);
      }

      if (!sesionActiva || !sesionActiva.activa) {
        await this._auditar({
          usuarioResponsable: correoNormalizado,
          accion: 'CAMBIO_CONTRASENA_FALLIDO',
          entidad: 'usuarios',
          registroId: correoNormalizado,
          resultado: 'Fallido',
          detalle: 'Intento de cambio de contraseña sin sesión autenticada activa.',
        });

        return {
          exito: false,
          statusCode: 401,
          codigo: 'SESION_INVALIDA',
          mensaje: 'Debe contar con una sesión autenticada activa para cambiar su contraseña.',
        };
      }
    }

    // 2. Validar obligatoriedad, política estricta FMT-02 y coincidencia exacta de confirmación (CA-02)
    const validacion = this.validadorPolitica.validarCamposCambio({
      contrasenaActual,
      nuevaContrasena,
      confirmacion,
    });

    if (!validacion.valido) {
      await this._auditar({
        usuarioResponsable: correoEfectivo,
        accion: 'CAMBIO_CONTRASENA_FALLIDO',
        entidad: 'usuarios',
        registroId: correoEfectivo,
        resultado: 'Fallido',
        detalle:
          validacion.codigo === 'CAMPOS_INCOMPLETOS'
            ? 'Campos obligatorios incompletos al solicitar cambio de contraseña.'
            : validacion.codigo === 'CONFIRMACION_NO_COINCIDE'
              ? 'La confirmación no coincidió con la nueva contraseña.'
              : 'La nueva contraseña incumplió la política de seguridad FMT-02.',
      });

      return {
        exito: false,
        statusCode: 400,
        codigo: validacion.codigo,
        mensaje: validacion.mensajeGeneral,
        erroresCampos: validacion.erroresCampos,
        reglasPolitica: validacion.reglas,
      };
    }

    // 3. Verificar existencia y estado activo de la cuenta
    const usuario = await this.repositorio.buscarPorCorreo(correoEfectivo);
    if (!usuario || !usuario.estaActivo()) {
      await this._auditar({
        usuarioResponsable: correoEfectivo,
        accion: 'CAMBIO_CONTRASENA_FALLIDO',
        entidad: 'usuarios',
        registroId: correoEfectivo,
        resultado: 'Fallido',
        detalle: usuario
          ? 'Intento de cambio de contraseña sobre una cuenta inactiva.'
          : 'Intento de cambio de contraseña sobre una cuenta inexistente.',
      });

      return {
        exito: false,
        statusCode: usuario ? 403 : 404,
        codigo: usuario ? 'CUENTA_INACTIVA' : 'USUARIO_NO_ENCONTRADO',
        mensaje: usuario
          ? 'La cuenta de usuario se encuentra inactiva. Comuníquese con el Jefe TICS.'
          : 'No se encontró una cuenta de usuario asociada a su sesión.',
      };
    }

    // 4. Verificar que la contraseña actual coincida con el hash almacenado (CA-02)
    const actualValida = await this.servicioHash.verificarContrasena(
      contrasenaActual,
      usuario.contrasenaHash
    );
    if (!actualValida) {
      await this._auditar({
        usuarioResponsable: usuario.correo,
        accion: 'CAMBIO_CONTRASENA_FALLIDO',
        entidad: 'usuarios',
        registroId: usuario.correo,
        resultado: 'Fallido',
        detalle: 'La contraseña actual ingresada no coincide con la contraseña vigente.',
      });

      return {
        exito: false,
        statusCode: 401,
        codigo: 'CONTRASENA_ACTUAL_INCORRECTA',
        mensaje: 'La contraseña actual ingresada es incorrecta.',
        erroresCampos: {
          contrasenaActual: 'La contraseña actual no coincide con la registrada en su cuenta.',
        },
      };
    }

    // 5. Verificar que la nueva contraseña sea diferente de la vigente (CA-02)
    const esIgualAVigente = await this.servicioHash.verificarContrasena(
      nuevaContrasena,
      usuario.contrasenaHash
    );
    if (esIgualAVigente) {
      await this._auditar({
        usuarioResponsable: usuario.correo,
        accion: 'CAMBIO_CONTRASENA_FALLIDO',
        entidad: 'usuarios',
        registroId: usuario.correo,
        resultado: 'Fallido',
        detalle: 'La nueva contraseña ingresada es idéntica a la contraseña vigente.',
      });

      return {
        exito: false,
        statusCode: 400,
        codigo: 'CONTRASENA_IGUAL_ACTUAL',
        mensaje: 'La nueva contraseña debe ser diferente de la contraseña actual.',
        erroresCampos: {
          nuevaContrasena: 'Ingrese una contraseña distinta a su contraseña actual.',
        },
      };
    }

    // 6. Proteger nueva contraseña con derivación criptográfica y sal individual (RNF-15)
    const nuevoHash = await this.servicioHash.generarHash(nuevaContrasena);

    // 7. Si la sesión está restringida por contraseña temporal, preparar promoción a sesión normal
    const eraRestringida = Boolean(sesionActiva && sesionActiva.restringidaCambioPassword);
    let sesionActualizacion = null;
    if (eraRestringida) {
      const permisosNormales = this.gestorSesion.obtenerPermisosPorPerfil(usuario.perfil);
      sesionActualizacion = {
        idSesion: sesionActiva.idSesion,
        permisos: permisosNormales,
      };
    }

    // 8. Persistencia atómica (RNF-10 / CA-01 / CA-03): invalida clave anterior,
    //    desactiva contrasenaTemporal y promueve sesión restringida en una sola transacción.
    try {
      const usuarioActualizado = await this.repositorio.actualizarContrasena(usuario, nuevoHash, {
        contrasenaTemporal: false,
        sesionActualizacion,
      });

      if (!usuarioActualizado) {
        await this._auditar({
          usuarioResponsable: usuario.correo,
          accion: 'ERROR_CAMBIO_CONTRASENA',
          entidad: 'usuarios',
          registroId: usuario.correo,
          resultado: 'Error',
          detalle: 'No se confirmó la actualización de contraseña en el almacenamiento.',
        });

        return {
          exito: false,
          statusCode: 500,
          codigo: 'ERROR_ACTUALIZACION_CONTRASENA',
          mensaje:
            'No fue posible guardar la nueva contraseña. Su contraseña anterior se mantiene vigente; intente nuevamente.',
        };
      }

      const sesionActualizada = sesionActiva
        ? await this.repositorio.buscarSesionPorId(sesionActiva.idSesion)
        : null;

      return {
        exito: true,
        statusCode: 200,
        codigo: 'CONTRASENA_ACTUALIZADA',
        mensaje: eraRestringida
          ? 'Contraseña actualizada correctamente. Ya dispone de acceso completo al sistema.'
          : 'Contraseña actualizada correctamente.',
        usuario: usuarioActualizado.aDTO(),
        sesion: sesionActualizada ? sesionActualizada.aDTO() : null,
        redirigirA: '/panel.html',
      };
    } catch (_error) {
      // CA-03 / RNF-10: Ante error de almacenamiento, conservar íntegramente el estado anterior
      // AuditoriaUsuarioDecorador ya registró el evento `ERROR_CAMBIO_CONTRASENA` sin secretos.
      return {
        exito: false,
        statusCode: 500,
        codigo: 'ERROR_ACTUALIZACION_CONTRASENA',
        mensaje:
          'Ocurrió un problema al guardar la nueva contraseña. Su contraseña anterior sigue vigente; intente nuevamente.',
      };
    }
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
