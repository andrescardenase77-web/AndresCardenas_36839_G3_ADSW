class RepositorioEstudiante {

    constructor() {
        this.estudiantes = [];
    }

    guardar(estudiante) {
        this.estudiantes.push(estudiante);
    }

    listarTodos() {
        return this.estudiantes;
    }

    listarReprobados() {
        return this.estudiantes.filter((e) => e.promedio !== null && e.promedio < 14);
    }

    buscarPorId(id) {
        return this.estudiantes.find(e => e.id === id) || null;
    }

    actualizar(id, nombre, edad, email) {
        const estudiante = this.buscarPorId(id);
        if (!estudiante) {
            return false;
        }
        estudiante.nombre = nombre;
        estudiante.edad = edad;
        estudiante.email = email;
        return true;
    }

    registrarNotas(id, notaP1, notaP2, notaP3) {
        const estudiante = this.buscarPorId(id);
        if (!estudiante) {
            return false;
        }
        estudiante.ingresarNotas(notaP1, notaP2, notaP3);
        return true;
    }

    eliminar(id) {
        const indice = this.estudiantes.findIndex(e => e.id === id);
        if (indice === -1) {
            return false;
        }
        this.estudiantes.splice(indice, 1);
        return true;
    }
}

module.exports = RepositorioEstudiante;
