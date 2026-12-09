/**
 * ServicioHash — Protección criptográfica de contraseñas con sal individual (RNF-15).
 * Utiliza `crypto.scrypt` nativo de Node.js y comparación en tiempo constante (`timingSafeEqual`).
 * Formato almacenado: `scrypt$<salHex>$<claveDerivadaHex>`
 */
const crypto = require('crypto');

const PREFIJO_ALGORITMO = 'scrypt';
const LONGITUD_SAL_BYTES = 16;
const LONGITUD_CLAVE_BYTES = 64;
const OPCIONES_SCRYPT = { N: 16384, r: 8, p: 1 };

class ServicioHash {
  /**
   * Deriva un hash seguro con sal aleatoria única por contraseña.
   * @param {string} contrasenaPlano
   * @returns {Promise<string>}
   */
  async generarHash(contrasenaPlano) {
    if (typeof contrasenaPlano !== 'string' || contrasenaPlano.length === 0) {
      throw new Error('La contraseña no puede estar vacía para generar el hash.');
    }

    const sal = crypto.randomBytes(LONGITUD_SAL_BYTES).toString('hex');
    const claveDerivada = await new Promise((resolve, reject) => {
      crypto.scrypt(contrasenaPlano, sal, LONGITUD_CLAVE_BYTES, OPCIONES_SCRYPT, (err, key) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(key.toString('hex'));
      });
    });

    return `${PREFIJO_ALGORITMO}$${sal}$${claveDerivada}`;
  }

  /**
   * Verifica una contraseña en texto plano contra un hash `scrypt$sal$clave` en tiempo constante.
   * @param {string} contrasenaPlano
   * @param {string} hashAlmacenado
   * @returns {Promise<boolean>}
   */
  async verificarContrasena(contrasenaPlano, hashAlmacenado) {
    if (
      typeof contrasenaPlano !== 'string' ||
      typeof hashAlmacenado !== 'string' ||
      !contrasenaPlano ||
      !hashAlmacenado
    ) {
      return false;
    }

    const partes = hashAlmacenado.split('$');
    if (partes.length !== 3 || partes[0] !== PREFIJO_ALGORITMO) {
      return false;
    }

    const [, sal, claveAlmacenadaHex] = partes;
    if (!sal || !claveAlmacenadaHex) {
      return false;
    }

    try {
      const claveAlmacenadaBuf = Buffer.from(claveAlmacenadaHex, 'hex');
      const claveCalculadaBuf = await new Promise((resolve, reject) => {
        crypto.scrypt(
          contrasenaPlano,
          sal,
          claveAlmacenadaBuf.length,
          OPCIONES_SCRYPT,
          (err, key) => {
            if (err) {
              reject(err);
              return;
            }
            resolve(key);
          }
        );
      });

      if (claveCalculadaBuf.length !== claveAlmacenadaBuf.length) {
        return false;
      }

      return crypto.timingSafeEqual(claveCalculadaBuf, claveAlmacenadaBuf);
    } catch {
      return false;
    }
  }
}

module.exports = ServicioHash;
