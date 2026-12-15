/**
 * Patrón Decorador — Clase base RepositorioCursoDecorador.
 * Envuelve cualquier implementación que cumpla el contrato de `RepositorioCurso`
 * y delega de forma transparente todas sus operaciones.
 * Trazabilidad: CU-04 -> Sprint 3 | RNF-11, RNF-18
 */
class RepositorioCursoDecorador {
  /**
   * @param {import('../RepositorioCurso')} repositorioEnvuelto
   */
  constructor(repositorioEnvuelto) {
    if (!repositorioEnvuelto) {
      throw new Error('RepositorioCursoDecorador requiere un repositorio base.');
    }
    this.repositorio = repositorioEnvuelto;
  }

  guardar(curso, contextoAuditoria) {
    return this.repositorio.guardar(curso, contextoAuditoria);
  }

  buscarPorCodigo(codigo) {
    return this.repositorio.buscarPorCodigo(codigo);
  }

  listarCursos(filtros) {
    return this.repositorio.listarCursos(filtros);
  }

  guardarCondicion(codigoCurso, condicion, esGratuito, contextoAuditoria) {
    return this.repositorio.guardarCondicion(
      codigoCurso,
      condicion,
      esGratuito,
      contextoAuditoria
    );
  }

  registrarEventoAuditoria(evento) {
    if (typeof this.repositorio.registrarEventoAuditoria === 'function') {
      return this.repositorio.registrarEventoAuditoria(evento);
    }
    return Promise.resolve();
  }
}

module.exports = RepositorioCursoDecorador;
