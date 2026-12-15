/**
 * PantallaGestionDocentes (Boundary — CU-03 / Sprint 2)
 * Implementa en Turno 4 (Andrés Cárdenas):
 *  - SCRUM-39 / RF-06-1: Captura, validación en cliente (FMT-03 y FMT-05 con dígito verificador
 *    de cédula ecuatoriana) y registro de docentes vía `POST /api/docentes`, conservando todos
 *    los datos válidos en pantalla ante errores (RNF-02).
 *  - SCRUM-51 / RF-33-1: Diálogo/modal de confirmación explícita para eliminación lógica vía
 *    `DELETE /api/docentes/:identificacion`, exponiendo `window.abrirModalEliminarDocente(docente)`.
 * Implementa en Turno 5 (Camila Bohórquez — SCRUM-13 / RF-07):
 *  - SCRUM-43 / RF-07-1: Filtros de búsqueda (identificación, nombres/apellidos/área y estado),
 *    tabla responsiva con acciones por fila (Ver detalle, Editar -> `window.abrirModalEditarDocente?.(docente)`,
 *    Dar de baja -> `window.abrirModalEliminarDocente(docente)`) y refresco automático tras RF-06 y RF-33.
 *  - SCRUM-45 / RF-07-3: Modal de detalle completo del docente (`GET /api/docentes/:identificacion`)
 *    con manejo seguro de errores de recuperación y opción de reintento (CA-04 / CA-05).
 * Implementa en Turno 6 (Steven Benalcázar — SCRUM-14 / RF-32):
 *  - SCRUM-47 / RF-32-1: Modal/formulario de edición (`window.abrirModalEditarDocente(docente)`) con
 *    precarga de datos, campos inmutables en modo solo lectura (`readonly`/`disabled`), validación
 *    FMT-03/FMT-05 conservando cambios válidos ante error (RNF-02), detección de "No existen cambios
 *    para guardar." vía `PUT /api/docentes/:identificacion` y refresco automático de la tabla RF-07.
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

      // Sección de consulta y listado RF-07 (Turno 5 — Camila Bohórquez)
      this.docenteDetalleActual = null;
      this.identificacionDetalleSolicitada = '';
      this.consultaEnCurso = false;
      this.detalleEnCurso = false;

      this.formFiltros = document.getElementById('form-filtros-docentes');
      this.alertaConsulta = document.getElementById('alerta-consulta-docentes');
      this.btnBuscarDocentes = document.getElementById('btn-buscar-docentes');
      this.btnLimpiarFiltros = document.getElementById('btn-limpiar-filtros');
      this.btnReintentarConsulta = document.getElementById('btn-reintentar-consulta');
      this.textoResumenDocentes = document.getElementById('texto-resumen-docentes');
      this.envolturaTabla = document.getElementById('envoltura-tabla-docentes');
      this.cuerpoTabla = document.getElementById('cuerpo-tabla-docentes');
      this.estadoVacio = document.getElementById('estado-vacio-docentes');
      this.tituloEstadoVacio = document.getElementById('titulo-estado-vacio');
      this.textoEstadoVacio = document.getElementById('texto-estado-vacio');
      this.btnLimpiarDesdeVacio = document.getElementById('btn-limpiar-desde-vacio');

      this.camposFiltro = {
        identificacion: document.getElementById('filtro-identificacion'),
        busqueda: document.getElementById('filtro-busqueda'),
        estado: document.getElementById('filtro-estado'),
      };
      this.erroresFiltro = {
        identificacion: document.getElementById('error-filtro-identificacion'),
        busqueda: document.getElementById('error-filtro-busqueda'),
        estado: document.getElementById('error-filtro-estado'),
      };

      // Modal de detalle del docente RF-07 (SCRUM-45)
      this.modalDetalle = document.getElementById('modal-detalle-docente');
      this.alertaModalDetalle = document.getElementById('alerta-modal-detalle');
      this.estadoCargaDetalle = document.getElementById('estado-carga-detalle');
      this.contenidoDetalle = document.getElementById('contenido-detalle-docente');
      this.detalleTipoId = document.getElementById('detalle-tipo-identificacion');
      this.detalleNumeroId = document.getElementById('detalle-numero-identificacion');
      this.detalleNombres = document.getElementById('detalle-nombres');
      this.detalleApellidos = document.getElementById('detalle-apellidos');
      this.detalleCorreo = document.getElementById('detalle-correo');
      this.detalleTelefono = document.getElementById('detalle-telefono');
      this.detalleArea = document.getElementById('detalle-area-conocimiento');
      this.detalleEstado = document.getElementById('detalle-estado');
      this.listaAsignacionesDetalle = document.getElementById('lista-asignaciones-detalle');
      this.textoSinAsignaciones = document.getElementById('texto-sin-asignaciones');
      this.btnCerrarModalDetalle = document.getElementById('btn-cerrar-modal-detalle');
      this.btnCerrarDetallePie = document.getElementById('btn-cerrar-detalle-pie');
      this.btnReintentarDetalle = document.getElementById('btn-reintentar-detalle');
      this.btnDetalleEditar = document.getElementById('btn-detalle-editar');
      this.btnDetalleEliminar = document.getElementById('btn-detalle-eliminar');

      // Modal de edición de docente RF-32 (Turno 6 — Steven Benalcázar / SCRUM-47)
      this.docenteEnEdicion = null;
      this.opcionesModalEditar = {};
      this.actualizandoEnCurso = false;

      this.modalEditar = document.getElementById('modal-editar-docente');
      this.formEditar = document.getElementById('form-editar-docente');
      this.alertaModalEditar = document.getElementById('alerta-modal-editar');
      this.btnCerrarModalEditar = document.getElementById('btn-cerrar-modal-editar');
      this.btnCancelarEditar = document.getElementById('btn-cancelar-editar-docente');
      this.btnGuardarEditar = document.getElementById('btn-guardar-editar-docente');

      this.camposEditarInmutables = {
        tipoIdentificacion: document.getElementById('editar-tipo-identificacion'),
        numeroIdentificacion: document.getElementById('editar-numero-identificacion'),
        estado: document.getElementById('editar-estado'),
      };

      this.camposEditar = {
        nombres: document.getElementById('editar-nombres'),
        apellidos: document.getElementById('editar-apellidos'),
        correo: document.getElementById('editar-correo'),
        telefono: document.getElementById('editar-telefono'),
        areaConocimiento: document.getElementById('editar-area-conocimiento'),
      };

      this.erroresEditar = {
        nombres: document.getElementById('error-editar-nombres'),
        apellidos: document.getElementById('error-editar-apellidos'),
        correo: document.getElementById('error-editar-correo'),
        telefono: document.getElementById('error-editar-telefono'),
        areaConocimiento: document.getElementById('error-editar-areaConocimiento'),
      };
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

    // ==========================================================================
    // RF-07 / SCRUM-13 — Consulta, filtros y detalle de docentes (Turno 5)
    // ==========================================================================

    marcarErrorFiltro(nombreCampo, mensaje) {
      const input = this.camposFiltro[nombreCampo];
      const span = this.erroresFiltro[nombreCampo];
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

    limpiarErroresFiltros() {
      Object.keys(this.camposFiltro).forEach((clave) => this.marcarErrorFiltro(clave, ''));
    }

    /**
     * Captura y valida localmente los criterios de búsqueda (`capturarCriterios` de CU-03).
     * Conserva los demás criterios válidos ante cualquier corrección requerida (RNF-02).
     * @returns {{ identificacion: string, busqueda: string, estado: string }|null}
     */
    capturarCriterios() {
      this.limpiarErroresFiltros();
      this.limpiarAlerta(this.alertaConsulta);

      const identificacion = this.camposFiltro.identificacion
        ? this.camposFiltro.identificacion.value.trim()
        : '';
      const busqueda = this.camposFiltro.busqueda
        ? this.camposFiltro.busqueda.value.trim().replace(/\s+/g, ' ')
        : '';
      const estado = this.camposFiltro.estado ? this.camposFiltro.estado.value.trim() : '';

      let hayError = false;

      if (identificacion.length > 20) {
        this.marcarErrorFiltro(
          'identificacion',
          'El número de identificación no puede superar los 20 caracteres.'
        );
        hayError = true;
      }

      if (busqueda.length > 120) {
        this.marcarErrorFiltro(
          'busqueda',
          'El texto de búsqueda no puede superar los 120 caracteres.'
        );
        hayError = true;
      }

      if (estado && !['Activo', 'Inactivo'].includes(estado)) {
        this.marcarErrorFiltro(
          'estado',
          'El estado seleccionado no es válido. Seleccione Activo, Inactivo o Todos.'
        );
        hayError = true;
      }

      if (hayError) {
        this.mostrarResultado(
          this.alertaConsulta,
          'error',
          'Corrija los criterios marcados. Los demás criterios válidos se conservan.',
          'Criterios de búsqueda inválidos'
        );
        return null;
      }

      return { identificacion, busqueda, estado };
    }

    establecerCargaConsulta(cargando) {
      this.consultaEnCurso = cargando;
      if (this.btnBuscarDocentes) {
        this.btnBuscarDocentes.disabled = cargando;
        this.btnBuscarDocentes.textContent = cargando ? 'Buscando...' : 'Buscar docentes';
      }
      if (this.btnLimpiarFiltros) {
        this.btnLimpiarFiltros.disabled = cargando;
      }
      if (cargando && this.textoResumenDocentes) {
        this.textoResumenDocentes.textContent = 'Consultando docentes...';
      }
    }

    invocarEdicionDocente(docente) {
      if (typeof window.abrirModalEditarDocente === 'function') {
        window.abrirModalEditarDocente(docente);
        return;
      }
      this.mostrarResultado(
        this.alertaConsulta,
        'info',
        'La edición de datos del docente (RF-32) se habilitará en la integración del Turno 6.',
        'Acción disponible próximamente'
      );
    }

    /**
     * Renderiza la tabla responsiva de docentes (`mostrarListado` de CU-03 / SCRUM-43).
     * Conecta Ver detalle (RF-07), Editar (hook Turno 6) y Dar de baja (`abrirModalEliminarDocente` RF-33).
     * @param {Array<Object>} docentes
     * @param {{ tieneFiltros?: boolean, mensaje?: string }} [metadatos]
     */
    mostrarListado(docentes, metadatos = {}) {
      if (!this.cuerpoTabla) return;
      this.cuerpoTabla.textContent = '';

      const lista = Array.isArray(docentes) ? docentes : [];
      const tieneFiltros = Boolean(metadatos.tieneFiltros);

      if (this.btnReintentarConsulta) {
        this.btnReintentarConsulta.classList.add('oculto');
      }

      if (lista.length === 0) {
        this.envolturaTabla.classList.add('oculto');
        this.estadoVacio.classList.remove('oculto');
        this.tituloEstadoVacio.textContent = tieneFiltros
          ? 'Sin coincidencias'
          : 'Sin docentes registrados';
        this.textoEstadoVacio.textContent =
          metadatos.mensaje ||
          (tieneFiltros
            ? 'No existen docentes que coincidan con los criterios ingresados.'
            : 'Aún no existen docentes registrados en el sistema.');
        if (this.btnLimpiarDesdeVacio) {
          this.btnLimpiarDesdeVacio.classList.toggle('oculto', !tieneFiltros);
        }
        this.textoResumenDocentes.textContent = '0 docentes encontrados.';
        return;
      }

      this.estadoVacio.classList.add('oculto');
      this.envolturaTabla.classList.remove('oculto');
      this.textoResumenDocentes.textContent =
        lista.length === 1
          ? 'Mostrando 1 docente.'
          : `Mostrando ${lista.length} docentes.`;

      lista.forEach((docente) => {
        const fila = document.createElement('tr');
        const esActivo = docente.estado === 'Activo';
        const tipoEtiqueta =
          docente.tipoIdentificacion === 'Cedula'
            ? 'Cédula'
            : docente.tipoIdentificacion || 'Identificación';
        const nombreCompleto =
          docente.nombreCompleto || `${docente.nombres || ''} ${docente.apellidos || ''}`.trim();

        // Columna 1: Identificación
        const tdId = document.createElement('td');
        const spanNum = document.createElement('span');
        spanNum.className = 'celda-id-principal';
        spanNum.textContent = docente.numeroIdentificacion || '—';
        const spanTipo = document.createElement('span');
        spanTipo.className = 'celda-id-tipo';
        spanTipo.textContent = tipoEtiqueta;
        tdId.appendChild(spanNum);
        tdId.appendChild(spanTipo);

        // Columna 2: Nombre completo
        const tdNombre = document.createElement('td');
        tdNombre.textContent = nombreCompleto || '—';

        // Columna 3: Correo
        const tdCorreo = document.createElement('td');
        tdCorreo.className = 'celda-correo';
        tdCorreo.textContent = docente.correo || '—';

        // Columna 4: Área de conocimiento
        const tdArea = document.createElement('td');
        tdArea.textContent = docente.areaConocimiento || '—';

        // Columna 5: Estado
        const tdEstado = document.createElement('td');
        const badgeEstado = document.createElement('span');
        badgeEstado.className = `insignia-estado ${esActivo ? 'insignia-activo' : 'insignia-inactivo'}`;
        badgeEstado.textContent = docente.estado || 'Activo';
        tdEstado.appendChild(badgeEstado);

        // Columna 6: Acciones (Ver detalle, Editar, Dar de baja)
        const tdAcciones = document.createElement('td');
        const contenedorAcciones = document.createElement('div');
        contenedorAcciones.className = 'acciones-fila-docente';

        const btnDetalle = document.createElement('button');
        btnDetalle.type = 'button';
        btnDetalle.className = 'btn btn-secundario btn-tabla';
        btnDetalle.textContent = 'Ver detalle';
        btnDetalle.addEventListener('click', () => {
          this.verDetalleDocente(docente.numeroIdentificacion);
        });

        const btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'btn btn-secundario btn-tabla';
        btnEditar.textContent = 'Editar';
        btnEditar.addEventListener('click', () => {
          this.invocarEdicionDocente(docente);
        });

        const btnBaja = document.createElement('button');
        btnBaja.type = 'button';
        btnBaja.className = 'btn btn-peligro-secundario btn-tabla';
        btnBaja.textContent = esActivo ? 'Dar de baja' : 'Inactivo';
        btnBaja.disabled = !esActivo;
        if (esActivo) {
          btnBaja.addEventListener('click', () => {
            window.abrirModalEliminarDocente(docente);
          });
        } else {
          btnBaja.title = 'El docente ya se encuentra en estado Inactivo.';
        }

        contenedorAcciones.appendChild(btnDetalle);
        contenedorAcciones.appendChild(btnEditar);
        contenedorAcciones.appendChild(btnBaja);
        tdAcciones.appendChild(contenedorAcciones);

        fila.appendChild(tdId);
        fila.appendChild(tdNombre);
        fila.appendChild(tdCorreo);
        fila.appendChild(tdArea);
        fila.appendChild(tdEstado);
        fila.appendChild(tdAcciones);
        this.cuerpoTabla.appendChild(fila);
      });
    }

    /**
     * Consulta docentes en el backend vía `GET /api/docentes?identificacion=&busqueda=&estado=`
     * (RF-07 / SCRUM-44 / CA-01, CA-02, CA-03, CA-05).
     */
    async consultarDocentes() {
      const criterios = this.capturarCriterios();
      if (!criterios) {
        return;
      }

      const params = new URLSearchParams();
      if (criterios.identificacion) params.set('identificacion', criterios.identificacion);
      if (criterios.busqueda) params.set('busqueda', criterios.busqueda);
      if (criterios.estado) params.set('estado', criterios.estado);

      const queryString = params.toString();
      const url = queryString ? `/api/docentes?${queryString}` : '/api/docentes';
      const tieneFiltros = Boolean(
        criterios.identificacion || criterios.busqueda || criterios.estado
      );

      this.establecerCargaConsulta(true);
      try {
        const respuesta = await fetch(url, {
          method: 'GET',
          headers: this.obtenerEncabezadosAuth(),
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
              this.marcarErrorFiltro(campo, mensaje);
            });
          }

          // CA-05: Ante error de recuperación, limpiar tabla para no mostrar datos desactualizados
          if (respuesta.status >= 500) {
            this.cuerpoTabla.textContent = '';
            this.envolturaTabla.classList.add('oculto');
            this.estadoVacio.classList.add('oculto');
            this.textoResumenDocentes.textContent = 'No fue posible recuperar el listado.';
            if (this.btnReintentarConsulta) {
              this.btnReintentarConsulta.classList.remove('oculto');
            }
          }

          this.mostrarResultado(
            this.alertaConsulta,
            'error',
            cuerpo.mensaje ||
              'No fue posible recuperar el listado de docentes. Intente nuevamente.',
            respuesta.status >= 500 ? 'Error de recuperación' : 'Criterios inválidos'
          );
          return;
        }

        this.mostrarListado(cuerpo.docentes || [], {
          tieneFiltros,
          mensaje: cuerpo.mensaje,
        });
      } catch {
        // CA-05: No mostrar datos incompletos ni desactualizados ante fallo de red
        this.cuerpoTabla.textContent = '';
        this.envolturaTabla.classList.add('oculto');
        this.estadoVacio.classList.add('oculto');
        this.textoResumenDocentes.textContent = 'No fue posible recuperar el listado.';
        if (this.btnReintentarConsulta) {
          this.btnReintentarConsulta.classList.remove('oculto');
        }
        this.mostrarResultado(
          this.alertaConsulta,
          'error',
          'No se pudo establecer comunicación con el servidor para consultar los docentes. Intente nuevamente.',
          'Error de conexión'
        );
      } finally {
        this.establecerCargaConsulta(false);
      }
    }

    limpiarFiltrosConsulta() {
      if (this.formFiltros) {
        this.formFiltros.reset();
      }
      this.limpiarErroresFiltros();
      this.limpiarAlerta(this.alertaConsulta);
      this.consultarDocentes();
    }

    /**
     * Limpia y oculta los datos previos del modal de detalle para evitar datos desactualizados (CA-05).
     */
    limpiarContenidoDetalle() {
      this.docenteDetalleActual = null;
      if (this.contenidoDetalle) this.contenidoDetalle.classList.add('oculto');
      if (this.btnDetalleEditar) this.btnDetalleEditar.classList.add('oculto');
      if (this.btnDetalleEliminar) this.btnDetalleEliminar.classList.add('oculto');
      if (this.btnReintentarDetalle) this.btnReintentarDetalle.classList.add('oculto');
      if (this.listaAsignacionesDetalle) this.listaAsignacionesDetalle.textContent = '';
      if (this.textoSinAsignaciones) this.textoSinAsignaciones.classList.add('oculto');
    }

    /**
     * Renderiza el detalle completo de un docente en el modal (`mostrarDetalle` de CU-03 / SCRUM-45).
     * @param {Object} docente
     * @param {Array<Object>} asignaciones
     */
    mostrarDetalle(docente, asignaciones = []) {
      this.docenteDetalleActual = { ...docente };
      const tipoLabel =
        docente.tipoIdentificacion === 'Cedula'
          ? 'Cédula de ciudadanía'
          : docente.tipoIdentificacion || 'No especificado';
      const esActivo = docente.estado === 'Activo';

      this.detalleTipoId.textContent = tipoLabel;
      this.detalleNumeroId.textContent = docente.numeroIdentificacion || '—';
      this.detalleNombres.textContent = docente.nombres || '—';
      this.detalleApellidos.textContent = docente.apellidos || '—';
      this.detalleCorreo.textContent = docente.correo || '—';
      this.detalleTelefono.textContent = docente.telefono || 'No registrado';
      this.detalleArea.textContent = docente.areaConocimiento || '—';

      this.detalleEstado.textContent = docente.estado || 'Activo';
      this.detalleEstado.className = `insignia-estado ${esActivo ? 'insignia-activo' : 'insignia-inactivo'}`;

      this.listaAsignacionesDetalle.textContent = '';
      const lista = Array.isArray(asignaciones) ? asignaciones : [];
      if (lista.length === 0) {
        this.textoSinAsignaciones.classList.remove('oculto');
      } else {
        this.textoSinAsignaciones.classList.add('oculto');
        lista.forEach((asig) => {
          const li = document.createElement('li');
          li.className = 'item-asignacion-detalle';

          const bloqueCurso = document.createElement('div');
          const tituloCurso = document.createElement('span');
          tituloCurso.className = 'asignacion-curso-titulo';
          tituloCurso.textContent = asig.curso || 'Curso sin nombre';
          const fechaCurso = document.createElement('span');
          fechaCurso.className = 'asignacion-curso-fecha';
          fechaCurso.textContent = asig.fechaAsignacion
            ? `Fecha de asignación: ${asig.fechaAsignacion}`
            : 'Fecha de asignación no registrada';
          bloqueCurso.appendChild(tituloCurso);
          bloqueCurso.appendChild(fechaCurso);

          const badgeAsig = document.createElement('span');
          badgeAsig.className = `insignia-estado ${asig.vigente ? 'insignia-activo' : 'insignia-inactivo'}`;
          badgeAsig.textContent = asig.etiquetaEstado || asig.estado || 'Finalizado';

          li.appendChild(bloqueCurso);
          li.appendChild(badgeAsig);
          this.listaAsignacionesDetalle.appendChild(li);
        });
      }

      this.contenidoDetalle.classList.remove('oculto');
      this.btnDetalleEditar.classList.remove('oculto');
      this.btnDetalleEliminar.classList.toggle('oculto', !esActivo);
    }

    /**
     * Solicita el detalle del docente vía `GET /api/docentes/:identificacion` (RF-07 / SCRUM-45).
     * Ante error de recuperación no muestra datos parciales ni desactualizados y permite reintentar (CA-05).
     * @param {string} identificacion
     */
    async verDetalleDocente(identificacion) {
      if (!identificacion || !this.modalDetalle) return;

      this.identificacionDetalleSolicitada = String(identificacion).trim();
      this.limpiarContenidoDetalle();
      this.limpiarAlerta(this.alertaModalDetalle);

      this.modalDetalle.classList.remove('oculto');
      this.modalDetalle.setAttribute('aria-hidden', 'false');
      this.estadoCargaDetalle.classList.remove('oculto');
      this.detalleEnCurso = true;

      try {
        const respuesta = await fetch(
          `/api/docentes/${encodeURIComponent(this.identificacionDetalleSolicitada)}`,
          {
            method: 'GET',
            headers: this.obtenerEncabezadosAuth(),
          }
        );

        const cuerpo = await respuesta.json().catch(() => ({}));

        if (respuesta.status === 401) {
          this.cerrarModalDetalleDocente();
          this.mostrarResultado(
            this.alertaGeneral,
            'error',
            cuerpo.mensaje || 'Su sesión ha expirado. Inicie sesión nuevamente.',
            'Sesión no válida'
          );
          window.setTimeout(() => this.redirigirALogin(), 1200);
          return;
        }

        if (!respuesta.ok || !cuerpo.exito || !cuerpo.docente) {
          this.limpiarContenidoDetalle();
          if (this.btnReintentarDetalle && respuesta.status >= 500) {
            this.btnReintentarDetalle.classList.remove('oculto');
          }
          this.mostrarResultado(
            this.alertaModalDetalle,
            'error',
            cuerpo.mensaje ||
              'No fue posible recuperar la información detallada del docente. Intente nuevamente.',
            respuesta.status === 404 ? 'Docente no encontrado' : 'Error al recuperar detalle'
          );
          return;
        }

        this.mostrarDetalle(cuerpo.docente, cuerpo.asignaciones || []);
      } catch {
        this.limpiarContenidoDetalle();
        if (this.btnReintentarDetalle) {
          this.btnReintentarDetalle.classList.remove('oculto');
        }
        this.mostrarResultado(
          this.alertaModalDetalle,
          'error',
          'No se pudo establecer comunicación con el servidor para recuperar el detalle del docente. Intente nuevamente.',
          'Error de conexión'
        );
      } finally {
        this.detalleEnCurso = false;
        this.estadoCargaDetalle.classList.add('oculto');
      }
    }

    cerrarModalDetalleDocente() {
      if (!this.modalDetalle) return;
      this.modalDetalle.classList.add('oculto');
      this.modalDetalle.setAttribute('aria-hidden', 'true');
      this.limpiarAlerta(this.alertaModalDetalle);
      this.limpiarContenidoDetalle();
      this.identificacionDetalleSolicitada = '';
      this.detalleEnCurso = false;
    }

    // ==========================================================================
    // RF-32 / SCRUM-14 / SCRUM-47 — Modal de edición de docente (Turno 6)
    // ==========================================================================

    marcarErrorEditar(nombreCampo, mensaje) {
      const input = this.camposEditar[nombreCampo];
      const span = this.erroresEditar[nombreCampo];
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

    limpiarErroresEdicion() {
      Object.keys(this.camposEditar).forEach((clave) => this.marcarErrorEditar(clave, ''));
    }

    establecerCargaEdicion(cargando) {
      this.actualizandoEnCurso = cargando;
      if (this.btnGuardarEditar) {
        this.btnGuardarEditar.disabled = cargando;
        this.btnGuardarEditar.textContent = cargando ? 'Guardando cambios...' : 'Guardar cambios';
      }
      if (this.btnCancelarEditar) {
        this.btnCancelarEditar.disabled = cargando;
      }
      if (this.btnCerrarModalEditar) {
        this.btnCerrarModalEditar.disabled = cargando;
      }
    }

    /**
     * Abre el modal de actualización de datos del docente (`RF-32 / SCRUM-47`).
     * Expuesto globalmente como `window.abrirModalEditarDocente(docente, opciones)`.
     * Precarga los datos actuales y bloquea visualmente tipo de identificación,
     * número de identificación y estado en modo solo lectura (`readonly` / `disabled`).
     *
     * @param {Object} docente
     * @param {Object} [opciones]
     * @param {(docenteActualizado: Object) => void} [opciones.onActualizado]
     */
    abrirModalEditarDocente(docente, opciones = {}) {
      if (!docente || !docente.numeroIdentificacion || !this.modalEditar) {
        this.mostrarResultado(
          this.alertaGeneral,
          'error',
          'No se pudo identificar al docente seleccionado para edición.',
          'Selección inválida'
        );
        return;
      }

      this.docenteEnEdicion = { ...docente };
      this.opcionesModalEditar = opciones && typeof opciones === 'object' ? opciones : {};
      this.limpiarErroresEdicion();
      this.limpiarAlerta(this.alertaModalEditar);

      const tipoLabel =
        docente.tipoIdentificacion === 'Cedula'
          ? 'Cédula de ciudadanía'
          : docente.tipoIdentificacion || 'No especificado';

      // Campos inmutables en modo solo lectura (`readonly` / `disabled`)
      if (this.camposEditarInmutables.tipoIdentificacion) {
        this.camposEditarInmutables.tipoIdentificacion.value = tipoLabel;
      }
      if (this.camposEditarInmutables.numeroIdentificacion) {
        this.camposEditarInmutables.numeroIdentificacion.value = docente.numeroIdentificacion || '';
      }
      if (this.camposEditarInmutables.estado) {
        this.camposEditarInmutables.estado.value = docente.estado || 'Activo';
      }

      // Campos editables precargados con los valores actuales del docente
      this.camposEditar.nombres.value = docente.nombres || '';
      this.camposEditar.apellidos.value = docente.apellidos || '';
      this.camposEditar.correo.value = docente.correo || '';
      this.camposEditar.telefono.value = docente.telefono || '';
      this.camposEditar.areaConocimiento.value = docente.areaConocimiento || '';

      this.modalEditar.classList.remove('oculto');
      this.modalEditar.setAttribute('aria-hidden', 'false');
      this.camposEditar.nombres.focus();
    }

    cerrarModalEditarDocente() {
      if (!this.modalEditar) return;
      this.modalEditar.classList.add('oculto');
      this.modalEditar.setAttribute('aria-hidden', 'true');
      this.limpiarAlerta(this.alertaModalEditar);
      this.limpiarErroresEdicion();
      this.docenteEnEdicion = null;
      this.opcionesModalEditar = {};
      this.actualizandoEnCurso = false;
    }

    /**
     * Captura y valida localmente los campos editables (`FMT-03` y `FMT-05`).
     * Conserva todos los cambios válidos ingresados en pantalla ante cualquier error (`RNF-02`).
     * @returns {Object|null}
     */
    capturarDatosEdicion() {
      this.limpiarErroresEdicion();
      this.limpiarAlerta(this.alertaModalEditar);

      const nombres = this.camposEditar.nombres.value.trim().replace(/\s+/g, ' ');
      const apellidos = this.camposEditar.apellidos.value.trim().replace(/\s+/g, ' ');
      const correo = this.camposEditar.correo.value.trim().toLowerCase();
      const telefono = this.camposEditar.telefono.value.trim();
      const areaConocimiento = this.camposEditar.areaConocimiento.value.trim().replace(/\s+/g, ' ');

      let hayError = false;
      let primerCampoInvalido = null;

      const registrarError = (clave, mensaje) => {
        this.marcarErrorEditar(clave, mensaje);
        hayError = true;
        if (!primerCampoInvalido) {
          primerCampoInvalido = this.camposEditar[clave];
        }
      };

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
          this.alertaModalEditar,
          'error',
          'Revise los campos resaltados. Se conservaron todos los demás cambios válidos.',
          'Validación requerida'
        );
        if (primerCampoInvalido) {
          primerCampoInvalido.focus();
        }
        return null;
      }

      // Envía únicamente los 5 campos permitidos (identificación y estado permanecen protegidos)
      return {
        nombres,
        apellidos,
        correo,
        telefono: telefono || null,
        areaConocimiento,
      };
    }

    /**
     * Envía la actualización vía `PUT /api/docentes/:identificacion` (RF-32 / SCRUM-47..49).
     * Conserva los datos en el formulario ante errores (`RNF-02`), maneja el caso alternativo
     * "No existen cambios para guardar." y refresca la tabla de RF-07 tras guardar con éxito.
     */
    async enviarActualizacionDocente() {
      if (!this.docenteEnEdicion || !this.docenteEnEdicion.numeroIdentificacion) {
        return;
      }

      const datosEditables = this.capturarDatosEdicion();
      if (!datosEditables) {
        return;
      }

      const identificacion = this.docenteEnEdicion.numeroIdentificacion;
      this.establecerCargaEdicion(true);

      try {
        const respuesta = await fetch(
          `/api/docentes/${encodeURIComponent(identificacion)}`,
          {
            method: 'PUT',
            headers: this.obtenerEncabezadosAuth(),
            body: JSON.stringify(datosEditables),
          }
        );

        const cuerpo = await respuesta.json().catch(() => ({}));

        if (respuesta.status === 401) {
          this.cerrarModalEditarDocente();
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
              this.marcarErrorEditar(campo, mensaje);
            });
          }

          const tituloError =
            respuesta.status === 409
              ? 'Correo electrónico duplicado'
              : cuerpo.codigo === 'MODIFICACION_CAMPOS_INMUTABLES'
                ? 'Modificación no permitida'
                : respuesta.status >= 500
                  ? 'Error de almacenamiento'
                  : 'No fue posible actualizar al docente';

          // RNF-02: NO se limpian los campos; se conservan todos los cambios válidos
          this.mostrarResultado(
            this.alertaModalEditar,
            'error',
            cuerpo.mensaje || 'Verifique los datos ingresados e intente nuevamente.',
            tituloError
          );
          return;
        }

        // Caso alternativo SCRUM-49 / CA-04: No existen cambios para guardar
        if (cuerpo.sinCambios || cuerpo.codigo === 'SIN_CAMBIOS_DOCENTE') {
          this.mostrarResultado(
            this.alertaModalEditar,
            'info',
            cuerpo.mensaje || 'No existen cambios para guardar.',
            'Sin cambios detectados'
          );
          return;
        }

        const docenteActualizado = cuerpo.docente || {
          ...this.docenteEnEdicion,
          ...datosEditables,
        };
        const callback = this.opcionesModalEditar.onActualizado;

        if (
          this.ultimoDocenteRegistrado &&
          this.ultimoDocenteRegistrado.numeroIdentificacion ===
            docenteActualizado.numeroIdentificacion
        ) {
          this.actualizarResumenUltimoDocente(docenteActualizado);
        }

        this.cerrarModalEditarDocente();
        this.mostrarResultado(
          this.alertaGeneral,
          'exito',
          cuerpo.mensaje || 'Información del docente actualizada correctamente.',
          'Docente actualizado'
        );

        if (typeof callback === 'function') {
          callback(docenteActualizado);
        }

        window.dispatchEvent(
          new CustomEvent('sic:docente-actualizado', {
            detail: { docente: docenteActualizado },
          })
        );
      } catch {
        this.mostrarResultado(
          this.alertaModalEditar,
          'error',
          'No se pudo establecer comunicación con el servidor. Sus cambios se conservan en pantalla; intente nuevamente.',
          'Error de conexión'
        );
      } finally {
        this.establecerCargaEdicion(false);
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
        if (evento.key !== 'Escape') return;
        if (
          this.modalEliminar &&
          !this.modalEliminar.classList.contains('oculto') &&
          !this.eliminandoEnCurso
        ) {
          this.cerrarModalEliminarDocente();
          return;
        }
        if (
          this.modalEditar &&
          !this.modalEditar.classList.contains('oculto') &&
          !this.actualizandoEnCurso
        ) {
          this.cerrarModalEditarDocente();
          return;
        }
        if (
          this.modalDetalle &&
          !this.modalDetalle.classList.contains('oculto') &&
          !this.detalleEnCurso
        ) {
          this.cerrarModalDetalleDocente();
        }
      });

      // Eventos del modal de edición de docente (RF-32 / SCRUM-47 — Turno 6)
      if (this.formEditar) {
        this.formEditar.addEventListener('submit', async (evento) => {
          evento.preventDefault();
          await this.enviarActualizacionDocente();
        });
      }

      Object.keys(this.camposEditar).forEach((clave) => {
        const input = this.camposEditar[clave];
        if (!input) return;
        input.addEventListener('input', () => {
          if (input.classList.contains('campo-invalido')) {
            this.marcarErrorEditar(clave, '');
          }
        });
      });

      if (this.btnCerrarModalEditar) {
        this.btnCerrarModalEditar.addEventListener('click', () => {
          if (!this.actualizandoEnCurso) {
            this.cerrarModalEditarDocente();
          }
        });
      }

      if (this.btnCancelarEditar) {
        this.btnCancelarEditar.addEventListener('click', () => {
          if (!this.actualizandoEnCurso) {
            this.cerrarModalEditarDocente();
          }
        });
      }

      if (this.modalEditar) {
        this.modalEditar.addEventListener('click', (evento) => {
          if (evento.target === this.modalEditar && !this.actualizandoEnCurso) {
            this.cerrarModalEditarDocente();
          }
        });
      }

      // Eventos de consulta, filtros y detalle (RF-07 — Turno 5)
      if (this.formFiltros) {
        this.formFiltros.addEventListener('submit', async (evento) => {
          evento.preventDefault();
          await this.consultarDocentes();
        });
      }

      Object.keys(this.camposFiltro).forEach((clave) => {
        const el = this.camposFiltro[clave];
        if (!el) return;
        const tipoEvento = clave === 'estado' ? 'change' : 'input';
        el.addEventListener(tipoEvento, () => {
          if (el.classList.contains('campo-invalido')) {
            this.marcarErrorFiltro(clave, '');
          }
        });
      });

      if (this.btnLimpiarFiltros) {
        this.btnLimpiarFiltros.addEventListener('click', () => {
          this.limpiarFiltrosConsulta();
        });
      }

      if (this.btnLimpiarDesdeVacio) {
        this.btnLimpiarDesdeVacio.addEventListener('click', () => {
          this.limpiarFiltrosConsulta();
        });
      }

      if (this.btnReintentarConsulta) {
        this.btnReintentarConsulta.addEventListener('click', async () => {
          await this.consultarDocentes();
        });
      }

      if (this.btnCerrarModalDetalle) {
        this.btnCerrarModalDetalle.addEventListener('click', () => {
          this.cerrarModalDetalleDocente();
        });
      }

      if (this.btnCerrarDetallePie) {
        this.btnCerrarDetallePie.addEventListener('click', () => {
          this.cerrarModalDetalleDocente();
        });
      }

      if (this.btnReintentarDetalle) {
        this.btnReintentarDetalle.addEventListener('click', async () => {
          if (this.identificacionDetalleSolicitada) {
            await this.verDetalleDocente(this.identificacionDetalleSolicitada);
          }
        });
      }

      if (this.btnDetalleEditar) {
        this.btnDetalleEditar.addEventListener('click', () => {
          if (this.docenteDetalleActual) {
            const docente = { ...this.docenteDetalleActual };
            this.cerrarModalDetalleDocente();
            this.invocarEdicionDocente(docente);
          }
        });
      }

      if (this.btnDetalleEliminar) {
        this.btnDetalleEliminar.addEventListener('click', () => {
          if (this.docenteDetalleActual) {
            const docente = { ...this.docenteDetalleActual };
            this.cerrarModalDetalleDocente();
            window.abrirModalEliminarDocente(docente);
          }
        });
      }

      if (this.modalDetalle) {
        this.modalDetalle.addEventListener('click', (evento) => {
          if (evento.target === this.modalDetalle && !this.detalleEnCurso) {
            this.cerrarModalDetalleDocente();
          }
        });
      }

      // Refresco automático de la tabla tras RF-06 (registro), RF-33 (baja) y RF-32 (actualización)
      window.addEventListener('sic:docente-registrado', () => {
        this.consultarDocentes();
      });

      window.addEventListener('sic:docente-eliminado', (evento) => {
        const eliminado = evento.detail && evento.detail.docente;
        if (
          eliminado &&
          this.docenteDetalleActual &&
          this.docenteDetalleActual.numeroIdentificacion === eliminado.numeroIdentificacion
        ) {
          this.cerrarModalDetalleDocente();
        }
        this.consultarDocentes();
      });

      window.addEventListener('sic:docente-actualizado', () => {
        this.consultarDocentes();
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
      await this.consultarDocentes();
    }
  }

  const pantalla = new PantallaGestionDocentes();

  // Exposición global/modular para integración entre Turnos 4, 5 y 6 (CU-03)
  window.abrirModalEditarDocente = (docente, opciones) =>
    pantalla.abrirModalEditarDocente(docente, opciones);
  window.cerrarModalEditarDocente = () => pantalla.cerrarModalEditarDocente();
  window.abrirModalEliminarDocente = (docente, opciones) =>
    pantalla.abrirModalEliminarDocente(docente, opciones);
  window.cerrarModalEliminarDocente = () => pantalla.cerrarModalEliminarDocente();
  window.verDetalleDocente = (identificacion) => pantalla.verDetalleDocente(identificacion);
  window.recargarListadoDocentes = () => pantalla.consultarDocentes();
  window.SICDocentes = {
    pantalla,
    abrirModalEditarDocente: (docente, opciones) =>
      pantalla.abrirModalEditarDocente(docente, opciones),
    cerrarModalEditarDocente: () => pantalla.cerrarModalEditarDocente(),
    abrirModalEliminarDocente: (docente, opciones) =>
      pantalla.abrirModalEliminarDocente(docente, opciones),
    cerrarModalEliminarDocente: () => pantalla.cerrarModalEliminarDocente(),
    consultarDocentes: () => pantalla.consultarDocentes(),
    recargarListadoDocentes: () => pantalla.consultarDocentes(),
    verDetalleDocente: (identificacion) => pantalla.verDetalleDocente(identificacion),
    obtenerEncabezadosAuth: () => pantalla.obtenerEncabezadosAuth(),
    validarCedulaEcuatoriana: validarCedulaEcuatorianaCliente,
  };

  pantalla.inicializar();
})();
