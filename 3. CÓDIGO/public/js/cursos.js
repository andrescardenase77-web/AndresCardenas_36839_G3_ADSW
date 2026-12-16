/**
 * PantallaGestionCursos (Boundary — CU-04 / Sprint 3)
 * Implementa:
 *  - Turno 1 (Camila Bohórquez — SCRUM-16 / RF-08):
 *    Verificación de sesión autorizada de Jefa Académica (FMT-01), carga dinámica de catálogos
 *    vigentes desde `GET /api/cursos/catalogos` (RNF-18 / FMT-04), captura y validación de
 *    información académica básica (`capturarInformacionAcademica`), registro en estado inicial
 *    `Borrador` vía `POST /api/cursos` (RNF-02), listado resumido vía `GET /api/cursos`
 *    y emisión de `CustomEvent('sic:curso-creado', { detail: { curso } })`.
 *  - Turno 2 (Steven Daniel Benalcázar Paspuel — SCRUM-17 / RF-09 / SCRUM-59):
 *    Interfaz de configuración de condiciones de inscripción y ejecución (`capturarCondiciones`),
 *    selector de curso sincronizado con `sic:curso-creado` y botón rápido por fila, validación
 *    cronológica estricta, insignia dinámica `Curso gratuito` para costo = 0, persistencia vía
 *    `PUT /api/cursos/:codigo/condiciones` conservando datos válidos ante errores (RNF-02) y
 *    actualización del listado con resumen de fechas, cupos y modalidad económica.
 */
(() => {
  const CLAVE_SESION_STORAGE = 'sic_sesion';
  const CATALOGO_MODALIDADES_RESPALDO = ['Presencial', 'Virtual', 'Híbrido'];
  const CATALOGO_TIPOS_RESPALDO = [
    'Curso Panamericano',
    'Taller',
    'Seminario',
    'Diplomado',
    'Capacitación',
  ];

  const CLASE_ESTADO_CURSO = {
    Borrador: 'insignia-borrador',
    Publicado: 'insignia-activo',
    Reprogramado: 'insignia-reprogramado',
    Cancelado: 'insignia-cancelado',
    Finalizado: 'insignia-inactivo',
  };

  class PantallaGestionCursos {
    constructor() {
      this.sesionActiva = null;
      this.registrandoEnCurso = false;
      this.guardandoCondicionesEnCurso = false;
      this.listandoEnCurso = false;
      this.catalogos = {
        modalidades: [...CATALOGO_MODALIDADES_RESPALDO],
        tiposCurso: [...CATALOGO_TIPOS_RESPALDO],
      };
      this.cursosCargados = [];

      // Encabezado y alertas globales
      this.spanCorreo = document.getElementById('cursos-usuario-correo');
      this.spanPerfil = document.getElementById('cursos-usuario-perfil');
      this.btnCerrarSesion = document.getElementById('btn-cerrar-sesion');
      this.alertaGeneral = document.getElementById('alerta-cursos');

      // Formulario RF-08
      this.formularioRegistro = document.getElementById('form-registrar-curso');
      this.alertaRegistro = document.getElementById('alerta-registro-curso');
      this.btnRegistrar = document.getElementById('btn-registrar-curso');
      this.btnLimpiar = document.getElementById('btn-limpiar-formulario-curso');

      this.campos = {
        nombre: document.getElementById('curso-nombre'),
        descripcion: document.getElementById('curso-descripcion'),
        contenido: document.getElementById('curso-contenido'),
        horasAcademicas: document.getElementById('curso-horas-academicas'),
        modalidad: document.getElementById('curso-modalidad'),
        tipo: document.getElementById('curso-tipo'),
      };

      this.errores = {
        nombre: document.getElementById('error-nombre'),
        descripcion: document.getElementById('error-descripcion'),
        contenido: document.getElementById('error-contenido'),
        horasAcademicas: document.getElementById('error-horasAcademicas'),
        modalidad: document.getElementById('error-modalidad'),
        tipo: document.getElementById('error-tipo'),
      };

      // Tarjeta de resumen del último curso registrado
      this.resumenUltimo = document.getElementById('resumen-ultimo-curso');
      this.resumenUltimoTitulo = document.getElementById('resumen-ultimo-curso-titulo');
      this.resumenUltimoMeta = document.getElementById('resumen-ultimo-curso-meta');
      this.resumenUltimoEstado = document.getElementById('resumen-ultimo-curso-estado');

      // Listado resumido de cursos
      this.alertaListado = document.getElementById('alerta-listado-cursos');
      this.textoResumenCursos = document.getElementById('texto-resumen-cursos');
      this.btnRecargarCursos = document.getElementById('btn-recargar-cursos');
      this.envolturaTabla = document.getElementById('envoltura-tabla-cursos');
      this.cuerpoTabla = document.getElementById('cuerpo-tabla-cursos');
      this.estadoVacio = document.getElementById('estado-vacio-cursos');

      // Sección y formulario RF-09 (Turno 2 — Configurar condiciones de inscripción)
      this.seccionCondiciones = document.getElementById('seccion-condiciones-curso');
      this.formularioCondiciones = document.getElementById('form-condiciones-curso');
      this.alertaCondiciones = document.getElementById('alerta-condiciones-curso');
      this.btnGuardarCondiciones = document.getElementById('btn-guardar-condiciones');
      this.btnLimpiarCondiciones = document.getElementById('btn-limpiar-condiciones');
      this.insigniaGratuidad = document.getElementById('insignia-gratuidad-curso');

      this.resumenCursoSeleccionado = document.getElementById('resumen-curso-seleccionado');
      this.resumenCursoSelTitulo = document.getElementById('resumen-curso-sel-titulo');
      this.resumenCursoSelMeta = document.getElementById('resumen-curso-sel-meta');
      this.resumenCursoSelEstado = document.getElementById('resumen-curso-sel-estado');

      this.resumenCondicionesGuardadas = document.getElementById('resumen-condiciones-guardadas');
      this.resumenCondicionesTitulo = document.getElementById('resumen-condiciones-titulo');
      this.resumenCondicionesMeta = document.getElementById('resumen-condiciones-meta');
      this.resumenCondicionesInsignia = document.getElementById('resumen-condiciones-insignia');

      this.camposCondiciones = {
        cursoCodigo: document.getElementById('cond-curso-codigo'),
        fechaInicioInscripcion: document.getElementById('cond-fecha-inicio-inscripcion'),
        fechaFinInscripcion: document.getElementById('cond-fecha-fin-inscripcion'),
        fechaInicioEjecucion: document.getElementById('cond-fecha-inicio-ejecucion'),
        fechaFinEjecucion: document.getElementById('cond-fecha-fin-ejecucion'),
        cupos: document.getElementById('cond-cupos'),
        costo: document.getElementById('cond-costo'),
        requisitos: document.getElementById('cond-requisitos'),
      };

      this.erroresCondiciones = {
        cursoCodigo: document.getElementById('error-cond-cursoCodigo'),
        fechaInicioInscripcion: document.getElementById('error-cond-fechaInicioInscripcion'),
        fechaFinInscripcion: document.getElementById('error-cond-fechaFinInscripcion'),
        fechaInicioEjecucion: document.getElementById('error-cond-fechaInicioEjecucion'),
        fechaFinEjecucion: document.getElementById('error-cond-fechaFinEjecucion'),
        cupos: document.getElementById('error-cond-cupos'),
        costo: document.getElementById('error-cond-costo'),
        requisitos: document.getElementById('error-cond-requisitos'),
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
     * Muestra mensajes institucionales (`mostrarResultado` de CU-04).
     * @param {HTMLElement} elemento
     * @param {'error'|'advertencia'|'exito'|'info'} tipo
     * @param {string} mensaje
     * @param {string} [titulo]
     */
    mostrarResultado(elemento, tipo, mensaje, titulo = '') {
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

    poblarSelect(selectElemento, opciones, placeholderTexto) {
      if (!selectElemento) return;
      const valorActual = selectElemento.value;
      selectElemento.textContent = '';

      const opcionInicial = document.createElement('option');
      opcionInicial.value = '';
      opcionInicial.textContent = placeholderTexto;
      selectElemento.appendChild(opcionInicial);

      opciones.forEach((opcion) => {
        const opt = document.createElement('option');
        opt.value = opcion;
        opt.textContent = opcion;
        selectElemento.appendChild(opt);
      });

      if (valorActual && opciones.includes(valorActual)) {
        selectElemento.value = valorActual;
      }
    }

    async cargarCatalogos() {
      this.poblarSelect(
        this.campos.modalidad,
        this.catalogos.modalidades,
        'Seleccione una modalidad...'
      );
      this.poblarSelect(
        this.campos.tipo,
        this.catalogos.tiposCurso,
        'Seleccione un tipo de curso...'
      );

      try {
        const resp = await fetch('/api/cursos/catalogos', {
          method: 'GET',
          headers: this.obtenerEncabezadosAuth(),
        });

        if (resp.status === 401) {
          this.redirigirALogin();
          return;
        }

        if (!resp.ok) {
          return;
        }

        const datos = await resp.json();
        if (datos.exito && datos.catalogos) {
          if (
            Array.isArray(datos.catalogos.modalidades) &&
            datos.catalogos.modalidades.length > 0
          ) {
            this.catalogos.modalidades = datos.catalogos.modalidades;
          }
          if (
            Array.isArray(datos.catalogos.tiposCurso) &&
            datos.catalogos.tiposCurso.length > 0
          ) {
            this.catalogos.tiposCurso = datos.catalogos.tiposCurso;
          }

          this.poblarSelect(
            this.campos.modalidad,
            this.catalogos.modalidades,
            'Seleccione una modalidad...'
          );
          this.poblarSelect(
            this.campos.tipo,
            this.catalogos.tiposCurso,
            'Seleccione un tipo de curso...'
          );
        }
      } catch {
        // Conserva los catálogos de respaldo alineados a FMT-04 si hay intermitencia de red
      }
    }

    /**
     * Captura y valida preliminarmente los datos académicos del formulario (`capturarInformacionAcademica` de CU-04).
     * Conserva el 100 % de los datos válidos ingresados en pantalla ante cualquier error (RNF-02).
     * @returns {Object|null}
     */
    capturarInformacionAcademica() {
      this.limpiarErroresFormulario();
      this.limpiarAlerta(this.alertaRegistro);

      const nombre = this.campos.nombre.value.trim().replace(/\s+/g, ' ');
      const descripcion = this.campos.descripcion.value.trim();
      const contenido = this.campos.contenido.value.trim();
      const horasTexto = String(this.campos.horasAcademicas.value || '').trim();
      const modalidad = this.campos.modalidad.value.trim();
      const tipo = this.campos.tipo.value.trim();

      const erroresLocales = {};

      if (!nombre) {
        erroresLocales.nombre = 'El nombre del curso es obligatorio.';
      } else if (nombre.length < 3 || nombre.length > 150) {
        erroresLocales.nombre = 'El nombre del curso debe contener entre 3 y 150 caracteres.';
      }

      if (!descripcion) {
        erroresLocales.descripcion = 'La descripción del curso es obligatoria.';
      } else if (descripcion.length < 5 || descripcion.length > 2000) {
        erroresLocales.descripcion =
          'La descripción del curso debe contener entre 5 y 2000 caracteres.';
      }

      if (!contenido) {
        erroresLocales.contenido = 'El contenido académico del curso es obligatorio.';
      } else if (contenido.length < 5 || contenido.length > 5000) {
        erroresLocales.contenido =
          'El contenido académico debe contener entre 5 y 5000 caracteres.';
      }

      let horasAcademicas = null;
      if (!horasTexto) {
        erroresLocales.horasAcademicas = 'El número de horas académicas es obligatorio.';
      } else if (!/^\d+$/.test(horasTexto) || Number.parseInt(horasTexto, 10) <= 0) {
        erroresLocales.horasAcademicas =
          'El número de horas académicas debe ser un número entero mayor que cero.';
      } else {
        horasAcademicas = Number.parseInt(horasTexto, 10);
      }

      if (!modalidad) {
        erroresLocales.modalidad = 'La modalidad del curso es obligatoria.';
      } else if (!this.catalogos.modalidades.includes(modalidad)) {
        erroresLocales.modalidad = `La modalidad seleccionada no pertenece al catálogo vigente (${this.catalogos.modalidades.join(', ')}).`;
      }

      if (!tipo) {
        erroresLocales.tipo = 'El tipo de curso es obligatorio.';
      } else if (!this.catalogos.tiposCurso.includes(tipo)) {
        erroresLocales.tipo = `El tipo de curso seleccionado no pertenece al catálogo vigente (${this.catalogos.tiposCurso.join(', ')}).`;
      }

      const camposConError = Object.keys(erroresLocales);
      if (camposConError.length > 0) {
        camposConError.forEach((clave) => this.marcarErrorCampo(clave, erroresLocales[clave]));
        this.mostrarResultado(
          this.alertaRegistro,
          'error',
          'Revise los campos señalados antes de registrar el curso. Los datos válidos ingresados se conservaron.',
          'Validación académica requerida'
        );
        const primerCampo = this.campos[camposConError[0]];
        if (primerCampo) {
          primerCampo.focus();
        }
        return null;
      }

      return {
        nombre,
        descripcion,
        contenido,
        horasAcademicas,
        modalidad,
        tipo,
      };
    }

    aplicarErroresServidor(erroresCampos) {
      if (!erroresCampos || typeof erroresCampos !== 'object') {
        return;
      }
      const claves = Object.keys(erroresCampos);
      claves.forEach((clave) => this.marcarErrorCampo(clave, erroresCampos[clave]));
      if (claves.length > 0 && this.campos[claves[0]]) {
        this.campos[claves[0]].focus();
      }
    }

    mostrarResumenUltimoCurso(curso) {
      if (!curso || !this.resumenUltimo) return;

      this.resumenUltimoTitulo.textContent = `${curso.codigo} — ${curso.nombre}`;
      this.resumenUltimoMeta.textContent = `${curso.tipo} · Modalidad ${curso.modalidad} · ${curso.horasAcademicas} horas académicas`;
      this.resumenUltimoEstado.textContent = curso.estado || 'Borrador';
      this.resumenUltimoEstado.className = `insignia-estado ${
        CLASE_ESTADO_CURSO[curso.estado] || 'insignia-borrador'
      }`;
      this.resumenUltimo.classList.remove('oculto');
    }

    async registrarCurso(evento) {
      evento.preventDefault();
      if (this.registrandoEnCurso) return;

      const datos = this.capturarInformacionAcademica();
      if (!datos) {
        return;
      }

      this.registrandoEnCurso = true;
      this.btnRegistrar.disabled = true;
      this.btnRegistrar.textContent = 'Registrando...';

      try {
        const resp = await fetch('/api/cursos', {
          method: 'POST',
          headers: this.obtenerEncabezadosAuth(),
          body: JSON.stringify(datos),
        });

        if (resp.status === 401) {
          this.redirigirALogin();
          return;
        }

        const cuerpo = await resp.json().catch(() => ({}));

        if (!resp.ok || !cuerpo.exito) {
          // RNF-02: No limpiar el formulario; conservar 100 % de los datos ingresados
          this.aplicarErroresServidor(cuerpo.erroresCampos);
          this.mostrarResultado(
            this.alertaRegistro,
            'error',
            cuerpo.mensaje ||
              'No fue posible completar el registro del curso. Revise los datos e intente nuevamente.',
            resp.status >= 500 ? 'Error de almacenamiento' : 'No se pudo registrar el curso'
          );
          return;
        }

        // CA-01: Curso guardado en estado Borrador con código único
        const cursoCreado = cuerpo.curso;
        this.formularioRegistro.reset();
        this.limpiarErroresFormulario();
        this.mostrarResumenUltimoCurso(cursoCreado);
        this.mostrarResultado(
          this.alertaRegistro,
          'exito',
          `${cuerpo.mensaje} Código asignado: ${cursoCreado.codigo}.`,
          'Curso registrado correctamente'
        );

        // Notificar a los siguientes turnos (RF-09 — Turno 2 Steven) sin acoplamiento directo
        window.dispatchEvent(
          new CustomEvent('sic:curso-creado', {
            detail: { curso: cursoCreado },
          })
        );

        await this.cargarCursos();
      } catch {
        this.mostrarResultado(
          this.alertaRegistro,
          'error',
          'No se pudo establecer comunicación con el servidor. Sus datos permanecen en el formulario para que pueda reintentar.',
          'Error de conexión'
        );
      } finally {
        this.registrandoEnCurso = false;
        this.btnRegistrar.disabled = false;
        this.btnRegistrar.textContent = 'Registrar curso';
      }
    }

    renderizarTablaCursos(cursos) {
      this.cuerpoTabla.textContent = '';

      if (!Array.isArray(cursos) || cursos.length === 0) {
        this.envolturaTabla.classList.add('oculto');
        this.estadoVacio.classList.remove('oculto');
        this.textoResumenCursos.textContent = '0 cursos registrados actualmente.';
        return;
      }

      this.envolturaTabla.classList.remove('oculto');
      this.estadoVacio.classList.add('oculto');
      this.textoResumenCursos.textContent =
        cursos.length === 1
          ? '1 curso registrado en el sistema.'
          : `${cursos.length} cursos registrados en el sistema.`;

      cursos.forEach((curso) => {
        const tr = document.createElement('tr');
        tr.dataset.cursoCodigo = curso.codigo;

        // Código
        const tdCodigo = document.createElement('td');
        const spanCodigo = document.createElement('span');
        spanCodigo.className = 'celda-id-principal';
        spanCodigo.textContent = curso.codigo;
        tdCodigo.appendChild(spanCodigo);

        // Nombre + resumen breve
        const tdNombre = document.createElement('td');
        const spanNombre = document.createElement('strong');
        spanNombre.className = 'celda-curso-nombre';
        spanNombre.textContent = curso.nombre;
        tdNombre.appendChild(spanNombre);

        // Modalidad
        const tdModalidad = document.createElement('td');
        tdModalidad.textContent = curso.modalidad;

        // Tipo
        const tdTipo = document.createElement('td');
        tdTipo.textContent = curso.tipo;

        // Horas académicas
        const tdHoras = document.createElement('td');
        tdHoras.textContent = `${curso.horasAcademicas} h`;

        // Estado
        const tdEstado = document.createElement('td');
        const badgeEstado = document.createElement('span');
        badgeEstado.className = `insignia-estado ${
          CLASE_ESTADO_CURSO[curso.estado] || 'insignia-borrador'
        }`;
        badgeEstado.textContent = curso.estado;
        tdEstado.appendChild(badgeEstado);

        // Estado de condiciones (RF-09): muestra resumen completo si están configuradas
        const tdCondiciones = document.createElement('td');
        if (curso.tieneCondiciones && curso.condicion) {
          const contenedorResumen = document.createElement('div');
          contenedorResumen.className = 'resumen-condiciones-celda';

          const filaInsignias = document.createElement('div');
          filaInsignias.className = 'resumen-condiciones-badges';

          const badgeCosto = document.createElement('span');
          badgeCosto.className = curso.gratuito
            ? 'insignia-estado insignia-activo'
            : 'insignia-estado insignia-borrador';
          badgeCosto.textContent = curso.gratuito
            ? 'Gratuito'
            : `$${Number(curso.condicion.costo).toFixed(2)} USD`;

          const spanCupos = document.createElement('span');
          spanCupos.className = 'resumen-condiciones-cupos';
          spanCupos.textContent = `${curso.condicion.cupos} cupo(s)`;

          filaInsignias.appendChild(badgeCosto);
          filaInsignias.appendChild(spanCupos);

          const lineaInsc = document.createElement('span');
          lineaInsc.className = 'resumen-condiciones-fechas';
          lineaInsc.textContent = `Insc.: ${curso.condicion.fechaInicioInscripcion} a ${curso.condicion.fechaFinInscripcion}`;

          const lineaEjec = document.createElement('span');
          lineaEjec.className = 'resumen-condiciones-fechas';
          lineaEjec.textContent = `Ejec.: ${curso.condicion.fechaInicioEjecucion} a ${curso.condicion.fechaFinEjecucion}`;

          contenedorResumen.appendChild(filaInsignias);
          contenedorResumen.appendChild(lineaInsc);
          contenedorResumen.appendChild(lineaEjec);
          tdCondiciones.appendChild(contenedorResumen);
        } else {
          const spanCond = document.createElement('span');
          spanCond.className = 'texto-ayuda';
          spanCond.textContent = 'Pendiente (RF-09)';
          tdCondiciones.appendChild(spanCond);
        }

        // Acciones rápidas por fila (RF-09)
        const tdAcciones = document.createElement('td');
        const divAcciones = document.createElement('div');
        divAcciones.className = 'acciones-fila-docente';

        const btnConfigurar = document.createElement('button');
        btnConfigurar.type = 'button';
        btnConfigurar.className = 'btn btn-secundario btn-tabla btn-configurar-condiciones';
        btnConfigurar.dataset.cursoCodigo = curso.codigo;
        btnConfigurar.textContent = 'Configurar condiciones';
        btnConfigurar.addEventListener('click', () => {
          this.seleccionarCursoParaCondiciones(curso.codigo, { desplazar: true });
        });

        divAcciones.appendChild(btnConfigurar);
        tdAcciones.appendChild(divAcciones);

        tr.appendChild(tdCodigo);
        tr.appendChild(tdNombre);
        tr.appendChild(tdModalidad);
        tr.appendChild(tdTipo);
        tr.appendChild(tdHoras);
        tr.appendChild(tdEstado);
        tr.appendChild(tdCondiciones);
        tr.appendChild(tdAcciones);

        this.cuerpoTabla.appendChild(tr);
      });
    }

    async cargarCursos() {
      if (this.listandoEnCurso) return;
      this.listandoEnCurso = true;
      this.limpiarAlerta(this.alertaListado);
      this.textoResumenCursos.textContent = 'Consultando cursos registrados...';
      if (this.btnRecargarCursos) {
        this.btnRecargarCursos.disabled = true;
      }

      try {
        const resp = await fetch('/api/cursos', {
          method: 'GET',
          headers: this.obtenerEncabezadosAuth(),
        });

        if (resp.status === 401) {
          this.redirigirALogin();
          return;
        }

        const cuerpo = await resp.json().catch(() => ({}));

        if (!resp.ok || !cuerpo.exito) {
          this.cursosCargados = [];
          this.cuerpoTabla.textContent = '';
          this.envolturaTabla.classList.add('oculto');
          this.estadoVacio.classList.add('oculto');
          this.textoResumenCursos.textContent = 'No fue posible recuperar el listado de cursos.';
          this.mostrarResultado(
            this.alertaListado,
            'error',
            cuerpo.mensaje || 'Error al consultar los cursos registrados. Intente nuevamente.',
            'Error de consulta'
          );
          return;
        }

        this.cursosCargados = Array.isArray(cuerpo.cursos) ? cuerpo.cursos : [];
        this.renderizarTablaCursos(this.cursosCargados);
        this.sincronizarSelectorCursos(this.cursosCargados);
      } catch {
        this.cursosCargados = [];
        this.cuerpoTabla.textContent = '';
        this.envolturaTabla.classList.add('oculto');
        this.estadoVacio.classList.add('oculto');
        this.textoResumenCursos.textContent = 'Sin conexión con el servidor.';
        this.mostrarResultado(
          this.alertaListado,
          'error',
          'No fue posible conectarse con el servidor para cargar los cursos registrados.',
          'Error de conexión'
        );
      } finally {
        this.listandoEnCurso = false;
        if (this.btnRecargarCursos) {
          this.btnRecargarCursos.disabled = false;
        }
      }
    }

    limpiarFormulario() {
      this.formularioRegistro.reset();
      this.limpiarErroresFormulario();
      this.limpiarAlerta(this.alertaRegistro);
      if (this.campos.nombre) {
        this.campos.nombre.focus();
      }
    }

    // =========================================================================
    // SECCIÓN RF-09 (TURNO 2 — STEVEN BENALCÁZAR): CONFIGURAR CONDICIONES
    // =========================================================================

    marcarErrorCondicion(nombreCampo, mensaje) {
      const input = this.camposCondiciones[nombreCampo];
      const span = this.erroresCondiciones[nombreCampo];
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

    limpiarErroresCondiciones() {
      Object.keys(this.camposCondiciones).forEach((clave) =>
        this.marcarErrorCondicion(clave, '')
      );
    }

    aplicarErroresServidorCondiciones(erroresCampos) {
      if (!erroresCampos || typeof erroresCampos !== 'object') {
        return;
      }
      const claves = Object.keys(erroresCampos);
      claves.forEach((clave) => this.marcarErrorCondicion(clave, erroresCampos[clave]));
      if (claves.length > 0 && this.camposCondiciones[claves[0]]) {
        this.camposCondiciones[claves[0]].focus();
      }
    }

    /**
     * Sincroniza el selector de cursos de RF-09 con los cursos cargados y conserva la selección actual.
     * @param {Array<Object>} cursos
     * @param {string} [codigoPreferido='']
     */
    sincronizarSelectorCursos(cursos, codigoPreferido = '') {
      const select = this.camposCondiciones.cursoCodigo;
      if (!select) return;

      const valorPrevio = codigoPreferido || select.value;
      select.textContent = '';

      const opcionInicial = document.createElement('option');
      opcionInicial.value = '';
      opcionInicial.textContent =
        Array.isArray(cursos) && cursos.length > 0
          ? 'Seleccione un curso registrado...'
          : 'No hay cursos registrados todavía';
      select.appendChild(opcionInicial);

      (Array.isArray(cursos) ? cursos : []).forEach((curso) => {
        const opt = document.createElement('option');
        opt.value = curso.codigo;
        const estadoCond = curso.tieneCondiciones ? ' · Condiciones configuradas' : '';
        opt.textContent = `${curso.codigo} — ${curso.nombre} (${curso.estado}${estadoCond})`;
        select.appendChild(opt);
      });

      const existe =
        valorPrevio &&
        Array.isArray(cursos) &&
        cursos.some((c) => c.codigo === valorPrevio);

      if (existe) {
        select.value = valorPrevio;
        this.actualizarResumenCursoSeleccionado(valorPrevio);
      } else {
        select.value = '';
        this.actualizarResumenCursoSeleccionado('');
      }
    }

    obtenerCursoPorCodigoLocal(codigo) {
      if (!codigo) return null;
      return this.cursosCargados.find((c) => c.codigo === codigo) || null;
    }

    actualizarResumenCursoSeleccionado(codigo) {
      if (!this.resumenCursoSeleccionado) return;
      const curso = this.obtenerCursoPorCodigoLocal(codigo);
      if (!curso) {
        this.resumenCursoSeleccionado.classList.add('oculto');
        return;
      }

      this.resumenCursoSelTitulo.textContent = `${curso.codigo} — ${curso.nombre}`;
      this.resumenCursoSelMeta.textContent = `${curso.tipo} · Modalidad ${curso.modalidad} · ${curso.horasAcademicas} horas académicas`;
      this.resumenCursoSelEstado.textContent = curso.estado || 'Borrador';
      this.resumenCursoSelEstado.className = `insignia-estado ${
        CLASE_ESTADO_CURSO[curso.estado] || 'insignia-borrador'
      }`;
      this.resumenCursoSeleccionado.classList.remove('oculto');
    }

    /**
     * Actualiza dinámicamente la insignia de gratuidad cuando el costo ingresado es 0.
     */
    actualizarInsigniaGratuidad() {
      if (!this.insigniaGratuidad || !this.camposCondiciones.costo) return;
      const texto = String(this.camposCondiciones.costo.value || '').trim();

      if (!texto || !/^\d+(\.\d{1,2})?$/.test(texto)) {
        this.insigniaGratuidad.classList.add('oculto');
        return;
      }

      const monto = Number(texto);
      if (!Number.isFinite(monto) || monto < 0) {
        this.insigniaGratuidad.classList.add('oculto');
        return;
      }

      this.insigniaGratuidad.classList.remove('oculto');
      if (monto === 0) {
        this.insigniaGratuidad.className = 'insignia-estado insignia-activo';
        this.insigniaGratuidad.textContent = 'Curso gratuito';
      } else {
        this.insigniaGratuidad.className = 'insignia-estado insignia-borrador';
        this.insigniaGratuidad.textContent = `Con costo ($${monto.toFixed(2)} USD)`;
      }
    }

    /**
     * Selecciona un curso en el formulario de RF-09 y precarga sus condiciones si ya existen.
     * @param {string} codigoCurso
     * @param {{ desplazar?: boolean, precargar?: boolean }} [opciones]
     */
    seleccionarCursoParaCondiciones(
      codigoCurso,
      { desplazar = false, precargar = true } = {}
    ) {
      if (!this.camposCondiciones.cursoCodigo) return;

      this.camposCondiciones.cursoCodigo.value = codigoCurso || '';
      this.marcarErrorCondicion('cursoCodigo', '');
      this.limpiarAlerta(this.alertaCondiciones);
      this.actualizarResumenCursoSeleccionado(codigoCurso);

      if (precargar) {
        const curso = this.obtenerCursoPorCodigoLocal(codigoCurso);
        if (curso && curso.condicion) {
          this.camposCondiciones.fechaInicioInscripcion.value =
            curso.condicion.fechaInicioInscripcion || '';
          this.camposCondiciones.fechaFinInscripcion.value =
            curso.condicion.fechaFinInscripcion || '';
          this.camposCondiciones.fechaInicioEjecucion.value =
            curso.condicion.fechaInicioEjecucion || '';
          this.camposCondiciones.fechaFinEjecucion.value =
            curso.condicion.fechaFinEjecucion || '';
          this.camposCondiciones.cupos.value =
            curso.condicion.cupos !== null && curso.condicion.cupos !== undefined
              ? String(curso.condicion.cupos)
              : '';
          this.camposCondiciones.costo.value =
            curso.condicion.costo !== null && curso.condicion.costo !== undefined
              ? Number(curso.condicion.costo).toFixed(2)
              : '';
          this.camposCondiciones.requisitos.value = curso.condicion.requisitos || '';
          this.limpiarErroresCondiciones();
        } else if (curso) {
          this.camposCondiciones.fechaInicioInscripcion.value = '';
          this.camposCondiciones.fechaFinInscripcion.value = '';
          this.camposCondiciones.fechaInicioEjecucion.value = '';
          this.camposCondiciones.fechaFinEjecucion.value = '';
          this.camposCondiciones.cupos.value = '';
          this.camposCondiciones.costo.value = '';
          this.camposCondiciones.requisitos.value = '';
          this.limpiarErroresCondiciones();
        }
        this.actualizarInsigniaGratuidad();
      }

      if (desplazar && this.seccionCondiciones) {
        this.seccionCondiciones.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (this.camposCondiciones.fechaInicioInscripcion) {
          this.camposCondiciones.fechaInicioInscripcion.focus();
        }
      }
    }

    /**
     * Valida estrictamente una fecha ISO `YYYY-MM-DD` en el navegador.
     * @param {string} texto
     * @returns {number|null} Timestamp UTC o null si es inválida
     */
    parsearFechaCalendarioLocal(texto) {
      const coincidencia = String(texto || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!coincidencia) return null;
      const anio = Number.parseInt(coincidencia[1], 10);
      const mes = Number.parseInt(coincidencia[2], 10);
      const dia = Number.parseInt(coincidencia[3], 10);
      if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
      const fecha = new Date(Date.UTC(anio, mes - 1, dia));
      if (
        fecha.getUTCFullYear() !== anio ||
        fecha.getUTCMonth() !== mes - 1 ||
        fecha.getUTCDate() !== dia
      ) {
        return null;
      }
      return fecha.getTime();
    }

    /**
     * Captura y valida las condiciones de inscripción y ejecución (`capturarCondiciones` de CU-04).
     * Conserva el 100 % de los valores válidos ingresados ante cualquier error (RNF-02).
     * @returns {{ codigoCurso: string, condiciones: Object }|null}
     */
    capturarCondiciones() {
      this.limpiarErroresCondiciones();
      this.limpiarAlerta(this.alertaCondiciones);

      const codigoCurso = String(this.camposCondiciones.cursoCodigo.value || '').trim();
      const fechaInicioInscripcion = String(
        this.camposCondiciones.fechaInicioInscripcion.value || ''
      ).trim();
      const fechaFinInscripcion = String(
        this.camposCondiciones.fechaFinInscripcion.value || ''
      ).trim();
      const fechaInicioEjecucion = String(
        this.camposCondiciones.fechaInicioEjecucion.value || ''
      ).trim();
      const fechaFinEjecucion = String(
        this.camposCondiciones.fechaFinEjecucion.value || ''
      ).trim();
      const cuposTexto = String(this.camposCondiciones.cupos.value || '').trim();
      const costoTexto = String(this.camposCondiciones.costo.value || '').trim();
      const requisitos = String(this.camposCondiciones.requisitos.value || '').trim();

      const erroresLocales = {};

      if (!codigoCurso) {
        erroresLocales.cursoCodigo = 'Debe seleccionar el curso al que desea configurar condiciones.';
      }

      const tsIniInsc = fechaInicioInscripcion
        ? this.parsearFechaCalendarioLocal(fechaInicioInscripcion)
        : null;
      const tsFinInsc = fechaFinInscripcion
        ? this.parsearFechaCalendarioLocal(fechaFinInscripcion)
        : null;
      const tsIniEjec = fechaInicioEjecucion
        ? this.parsearFechaCalendarioLocal(fechaInicioEjecucion)
        : null;
      const tsFinEjec = fechaFinEjecucion
        ? this.parsearFechaCalendarioLocal(fechaFinEjecucion)
        : null;

      if (!fechaInicioInscripcion) {
        erroresLocales.fechaInicioInscripcion = 'La fecha inicial de inscripción es obligatoria.';
      } else if (tsIniInsc === null) {
        erroresLocales.fechaInicioInscripcion = 'Ingrese una fecha inicial de inscripción válida.';
      }

      if (!fechaFinInscripcion) {
        erroresLocales.fechaFinInscripcion = 'La fecha final de inscripción es obligatoria.';
      } else if (tsFinInsc === null) {
        erroresLocales.fechaFinInscripcion = 'Ingrese una fecha final de inscripción válida.';
      }

      if (!fechaInicioEjecucion) {
        erroresLocales.fechaInicioEjecucion = 'La fecha inicial de ejecución es obligatoria.';
      } else if (tsIniEjec === null) {
        erroresLocales.fechaInicioEjecucion = 'Ingrese una fecha inicial de ejecución válida.';
      }

      if (!fechaFinEjecucion) {
        erroresLocales.fechaFinEjecucion = 'La fecha final de ejecución es obligatoria.';
      } else if (tsFinEjec === null) {
        erroresLocales.fechaFinEjecucion = 'Ingrese una fecha final de ejecución válida.';
      }

      if (tsIniInsc !== null && tsFinInsc !== null && tsIniInsc > tsFinInsc) {
        erroresLocales.fechaFinInscripcion =
          'La fecha final de inscripción debe ser igual o posterior a la fecha inicial de inscripción.';
      }

      if (tsFinInsc !== null && tsIniEjec !== null && tsFinInsc >= tsIniEjec) {
        erroresLocales.fechaInicioEjecucion =
          'El periodo de inscripción debe terminar antes de la fecha inicial de ejecución del curso.';
      }

      if (tsIniEjec !== null && tsFinEjec !== null && tsIniEjec > tsFinEjec) {
        erroresLocales.fechaFinEjecucion =
          'La fecha final de ejecución debe ser igual o posterior a la fecha inicial de ejecución.';
      }

      let cupos = null;
      if (!cuposTexto) {
        erroresLocales.cupos = 'El número de cupos disponibles es obligatorio.';
      } else if (!/^\d+$/.test(cuposTexto) || Number.parseInt(cuposTexto, 10) <= 0) {
        erroresLocales.cupos =
          'El número de cupos disponibles debe ser un número entero mayor que cero.';
      } else {
        cupos = Number.parseInt(cuposTexto, 10);
      }

      let costo = null;
      if (!costoTexto) {
        erroresLocales.costo = 'El costo del curso en USD es obligatorio (ingrese 0 si es gratuito).';
      } else if (/^-\d+(\.\d+)?$/.test(costoTexto)) {
        erroresLocales.costo = 'El costo del curso no puede ser negativo; ingrese 0 si es gratuito.';
      } else if (/^\d+\.\d{3,}$/.test(costoTexto)) {
        erroresLocales.costo = 'El costo del curso debe tener como máximo 2 decimales.';
      } else if (!/^\d+(\.\d{1,2})?$/.test(costoTexto)) {
        erroresLocales.costo =
          'El costo del curso debe ser un valor numérico mayor o igual a cero (máximo 2 decimales).';
      } else {
        costo = Number(Number(costoTexto).toFixed(2));
      }

      if (!requisitos) {
        erroresLocales.requisitos = 'Los requisitos de participación son obligatorios.';
      }

      const camposConError = Object.keys(erroresLocales);
      if (camposConError.length > 0) {
        camposConError.forEach((clave) =>
          this.marcarErrorCondicion(clave, erroresLocales[clave])
        );
        this.mostrarResultado(
          this.alertaCondiciones,
          'error',
          'Revise los campos señalados antes de guardar las condiciones. Los datos válidos ingresados se conservaron.',
          'Validación de condiciones requerida'
        );
        const primerCampo = this.camposCondiciones[camposConError[0]];
        if (primerCampo) {
          primerCampo.focus();
        }
        return null;
      }

      return {
        codigoCurso,
        condiciones: {
          fechaInicioInscripcion,
          fechaFinInscripcion,
          fechaInicioEjecucion,
          fechaFinEjecucion,
          cupos,
          costo,
          requisitos,
        },
      };
    }

    mostrarResumenCondicionesGuardadas(curso, condicion) {
      if (!curso || !condicion || !this.resumenCondicionesGuardadas) return;

      this.resumenCondicionesTitulo.textContent = `${curso.codigo} — ${curso.nombre}`;
      this.resumenCondicionesMeta.textContent = `Inscripción: ${condicion.fechaInicioInscripcion} a ${condicion.fechaFinInscripcion} · Ejecución: ${condicion.fechaInicioEjecucion} a ${condicion.fechaFinEjecucion} · ${condicion.cupos} cupo(s)`;

      if (curso.gratuito) {
        this.resumenCondicionesInsignia.className = 'insignia-estado insignia-activo';
        this.resumenCondicionesInsignia.textContent = 'Curso gratuito';
      } else {
        this.resumenCondicionesInsignia.className = 'insignia-estado insignia-borrador';
        this.resumenCondicionesInsignia.textContent = `$${Number(condicion.costo).toFixed(2)} USD`;
      }

      this.resumenCondicionesGuardadas.classList.remove('oculto');
    }

    async guardarCondiciones(evento) {
      evento.preventDefault();
      if (this.guardandoCondicionesEnCurso) return;

      const captura = this.capturarCondiciones();
      if (!captura) {
        return;
      }

      const { codigoCurso, condiciones } = captura;
      this.guardandoCondicionesEnCurso = true;
      this.btnGuardarCondiciones.disabled = true;
      this.btnGuardarCondiciones.textContent = 'Guardando condiciones...';

      try {
        const resp = await fetch(
          `/api/cursos/${encodeURIComponent(codigoCurso)}/condiciones`,
          {
            method: 'PUT',
            headers: this.obtenerEncabezadosAuth(),
            body: JSON.stringify(condiciones),
          }
        );

        if (resp.status === 401) {
          this.redirigirALogin();
          return;
        }

        const cuerpo = await resp.json().catch(() => ({}));

        if (!resp.ok || !cuerpo.exito) {
          // RNF-02: No limpiar el formulario; conservar 100 % de los datos válidos
          this.aplicarErroresServidorCondiciones(cuerpo.erroresCampos);
          this.mostrarResultado(
            this.alertaCondiciones,
            'error',
            cuerpo.mensaje ||
              'No fue posible guardar las condiciones del curso. Revise los datos e intente nuevamente.',
            resp.status >= 500
              ? 'Error de almacenamiento'
              : resp.status === 409
                ? 'Estado del curso no permitido'
                : 'No se pudieron guardar las condiciones'
          );
          return;
        }

        // CA-01: Condiciones registradas y marca `gratuito` sincronizada
        const cursoActualizado = cuerpo.curso;
        const condicionGuardada = cuerpo.condicion || (cursoActualizado && cursoActualizado.condicion);

        this.limpiarErroresCondiciones();
        this.mostrarResumenCondicionesGuardadas(cursoActualizado, condicionGuardada);
        this.mostrarResultado(
          this.alertaCondiciones,
          'exito',
          cuerpo.mensaje || 'Condiciones de inscripción y ejecución guardadas correctamente.',
          cursoActualizado && cursoActualizado.gratuito
            ? 'Condiciones guardadas — Curso gratuito'
            : 'Condiciones guardadas correctamente'
        );

        window.dispatchEvent(
          new CustomEvent('sic:condiciones-configuradas', {
            detail: { curso: cursoActualizado, condicion: condicionGuardada },
          })
        );

        await this.cargarCursos();
        if (cursoActualizado && cursoActualizado.codigo) {
          this.camposCondiciones.cursoCodigo.value = cursoActualizado.codigo;
          this.actualizarResumenCursoSeleccionado(cursoActualizado.codigo);
        }
      } catch {
        this.mostrarResultado(
          this.alertaCondiciones,
          'error',
          'No se pudo establecer comunicación con el servidor. Los datos ingresados se conservaron para que pueda reintentar.',
          'Error de conexión'
        );
      } finally {
        this.guardandoCondicionesEnCurso = false;
        this.btnGuardarCondiciones.disabled = false;
        this.btnGuardarCondiciones.textContent = 'Guardar condiciones';
      }
    }

    limpiarFormularioCondiciones() {
      if (this.formularioCondiciones) {
        this.formularioCondiciones.reset();
      }
      this.limpiarErroresCondiciones();
      this.limpiarAlerta(this.alertaCondiciones);
      this.actualizarResumenCursoSeleccionado('');
      this.actualizarInsigniaGratuidad();
      if (this.camposCondiciones.cursoCodigo) {
        this.camposCondiciones.cursoCodigo.focus();
      }
    }

    vincularEventos() {
      if (this.formularioRegistro) {
        this.formularioRegistro.addEventListener('submit', (e) => this.registrarCurso(e));
      }

      if (this.btnLimpiar) {
        this.btnLimpiar.addEventListener('click', () => this.limpiarFormulario());
      }

      if (this.btnRecargarCursos) {
        this.btnRecargarCursos.addEventListener('click', () => this.cargarCursos());
      }

      // Limpiar error individual al corregir cada campo (RF-08)
      Object.entries(this.campos).forEach(([clave, elemento]) => {
        if (!elemento) return;
        const eventoLimpieza = elemento.tagName === 'SELECT' ? 'change' : 'input';
        elemento.addEventListener(eventoLimpieza, () => this.marcarErrorCampo(clave, ''));
      });

      // Eventos del formulario RF-09 (Turno 2 — Configurar condiciones)
      if (this.formularioCondiciones) {
        this.formularioCondiciones.addEventListener('submit', (e) =>
          this.guardarCondiciones(e)
        );
      }

      if (this.btnLimpiarCondiciones) {
        this.btnLimpiarCondiciones.addEventListener('click', () =>
          this.limpiarFormularioCondiciones()
        );
      }

      if (this.camposCondiciones.cursoCodigo) {
        this.camposCondiciones.cursoCodigo.addEventListener('change', (e) => {
          this.seleccionarCursoParaCondiciones(e.target.value, {
            desplazar: false,
            precargar: true,
          });
        });
      }

      if (this.camposCondiciones.costo) {
        this.camposCondiciones.costo.addEventListener('input', () =>
          this.actualizarInsigniaGratuidad()
        );
        this.camposCondiciones.costo.addEventListener('change', () =>
          this.actualizarInsigniaGratuidad()
        );
      }

      Object.entries(this.camposCondiciones).forEach(([clave, elemento]) => {
        if (!elemento) return;
        const eventoLimpieza =
          elemento.tagName === 'SELECT' || elemento.type === 'date' ? 'change' : 'input';
        elemento.addEventListener(eventoLimpieza, () =>
          this.marcarErrorCondicion(clave, '')
        );
      });

      // Sincronización automática con cursos recién registrados desde RF-08
      window.addEventListener('sic:curso-creado', (evento) => {
        const cursoNuevo = evento && evento.detail ? evento.detail.curso : null;
        if (!cursoNuevo || !cursoNuevo.codigo) return;
        const yaExiste = this.cursosCargados.some((c) => c.codigo === cursoNuevo.codigo);
        if (!yaExiste) {
          this.cursosCargados = [cursoNuevo, ...this.cursosCargados];
        }
        this.sincronizarSelectorCursos(this.cursosCargados, cursoNuevo.codigo);
        this.seleccionarCursoParaCondiciones(cursoNuevo.codigo, {
          desplazar: false,
          precargar: true,
        });
      });

      if (this.btnCerrarSesion) {
        this.btnCerrarSesion.addEventListener('click', async () => {
          const sesionLocal = this.obtenerSesionLocal();
          if (sesionLocal && sesionLocal.idSesion) {
            try {
              await fetch('/api/auth/logout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ idSesion: sesionLocal.idSesion }),
              });
            } catch {
              // Limpiar sesión local incluso si la petición falla
            }
          }
          this.redirigirALogin();
        });
      }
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
        // Mantiene sesión local previamente verificada en login si falla momentáneamente la red
      }

      if (sesionVigente.restringidaCambioPassword) {
        window.location.replace('/cambiar-password.html');
        return;
      }

      const autorizado =
        sesionVigente.perfil === 'Jefa Académica' ||
        (Array.isArray(sesionVigente.permisos) &&
          sesionVigente.permisos.some((p) => p.modulo === 'cursos'));

      if (!autorizado) {
        this.mostrarResultado(
          this.alertaGeneral,
          'error',
          'Su perfil no está autorizado para acceder al módulo de Gestión de Cursos. Redirigiendo al panel principal...',
          'Acceso denegado'
        );
        window.setTimeout(() => window.location.replace('/panel.html'), 1400);
        return;
      }

      this.sesionActiva = sesionVigente;
      this.spanCorreo.textContent = sesionVigente.usuarioCorreo || '';
      this.spanPerfil.textContent = sesionVigente.perfil || 'Jefa Académica';

      this.vincularEventos();
      await this.cargarCatalogos();
      await this.cargarCursos();
    }
  }

  const pantalla = new PantallaGestionCursos();

  // Exposición modular para integración limpia con Turno 2 (Steven — RF-09) y siguientes turnos
  window.recargarListadoCursos = () => pantalla.cargarCursos();
  window.SICCursos = {
    pantalla,
    cargarCursos: () => pantalla.cargarCursos(),
    recargarListadoCursos: () => pantalla.cargarCursos(),
    obtenerCursosCargados: () => [...pantalla.cursosCargados],
    obtenerCatalogos: () => ({
      modalidades: [...pantalla.catalogos.modalidades],
      tiposCurso: [...pantalla.catalogos.tiposCurso],
    }),
    obtenerEncabezadosAuth: () => pantalla.obtenerEncabezadosAuth(),
    seleccionarCursoParaCondiciones: (codigo, opciones) =>
      pantalla.seleccionarCursoParaCondiciones(codigo, opciones),
  };

  pantalla.inicializar();
})();
