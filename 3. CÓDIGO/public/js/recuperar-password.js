/**
 * PantallaRecuperarPassword (Boundary — CU-01.3 / RF-27 / SCRUM-35)
 * Gestiona las dos vistas de recuperación de contraseña:
 *  1. Solicitud de enlace de recuperación por correo electrónico (`POST /api/auth/recuperar-contrasena`).
 *  2. Restablecimiento con nueva contraseña y confirmación mediante `?token=...` o código ingresado
 *     (`POST /api/auth/restablecer-contrasena`), interactuando exclusivamente con `AutenticacionFachada`.
 *
 * Cumple RNF-02 (mensajes claros por campo sin códigos técnicos), RNF-20 (identidad CEPEIGE)
 * y política FMT-02 (indicador visual en tiempo real).
 */
(() => {
  const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const REGLAS_FMT02 = {
    longitud: (valor) => valor.length >= 8 && valor.length <= 64,
    mayuscula: (valor) => /[A-Z]/.test(valor),
    minuscula: (valor) => /[a-z]/.test(valor),
    numero: (valor) => /[0-9]/.test(valor),
    especial: (valor) => /[^A-Za-z0-9\s]/.test(valor),
  };

  class PantallaRecuperarPassword {
    constructor() {
      this.tokenDesdeUrl = '';

      this.subtitulo = document.getElementById('subtitulo-recuperar');
      this.alerta = document.getElementById('alerta-recuperar');

      this.tabSolicitar = document.getElementById('tab-solicitar');
      this.tabRestablecer = document.getElementById('tab-restablecer');
      this.vistaSolicitar = document.getElementById('vista-solicitar-enlace');
      this.vistaRestablecer = document.getElementById('vista-restablecer-password');

      // Vista 1: solicitar enlace
      this.formSolicitar = document.getElementById('form-solicitar-recuperacion');
      this.inputCorreo = document.getElementById('correo-recuperacion');
      this.errorCorreo = document.getElementById('error-correo-recuperacion');
      this.btnSolicitar = document.getElementById('btn-solicitar-enlace');
      this.btnIrRestablecer = document.getElementById('btn-ir-restablecer');

      // Vista 2: definir nueva contraseña
      this.avisoTokenEnlace = document.getElementById('aviso-token-enlace');
      this.grupoTokenManual = document.getElementById('grupo-token-manual');
      this.formRestablecer = document.getElementById('form-restablecer-password');
      this.inputToken = document.getElementById('token-recuperacion');
      this.inputNueva = document.getElementById('nueva-contrasena');
      this.inputConfirmacion = document.getElementById('confirmacion-contrasena');

      this.errorToken = document.getElementById('error-token-recuperacion');
      this.errorNueva = document.getElementById('error-nueva-contrasena');
      this.errorConfirmacion = document.getElementById('error-confirmacion');

      this.btnRestablecer = document.getElementById('btn-restablecer-contrasena');
      this.btnVolverSolicitar = document.getElementById('btn-volver-solicitar');
      this.accionesPostRestablecer = document.getElementById('acciones-post-restablecer');

      this.btnVerNueva = document.getElementById('btn-ver-nueva');
      this.btnVerConfirmacion = document.getElementById('btn-ver-confirmacion');

      this.textoFortaleza = document.getElementById('texto-fortaleza');
      this.barraProgreso = document.getElementById('barra-fortaleza-progreso');
      this.elementosReglas = Array.from(document.querySelectorAll('.regla-fmt02'));
    }

    /**
     * Muestra un mensaje institucional claro al usuario (`mostrarResultado` de CU-01).
     * Nunca expone códigos técnicos internos (RNF-02).
     * @param {'error'|'advertencia'|'exito'|'info'} tipo
     * @param {string} mensaje
     * @param {string} [titulo]
     */
    mostrarResultado(tipo, mensaje, titulo = '') {
      this.alerta.className = `alerta visible alerta-${tipo}`;
      this.alerta.textContent = '';

      if (titulo) {
        const strong = document.createElement('strong');
        strong.className = 'alerta-titulo';
        strong.textContent = titulo;
        this.alerta.appendChild(strong);
      }

      const span = document.createElement('span');
      span.textContent = mensaje;
      this.alerta.appendChild(span);
    }

    limpiarAlerta() {
      this.alerta.className = 'alerta';
      this.alerta.textContent = '';
    }

    marcarErrorCampo(inputEl, spanErrorEl, mensaje) {
      if (!inputEl || !spanErrorEl) return;
      if (mensaje) {
        inputEl.classList.add('campo-invalido');
        inputEl.setAttribute('aria-invalid', 'true');
        spanErrorEl.textContent = mensaje;
      } else {
        inputEl.classList.remove('campo-invalido');
        inputEl.removeAttribute('aria-invalid');
        spanErrorEl.textContent = '';
      }
    }

    limpiarErroresSolicitud() {
      this.marcarErrorCampo(this.inputCorreo, this.errorCorreo, '');
    }

    limpiarErroresRestablecimiento() {
      this.marcarErrorCampo(this.inputToken, this.errorToken, '');
      this.marcarErrorCampo(this.inputNueva, this.errorNueva, '');
      this.marcarErrorCampo(this.inputConfirmacion, this.errorConfirmacion, '');
    }

    evaluarPoliticaLocal(valor) {
      const texto = typeof valor === 'string' ? valor : '';
      const reglas = {
        longitud: REGLAS_FMT02.longitud(texto),
        mayuscula: REGLAS_FMT02.mayuscula(texto),
        minuscula: REGLAS_FMT02.minuscula(texto),
        numero: REGLAS_FMT02.numero(texto),
        especial: REGLAS_FMT02.especial(texto),
      };
      const cumplidas = Object.values(reglas).filter(Boolean).length;
      return {
        valida: cumplidas === 5,
        cumplidas,
        reglas,
      };
    }

    actualizarIndicadorPolitica(valor, marcarIncumplidas = false) {
      const texto = typeof valor === 'string' ? valor : '';
      const { cumplidas, reglas } = this.evaluarPoliticaLocal(texto);
      const hayTexto = texto.length > 0;

      this.elementosReglas.forEach((item) => {
        const clave = item.getAttribute('data-regla');
        const icono = item.querySelector('.regla-icono');
        const ok = Boolean(reglas[clave]);

        item.classList.remove('cumplida', 'incumplida');
        if (ok) {
          item.classList.add('cumplida');
          if (icono) icono.textContent = '✓';
        } else if (marcarIncumplidas || hayTexto) {
          item.classList.add('incumplida');
          if (icono) icono.textContent = '✕';
        } else {
          if (icono) icono.textContent = '•';
        }
      });

      const porcentaje = Math.round((cumplidas / 5) * 100);
      this.barraProgreso.style.width = `${porcentaje}%`;
      this.barraProgreso.classList.remove('nivel-bajo', 'nivel-medio', 'nivel-alto');
      this.textoFortaleza.classList.remove('estado-baja', 'estado-media', 'estado-completa');

      if (!hayTexto) {
        this.textoFortaleza.textContent = '0 de 5 cumplidos';
      } else if (cumplidas === 5) {
        this.barraProgreso.classList.add('nivel-alto');
        this.textoFortaleza.classList.add('estado-completa');
        this.textoFortaleza.textContent = 'Política cumplida (5 de 5)';
      } else if (cumplidas >= 3) {
        this.barraProgreso.classList.add('nivel-medio');
        this.textoFortaleza.classList.add('estado-media');
        this.textoFortaleza.textContent = `${cumplidas} de 5 cumplidos`;
      } else {
        this.barraProgreso.classList.add('nivel-bajo');
        this.textoFortaleza.classList.add('estado-baja');
        this.textoFortaleza.textContent = `${cumplidas} de 5 cumplidos`;
      }
    }

    /**
     * Cambia entre las dos vistas del flujo de recuperación (`solicitar` | `restablecer`).
     * @param {'solicitar'|'restablecer'} modo
     * @param {boolean} [limpiarMensajes=true]
     */
    cambiarVista(modo, limpiarMensajes = true) {
      if (limpiarMensajes) {
        this.limpiarAlerta();
      }
      this.limpiarErroresSolicitud();
      this.limpiarErroresRestablecimiento();

      const esRestablecer = modo === 'restablecer';

      this.vistaSolicitar.classList.toggle('oculto', esRestablecer);
      this.vistaRestablecer.classList.toggle('oculto', !esRestablecer);

      this.tabSolicitar.classList.toggle('activo', !esRestablecer);
      this.tabSolicitar.setAttribute('aria-selected', String(!esRestablecer));

      this.tabRestablecer.classList.toggle('activo', esRestablecer);
      this.tabRestablecer.setAttribute('aria-selected', String(esRestablecer));

      if (esRestablecer) {
        this.subtitulo.textContent =
          'Defina una nueva contraseña segura para restablecer el acceso a su cuenta institucional.';
        this.actualizarEstadoTokenEnlace();
      } else {
        this.subtitulo.textContent =
          'Ingrese su correo electrónico institucional para recibir un enlace de recuperación de un solo uso.';
      }
    }

    actualizarEstadoTokenEnlace() {
      if (this.tokenDesdeUrl) {
        this.inputToken.value = this.tokenDesdeUrl;
        this.grupoTokenManual.classList.add('oculto');
        this.avisoTokenEnlace.className = 'alerta visible alerta-info';
        this.avisoTokenEnlace.textContent = '';

        const titulo = document.createElement('strong');
        titulo.className = 'alerta-titulo';
        titulo.textContent = 'Enlace de recuperación detectado';

        const texto = document.createElement('span');
        texto.textContent =
          'Complete la nueva contraseña y su confirmación para finalizar el restablecimiento.';

        this.avisoTokenEnlace.appendChild(titulo);
        this.avisoTokenEnlace.appendChild(texto);
      } else {
        this.grupoTokenManual.classList.remove('oculto');
        this.avisoTokenEnlace.className = 'alerta';
        this.avisoTokenEnlace.textContent = '';
      }
    }

    establecerCargaSolicitud(cargando) {
      this.btnSolicitar.disabled = cargando;
      this.btnSolicitar.textContent = cargando
        ? 'Enviando solicitud...'
        : 'Enviar enlace de recuperación';
    }

    establecerCargaRestablecimiento(cargando) {
      this.btnRestablecer.disabled = cargando;
      this.btnRestablecer.textContent = cargando
        ? 'Restableciendo contraseña...'
        : 'Restablecer contraseña';
    }

    /**
     * Boundary `solicitarEnlace(correo)` (CU-01.3 / SCRUM-35 & SCRUM-36).
     * Valida formato local FMT-03 e invoca `POST /api/auth/recuperar-contrasena`.
     */
    async solicitarEnlace() {
      const correoRaw = this.inputCorreo.value.trim();
      const correoNormalizado = correoRaw.toLowerCase();

      this.limpiarErroresSolicitud();
      this.limpiarAlerta();

      if (!correoRaw) {
        this.marcarErrorCampo(
          this.inputCorreo,
          this.errorCorreo,
          'El correo electrónico institucional es obligatorio.'
        );
        this.mostrarResultado(
          'error',
          'Ingrese su correo electrónico institucional para continuar.',
          'Campo obligatorio'
        );
        return;
      }

      if (!REGEX_CORREO.test(correoNormalizado)) {
        this.marcarErrorCampo(
          this.inputCorreo,
          this.errorCorreo,
          'El correo electrónico no cumple el formato requerido (usuario@dominio).'
        );
        this.mostrarResultado(
          'error',
          'El correo electrónico no cumple el formato requerido.',
          'Formato inválido'
        );
        return;
      }

      this.inputCorreo.value = correoNormalizado;
      this.establecerCargaSolicitud(true);

      try {
        const respuesta = await fetch('/api/auth/recuperar-contrasena', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ correo: correoNormalizado }),
        });

        const datos = await respuesta.json().catch(() => ({}));

        if (!respuesta.ok || !datos.exito) {
          if (datos.erroresCampos && datos.erroresCampos.correo) {
            this.marcarErrorCampo(this.inputCorreo, this.errorCorreo, datos.erroresCampos.correo);
          }

          this.mostrarResultado(
            'error',
            datos.mensaje ||
              'No fue posible procesar su solicitud. Verifique el correo ingresado e intente nuevamente.',
            respuesta.status >= 500 ? 'No se pudo procesar la solicitud' : 'Validación requerida'
          );
          return;
        }

        // Respuesta neutra anti-enumeración
        this.mostrarResultado(
          'exito',
          datos.mensaje ||
            'Si el correo electrónico ingresado corresponde a una cuenta activa, recibirá un enlace de recuperación de un solo uso.',
          'Solicitud procesada'
        );
      } catch {
        this.mostrarResultado(
          'error',
          'No se pudo establecer comunicación con el servidor. Verifique su conexión e intente nuevamente.',
          'Error de conexión'
        );
      } finally {
        this.establecerCargaSolicitud(false);
      }
    }

    /**
     * Boundary `definirNuevaContrasena(token, nueva, confirmacion)` (CU-01.3 / SCRUM-35 & SCRUM-37).
     * Valida campos y reglas FMT-02 e invoca `POST /api/auth/restablecer-contrasena`.
     */
    async definirNuevaContrasena() {
      const token = (this.tokenDesdeUrl || this.inputToken.value || '').trim();
      const nuevaContrasena = this.inputNueva.value;
      const confirmacion = this.inputConfirmacion.value;

      this.limpiarErroresRestablecimiento();
      this.limpiarAlerta();

      let hayError = false;

      if (!token) {
        this.grupoTokenManual.classList.remove('oculto');
        this.marcarErrorCampo(
          this.inputToken,
          this.errorToken,
          'Ingrese el código de recuperación enviado a su correo.'
        );
        hayError = true;
      }

      if (!nuevaContrasena) {
        this.marcarErrorCampo(
          this.inputNueva,
          this.errorNueva,
          'Ingrese la nueva contraseña.'
        );
        hayError = true;
      }

      if (!confirmacion) {
        this.marcarErrorCampo(
          this.inputConfirmacion,
          this.errorConfirmacion,
          'Confirme la nueva contraseña.'
        );
        hayError = true;
      }

      if (hayError) {
        this.actualizarIndicadorPolitica(nuevaContrasena, true);
        this.mostrarResultado(
          'error',
          'Complete todos los campos obligatorios antes de continuar.',
          'Campos incompletos'
        );
        return;
      }

      const evalPolitica = this.evaluarPoliticaLocal(nuevaContrasena);
      if (!evalPolitica.valida) {
        this.actualizarIndicadorPolitica(nuevaContrasena, true);
        this.marcarErrorCampo(
          this.inputNueva,
          this.errorNueva,
          'La nueva contraseña debe cumplir los cinco requisitos de seguridad indicados arriba.'
        );
        hayError = true;
      }

      if (nuevaContrasena !== confirmacion) {
        this.marcarErrorCampo(
          this.inputConfirmacion,
          this.errorConfirmacion,
          'La confirmación no coincide con la nueva contraseña.'
        );
        hayError = true;
      }

      if (hayError) {
        this.mostrarResultado(
          'error',
          'Revise los campos señalados para cumplir con la política de contraseñas.',
          'Validación requerida'
        );
        return;
      }

      this.establecerCargaRestablecimiento(true);

      try {
        const respuesta = await fetch('/api/auth/restablecer-contrasena', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            token,
            nuevaContrasena,
            confirmacion,
          }),
        });

        const datos = await respuesta.json().catch(() => ({}));

        if (!respuesta.ok || !datos.exito) {
          if (datos.erroresCampos) {
            if (datos.erroresCampos.token) {
              this.tokenDesdeUrl = '';
              this.actualizarEstadoTokenEnlace();
              this.marcarErrorCampo(this.inputToken, this.errorToken, datos.erroresCampos.token);
            }
            if (datos.erroresCampos.nuevaContrasena) {
              this.marcarErrorCampo(
                this.inputNueva,
                this.errorNueva,
                datos.erroresCampos.nuevaContrasena
              );
              this.actualizarIndicadorPolitica(this.inputNueva.value, true);
            }
            if (datos.erroresCampos.confirmacion) {
              this.marcarErrorCampo(
                this.inputConfirmacion,
                this.errorConfirmacion,
                datos.erroresCampos.confirmacion
              );
            }
          }

          const tituloError =
            respuesta.status >= 500
              ? 'No se pudo guardar la contraseña'
              : 'No fue posible restablecer la contraseña';

          this.mostrarResultado(
            'error',
            datos.mensaje ||
              'No fue posible restablecer su contraseña. Verifique el enlace o solicite uno nuevo.',
            tituloError
          );
          return;
        }

        // Éxito: limpiar formulario, retirar el parámetro ?token= de la barra de direcciones
        this.tokenDesdeUrl = '';
        this.formRestablecer.reset();
        this.actualizarIndicadorPolitica('');
        this.avisoTokenEnlace.className = 'alerta';
        this.avisoTokenEnlace.textContent = '';
        this.accionesPostRestablecer.classList.add('visible');

        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState({}, document.title, '/recuperar-password.html');
        }

        this.mostrarResultado(
          'exito',
          datos.mensaje ||
            'Su contraseña ha sido restablecida correctamente. Ya puede iniciar sesión con su nueva contraseña.',
          'Contraseña restablecida'
        );
      } catch {
        this.mostrarResultado(
          'error',
          'No se pudo establecer comunicación con el servidor. Verifique su conexión e intente nuevamente.',
          'Error de conexión'
        );
      } finally {
        this.establecerCargaRestablecimiento(false);
      }
    }

    vincularAlternadorPassword(boton, input) {
      boton.addEventListener('click', () => {
        const esPassword = input.type === 'password';
        input.type = esPassword ? 'text' : 'password';
        boton.textContent = esPassword ? 'Ocultar' : 'Mostrar';
      });
    }

    vincularEventos() {
      this.vincularAlternadorPassword(this.btnVerNueva, this.inputNueva);
      this.vincularAlternadorPassword(this.btnVerConfirmacion, this.inputConfirmacion);

      this.tabSolicitar.addEventListener('click', () => this.cambiarVista('solicitar'));
      this.tabRestablecer.addEventListener('click', () => this.cambiarVista('restablecer'));
      this.btnIrRestablecer.addEventListener('click', () => this.cambiarVista('restablecer'));
      this.btnVolverSolicitar.addEventListener('click', () => {
        this.tokenDesdeUrl = '';
        this.cambiarVista('solicitar');
      });

      this.inputCorreo.addEventListener('input', () => {
        if (this.inputCorreo.classList.contains('campo-invalido')) {
          this.marcarErrorCampo(this.inputCorreo, this.errorCorreo, '');
        }
      });

      this.inputToken.addEventListener('input', () => {
        if (this.inputToken.classList.contains('campo-invalido')) {
          this.marcarErrorCampo(this.inputToken, this.errorToken, '');
        }
      });

      this.inputNueva.addEventListener('input', () => {
        this.actualizarIndicadorPolitica(this.inputNueva.value);
        if (this.inputNueva.classList.contains('campo-invalido')) {
          this.marcarErrorCampo(this.inputNueva, this.errorNueva, '');
        }
        if (
          this.inputConfirmacion.value &&
          this.inputConfirmacion.value === this.inputNueva.value
        ) {
          this.marcarErrorCampo(this.inputConfirmacion, this.errorConfirmacion, '');
        }
      });

      this.inputConfirmacion.addEventListener('input', () => {
        if (this.inputConfirmacion.classList.contains('campo-invalido')) {
          this.marcarErrorCampo(this.inputConfirmacion, this.errorConfirmacion, '');
        }
      });

      this.formSolicitar.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        await this.solicitarEnlace();
      });

      this.formRestablecer.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        await this.definirNuevaContrasena();
      });
    }

    inicializar() {
      this.actualizarIndicadorPolitica('');
      this.vincularEventos();

      const params = new URLSearchParams(window.location.search);
      const tokenParam = (params.get('token') || '').trim();

      if (tokenParam) {
        this.tokenDesdeUrl = tokenParam;
        this.cambiarVista('restablecer', false);
      } else {
        this.cambiarVista('solicitar', false);
      }
    }
  }

  const pantalla = new PantallaRecuperarPassword();
  pantalla.inicializar();
})();
