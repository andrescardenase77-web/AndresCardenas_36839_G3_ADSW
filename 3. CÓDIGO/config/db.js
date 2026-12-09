/**
 * Configuración de conexión a PostgreSQL / Supabase mediante pool de `pg`.
 * Cumple RNF-18 (modularidad) y política de seguridad: solo lee credenciales desde `.env`.
 */
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

let poolInstancia = null;

/**
 * Construye las opciones SSL según las variables de entorno.
 * Supabase exige SSL; en PostgreSQL local puede desactivarse con DB_SSL=false.
 */
function construirConfiguracionSSL() {
  const dbSsl = (process.env.DB_SSL || 'true').toLowerCase();
  if (dbSsl === 'false' || dbSsl === '0') {
    return false;
  }
  return {
    rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true',
  };
}

/**
 * Obtiene (o inicializa de forma perezosa) el pool de conexiones a PostgreSQL.
 * @returns {import('pg').Pool}
 */
function obtenerPool() {
  if (poolInstancia) {
    return poolInstancia;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    const error = new Error(
      'La variable de entorno DATABASE_URL no está configurada. Copie .env.example a .env y configure su conexión a Supabase/PostgreSQL.'
    );
    error.code = 'DB_CONFIG_MISSING';
    error.statusCode = 500;
    throw error;
  }

  poolInstancia = new Pool({
    connectionString,
    ssl: construirConfiguracionSSL(),
    max: Number(process.env.DB_POOL_MAX) || 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  poolInstancia.on('error', (err) => {
    console.error('[DB] Error inesperado en cliente inactivo del pool:', err.message);
  });

  return poolInstancia;
}

/**
 * Ejecuta una consulta parametrizada sobre el pool de conexiones.
 * @param {string} texto Consulta SQL parametrizada ($1, $2, ...)
 * @param {Array} [parametros] Valores de los parámetros
 */
async function query(texto, parametros = []) {
  const pool = obtenerPool();
  return pool.query(texto, parametros);
}

/**
 * Obtiene un cliente dedicado del pool (útil para transacciones explícitas).
 */
async function getClient() {
  const pool = obtenerPool();
  return pool.connect();
}

/**
 * Verifica conectividad básica con la base de datos.
 * @returns {Promise<{conectado: boolean, mensaje: string}>}
 */
async function verificarConexion() {
  try {
    await query('SELECT 1 AS ok');
    return { conectado: true, mensaje: 'Conexión a PostgreSQL/Supabase exitosa.' };
  } catch (error) {
    return { conectado: false, mensaje: error.message };
  }
}

/**
 * Cierra ordenadamente el pool de conexiones.
 */
async function cerrarPool() {
  if (poolInstancia) {
    await poolInstancia.end();
    poolInstancia = null;
  }
}

module.exports = {
  obtenerPool,
  query,
  getClient,
  verificarConexion,
  cerrarPool,
};
