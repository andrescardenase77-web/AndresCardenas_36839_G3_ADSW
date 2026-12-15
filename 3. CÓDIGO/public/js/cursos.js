/**
 * PantallaGestionCursos (Boundary — CU-04 / Sprint 3)
 * Implementa en Turno 1 (Camila Bohórquez — SCRUM-16 / RF-08):
 *  - SCRUM-55 / RF-08-1: Verificación de sesión autorizada de Jefa Académica (FMT-01),
 *    carga dinámica de catálogos vigentes desde `GET /api/cursos/catalogos` (RNF-18 / FMT-04),
 *    captura y validación de información académica básica (`capturarInformacionAcademica`),
 *    registro de cursos en estado inicial `Borrador` vía `POST /api/cursos` conservando el 100 %
 *    de los datos válidos ante cualquier error (RNF-02), listado resumido vía `GET /api/cursos`
 *    y emisión de `CustomEvent('sic:curso-creado', { detail: { curso } })` para Turno 2 (RF-09).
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

        // Estado de condiciones (RF-09)
        const tdCondiciones = document.createElement('td');
        const spanCond = document.createElement('span');
        if (curso.tieneCondiciones && curso.condicion) {
          spanCond.className = 'insignia-estado insignia-activo';
          spanCond.textContent = curso.gratuito ? 'Gratuito' : `$${Number(curso.condicion.costo).toFixed(2)}`;
        } else {
          spanCond.className = 'texto-ayuda';
          spanCond.textContent = 'Pendiente (RF-09)';
        }
        tdCondiciones.appendChild(spanCond);

        tr.appendChild(tdCodigo);
        tr.appendChild(tdNombre);
        tr.appendChild(tdModalidad);
        tr.appendChild(tdTipo);
        tr.appendChild(tdHoras);
        tr.appendChild(tdEstado);
        tr.appendChild(tdCondiciones);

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

      // Limpiar error individual al corregir cada campo
      Object.entries(this.campos).forEach(([clave, elemento]) => {
        if (!elemento) return;
        const eventoLimpieza = elemento.tagName === 'SELECT' ? 'change' : 'input';
        elemento.addEventListener(eventoLimpieza, () => this.marcarErrorCampo(clave, ''));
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
  };

  pantalla.inicializar();
})();
