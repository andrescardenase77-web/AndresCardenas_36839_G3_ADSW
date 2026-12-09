/**
 * PoliticaAcceso — Constantes configurables alineadas con FMT-02 (SRS-120).
 * Trazabilidad: RF-04, RF-05, RF-27, SCRUM-29
 */
const MAX_INTENTOS_FALLIDOS = Math.max(1, Number(process.env.MAX_INTENTOS_FALLIDOS) || 3);
const MINUTOS_BLOQUEO = Math.max(1, Number(process.env.MINUTOS_BLOQUEO) || 15);
const TOKEN_RECUPERACION_MINUTOS = Math.max(1, Number(process.env.TOKEN_RECUPERACION_MINUTOS) || 30);

const LONGITUD_MIN_CONTRASENA = 8;
const LONGITUD_MAX_CONTRASENA = 64;

module.exports = {
  MAX_INTENTOS_FALLIDOS,
  MINUTOS_BLOQUEO,
  TOKEN_RECUPERACION_MINUTOS,
  LONGITUD_MIN_CONTRASENA,
  LONGITUD_MAX_CONTRASENA,
};
