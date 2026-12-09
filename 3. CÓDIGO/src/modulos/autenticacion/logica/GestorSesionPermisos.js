/**
 * GestorSesionPermisos — Matriz de permisos por perfil (FMT-01) y construcción de sesiones.
 * Trazabilidad: RF-04 (CA-01, CA-04, flujo 8.a), FMT-01 (SRS-119), FMT-02.
 */
const crypto = require('crypto');
const Sesion = require('../modelo/Sesion');

/**
 * Matriz normativa FMT-01:
 * Cada perfil únicamente recibe los módulos y acciones permitidos en su dominio.
 * Acciones normalizadas: Ver, Crear, Modificar, Aprobar, Exportar.
 */
const MATRIZ_PERMISOS_FMT01 = Object.freeze({
  'Jefe TICS': [
    {
      modulo: 'usuarios',
      titulo: 'Gestión de Usuarios',
      descripcion: 'Administrar cuentas institucionales, altas y estados de acceso.',
      ruta: '#modulo-usuarios',
      acciones: ['Ver', 'Crear', 'Modificar'],
    },
    {
      modulo: 'perfiles',
      titulo: 'Perfiles y Permisos',
      descripcion: 'Configurar perfiles institucionales y permisos de acceso (FMT-01).',
      ruta: '#modulo-perfiles',
      acciones: ['Ver', 'Crear', 'Modificar'],
    },
    {
      modulo: 'auditoria',
      titulo: 'Auditoría y Accesos',
      descripcion: 'Consultar bitácora de eventos de autenticación y seguridad.',
      ruta: '#modulo-auditoria',
      acciones: ['Ver', 'Exportar'],
    },
  ],
  'Jefa Académica': [
    {
      modulo: 'docentes',
      titulo: 'Gestión de Docentes',
      descripcion: 'Registrar, consultar, actualizar y gestionar docentes del CEPEIGE.',
      ruta: '/docentes.html',
      acciones: ['Ver', 'Crear', 'Modificar'],
    },
    {
      modulo: 'cursos',
      titulo: 'Gestión de Cursos',
      descripcion: 'Planificar, publicar y administrar la oferta académica de cursos.',
      ruta: '#modulo-cursos',
      acciones: ['Ver', 'Crear', 'Modificar'],
    },
    {
      modulo: 'inscripciones',
      titulo: 'Inscripciones Académicas',
      descripcion: 'Supervisar nóminas, cupos y estados de inscripción.',
      ruta: '#modulo-inscripciones',
      acciones: ['Ver', 'Modificar', 'Exportar'],
    },
    {
      modulo: 'becas',
      titulo: 'Gestión de Becas',
      descripcion: 'Evaluar postulaciones y administrar beneficios académicos.',
      ruta: '#modulo-becas',
      acciones: ['Ver', 'Crear', 'Modificar', 'Aprobar'],
    },
    {
      modulo: 'reportes_academicos',
      titulo: 'Reportes Académicos',
      descripcion: 'Generar reportes de cursos, docentes e inscripciones.',
      ruta: '#modulo-reportes-academicos',
      acciones: ['Ver', 'Exportar'],
    },
  ],
  'Jefe Financiero': [
    {
      modulo: 'comprobantes',
      titulo: 'Validación de Comprobantes',
      descripcion: 'Verificar y aprobar comprobantes de pago de inscripciones.',
      ruta: '#modulo-comprobantes',
      acciones: ['Ver', 'Aprobar'],
    },
    {
      modulo: 'reportes_financieros',
      titulo: 'Reportes Financieros',
      descripcion: 'Consultar y exportar conciliaciones y reportes de recaudación.',
      ruta: '#modulo-reportes-financieros',
      acciones: ['Ver', 'Exportar'],
    },
  ],
  Director: [
    {
      modulo: 'reportes_academicos',
      titulo: 'Reportes Académicos',
      descripcion: 'Consultar indicadores ejecutivos de cursos e inscripciones.',
      ruta: '#modulo-reportes-academicos',
      acciones: ['Ver', 'Exportar'],
    },
    {
      modulo: 'reportes_financieros',
      titulo: 'Reportes Financieros',
      descripcion: 'Consultar resúmenes ejecutivos de ingresos y becas.',
      ruta: '#modulo-reportes-financieros',
      acciones: ['Ver', 'Exportar'],
    },
    {
      modulo: 'becas',
      titulo: 'Aprobación de Becas',
      descripcion: 'Revisar y aprobar resoluciones institucionales de becas.',
      ruta: '#modulo-becas',
      acciones: ['Ver', 'Aprobar'],
    },
  ],
  Participante: [
    {
      modulo: 'catalogo_cursos',
      titulo: 'Catálogo de Cursos',
      descripcion: 'Explorar cursos publicados y vigentes del CEPEIGE.',
      ruta: '#modulo-catalogo-cursos',
      acciones: ['Ver'],
    },
    {
      modulo: 'mis_inscripciones',
      titulo: 'Mis Inscripciones',
      descripcion: 'Completar inscripciones, adjuntar comprobantes y consultar estado.',
      ruta: '#modulo-mis-inscripciones',
      acciones: ['Ver', 'Crear'],
    },
  ],
});

/** Alias admitidos para tolerar variantes de género/nomenclatura en historias de usuario */
const ALIAS_PERFILES = Object.freeze({
  'Jefe Académico': 'Jefa Académica',
});

/** Único permiso concedido durante sesión restringida por contraseña temporal (CA-04 / 7.a) */
const PERMISO_CAMBIO_PASSWORD_OBLIGATORIO = Object.freeze([
  {
    modulo: 'cambiar_password',
    titulo: 'Cambio Obligatorio de Contraseña',
    descripcion: 'Debe actualizar su contraseña temporal antes de acceder a las demás funciones.',
    ruta: '/cambiar-password.html',
    acciones: ['Modificar'],
  },
]);

class GestorSesionPermisos {
  /**
   * Resuelve el nombre canónico del perfil según la matriz FMT-01.
   * @param {string|null} perfil
   * @returns {string|null}
   */
  resolverPerfilCanonico(perfil) {
    if (typeof perfil !== 'string') {
      return null;
    }
    const limpio = perfil.trim();
    if (!limpio) {
      return null;
    }
    const canonico = ALIAS_PERFILES[limpio] || limpio;
    return Object.prototype.hasOwnProperty.call(MATRIZ_PERMISOS_FMT01, canonico) ? canonico : null;
  }

  /**
   * Verifica si el perfil del usuario está activo y definido en FMT-01 (flujo 8.a).
   * @param {string|null} perfil
   * @returns {boolean}
   */
  esPerfilActivo(perfil) {
    return this.resolverPerfilCanonico(perfil) !== null;
  }

  /**
   * Obtiene una copia profunda de los permisos exclusivos del perfil según FMT-01.
   * @param {string} perfil
   * @returns {Array<Object>}
   */
  obtenerPermisosPorPerfil(perfil) {
    const canonico = this.resolverPerfilCanonico(perfil);
    if (!canonico) {
      return [];
    }
    return MATRIZ_PERMISOS_FMT01[canonico].map((item) => ({
      ...item,
      acciones: [...item.acciones],
    }));
  }

  /**
   * Construye una entidad Sesion nueva (completa o restringida para cambio obligatorio).
   * @param {import('../modelo/Usuario')} usuario
   * @returns {Sesion}
   */
  construirSesion(usuario) {
    const perfilCanonico = this.resolverPerfilCanonico(usuario.perfil);
    if (!perfilCanonico) {
      const error = new Error('El usuario no tiene un perfil de acceso activo asignado.');
      error.code = 'SIN_PERFIL_ACTIVO';
      throw error;
    }

    const restringida = Boolean(usuario.contrasenaTemporal);
    const permisos = restringida
      ? PERMISO_CAMBIO_PASSWORD_OBLIGATORIO.map((item) => ({
          ...item,
          acciones: [...item.acciones],
        }))
      : this.obtenerPermisosPorPerfil(perfilCanonico);

    return new Sesion({
      idSesion: crypto.randomUUID(),
      usuarioCorreo: usuario.correo,
      perfil: perfilCanonico,
      permisos,
      restringidaCambioPassword: restringida,
      fechaInicio: new Date(),
      activa: true,
    });
  }
}

module.exports = {
  GestorSesionPermisos,
  MATRIZ_PERMISOS_FMT01,
  PERMISO_CAMBIO_PASSWORD_OBLIGATORIO,
};
