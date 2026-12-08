const ColeccionEstudiantes = require('./ColeccionEstudiantes');

class RepositorioEstudiante {

    constructor() {
        this.coleccion = new ColeccionEstudiantes();
    }

    crearIterador() {
        return this.coleccion.crearIterador();
    }

    crearIteradorReprobados() {
        return this.coleccion.crearIteradorReprobados();
    }

    guardar(estudiante) {
        if (this.buscarPorId(estudiante.id)) {
            return false;
        }
        this.coleccion.agregar(estudiante);
        return true;
    }

    listarTodos() {
        const resultado = [];
        const iterador = this.coleccion.crearIterador();
        while (iterador.hasNext()) {
            resultado.push(iterador.next());
        }
        return resultado;
    }

    buscarPorId(id) {
        const iterador = this.coleccion.crearIterador();
        while (iterador.hasNext()) {
            const estudiante = iterador.next();
            if (estudiante.id === id) {
                return estudiante;
            }
        }
        return null;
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
        const estudiante = this.buscarPorId(id);
        if (!estudiante) {
            return false;
        }
        return this.coleccion.eliminar(id);
    }
}

module.exports = RepositorioEstudiante;
