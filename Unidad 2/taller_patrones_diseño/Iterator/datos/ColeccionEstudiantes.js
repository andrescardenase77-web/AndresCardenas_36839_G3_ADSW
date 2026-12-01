const IteradorEstudiantes = require('./IteradorEstudiantes');

class ColeccionEstudiantes {
    constructor(estudiantes = []) {
        this.estudiantes = estudiantes;
    }

    agregar(estudiante) {
        this.estudiantes.push(estudiante);
    }

    eliminar(id) {
        const indice = this.estudiantes.findIndex((e) => e.id === id);
        if (indice === -1) {
            return false;
        }
        this.estudiantes.splice(indice, 1);
        return true;
    }

    crearIterador() {
        return new IteradorEstudiantes(this.estudiantes);
    }

    // Permite también recorrer la colección con for..of en JavaScript
    [Symbol.iterator]() {
        const iterador = this.crearIterador();
        return {
            next() {
                if (iterador.hasNext()) {
                    return { value: iterador.next(), done: false };
                }
                return { value: undefined, done: true };
            }
        };
    }
}

module.exports = ColeccionEstudiantes;
