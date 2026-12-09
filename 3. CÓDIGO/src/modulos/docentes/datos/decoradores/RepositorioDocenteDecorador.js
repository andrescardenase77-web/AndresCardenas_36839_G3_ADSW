/**
 * Patrón Decorador — Clase base RepositorioDocenteDecorador.
 * Envuelve cualquier implementación que cumpla el contrato de `RepositorioDocente`
 * y delega de forma transparente todas sus operaciones.
 * Trazabilidad: CU-03 -> Sprint 2 | RNF-11, RNF-18
 */
class RepositorioDocenteDecorador {
  /**
   * @param {import('../RepositorioDocente')} repositorioEnvuelto
   */
  constructor(repositorioEnvuelto) {
    if (!repositorioEnvuelto) {
      throw new Error('RepositorioDocenteDecorador requiere un repositorio base.');
    }
    this.repositorio = repositorioEnvuelto;
  }

  buscarPorIdentificacion(identificacion) {
    return this.repositorio.buscarPorIdentificacion(identificacion);
  }

  existeCorreo(correo, excluirIdentificacion) {
    return this.repositorio.existeCorreo(correo, excluirIdentificacion);
  }

  guardar(docente, contextoAuditoria) {
    return this.repositorio.guardar(docente, contextoAuditoria);
  }

  buscar(criterios) {
    return this.repositorio.buscar(criterios);
  }

  actualizar(docente, contextoAuditoria) {
    return this.repositorio.actualizar(docente, contextoAuditoria);
  }

  cambiarEstado(identificacion, estado, contextoAuditoria) {
    return this.repositorio.cambiarEstado(identificacion, estado, contextoAuditoria);
  }

  consultarAsignacionesVigentes(identificacion) {
    return this.repositorio.consultarAsignacionesVigentes(identificacion);
  }

  consultarHistorialAsignaciones(identificacion) {
    if (typeof this.repositorio.consultarHistorialAsignaciones === 'function') {
      return this.repositorio.consultarHistorialAsignaciones(identificacion);
    }
    return Promise.resolve([]);
  }

  registrarEventoAuditoria(evento) {
    if (typeof this.repositorio.registrarEventoAuditoria === 'function') {
      return this.repositorio.registrarEventoAuditoria(evento);
    }
    return Promise.resolve();
  }

  obtenerMetricasConsultas() {
    if (typeof this.repositorio.obtenerMetricasConsultas === 'function') {
      return this.repositorio.obtenerMetricasConsultas();
    }
    return null;
  }
}

module.exports = RepositorioDocenteDecorador;
