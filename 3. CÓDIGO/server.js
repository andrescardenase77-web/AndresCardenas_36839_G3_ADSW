/**
 * Punto de entrada principal del servidor SIC (Sistema de Inscripción a Cursos — CEPEIGE).
 * Configura Express, archivos estáticos, rutas REST y middleware centralizado de errores.
 */
const path = require('path');
const express = require('express');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const authRoutes = require('./src/modulos/autenticacion/rutas/auth.routes');
const docentesRoutes = require('./src/modulos/docentes/rutas/docentes.routes');
const cursosRoutes = require('./src/modulos/cursos/rutas/cursos.routes');
const { verificarConexion } = require('./config/db');

/**
 * Construye la aplicación Express (exportable para pruebas de integración).
 * @param {Object} [opciones]
 * @param {import('express').Router} [opciones.authRouter]
 * @param {import('express').Router} [opciones.docentesRouter]
 * @param {import('express').Router} [opciones.cursosRouter]
 */
function crearApp({
  authRouter = authRoutes,
  docentesRouter = docentesRoutes,
  cursosRouter = cursosRoutes,
} = {}) {
  const app = express();

  // Middlewares base
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));

  // Archivos estáticos del frontend (HTML5, CSS3, JS vanilla)
  const rutaPublic = path.join(__dirname, 'public');
  app.use(express.static(rutaPublic));

  // Ruta raíz: redirige a la pantalla de inicio de sesión
  app.get('/', (_req, res) => {
    res.redirect('/login.html');
  });

  // Endpoint ligero de diagnóstico del servidor
  app.get('/api/health', async (_req, res) => {
    const dbConfigurada = Boolean(process.env.DATABASE_URL);
    const estadoDb = dbConfigurada
      ? await verificarConexion()
      : { conectado: false, mensaje: 'DATABASE_URL no configurada en .env' };

    res.status(200).json({
      sistema: 'SIC - CEPEIGE',
      estado: 'ok',
      baseDatos: estadoDb,
      timestamp: new Date().toISOString(),
    });
  });

  // Rutas del módulo de autenticación (CU-01)
  app.use('/api/auth', authRouter);

  // Rutas del módulo de gestión de docentes (CU-03 — Sprint 2)
  app.use('/api/docentes', docentesRouter);

  // Rutas del módulo de gestión de cursos (CU-04 — Sprint 3)
  app.use('/api/cursos', cursosRouter);

  // Manejo de rutas API no encontradas
  app.use('/api', (_req, res) => {
    res.status(404).json({
      exito: false,
      codigo: 'RUTA_NO_ENCONTRADA',
      mensaje: 'El recurso solicitado no existe en la API.',
    });
  });

  // Middleware centralizado de manejo de errores
  app.use((err, _req, res, _next) => {
    const statusCode = err.statusCode || (err.type === 'entity.parse.failed' ? 400 : 500);
    const esDesarrollo = (process.env.NODE_ENV || 'development') === 'development';

    if (statusCode >= 500) {
      console.error('[SERVER ERROR]', err.code || 'INTERNAL_ERROR', err.message);
    }

    const respuesta = {
      exito: false,
      codigo: err.code || (statusCode === 400 ? 'SOLICITUD_INVALIDA' : 'ERROR_INTERNO'),
      mensaje:
        err.type === 'entity.parse.failed'
          ? 'El cuerpo JSON enviado no es válido.'
          : statusCode >= 500 && !esDesarrollo
            ? 'Ocurrió un error interno en el servidor. Intente nuevamente.'
            : err.message || 'Ocurrió un error al procesar la solicitud.',
    };

    res.status(statusCode).json(respuesta);
  });

  return app;
}

const app = crearApp();

// Iniciar el servidor HTTP solo cuando se ejecuta directamente (`node server.js`)
if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, () => {
    console.log(`[SIC-CEPEIGE] Servidor activo en http://localhost:${PORT}`);
    console.log(`[SIC-CEPEIGE] Pantalla de acceso: http://localhost:${PORT}/login.html`);
    if (!process.env.DATABASE_URL) {
      console.warn(
        '[SIC-CEPEIGE] Aviso: DATABASE_URL no está configurada (.env). Configure Supabase para habilitar persistencia.'
      );
    }
  });
}

module.exports = app;
module.exports.crearApp = crearApp;
