/**
 * Patrón Decorador — Clase base RepositorioUsuarioDecorador.
 * Envuelve cualquier implementación que cumpla el contrato de `RepositorioUsuario`
 * y delega de forma transparente todas sus operaciones.
 */
class RepositorioUsuarioDecorador {
  /**
   * @param {import('../RepositorioUsuario')} repositorioEnvuelto
   */
  constructor(repositorioEnvuelto) {
    if (!repositorioEnvuelto) {
      throw new Error('RepositorioUsuarioDecorador requiere un repositorio base.');
    }
    this.repositorio = repositorioEnvuelto;
  }

  buscarPorCorreo(correo) {
    return this.repositorio.buscarPorCorreo(correo);
  }

  actualizarContrasena(usuario, hash, opciones) {
    return this.repositorio.actualizarContrasena(usuario, hash, opciones);
  }

  registrarIntentoFallido(usuario, politica) {
    return this.repositorio.registrarIntentoFallido(usuario, politica);
  }

  restablecerIntentosFallidos(usuario) {
    return this.repositorio.restablecerIntentosFallidos(usuario);
  }

  crearSesion(sesion) {
    return this.repositorio.crearSesion(sesion);
  }

  buscarSesionPorId(idSesion) {
    return this.repositorio.buscarSesionPorId(idSesion);
  }

  buscarSesionActivaPorCorreo(correo) {
    return this.repositorio.buscarSesionActivaPorCorreo(correo);
  }

  cerrarSesion(idSesion) {
    return this.repositorio.cerrarSesion(idSesion);
  }

  guardarToken(token) {
    return this.repositorio.guardarToken(token);
  }

  buscarToken(valor) {
    return this.repositorio.buscarToken(valor);
  }

  invalidarToken(token) {
    return this.repositorio.invalidarToken(token);
  }
}

module.exports = RepositorioUsuarioDecorador;
