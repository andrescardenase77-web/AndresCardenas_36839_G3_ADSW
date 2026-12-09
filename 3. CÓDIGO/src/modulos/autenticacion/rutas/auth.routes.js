/**
 * Rutas REST del módulo de Autenticación (`/api/auth`).
 * Utiliza únicamente `AutenticacionFachada` (Patrón Fachada) para desacoplar
 * la capa HTTP de los subsistemas internos de autenticación y auditoría.
 */
const express = require('express');
const AutenticacionFachada = require('../fachada/AutenticacionFachada');

/**
 * Fábrica de router que permite inyectar una fachada personalizada en pruebas.
 * @param {AutenticacionFachada} [fachadaInstancia]
 * @returns {import('express').Router}
 */
function crearAuthRouter(fachadaInstancia = new AutenticacionFachada()) {
  const router = express.Router();

  /**
   * POST /api/auth/login — RF-04 Iniciar sesión (Turno 1: Andrés Cárdenas — SCRUM-9)
   */
  router.post('/login', async (req, res, next) => {
    try {
      const { correo, contrasena } = req.body || {};
      const resultado = await fachadaInstancia.iniciarSesion(correo, contrasena);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * GET /api/auth/sesion/:idSesion — Verifica vigencia y permisos de una sesión activa
   */
  router.get('/sesion/:idSesion', async (req, res, next) => {
    try {
      const resultado = await fachadaInstancia.obtenerSesion(req.params.idSesion);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * POST /api/auth/logout — Cierra la sesión activa
   */
  router.post('/logout', async (req, res, next) => {
    try {
      const { idSesion } = req.body || {};
      const resultado = await fachadaInstancia.cerrarSesion(idSesion);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * PUT /api/auth/cambiar-contrasena — RF-05 Cambiar contraseña (Turno 2: Camila Bohórquez — SCRUM-10)
   * Comunica únicamente con `AutenticacionFachada.cambiarContrasena(...)` (Patrón Fachada).
   */
  router.put('/cambiar-contrasena', async (req, res, next) => {
    try {
      const {
        correo,
        contrasenaActual,
        nuevaContrasena,
        confirmacion,
        idSesion: idSesionBody,
      } = req.body || {};

      const authHeader = req.get('authorization') || '';
      const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const idSesion = req.get('x-sesion-id') || bearerToken || idSesionBody || '';

      const resultado = await fachadaInstancia.cambiarContrasena(
        correo,
        contrasenaActual,
        nuevaContrasena,
        confirmacion,
        { idSesion, requerirIdSesion: true }
      );
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * POST /api/auth/recuperar-contrasena — RF-27 Solicitar enlace de recuperación
   * (Turno 3: Steven Daniel Benalcázar — SCRUM-11 / SCRUM-36).
   * Comunica exclusivamente con `AutenticacionFachada.recuperarContrasena(correo)` (Patrón Fachada).
   */
  router.post('/recuperar-contrasena', async (req, res, next) => {
    try {
      const { correo } = req.body || {};
      const resultado = await fachadaInstancia.recuperarContrasena(correo);
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  /**
   * POST /api/auth/restablecer-contrasena — RF-27 Restablecer contraseña con token de un solo uso
   * (Turno 3: Steven Daniel Benalcázar — SCRUM-11 / SCRUM-37).
   * Comunica exclusivamente con `AutenticacionFachada.restablecerContrasena(...)` (Patrón Fachada).
   */
  router.post('/restablecer-contrasena', async (req, res, next) => {
    try {
      const { token, nuevaContrasena, confirmacion } = req.body || {};
      const resultado = await fachadaInstancia.restablecerContrasena(
        token,
        nuevaContrasena,
        confirmacion
      );
      const { statusCode, ...cuerpo } = resultado;
      return res.status(statusCode || 200).json(cuerpo);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = crearAuthRouter();
module.exports.crearAuthRouter = crearAuthRouter;
