/**
 * PantallaGestionDocentes (Boundary — CU-03 / Sprint 2)
 * Implementa en Turno 4 (Andrés Cárdenas):
 *  - SCRUM-39 / RF-06-1: Captura, validación en cliente (FMT-03 y FMT-05 con dígito verificador
 *    de cédula ecuatoriana) y registro de docentes vía `POST /api/docentes`, conservando todos
 *    los datos válidos en pantalla ante errores (RNF-02).
 *  - SCRUM-51 / RF-33-1: Diálogo/modal de confirmación explícita para eliminación lógica vía
 *    `DELETE /api/docentes/:identificacion`, exponiendo `window.abrirModalEliminarDocente(docente)`
 *    listo para integración en cada fila de la tabla de Camila (Turno 5 / RF-07).
 */
(() => {
  const CLAVE_SESION_STORAGE = 'sic_sesion';
  const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const REGEX_PASAPORTE = /^[A-Za-z0-9]{5,20}$/;
  const REGEX_NOMBRE =
    /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+(?:[\s'-][A-Za-zÁÉÍÓÚáéíóúÑñÜü]+)*$/;
  const REGEX_TELEFONO = /^\+?[0-9]{7,15}$/;
  const REGEX_AREA =
    /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü0-9][A-Za-zÁÉÍÓÚáéíóúÑñÜü0-9\s.,/()\-:&+]{1,119}$/;

  /**
   * Valida una cédula ecuatoriana de 10 dígitos mediante algoritmo oficial (Módulo 10).
   * Réplica de cliente de `ValidadorDocente.validarCedulaEcuatoriana` para retroalimentación inmediata.
   * @param {string} cedula
   * @returns {boolean}
   */
  function validarCedulaEcuatorianaCliente(cedula) {
    const valor = String(cedula || '').trim();
    if (!/^\d{10}$/.test(valor)) {
      return false;
    }
    const provincia = Number.parseInt(valor.slice(0, 2), 10);
    if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) {
      return false;
    }
    const tercerDigito = Number.parseInt(valor[2], 10);
    if (tercerDigito < 0 || tercerDigito > 5) {
      return false;
    }
    const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
    let suma = 0;
    for (let i = 0; i < 9; i += 1) {
      let prod = Number.parseInt(valor[i], 10) * coeficientes[i];
      if (prod >= 10) {
        prod -= 9;
      }
      suma += prod;
    }
    const residuo = suma % 10;
    const esperado = residuo === 0 ? 0 : 10 - residuo;
    return esperado === Number.parseInt(valor[9], 10);
  }

  class PantallaGestionDocentes {
    constructor() {
      this.sesionActiva = null;
      this.ultimoDocenteRegistrado = null;
      this.docentePendienteEliminar = null;
      this.opcionesModalEliminar = {};
      this.eliminandoEnCurso = false;

      // Encabezado y alertas generales
      this.spanCorreo = document.getElementById('docentes-usuario-correo');
      this.spanPerfil = document.getElementById('docentes-usuario-perfil');
      this.btnCerrarSesion = document.getElementById('btn-cerrar-sesion');
      this.alertaGeneral = document.getElementById('alerta-docentes');

      // Formulario RF-06
      this.formularioRegistro = document.getElementById('form-registrar-docente');
      this.alertaRegistro = document.getElementById('alerta-registro-docente');
      this.btnRegistrar = document.getElementById('btn-registrar-docente');
      this.btnLimpiar = document.getElementById('btn-limpiar-formulario');
      this.ayudaNumeroId = document.getElementById('ayuda-numero-identificacion');

      this.campos = {
        tipoIdentificacion: document.getElementById('docente-tipo-identificacion'),
        numeroIdentificacion: document.getElementById('docente-numero-identificacion'),
        nombres: document.getElementById('docente-nombres'),
        apellidos: document.getElementById('docente-apellidos'),
        correo: document.getElementById('docente-correo'),
        telefono: document.getElementById('docente-telefono'),
        areaConocimiento: document.getElementById('docente-area-conocimiento'),
      };

      this.errores = {
        tipoIdentificacion: document.getElementById('error-tipoIdentificacion'),
        numeroIdentificacion: document.getElementById('error-numeroIdentificacion'),
        nombres: document.getElementById('error-nombres'),
        apellidos: document.getElementById('error-apellidos'),
        correo: document.getElementById('error-correo'),
        telefono: document.getElementById('error-telefono'),
        areaConocimiento: document.getElementById('error-areaConocimiento'),
      };

      // Tarjeta de resumen del último registro (facilita prueba directa de RF-33)
      this.resumenUltimo = document.getElementById('resumen-ultimo-docente');
      this.resumenUltimoNombre = document.getElementById('resumen-ultimo-nombre');
      this.resumenUltimoMeta = document.getElementById('resumen-ultimo-meta');
      this.resumenUltimoEstado = document.getElementById('resumen-ultimo-estado');
      this.btnEliminarUltimo = document.getElementById('btn-eliminar-ultimo-docente');

      // Modal de confirmación RF-33
      this.modalEliminar = document.getElementById('modal-eliminar-docente');
      this.alertaModalEliminar = document.getElementById('alerta-modal-eliminar');
      this.modalEliminarNombre = document.getElementById('modal-eliminar-nombre');
      this.modalEliminarIdentificacion = document.getElementById('modal-eliminar-identificacion');
      this.modalEliminarCorreo = document.getElementById('modal-eliminar-correo');
      this.modalEliminarArea = document.getElementById('modal-eliminar-area');
      this.btnCerrarModalEliminar = document.getElementById('btn-cerrar-modal-eliminar');
      this.btnCancelarEliminar = document.getElementById('btn-cancelar-eliminar-docente');
      this.btnConfirmarEliminar = document.getElementById('btn-confirmar-eliminar-docente');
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

    obtenerEncabezadosAuth() {
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (this.sesionActiva && this.sesionActiva.idSesion) {
        headers['x-sesion-id'] = this.sesionActiva.idSesion;
      }
      return headers;
    }

    /**
     * Muestra resultados institucionales en cualquier contenedor de alerta (`mostrarResultado` de CU-03).
     * @param {HTMLElement} elemento
     * @param {'error'|'advertencia'|'exito'|'info'} tipo
     * @param {string} mensaje
     * @param {string} [titulo]
     * @param {Array<Object>} [asignacionesVigentes]
     */
    mostrarResultado(elemento, tipo, mensaje, titulo = '', asignacionesVigentes = []) {
      if (!elemento) return;
      elemento.className = `alerta visible alerta-${tipo}`;
      elemento.textContent = '';

      if (titulo) {
        const strong = document.createElement('strong');
        strong.className = 'alerta-titulo';
        strong.textContent = titulo;
        elemento.appendChild(strong);
      }

      const span = document.createElement('span');
      span.textContent = mensaje;
      elemento.appendChild(span);

      if (Array.isArray(asignacionesVigentes) && asignacionesVigentes.length > 0) {
        const lista = document.createElement('ul');
        lista.className = 'lista-asignaciones-bloqueo';
        asignacionesVigentes.forEach((asig) => {
          const item = document.createElement('li');
          const fecha = asig.fechaAsignacion ? ` — asignado el ${asig.fechaAsignacion}` : '';
          item.textContent = `${asig.curso} (${asig.etiquetaEstado || asig.estado})${fecha}`;
          lista.appendChild(item);
        });
        elemento.appendChild(lista);
      }
    }

    limpiarAlerta(elemento) {
      if (!elemento) return;
      elemento.className = 'alerta';
      elemento.textContent = '';
    }

    marcarErrorCampo(nombreCampo, mensaje) {
      const input = this.campos[nombreCampo];
      const span = this.errores[nombreCampo];
      if (!input || !span) return;

      if (mensaje) {
        input.classList.add('campo-invalido');
        input.setAttribute('aria-invalid', 'true');
        span.textContent = mensaje;
      } else {
        input.classList.remove('campo-invalido');
        input.removeAttribute('aria-invalid');
        span.textContent = '';
      }
    }

    limpiarErroresFormulario() {
      Object.keys(this.campos).forEach((clave) => this.marcarErrorCampo(clave, ''));
    }

    actualizarAyudaIdentificacion() {
      const tipo = this.campos.tipoIdentificacion.value;
      if (tipo === 'Pasaporte') {
        this.campos.numeroIdentificacion.maxLength = 20;
        this.campos.numeroIdentificacion.placeholder = 'Ej.: AB123456';
        this.ayudaNumeroId.textContent =
          'Ingrese entre 5 y 20 caracteres alfanuméricos sin espacios (FMT-05).';
      } else {
        this.campos.numeroIdentificacion.maxLength = 10;
        this.campos.numeroIdentificacion.placeholder = 'Ej.: 1710034065';
        this.ayudaNumeroId.textContent =
          'Ingrese 10 dígitos numéricos (validación oficial de dígito verificador).';
      }
    }

    /**
     * Captura y valida localmente los datos del formulario (`capturarDatosDocente` de CU-03).
     * Conserva absolutamente todos los datos ingresados ante cualquier error (RNF-02).
     * @returns {Object|null}
     */
    capturarDatosDocente() {
      this.limpiarErroresFormulario();
      this.limpiarAlerta(this.alertaRegistro);

      const tipoIdentificacion = this.campos.tipoIdentificacion.value.trim();
      const numeroCrudo = this.campos.numeroIdentificacion.value.trim();
      const numeroIdentificacion =
        tipoIdentificacion === 'Pasaporte' ? numeroCrudo.toUpperCase() : numeroCrudo;
      const nombres = this.campos.nombres.value.trim().replace(/\s+/g, ' ');
      const apellidos = this.campos.apellidos.value.trim().replace(/\s+/g, ' ');
      const correo = this.campos.correo.value.trim().toLowerCase();
      const telefono = this.campos.telefono.value.trim();
      const areaConocimiento = this.campos.areaConocimiento.value.trim().replace(/\s+/g, ' ');

      let hayError = false;
      let primerCampoInvalido = null;

      const registrarError = (clave, mensaje) => {
        this.marcarErrorCampo(clave, mensaje);
        hayError = true;
        if (!primerCampoInvalido) {
          primerCampoInvalido = this.campos[clave];
        }
      };

      if (!tipoIdentificacion || !['Cedula', 'Pasaporte'].includes(tipoIdentificacion)) {
        registrarError(
          'tipoIdentificacion',
          'Seleccione un tipo de identificación válido (Cédula o Pasaporte).'
        );
      }

      if (!numeroIdentificacion) {
        registrarError('numeroIdentificacion', 'El número de identificación es obligatorio.');
      } else if (tipoIdentificacion === 'Cedula') {
        if (!/^\d{10}$/.test(numeroIdentificacion)) {
          registrarError(
            'numeroIdentificacion',
            'La cédula ecuatoriana debe contener exactamente 10 dígitos numéricos.'
          );
        } else if (!validarCedulaEcuatorianaCliente(numeroIdentificacion)) {
          registrarError(
            'numeroIdentificacion',
            'La cédula ecuatoriana ingresada no es válida (dígito verificador o provincia incorrectos).'
          );
        }
      } else if (!REGEX_PASAPORTE.test(numeroIdentificacion)) {
        registrarError(
          'numeroIdentificacion',
          'El pasaporte debe contener entre 5 y 20 caracteres alfanuméricos sin espacios.'
        );
      }

      if (!nombres) {
        registrarError('nombres', 'Los nombres del docente son obligatorios.');
      } else if (nombres.length < 2 || nombres.length > 100 || !REGEX_NOMBRE.test(nombres)) {
        registrarError(
          'nombres',
          'Ingrese nombres válidos (entre 2 y 100 caracteres, solo letras y espacios).'
        );
      }

      if (!apellidos) {
        registrarError('apellidos', 'Los apellidos del docente son obligatorios.');
      } else if (apellidos.length < 2 || apellidos.length > 100 || !REGEX_NOMBRE.test(apellidos)) {
        registrarError(
          'apellidos',
          'Ingrese apellidos válidos (entre 2 y 100 caracteres, solo letras y espacios).'
        );
      }

      if (!correo) {
        registrarError('correo', 'El correo electrónico es obligatorio.');
      } else if (correo.length > 150 || !REGEX_CORREO.test(correo)) {
        registrarError(
          'correo',
          'El correo electrónico no cumple el formato requerido (usuario@dominio).'
        );
      }

      if (telefono && (telefono.length > 20 || !REGEX_TELEFONO.test(telefono))) {
        registrarError(
          'telefono',
          'El teléfono debe tener entre 7 y 15 dígitos y puede iniciar con el prefijo +.'
        );
      }

      if (!areaConocimiento) {
        registrarError('areaConocimiento', 'El área de conocimiento es obligatoria.');
      } else if (
        areaConocimiento.length < 2 ||
        areaConocimiento.length > 120 ||
        !REGEX_AREA.test(areaConocimiento)
      ) {
        registrarError(
          'areaConocimiento',
          'El área de conocimiento debe contener entre 2 y 120 caracteres válidos.'
        );
      }

      if (hayError) {
        this.mostrarResultado(
          this.alertaRegistro,
          'error',
          'Revise los campos resaltados. Se conservaron todos los demás datos ingresados.',
          'Validación requerida'
        );
        if (primerCampoInvalido) {
          primerCampoInvalido.focus();
        }
        return null;
      }

      return {
        tipoIdentificacion,
        numeroIdentificacion,
        nombres,
        apellidos,
        correo,
        telefono: telefono || null,
        areaConocimiento,
      };
    }

    establecerCargaRegistro(cargando) {
      this.btnRegistrar.disabled = cargando;
      this.btnLimpiar.disabled = cargando;
      this.btnRegistrar.textContent = cargando ? 'Registrando docente...' : 'Registrar docente';
    }

    actualizarResumenUltimoDocente(docente) {
      this.ultimoDocenteRegistrado = docente;
      if (!docente) {
        this.resumenUltimo.classList.add('oculto');
        return;
      }

      const nombreCompleto =
        docente.nombreCompleto || `${docente.nombres || ''} ${docente.apellidos || ''}`.trim();
      const tipoLabel = docente.tipoIdentificacion === 'Cedula' ? 'Cédula' : docente.tipoIdentificacion;
      this.resumenUltimoNombre.textContent = `Último docente registrado: ${nombreCompleto}`;
      this.resumenUltimoMeta.textContent = `${tipoLabel}: ${docente.numeroIdentificacion} · ${docente.correo} · ${docente.areaConocimiento}`;

      const esActivo = docente.estado === 'Activo';
      this.resumenUltimoEstado.textContent = docente.estado || 'Activo';
      this.resumenUltimoEstado.className = `insignia-estado ${esActivo ? 'insignia-activo' : 'insignia-inactivo'}`;
      this.btnEliminarUltimo.disabled = !esActivo;
      this.btnEliminarUltimo.textContent = esActivo
        ? 'Dar de baja lógica'
        : 'Docente inactivo';
      this.resumenUltimo.classList.remove('oculto');
    }

    async enviarRegistroDocente() {
      const datos = this.capturarDatosDocente();
      if (!datos) {
        return;
      }

      this.establecerCargaRegistro(true);
      try {
        const respuesta = await fetch('/api/docentes', {
          method: 'POST',
          headers: this.obtenerEncabezadosAuth(),
          body: JSON.stringify(datos),
        });

        const cuerpo = await respuesta.json().catch(() => ({}));

        if (respuesta.status === 401) {
          this.mostrarResultado(
            this.alertaGeneral,
            'error',
            cuerpo.mensaje || 'Su sesión ha expirado. Inicie sesión nuevamente.',
            'Sesión no válida'
          );
          window.setTimeout(() => this.redirigirALogin(), 1200);
          return;
        }

        if (!respuesta.ok || !cuerpo.exito) {
          if (cuerpo.erroresCampos && typeof cuerpo.erroresCampos === 'object') {
            Object.entries(cuerpo.erroresCampos).forEach(([campo, mensaje]) => {
              this.marcarErrorCampo(campo, mensaje);
            });
          }

          const tituloError =
            respuesta.status === 409
              ? 'Registro duplicado'
              : respuesta.status >= 500
                ? 'Error de almacenamiento'
                : 'No fue posible registrar al docente';

          // RNF-02: NO se limpia el formulario; todos los datos válidos permanecen intactos
          this.mostrarResultado(
            this.alertaRegistro,
            'error',
            cuerpo.mensaje || 'Verifique los datos ingresados e intente nuevamente.',
            tituloError
          );
          return;
        }

        // Registro exitoso (201) -> limpiar formulario y notificar a posibles suscriptores (Turno 5)
        this.formularioRegistro.reset();
        this.actualizarAyudaIdentificacion();
        this.limpiarErroresFormulario();
        this.mostrarResultado(
          this.alertaRegistro,
          'exito',
          cuerpo.mensaje || 'Docente registrado correctamente con estado Activo.',
          'Docente registrado'
        );

        if (cuerpo.docente) {
          this.actualizarResumenUltimoDocente(cuerpo.docente);
          window.dispatchEvent(
            new CustomEvent('sic:docente-registrado', {
              detail: { docente: cuerpo.docente },
            })
          );
        }
      } catch {
        this.mostrarResultado(
          this.alertaRegistro,
          'error',
          'No se pudo establecer comunicación con el servidor. Sus datos se conservan en el formulario; intente nuevamente.',
          'Error de conexión'
        );
      } finally {
        this.establecerCargaRegistro(false);
      }
    }

    // ==========================================================================
    // RF-33 / SCRUM-51 — Modal de confirmación explícita para eliminación lógica
    // ==========================================================================

    /**
     * Abre el diálogo modal de confirmación explícita (`confirmarEliminacion` de CU-03).
     * Expuesto globalmente como `window.abrirModalEliminarDocente(docente, opciones)`
     * para integrarse directamente en cada fila de la tabla del Turno 5 (Camila).
     *
     * @param {Object} docente Objeto docente (`numeroIdentificacion`, `nombres`, `apellidos`, `correo`, `areaConocimiento`, `tipoIdentificacion`, `estado`)
     * @param {Object} [opciones]
     * @param {(docenteActualizado: Object) => void} [opciones.onEliminado] Callback opcional tras baja exitosa
     */
    abrirModalEliminarDocente(docente, opciones = {}) {
      if (!docente || !docente.numeroIdentificacion) {
        this.mostrarResultado(
          this.alertaGeneral,
          'error',
          'No se pudo identificar al docente seleccionado para la baja lógica.',
          'Selección inválida'
        );
        return;
      }

      this.docentePendienteEliminar = { ...docente };
      this.opcionesModalEliminar = opciones && typeof opciones === 'object' ? opciones : {};
      this.limpiarAlerta(this.alertaModalEliminar);

      const nombreCompleto =
        docente.nombreCompleto ||
        `${docente.nombres || ''} ${docente.apellidos || ''}`.trim() ||
        'Docente seleccionado';
      const tipoLabel =
        docente.tipoIdentificacion === 'Cedula'
          ? 'Cédula'
          : docente.tipoIdentificacion || 'Identificación';

      this.modalEliminarNombre.textContent = nombreCompleto;
      this.modalEliminarIdentificacion.textContent = `${tipoLabel}: ${docente.numeroIdentificacion}`;
      this.modalEliminarCorreo.textContent = docente.correo || 'No registrado';
      this.modalEliminarArea.textContent = docente.areaConocimiento || 'No especificada';

      const yaInactivo = docente.estado === 'Inactivo';
      this.btnConfirmarEliminar.disabled = yaInactivo;
      this.btnConfirmarEliminar.textContent = yaInactivo
        ? 'Docente ya inactivo'
        : 'Confirmar eliminación lógica';

      if (yaInactivo) {
        this.mostrarResultado(
          this.alertaModalEliminar,
          'advertencia',
          'El docente ya fue eliminado lógicamente.',
          'Acción no disponible'
        );
      }

      this.modalEliminar.classList.remove('oculto');
      this.modalEliminar.setAttribute('aria-hidden', 'false');
      this.btnCancelarEliminar.focus();
    }

    cerrarModalEliminarDocente() {
      this.modalEliminar.classList.add('oculto');
      this.modalEliminar.setAttribute('aria-hidden', 'true');
      this.limpiarAlerta(this.alertaModalEliminar);
      this.docentePendienteEliminar = null;
      this.opcionesModalEliminar = {};
      this.eliminandoEnCurso = false;
    }

    establecerCargaEliminacion(cargando) {
      this.eliminandoEnCurso = cargando;
      this.btnConfirmarEliminar.disabled = cargando;
      this.btnCancelarEliminar.disabled = cargando;
      this.btnCerrarModalEliminar.disabled = cargando;
      this.btnConfirmarEliminar.textContent = cargando
        ? 'Procesando baja lógica...'
        : 'Confirmar eliminación lógica';
    }

    async confirmarEliminacionDocente() {
      if (!this.docentePendienteEliminar || !this.docentePendienteEliminar.numeroIdentificacion) {
        return;
      }

      const identificacion = this.docentePendienteEliminar.numeroIdentificacion;
      this.limpiarAlerta(this.alertaModalEliminar);
      this.establecerCargaEliminacion(true);

      try {
        const respuesta = await fetch(
          `/api/docentes/${encodeURIComponent(identificacion)}`,
          {
            method: 'DELETE',
            headers: this.obtenerEncabezadosAuth(),
          }
        );

        const cuerpo = await respuesta.json().catch(() => ({}));

        if (respuesta.status === 401) {
          this.cerrarModalEliminarDocente();
          this.mostrarResultado(
            this.alertaGeneral,
            'error',
            cuerpo.mensaje || 'Su sesión ha expirado. Inicie sesión nuevamente.',
            'Sesión no válida'
          );
          window.setTimeout(() => this.redirigirALogin(), 1200);
          return;
        }

        if (!respuesta.ok || !cuerpo.exito) {
          const tipoAlerta =
            cuerpo.codigo === 'DOCENTE_YA_INACTIVO' ? 'advertencia' : 'error';
          const titulo =
            cuerpo.codigo === 'DOCENTE_CON_ASIGNACIONES_VIGENTES'
              ? 'Eliminación bloqueada por asignaciones vigentes'
              : cuerpo.codigo === 'DOCENTE_YA_INACTIVO'
                ? 'Docente ya inactivo'
                : 'No fue posible eliminar al docente';

          this.mostrarResultado(
            this.alertaModalEliminar,
            tipoAlerta,
            cuerpo.mensaje || 'No fue posible aplicar la baja lógica.',
            titulo,
            cuerpo.asignacionesVigentes || []
          );
          return;
        }

        const docenteActualizado = cuerpo.docente || {
          ...this.docentePendienteEliminar,
          estado: 'Inactivo',
        };
        const callback = this.opcionesModalEliminar.onEliminado;

        if (
          this.ultimoDocenteRegistrado &&
          this.ultimoDocenteRegistrado.numeroIdentificacion ===
            docenteActualizado.numeroIdentificacion
        ) {
          this.actualizarResumenUltimoDocente(docenteActualizado);
        }

        this.cerrarModalEliminarDocente();
        this.mostrarResultado(
          this.alertaGeneral,
          'exito',
          cuerpo.mensaje || 'El docente fue dado de baja lógicamente (estado Inactivo).',
          'Baja lógica completada'
        );

        if (typeof callback === 'function') {
          callback(docenteActualizado);
        }

        window.dispatchEvent(
          new CustomEvent('sic:docente-eliminado', {
            detail: { docente: docenteActualizado },
          })
        );
      } catch {
        this.mostrarResultado(
          this.alertaModalEliminar,
          'error',
          'No se pudo establecer comunicación con el servidor. El docente conserva su estado Activo.',
          'Error de conexión'
        );
      } finally {
        this.establecerCargaEliminacion(false);
      }
    }

    vincularEventos() {
      this.campos.tipoIdentificacion.addEventListener('change', () => {
        this.actualizarAyudaIdentificacion();
        this.marcarErrorCampo('tipoIdentificacion', '');
        this.marcarErrorCampo('numeroIdentificacion', '');
      });

      Object.keys(this.campos).forEach((clave) => {
        if (clave === 'tipoIdentificacion') return;
        this.campos[clave].addEventListener('input', () => {
          if (this.campos[clave].classList.contains('campo-invalido')) {
            this.marcarErrorCampo(clave, '');
          }
        });
      });

      this.btnLimpiar.addEventListener('click', () => {
        this.formularioRegistro.reset();
        this.actualizarAyudaIdentificacion();
        this.limpiarErroresFormulario();
        this.limpiarAlerta(this.alertaRegistro);
      });

      this.formularioRegistro.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        await this.enviarRegistroDocente();
      });

      this.btnEliminarUltimo.addEventListener('click', () => {
        if (this.ultimoDocenteRegistrado) {
          this.abrirModalEliminarDocente(this.ultimoDocenteRegistrado);
        }
      });

      this.btnCerrarModalEliminar.addEventListener('click', () => {
        this.cerrarModalEliminarDocente();
      });

      this.btnCancelarEliminar.addEventListener('click', () => {
        this.cerrarModalEliminarDocente();
      });

      this.btnConfirmarEliminar.addEventListener('click', async () => {
        await this.confirmarEliminacionDocente();
      });

      this.modalEliminar.addEventListener('click', (evento) => {
        if (evento.target === this.modalEliminar && !this.eliminandoEnCurso) {
          this.cerrarModalEliminarDocente();
        }
      });

      document.addEventListener('keydown', (evento) => {
        if (
          evento.key === 'Escape' &&
          !this.modalEliminar.classList.contains('oculto') &&
          !this.eliminandoEnCurso
        ) {
          this.cerrarModalEliminarDocente();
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
            // Limpiar sesión local incluso si falla la petición
          }
        }
        this.redirigirALogin();
      });
    }

    async inicializar() {
      const sesionLocal = this.obtenerSesionLocal();
      if (!sesionLocal || !sesionLocal.idSesion) {
        this.redirigirALogin();
        return;
      }

      if (sesionLocal.restringidaCambioPassword) {
        window.location.replace('/cambiar-password.html');
        return;
      }

      let sesionVigente = sesionLocal;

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
            sesionVigente = datos.sesion;
            sessionStorage.setItem(CLAVE_SESION_STORAGE, JSON.stringify(sesionVigente));
          }
        }
      } catch {
        // Si hay error momentáneo de red, se mantiene la sesión verificada en login
      }

      if (sesionVigente.restringidaCambioPassword) {
        window.location.replace('/cambiar-password.html');
        return;
      }

      const autorizado =
        sesionVigente.perfil === 'Jefa Académica' ||
        (Array.isArray(sesionVigente.permisos) &&
          sesionVigente.permisos.some((p) => p.modulo === 'docentes'));

      if (!autorizado) {
        this.mostrarResultado(
          this.alertaGeneral,
          'error',
          'Su perfil no está autorizado para acceder al módulo de Gestión de Docentes. Redirigiendo al panel principal...',
          'Acceso denegado'
        );
        window.setTimeout(() => window.location.replace('/panel.html'), 1400);
        return;
      }

      this.sesionActiva = sesionVigente;
      this.spanCorreo.textContent = sesionVigente.usuarioCorreo || '';
      this.spanPerfil.textContent = sesionVigente.perfil || 'Jefa Académica';

      this.actualizarAyudaIdentificacion();
      this.vincularEventos();
    }
  }

  const pantalla = new PantallaGestionDocentes();

  // Exposición global/modular para Turno 5 (Camila) y Turno 6 (Steven)
  window.abrirModalEliminarDocente = (docente, opciones) =>
    pantalla.abrirModalEliminarDocente(docente, opciones);
  window.cerrarModalEliminarDocente = () => pantalla.cerrarModalEliminarDocente();
  window.SICDocentes = {
    pantalla,
    abrirModalEliminarDocente: (docente, opciones) =>
      pantalla.abrirModalEliminarDocente(docente, opciones),
    cerrarModalEliminarDocente: () => pantalla.cerrarModalEliminarDocente(),
    obtenerEncabezadosAuth: () => pantalla.obtenerEncabezadosAuth(),
    validarCedulaEcuatoriana: validarCedulaEcuatorianaCliente,
  };

  pantalla.inicializar();
})();
