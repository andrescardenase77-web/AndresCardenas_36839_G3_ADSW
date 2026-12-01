class Estudiante {
    #promedio;

    constructor(id, nombre, edad, email) {
        this.id = id;
        this.nombre = nombre;
        this.edad = edad;
        this.email = email;
        this.notaP1 = null;
        this.notaP2 = null;
        this.notaP3 = null;
        this.#promedio = null;
    }

    get promedio() {
        return this.#promedio;
    }

    ingresarNotas(notaP1, notaP2, notaP3) {
        this.notaP1 = notaP1;
        this.notaP2 = notaP2;
        this.notaP3 = notaP3;
        this.#promedio = Number(((notaP1 + notaP2 + notaP3) / 3).toFixed(2));
    }

    obtenerEstadoAcademico() {
        if (this.#promedio === null) {
            return 'Sin notas registradas';
        }
        return this.#promedio >= 14 ? 'Aprobó' : 'Reprobó';
    }
}

module.exports = Estudiante;
