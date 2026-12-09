/**
 * Panel Principal del SIC — Muestra únicamente los módulos autorizados por perfil (FMT-01 / CA-01).
 * Si la sesión está restringida por contraseña temporal (CA-04), redirige obligatoriamente
 * a `/cambiar-password.html` manteniendo deshabilitadas las demás funciones.
 */
(() => {
  const CLAVE_SESION_STORAGE = 'sic_sesion';

  const spanCorreo = document.getElementById('panel-usuario-correo');
  const spanPerfil = document.getElementById('panel-usuario-perfil');
  const subtituloPanel = document.getElementById('subtitulo-panel');
  const rejillaModulos = document.getElementById('rejilla-modulos');
  const alertaPanel = document.getElementById('alerta-panel');
  const btnCerrarSesion = document.getElementById('btn-cerrar-sesion');

  function mostrarAlerta(tipo, mensaje) {
    alertaPanel.className = `alerta visible alerta-${tipo}`;
    alertaPanel.textContent = mensaje;
  }

  function obtenerSesionLocal() {
    try {
      const crudo = sessionStorage.getItem(CLAVE_SESION_STORAGE);
      return crudo ? JSON.parse(crudo) : null;
    } catch {
      return null;
    }
  }

  function redirigirALogin() {
    sessionStorage.removeItem(CLAVE_SESION_STORAGE);
    window.location.replace('/login.html');
  }

  function renderizarModulos(permisos) {
    rejillaModulos.textContent = '';

    if (!Array.isArray(permisos) || permisos.length === 0) {
      mostrarAlerta(
        'advertencia',
        'Su perfil no cuenta con módulos habilitados actualmente. Contacte al Jefe TICS.'
      );
      return;
    }

    permisos.forEach((permiso) => {
      const articulo = document.createElement('article');
      articulo.className = 'tarjeta-modulo';

      const bloqueInfo = document.createElement('div');
      const titulo = document.createElement('h3');
      titulo.textContent = permiso.titulo || permiso.modulo;

      const descripcion = document.createElement('p');
      descripcion.textContent = permiso.descripcion || 'Módulo autorizado para su perfil.';

      const listaAcciones = document.createElement('div');
      listaAcciones.className = 'lista-permisos';

      (permiso.acciones || []).forEach((accion) => {
        const badge = document.createElement('span');
        badge.className = 'etiqueta-permiso';
        badge.textContent = accion;
        listaAcciones.appendChild(badge);
      });

      bloqueInfo.appendChild(titulo);
      bloqueInfo.appendChild(descripcion);
      bloqueInfo.appendChild(listaAcciones);

      const bloqueAccion = document.createElement('div');
      const enlace = document.createElement('a');
      enlace.className = 'btn btn-secundario btn-bloque';
      enlace.textContent = 'Abrir módulo';

      if (permiso.ruta && !permiso.ruta.startsWith('#')) {
        enlace.href = permiso.ruta;
      } else {
        enlace.href = permiso.ruta || '#';
        enlace.addEventListener('click', (e) => {
          e.preventDefault();
          mostrarAlerta(
            'info',
            `El módulo "${permiso.titulo}" está habilitado para su perfil y se integrará en los próximos sprints.`
          );
        });
      }

      bloqueAccion.appendChild(enlace);
      articulo.appendChild(bloqueInfo);
      articulo.appendChild(bloqueAccion);
      rejillaModulos.appendChild(articulo);
    });
  }

  async function inicializarPanel() {
    const sesionLocal = obtenerSesionLocal();
    if (!sesionLocal || !sesionLocal.idSesion) {
      redirigirALogin();
      return;
    }

    // Protección CA-04: una sesión restringida jamás puede acceder al panel principal
    if (sesionLocal.restringidaCambioPassword) {
      window.location.replace('/cambiar-password.html');
      return;
    }

    let sesionVigente = sesionLocal;

    // Validar contra el servidor que la sesión siga activa y sincronizar permisos
    try {
      const resp = await fetch(`/api/auth/sesion/${encodeURIComponent(sesionLocal.idSesion)}`, {
        headers: { Accept: 'application/json' },
      });
      if (resp.status === 401) {
        redirigirALogin();
        return;
      }
      if (resp.ok) {
        const datos = await resp.json();
        if (datos.exito && datos.sesion) {
          sesionVigente = datos.sesion;
          sessionStorage.setItem(CLAVE_SESION_STORAGE, JSON.stringify(sesionVigente));
          if (sesionVigente.restringidaCambioPassword) {
            window.location.replace('/cambiar-password.html');
            return;
          }
        }
      }
    } catch {
      // Si hay error momentáneo de red, se muestra la sesión local ya verificada en login
    }

    spanCorreo.textContent = sesionVigente.usuarioCorreo || '';
    spanPerfil.textContent = sesionVigente.perfil || 'Sin perfil';
    subtituloPanel.textContent = `Perfil activo: ${sesionVigente.perfil}. Se muestran únicamente las funciones permitidas por la matriz FMT-01.`;

    renderizarModulos(sesionVigente.permisos);
  }

  btnCerrarSesion.addEventListener('click', async () => {
    const sesionLocal = obtenerSesionLocal();
    if (sesionLocal && sesionLocal.idSesion) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idSesion: sesionLocal.idSesion }),
        });
      } catch {
        // Limpiar sesión local incluso si la petición de cierre falla
      }
    }
    redirigirALogin();
  });

  inicializarPanel();
})();
