/**
 * Rutas REST del módulo de Gestión de Cursos (`/api/cursos` — CU-04 / Sprint 3).
 * Se comunica exclusivamente con `GestionCursosFachada` (Patrón Fachada) y valida
 * que la solicitud provenga de una sesión activa autorizada para el perfil Jefa Académica (FMT-01).
 *
 * Endpoints implementados:
 *  - GET  /api/cursos/catalogos            -> Catálogos vigentes de modalidad y tipo (Turno 1: Camila Bohórquez — RNF-18)
 *  - GET  /api/cursos                      -> Listado de cursos registrados (Turno 1: Camila Bohórquez — RF-08 / soporte RF-09)
 *  - POST /api/cursos                      -> RF-08 Registrar información académica del curso (Turno 1: Camila Bohórquez — SCRUM-16)
 *  - GET  /api/cursos/:codigo              -> Consulta de curso por código único con sus condiciones (soporte RF-09)
 *  - PUT  /api/cursos/:codigo/condiciones  -> RF-09 Configurar condiciones de inscripción y ejecución (Turno 2: Steven Benalcázar — SCRUM-17)
 */
const express = require('express');
const GestionCursosFachada = require('../fachada/GestionCursosFachada');
const AutenticacionFachada = require('../../autenticacion/fachada/AutenticacionFachada');

/**
 * Extrae el identificador de sesión desde encabezados HTTP estándar del SIC (`x-sesion-id` o `Bearer`).
 * @param {import('express').Request} req
 * @returns {string}
 */
function extraerIdSesion(req) {
  const authHeader = req.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  return (req.get('x-sesion-id') || bearerToken || '').trim();
}

/**
 * Verifica si una sesión tiene autorización para operar sobre el módulo de cursos (FMT-01).
 * @param {Object} sesion
 * @returns {boolean}
 */
function tienePermisoCursos(sesion) {
  if (!sesion) {
    return false;
  }
  if (sesion.perfil === 'Jefa Académica') {
    return true;
  }
  return Array.isArray(sesion.permisos) && sesion.permisos.some((p) => p.modulo === 'cursos');
}

/**
 * Fábrica de router que permite inyectar fachada y validador de sesión en pruebas (RNF-18).
 * @param {GestionCursosFachada} [fachadaInstancia]
 * @param {Object} [opciones]
 * @param {AutenticacionFachada} [opciones.authFachada]
 * @param {(idSesion: string) => Promise<Object>} [opciones.obtenerSesion]
 * @returns {import('express').Router}
 */
function crearCursosRouter(
  fachadaInstancia = new GestionCursosFachada(),
  opciones = {}
) {
  const router = express.Router();
  const authFachada = opciones.authFachada || new AutenticacionFachada();
  const resolverSesion =
    typeof opciones.obtenerSesion === 'function'
      ? opciones.obtenerSesion
      : (idSesion) => authFachada.obtenerSesion(idSesion);

  /**
   * Middleware de control de acceso FMT-01 para el módulo de cursos.
   * Exige sesión activa no restringida perteneciente al perfil Jefa Académica.
   */
  async function verificarAccesoCursos(req, res, next) {
    try {
      const idSesion = extraerIdSesion(req);
      if (!idSesion) {
        return res.status(401).json({
          exito: false,
          codigo: 'SESION_REQUERIDA',
          mensaje: 'Debe iniciar sesión con el perfil Jefa Académica para gestionar cursos.',
        });
      }

      const resultadoSesion = await resolverSesion(idSesion);
      if (!resultadoSesion || !resultadoSesion.exito || !resultadoSesion.sesion) {
        return res.status(401).json({
          exito: false,
          codigo: 'SESION_INVALIDA',
          mensaje: 'Su sesión no es válida o ha expirado. Inicie sesión nuevamente.',
        });
      }

      const { sesion } = resultadoSesion;
      if (sesion.activa === false) {
        return res.status(401).json({
          exito: false,
          codigo: 'SESION_INVALIDA',
          mensaje: 'Su sesión no es válida o ha expirado. Inicie sesión nuevamente.',
        });
      }

      if (sesion.restringidaCambioPassword) {
        return res.status(403).json({
          exito: false,
          codigo: 'CAMBIO_PASSWORD_OBLIGATORIO',
          mensaje:
            'Debe cambiar su contraseña temporal antes de acceder al módulo de Gestión de Cursos.',
        });
      }

      if (!tienePermisoCursos(sesion)) {
        return res.status(403).json({
          exito: false,
          codigo: 'PERFIL_NO_AUTORIZADO',
          mensaje: 'Solo el perfil Jefa Académica está autorizado para gestionar cursos.',
        });
      }

      req.sesionActiva = sesion;
      req.responsable = sesion.usuarioCorreo || 'sistema';
      return next();
    } catch (error) {
      return next(error);
    }
  }

  router.use(verificarAccesoCursos);

  /**
   * GET /api/cursos/catalogos — Obtiene los catálogos vigentes de modalidades y tipos de curso (RNF-18 / FMT-04).
   * Comunica exclusivamente con `GestionCursosFachada.obtenerCatalogos()`.
   */
  router.get('/catalogos', (_req, res, next) => {
    try {
      const resultado = fachadaInstancia.obtenerCatalogos();
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * GET /api/cursos — Lista los cursos registrados (RF-08 y selector de cursos para RF-09).
   * Comunica exclusivamente con `GestionCursosFachada.listarCursos(filtros, responsable)`.
   */
  router.get('/', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.listarCursos(req.query || {}, req.responsable);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * POST /api/cursos — RF-08 Registrar información académica del curso en estado Borrador
   * (Turno 1: Camila Bohórquez — SCRUM-16 / SCRUM-56 / SCRUM-57)
   * Comunica exclusivamente con `GestionCursosFachada.registrarInformacionAcademica(datos, responsable)`.
   */
  router.post('/', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.registrarInformacionAcademica(
        req.body || {},
        req.responsable
      );
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 201).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * GET /api/cursos/:codigo — Recupera un curso específico junto con sus condiciones configuradas.
   * Comunica exclusivamente con `GestionCursosFachada.obtenerCursoPorCodigo(codigo, responsable)`.
   */
  router.get('/:codigo', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.obtenerCursoPorCodigo(
        req.params.codigo,
        req.responsable
      );
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * PUT /api/cursos/:codigo/condiciones — RF-09 Configurar condiciones de inscripción y ejecución
   * (Turno 2: Steven Daniel Benalcázar Paspuel — SCRUM-17 / SCRUM-60 / SCRUM-61)
   * Comunica exclusivamente con `GestionCursosFachada.configurarCondiciones(codigo, condiciones, responsable)`.
   */
  router.put('/:codigo/condiciones', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.configurarCondiciones(
        req.params.codigo,
        req.body || {},
        req.responsable
      );
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = crearCursosRouter();
module.exports.crearCursosRouter = crearCursosRouter;
