/**
 * PantallaCambioPassword (Boundary — CU-01.2 / RF-05 / SCRUM-31)
 * Gestiona la captura de contraseñas (actual, nueva y confirmación), indicador visual
 * en tiempo real de las reglas FMT-02, mensajes de error por campo sin códigos técnicos (RNF-02),
 * soporte para sesiones normales y restringidas por contraseña temporal (RF-04 / CA-04),
 * y comunicación exclusiva con `PUT /api/auth/cambiar-contrasena` (AutenticacionFachada).
 */
(() => {
  const CLAVE_SESION_STORAGE = 'sic_sesion';
  const REGLAS_FMT02 = {
    longitud: (valor) => valor.length >= 8 && valor.length <= 64,
    mayuscula: (valor) => /[A-Z]/.test(valor),
    minuscula: (valor) => /[a-z]/.test(valor),
    numero: (valor) => /[0-9]/.test(valor),
    especial: (valor) => /[^A-Za-z0-9\s]/.test(valor),
  };

  class PantallaCambioPassword {
    constructor() {
      this.sesionActiva = null;

      this.formulario = document.getElementById('form-cambiar-password');
      this.inputActual = document.getElementById('contrasena-actual');
      this.inputNueva = document.getElementById('nueva-contrasena');
      this.inputConfirmacion = document.getElementById('confirmacion-contrasena');

      this.errorActual = document.getElementById('error-contrasena-actual');
      this.errorNueva = document.getElementById('error-nueva-contrasena');
      this.errorConfirmacion = document.getElementById('error-confirmacion');

      this.avisoRestringida = document.getElementById('aviso-restringida');
      this.alertaCambio = document.getElementById('alerta-cambio');
      this.btnGuardar = document.getElementById('btn-guardar-contrasena');

      this.spanCorreo = document.getElementById('cambio-usuario-correo');
      this.spanPerfil = document.getElementById('cambio-usuario-perfil');
      this.subtituloCambio = document.getElementById('subtitulo-cambio');
      this.textoEstadoSesion = document.getElementById('texto-estado-sesion');
      this.btnVolverPanel = document.getElementById('btn-volver-panel');
      this.enlaceVolverPanel = document.getElementById('enlace-volver-panel');
      this.btnCerrarSesion = document.getElementById('btn-cerrar-sesion');
      this.accionesPostCambio = document.getElementById('acciones-post-cambio');

      this.textoFortaleza = document.getElementById('texto-fortaleza');
      this.barraProgreso = document.getElementById('barra-fortaleza-progreso');
      this.elementosReglas = Array.from(document.querySelectorAll('.regla-fmt02'));

      this.btnVerActual = document.getElementById('btn-ver-actual');
      this.btnVerNueva = document.getElementById('btn-ver-nueva');
      this.btnVerConfirmacion = document.getElementById('btn-ver-confirmacion');
    }

    obtenerSesionLocal() {
      try {
        const crudo = sessionStorage.getItem(CLAVE_SESION_STORAGE);
        return crudo ? JSON.parse(crudo) : null;
      } catch {
        return null;
      }
    }

    redirigirALogin() {
      sessionStorage.removeItem(CLAVE_SESION_STORAGE);
      window.location.replace('/login.html');
    }

    /**
     * Muestra un mensaje institucional claro al usuario (`mostrarResultado` de CU-01).
     * Nunca expone códigos técnicos internos (RNF-02).
     * @param {'error'|'advertencia'|'exito'|'info'} tipo
     * @param {string} mensaje
     * @param {string} [titulo]
     */
    mostrarResultado(tipo, mensaje, titulo = '') {
      this.alertaCambio.className = `alerta visible alerta-${tipo}`;
      this.alertaCambio.textContent = '';

      if (titulo) {
        const strong = document.createElement('strong');
        strong.className = 'alerta-titulo';
        strong.textContent = titulo;
        this.alertaCambio.appendChild(strong);
      }

      const span = document.createElement('span');
      span.textContent = mensaje;
      this.alertaCambio.appendChild(span);
    }

    limpiarAlerta() {
      this.alertaCambio.className = 'alerta';
      this.alertaCambio.textContent = '';
    }

    marcarErrorCampo(inputEl, spanErrorEl, mensaje) {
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

    limpiarErroresCampos() {
      this.marcarErrorCampo(this.inputActual, this.errorActual, '');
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

    /**
     * Actualiza en tiempo real el indicador visual de cumplimiento FMT-02.
     * @param {string} valor
     * @param {boolean} [marcarIncumplidas=false]
     */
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
     * Captura y valida localmente los campos del formulario (`capturarContrasenas` de CU-01).
     * @returns {{ contrasenaActual: string, nuevaContrasena: string, confirmacion: string }|null}
     */
    capturarContrasenas() {
      const contrasenaActual = this.inputActual.value;
      const nuevaContrasena = this.inputNueva.value;
      const confirmacion = this.inputConfirmacion.value;

      this.limpiarErroresCampos();
      this.limpiarAlerta();

      let hayError = false;

      if (!contrasenaActual) {
        this.marcarErrorCampo(
          this.inputActual,
          this.errorActual,
          'Ingrese su contraseña actual.'
        );
        hayError = true;
      }

      if (!nuevaContrasena) {
        this.marcarErrorCampo(
          this.inputNueva,
          this.errorNueva,
          'Ingrese su nueva contraseña.'
        );
        hayError = true;
      }

      if (!confirmacion) {
        this.marcarErrorCampo(
          this.inputConfirmacion,
          this.errorConfirmacion,
          'Confirme su nueva contraseña.'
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
        return null;
      }

      const evaluacionPolitica = this.evaluarPoliticaLocal(nuevaContrasena);
      if (!evaluacionPolitica.valida) {
        this.actualizarIndicadorPolitica(nuevaContrasena, true);
        this.marcarErrorCampo(
          this.inputNueva,
          this.errorNueva,
          'La nueva contraseña debe cumplir los cinco requisitos de seguridad indicados arriba.'
        );
        hayError = true;
      }

      if (nuevaContrasena === contrasenaActual) {
        this.marcarErrorCampo(
          this.inputNueva,
          this.errorNueva,
          'La nueva contraseña debe ser diferente de su contraseña actual.'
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
        return null;
      }

      return { contrasenaActual, nuevaContrasena, confirmacion };
    }

    establecerEstadoCarga(cargando) {
      this.btnGuardar.disabled = cargando;
      this.btnGuardar.textContent = cargando
        ? 'Actualizando contraseña...'
        : 'Actualizar contraseña';
    }

    actualizarInterfazPorSesion(sesion) {
      this.spanCorreo.textContent = sesion.usuarioCorreo || '';
      this.spanPerfil.textContent = sesion.perfil || 'Usuario';

      if (sesion.restringidaCambioPassword) {
        this.avisoRestringida.className = 'alerta visible alerta-advertencia';
        this.avisoRestringida.textContent = '';

        const titulo = document.createElement('strong');
        titulo.className = 'alerta-titulo';
        titulo.textContent = 'Cambio obligatorio de contraseña temporal';

        const texto = document.createElement('span');
        texto.textContent =
          'Su cuenta inició sesión con una contraseña temporal. Defina una nueva contraseña personal para habilitar el acceso completo al panel principal.';

        this.avisoRestringida.appendChild(titulo);
        this.avisoRestringida.appendChild(texto);

        this.btnVolverPanel.classList.add('oculto');
        this.enlaceVolverPanel.classList.add('oculto');
        this.textoEstadoSesion.textContent =
          'Acceso restringido hasta completar el cambio de contraseña.';
      } else {
        this.avisoRestringida.className = 'alerta';
        this.avisoRestringida.textContent = '';
        this.btnVolverPanel.classList.remove('oculto');
        this.enlaceVolverPanel.classList.remove('oculto');
        this.textoEstadoSesion.textContent = `Sesión activa como ${sesion.perfil}.`;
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
      this.vincularAlternadorPassword(this.btnVerActual, this.inputActual);
      this.vincularAlternadorPassword(this.btnVerNueva, this.inputNueva);
      this.vincularAlternadorPassword(this.btnVerConfirmacion, this.inputConfirmacion);

      this.inputActual.addEventListener('input', () => {
        if (this.inputActual.classList.contains('campo-invalido')) {
          this.marcarErrorCampo(this.inputActual, this.errorActual, '');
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

      this.btnCerrarSesion.addEventListener('click', async () => {
        if (this.sesionActiva && this.sesionActiva.idSesion) {
          try {
            await fetch('/api/auth/logout', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idSesion: this.sesionActiva.idSesion }),
            });
          } catch {
            // Se limpia el almacenamiento local aunque falle la red
          }
        }
        this.redirigirALogin();
      });

      this.formulario.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        await this.enviarCambioContrasena();
      });
    }

    async enviarCambioContrasena() {
      if (!this.sesionActiva || !this.sesionActiva.idSesion) {
        this.redirigirALogin();
        return;
      }

      const datosCaptura = this.capturarContrasenas();
      if (!datosCaptura) {
        return;
      }

      const eraRestringida = Boolean(this.sesionActiva.restringidaCambioPassword);
      this.establecerEstadoCarga(true);

      try {
        const respuesta = await fetch('/api/auth/cambiar-contrasena', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'x-sesion-id': this.sesionActiva.idSesion,
          },
          body: JSON.stringify({
            correo: this.sesionActiva.usuarioCorreo,
            contrasenaActual: datosCaptura.contrasenaActual,
            nuevaContrasena: datosCaptura.nuevaContrasena,
            confirmacion: datosCaptura.confirmacion,
          }),
        });

        const datos = await respuesta.json().catch(() => ({}));

        if (respuesta.status === 401 && (!datos.erroresCampos || !datos.erroresCampos.contrasenaActual)) {
          this.mostrarResultado(
            'error',
            datos.mensaje || 'Su sesión ha expirado. Inicie sesión nuevamente.',
            'Sesión no válida'
          );
          window.setTimeout(() => this.redirigirALogin(), 1200);
          return;
        }

        if (!respuesta.ok || !datos.exito) {
          if (datos.erroresCampos) {
            if (datos.erroresCampos.contrasenaActual) {
              this.marcarErrorCampo(
                this.inputActual,
                this.errorActual,
                datos.erroresCampos.contrasenaActual
              );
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
              ? 'No se pudo guardar el cambio'
              : 'No fue posible cambiar la contraseña';

          this.mostrarResultado(
            'error',
            datos.mensaje ||
              'No fue posible completar el cambio de contraseña. Revise los datos ingresados e intente nuevamente.',
            tituloError
          );
          return;
        }

        // Actualizar la sesión almacenada (habilita acceso normal si era sesión restringida)
        if (datos.sesion) {
          this.sesionActiva = datos.sesion;
          sessionStorage.setItem(CLAVE_SESION_STORAGE, JSON.stringify(datos.sesion));
        } else if (eraRestringida) {
          this.sesionActiva.restringidaCambioPassword = false;
          sessionStorage.setItem(CLAVE_SESION_STORAGE, JSON.stringify(this.sesionActiva));
        }

        this.actualizarInterfazPorSesion(this.sesionActiva);
        this.formulario.reset();
        this.actualizarIndicadorPolitica('');
        this.accionesPostCambio.classList.add('visible');

        if (eraRestringida) {
          this.mostrarResultado(
            'exito',
            'Su contraseña se actualizó correctamente y su acceso completo fue habilitado. Redirigiendo al panel principal...',
            'Contraseña actualizada'
          );
          window.setTimeout(() => {
            window.location.href = datos.redirigirA || '/panel.html';
          }, 1500);
        } else {
          this.mostrarResultado(
            'exito',
            datos.mensaje || 'Su contraseña ha sido actualizada correctamente.',
            'Contraseña actualizada'
          );
        }
      } catch {
        this.mostrarResultado(
          'error',
          'No se pudo establecer comunicación con el servidor. Verifique su conexión e intente nuevamente.',
          'Error de conexión'
        );
      } finally {
        this.establecerEstadoCarga(false);
      }
    }

    async inicializar() {
      const sesionLocal = this.obtenerSesionLocal();
      if (!sesionLocal || !sesionLocal.idSesion) {
        this.redirigirALogin();
        return;
      }

      this.sesionActiva = sesionLocal;

      // Verificar vigencia real de la sesión contra el backend
      try {
        const resp = await fetch(
          `/api/auth/sesion/${encodeURIComponent(sesionLocal.idSesion)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (resp.status === 401) {
          this.redirigirALogin();
          return;
        }
        if (resp.ok) {
          const datos = await resp.json();
          if (datos.exito && datos.sesion) {
            this.sesionActiva = datos.sesion;
            sessionStorage.setItem(CLAVE_SESION_STORAGE, JSON.stringify(this.sesionActiva));
          }
        }
      } catch {
        // Si hay error momentáneo de red, se mantiene la sesión verificada en login
      }

      this.actualizarInterfazPorSesion(this.sesionActiva);
      this.actualizarIndicadorPolitica('');
      this.vincularEventos();
    }
  }

  const pantalla = new PantallaCambioPassword();
  pantalla.inicializar();
})();
