/**
 * PantallaLogin (Boundary — CU-01.1 / RF-04 / SCRUM-27)
 * Gestiona la captura de credenciales, validación por campo conservando datos válidos (RNF-02),
 * comunicación con `POST /api/auth/login` y redirección según el tipo de sesión.
 */
(() => {
  const CLAVE_SESION_STORAGE = 'sic_sesion';
  const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const formulario = document.getElementById('form-login');
  const inputCorreo = document.getElementById('correo');
  const inputContrasena = document.getElementById('contrasena');
  const errorCorreo = document.getElementById('error-correo');
  const errorContrasena = document.getElementById('error-contrasena');
  const alertaLogin = document.getElementById('alerta-login');
  const btnIngresar = document.getElementById('btn-ingresar');
  const btnVerContrasena = document.getElementById('btn-ver-contrasena');

  /**
   * Muestra una alerta institucional unificada (`mostrarResultado` del diagrama CU-01).
   * @param {'error'|'advertencia'|'exito'|'info'} tipo
   * @param {string} mensaje
   * @param {string} [titulo]
   */
  function mostrarResultado(tipo, mensaje, titulo = '') {
    alertaLogin.className = `alerta visible alerta-${tipo}`;
    alertaLogin.textContent = '';

    if (titulo) {
      const strong = document.createElement('strong');
      strong.className = 'alerta-titulo';
      strong.textContent = titulo;
      alertaLogin.appendChild(strong);
    }

    const texto = document.createElement('span');
    texto.textContent = mensaje;
    alertaLogin.appendChild(texto);
  }

  function limpiarAlerta() {
    alertaLogin.className = 'alerta';
    alertaLogin.textContent = '';
  }

  function marcarErrorCampo(inputEl, spanErrorEl, mensaje) {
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

  function limpiarErroresCampos() {
    marcarErrorCampo(inputCorreo, errorCorreo, '');
    marcarErrorCampo(inputContrasena, errorContrasena, '');
  }

  /**
   * Captura y valida localmente credenciales antes de invocar la API (flujos 4.a y 4.b).
   * Conserva los datos válidos ingresados en el formulario (RNF-02).
   */
  function capturarCredenciales() {
    const correoRaw = inputCorreo.value.trim();
    const correoNormalizado = correoRaw.toLowerCase();
    const contrasena = inputContrasena.value;

    limpiarErroresCampos();
    limpiarAlerta();

    let hayError = false;

    if (!correoRaw) {
      marcarErrorCampo(
        inputCorreo,
        errorCorreo,
        'El correo electrónico institucional es obligatorio.'
      );
      hayError = true;
    }

    if (!contrasena) {
      marcarErrorCampo(inputContrasena, errorContrasena, 'La contraseña de acceso es obligatoria.');
      hayError = true;
    }

    if (hayError) {
      mostrarResultado(
        'error',
        'Complete todos los campos obligatorios para iniciar sesión.',
        'Campos incompletos'
      );
      return null;
    }

    if (!REGEX_CORREO.test(correoNormalizado)) {
      marcarErrorCampo(
        inputCorreo,
        errorCorreo,
        'El correo electrónico no cumple el formato requerido (usuario@dominio).'
      );
      mostrarResultado(
        'error',
        'El correo electrónico no cumple el formato requerido.',
        'Formato inválido'
      );
      return null;
    }

    // Normaliza correo a minúsculas conservando los datos válidos
    inputCorreo.value = correoNormalizado;
    return { correo: correoNormalizado, contrasena };
  }

  function establecerEstadoCarga(cargando) {
    btnIngresar.disabled = cargando;
    btnIngresar.textContent = cargando ? 'Validando credenciales...' : 'Ingresar al sistema';
  }

  // Alternar visibilidad de contraseña
  btnVerContrasena.addEventListener('click', () => {
    const esPassword = inputContrasena.type === 'password';
    inputContrasena.type = esPassword ? 'text' : 'password';
    btnVerContrasena.textContent = esPassword ? 'Ocultar' : 'Mostrar';
  });

  // Limpiar error individual mientras el usuario corrige el campo
  inputCorreo.addEventListener('input', () => {
    if (inputCorreo.classList.contains('campo-invalido')) {
      marcarErrorCampo(inputCorreo, errorCorreo, '');
    }
  });

  inputContrasena.addEventListener('input', () => {
    if (inputContrasena.classList.contains('campo-invalido')) {
      marcarErrorCampo(inputContrasena, errorContrasena, '');
    }
  });

  // Envío del formulario de inicio de sesión
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const credenciales = capturarCredenciales();
    if (!credenciales) {
      return;
    }

    establecerEstadoCarga(true);

    try {
      const respuesta = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(credenciales),
      });

      const datos = await respuesta.json().catch(() => ({}));

      if (!respuesta.ok || !datos.exito) {
        // Mostrar errores por campo si la API devolvió validaciones específicas
        if (datos.erroresCampos) {
          if (datos.erroresCampos.correo) {
            marcarErrorCampo(inputCorreo, errorCorreo, datos.erroresCampos.correo);
          }
          if (datos.erroresCampos.contrasena) {
            marcarErrorCampo(inputContrasena, errorContrasena, datos.erroresCampos.contrasena);
          }
        }

        if (respuesta.status === 423 || datos.codigo === 'CUENTA_BLOQUEADA') {
          mostrarResultado(
            'advertencia',
            datos.mensaje ||
              'Su cuenta se encuentra bloqueada temporalmente. Intente nuevamente más tarde.',
            'Cuenta bloqueada temporalmente'
          );
          // Se limpia únicamente la contraseña por seguridad, conservando el correo válido
          inputContrasena.value = '';
          return;
        }

        if (respuesta.status === 401 || datos.codigo === 'CREDENCIALES_INCORRECTAS') {
          // Mensaje genérico: nunca revela si falló el correo o la contraseña (RF-04 flujo 4.c)
          mostrarResultado(
            'error',
            datos.mensaje || 'El correo electrónico o la contraseña son incorrectos.',
            'Acceso denegado'
          );
          inputContrasena.value = '';
          inputContrasena.focus();
          return;
        }

        mostrarResultado(
          'error',
          datos.mensaje || 'No fue posible iniciar sesión. Intente nuevamente.',
          'Error de autenticación'
        );
        return;
      }

      // Guardar sesión autenticada en sessionStorage y redirigir según restricción (CA-01 / CA-04)
      sessionStorage.setItem(CLAVE_SESION_STORAGE, JSON.stringify(datos.sesion));

      if (datos.sesion && datos.sesion.restringidaCambioPassword) {
        mostrarResultado(
          'advertencia',
          datos.mensaje || 'Debe cambiar su contraseña temporal para continuar.',
          'Cambio obligatorio de contraseña'
        );
        window.location.href = datos.redirigirA || '/cambiar-password.html';
        return;
      }

      mostrarResultado('exito', 'Inicio de sesión correcto. Redirigiendo al panel principal...');
      window.location.href = datos.redirigirA || '/panel.html';
    } catch (_error) {
      mostrarResultado(
        'error',
        'No se pudo establecer comunicación con el servidor. Verifique su conexión e intente nuevamente.',
        'Error de conexión'
      );
    } finally {
      establecerEstadoCarga(false);
    }
  });
})();
