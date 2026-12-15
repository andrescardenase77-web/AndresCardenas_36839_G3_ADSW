/**
 * Rutas REST del módulo de Gestión de Docentes (`/api/docentes` — CU-03 / Sprint 2).
 * Se comunica exclusivamente con `GestionDocentesFachada` (Patrón Fachada) y valida
 * que la solicitud provenga de una sesión activa autorizada para el perfil Jefa Académica (FMT-01).
 *
 * Endpoints implementados:
 *  - POST   /api/docentes                  -> RF-06 Registrar docente (Turno 4: Andrés Cárdenas — SCRUM-12)
 *  - GET    /api/docentes                  -> RF-07 Consultar docentes (Turno 5: Camila Bohórquez — SCRUM-13)
 *  - GET    /api/docentes/:identificacion  -> RF-07 Detalle de docente (Turno 5: Camila Bohórquez — SCRUM-13)
 *  - PUT    /api/docentes/:identificacion  -> RF-32 Actualizar docente (Turno 6: Steven Benalcázar — SCRUM-14)
 *  - DELETE /api/docentes/:identificacion  -> RF-33 Eliminar docente (baja lógica) (Turno 4: Andrés Cárdenas — SCRUM-15)
 */
const express = require('express');
const GestionDocentesFachada = require('../fachada/GestionDocentesFachada');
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
 * Verifica si una sesión tiene autorización para operar sobre el módulo de docentes (FMT-01).
 * @param {Object} sesion
 * @returns {boolean}
 */
function tienePermisoDocentes(sesion) {
  if (!sesion) {
    return false;
  }
  if (sesion.perfil === 'Jefa Académica') {
    return true;
  }
  return Array.isArray(sesion.permisos) && sesion.permisos.some((p) => p.modulo === 'docentes');
}

/**
 * Fábrica de router que permite inyectar fachada y validador de sesión en pruebas (RNF-18).
 * @param {GestionDocentesFachada} [fachadaInstancia]
 * @param {Object} [opciones]
 * @param {AutenticacionFachada} [opciones.authFachada]
 * @param {(idSesion: string) => Promise<Object>} [opciones.obtenerSesion]
 * @returns {import('express').Router}
 */
function crearDocentesRouter(
  fachadaInstancia = new GestionDocentesFachada(),
  opciones = {}
) {
  const router = express.Router();
  const authFachada = opciones.authFachada || new AutenticacionFachada();
  const resolverSesion =
    typeof opciones.obtenerSesion === 'function'
      ? opciones.obtenerSesion
      : (idSesion) => authFachada.obtenerSesion(idSesion);

  /**
   * Middleware de control de acceso FMT-01 para el módulo de docentes.
   * Exige sesión activa no restringida perteneciente al perfil Jefa Académica.
   */
  async function verificarAccesoDocentes(req, res, next) {
    try {
      const idSesion = extraerIdSesion(req);
      if (!idSesion) {
        return res.status(401).json({
          exito: false,
          codigo: 'SESION_REQUERIDA',
          mensaje: 'Debe iniciar sesión con el perfil Jefa Académica para gestionar docentes.',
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
            'Debe cambiar su contraseña temporal antes de acceder al módulo de Gestión de Docentes.',
        });
      }

      if (!tienePermisoDocentes(sesion)) {
        return res.status(403).json({
          exito: false,
          codigo: 'PERFIL_NO_AUTORIZADO',
          mensaje: 'Solo el perfil Jefa Académica está autorizado para gestionar docentes.',
        });
      }

      req.sesionActiva = sesion;
      req.responsable = sesion.usuarioCorreo || 'sistema';
      return next();
    } catch (error) {
      return next(error);
    }
  }

  router.use(verificarAccesoDocentes);

  /**
   * GET /api/docentes — RF-07 Consultar docentes por criterios (Turno 5: Camila Bohórquez — SCRUM-13)
   * Comunica exclusivamente con `GestionDocentesFachada.consultarDocentes(criterios, responsable)`.
   */
  router.get('/', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.consultarDocentes(req.query || {}, req.responsable);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * GET /api/docentes/:identificacion — RF-07 Obtener detalle completo de un docente
   * (Turno 5: Camila Bohórquez — SCRUM-13)
   * Comunica exclusivamente con `GestionDocentesFachada.obtenerDetalleDocente(identificacion, responsable)`.
   */
  router.get('/:identificacion', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.obtenerDetalleDocente(
        req.params.identificacion,
        req.responsable
      );
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * POST /api/docentes — RF-06 Registrar docente (Turno 4: Andrés Cárdenas — SCRUM-12)
   * Comunica exclusivamente con `GestionDocentesFachada.registrarDocente(datos, responsable)`.
   */
  router.post('/', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.registrarDocente(req.body || {}, req.responsable);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 201).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * PUT /api/docentes/:identificacion — RF-32 Actualizar información del docente
   * (Turno 6: Steven Benalcázar — SCRUM-14 / SCRUM-48 / SCRUM-49)
   * Comunica exclusivamente con `GestionDocentesFachada.actualizarDocente(identificacion, datosNuevos, responsable)`.
   */
  router.put('/:identificacion', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.actualizarDocente(
        req.params.identificacion,
        req.body || {},
        req.responsable
      );
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * DELETE /api/docentes — Validación defensiva de identificación vacía (SCRUM-52 / RF-33-2).
   * Comunica exclusivamente con `GestionDocentesFachada.eliminarDocente('', responsable)`.
   */
  router.delete('/', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.eliminarDocente('', req.responsable);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 400).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * DELETE /api/docentes/:identificacion — RF-33 Eliminar docente (baja lógica)
   * (Turno 4 / Cierre SCRUM-15: Andrés Cárdenas — SCRUM-52, SCRUM-53)
   * Comunica exclusivamente con `GestionDocentesFachada.eliminarDocente(identificacion, responsable)`.
   */
  router.delete('/:identificacion', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.eliminarDocente(
        req.params.identificacion,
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

module.exports = crearDocentesRouter();
module.exports.crearDocentesRouter = crearDocentesRouter;
