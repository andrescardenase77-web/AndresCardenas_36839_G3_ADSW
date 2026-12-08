/**
 * Decorador base que implementa la misma interfaz que RepositorioEstudiante
 * y delega todas las llamadas al repositorio envuelto.
 */
class RepositorioDecorador {

    constructor(repositorio) {
        this.repositorio = repositorio;
    }

    guardar(estudiante) {
        return this.repositorio.guardar(estudiante);
    }

    listarTodos() {
        return this.repositorio.listarTodos();
    }

    listarReprobados() {
        return this.repositorio.listarReprobados();
    }

    buscarPorId(id) {
        return this.repositorio.buscarPorId(id);
    }

    actualizar(id, nombre, edad, email) {
        return this.repositorio.actualizar(id, nombre, edad, email);
    }

    registrarNotas(id, notaP1, notaP2, notaP3) {
        return this.repositorio.registrarNotas(id, notaP1, notaP2, notaP3);
    }

    eliminar(id) {
        return this.repositorio.eliminar(id);
    }
}

module.exports = RepositorioDecorador;
