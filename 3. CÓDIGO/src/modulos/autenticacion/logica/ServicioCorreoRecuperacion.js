/**
 * ServicioCorreoRecuperacion — Subsistema desacoplado de envío de enlaces de recuperación.
 * Cumple RNF-07 (tolerancia a fallos de canales externos), RNF-17 (desacoplamiento) y RNF-14.
 *
 * Comportamiento:
 *  - Si se inyecta un `transporte` (SMTP o adaptador externo), intenta enviar el mensaje.
 *  - Si no existe configuración SMTP (`SMTP_HOST`), opera en modo simulación con registro
 *    local en consola del servidor para entorno académico/desarrollo.
 *  - Ante cualquier fallo del canal de correo, captura el error y retorna un resultado
 *    estructurado sin lanzar excepciones que bloqueen o reviertan el flujo principal (RNF-07).
 */
class ServicioCorreoRecuperacion {
  /**
   * @param {Object} [opciones]
   * @param {string} [opciones.urlBaseApp] URL base para construir el enlace de recuperación
   * @param {Object|null} [opciones.transporte] Adaptador externo opcional con método `enviar(mensaje)` o `sendMail(mensaje)`
   * @param {Object} [opciones.logger] Logger inyectable (por defecto `console`)
   * @param {string} [opciones.entorno] Entorno de ejecución (`development`, `test`, `production`)
   */
  constructor({
    urlBaseApp = process.env.APP_BASE_URL || `http://localhost:${Number(process.env.PORT) || 3000}`,
    transporte = null,
    logger = console,
    entorno = process.env.NODE_ENV || 'development',
  } = {}) {
    this.urlBaseApp = String(urlBaseApp).replace(/\/+$/, '');
    this.transporte = transporte;
    this.logger = logger;
    this.entorno = entorno;
    this.smtpConfigurado = Boolean(process.env.SMTP_HOST);
  }

  /**
   * Construye el enlace de recuperación de un solo uso para la pantalla `recuperar-password.html`.
   * @param {string} valorToken
   * @returns {string}
   */
  construirEnlaceRecuperacion(valorToken) {
    return `${this.urlBaseApp}/recuperar-password.html?token=${encodeURIComponent(valorToken)}`;
  }

  /**
   * Enmascara un token para salidas de log en entornos donde no debe imprimirse completo.
   * @param {string} valorToken
   * @returns {string}
   */
  static enmascararToken(valorToken) {
    const texto = String(valorToken || '');
    if (texto.length <= 8) {
      return '***';
    }
    return `${texto.slice(0, 4)}...${texto.slice(-4)}`;
  }

  /**
   * Envía (o simula localmente) el correo con el enlace de recuperación.
   * Nunca propaga excepciones que interrumpan la persistencia del token (RNF-07).
   *
   * @param {Object} datos
   * @param {string} datos.correo Correo destinatario normalizado
   * @param {import('../modelo/TokenRecuperacion')|string} datos.token Entidad TokenRecuperacion o valor
   * @param {number} [datos.minutosExpiracion=30]
   * @returns {Promise<{ enviado: boolean, modo: 'transporte'|'simulacion'|'error', detalle: string }>}
   */
  async enviarEnlaceRecuperacion({ correo, token, minutosExpiracion = 30 }) {
    const valorToken = typeof token === 'string' ? token : token && token.valor;
    const destinatario = String(correo || '').trim().toLowerCase();

    if (!destinatario || !valorToken) {
      return {
        enviado: false,
        modo: 'error',
        detalle: 'Datos insuficientes para despachar el correo de recuperación.',
      };
    }

    const enlace = this.construirEnlaceRecuperacion(valorToken);
    const asunto = 'CEPEIGE SIC — Recuperación de contraseña';
    const cuerpoTexto = [
      'Estimado usuario del Sistema de Inscripción a Cursos (SIC - CEPEIGE),',
      '',
      'Se ha recibido una solicitud para restablecer la contraseña de su cuenta.',
      `Utilice el siguiente enlace de un solo uso (válido por ${minutosExpiracion} minutos):`,
      enlace,
      '',
      'Si usted no solicitó este cambio, puede ignorar este mensaje.',
    ].join('\n');

    try {
      // 1. Transporte explícito inyectado (SMTP real, proveedor externo o mock en pruebas)
      if (this.transporte) {
        const metodoEnvio =
          typeof this.transporte.enviar === 'function'
            ? (msg) => this.transporte.enviar(msg)
            : typeof this.transporte.sendMail === 'function'
              ? (msg) => this.transporte.sendMail(msg)
              : null;

        if (!metodoEnvio) {
          throw new Error('El transporte de correo configurado no expone un método de envío válido.');
        }

        await metodoEnvio({
          from: process.env.SMTP_FROM || 'no-reply@cepeige.org',
          to: destinatario,
          subject: asunto,
          text: cuerpoTexto,
          enlace,
          minutosExpiracion,
        });

        return {
          enviado: true,
          modo: 'transporte',
          detalle: 'Correo de recuperación enviado mediante el transporte configurado.',
        };
      }

      // 2. Modo simulación / log local cuando no hay SMTP configurado (RNF-07 / RNF-17)
      if (this.logger && typeof this.logger.info === 'function') {
        if (this.entorno === 'development') {
          this.logger.info(
            `[CORREO-SIMULACION] Enlace de recuperación generado para ${destinatario} (expira en ${minutosExpiracion} min): ${enlace}`
          );
        } else if (this.entorno !== 'test') {
          this.logger.info(
            `[CORREO-SIMULACION] Solicitud de envío procesada para ${destinatario} (token ${ServicioCorreoRecuperacion.enmascararToken(valorToken)}, expira en ${minutosExpiracion} min).`
          );
        }
      }

      return {
        enviado: true,
        modo: 'simulacion',
        detalle: this.smtpConfigurado
          ? 'Envío procesado en modo respaldo local.'
          : 'SMTP no configurado: envío simulado en registro local del servidor.',
      };
    } catch (error) {
      // RNF-07: tolerancia a fallos — registrar el error sin exponer el token ni interrumpir el flujo
      if (this.logger && typeof this.logger.error === 'function') {
        this.logger.error(
          `[CORREO-RECUPERACION] Error al despachar correo para ${destinatario}:`,
          error && error.message ? error.message : 'Fallo desconocido en el canal de correo.'
        );
      }

      return {
        enviado: false,
        modo: 'error',
        detalle: 'No se pudo completar el envío por el canal externo de correo.',
      };
    }
  }
}

module.exports = ServicioCorreoRecuperacion;
