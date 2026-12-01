const ComponenteAcademico = require('./ComponenteAcademico');

/**
 * Hoja (Leaf) del patrón Composite.
 * Representa un estudiante individual que no contiene otros componentes.
 */
class Estudiante extends ComponenteAcademico {

    #promedio;

    constructor(id, nombre, edad, email) {
        super(id, nombre);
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

    mostrar(indentacion = 0) {
        const prefijo = '  '.repeat(indentacion);
        const infoPromedio = this.#promedio !== null
            ? `Promedio: ${this.#promedio} (${this.obtenerEstadoAcademico()})`
            : 'Promedio: Sin notas';
        console.log(`${prefijo}- [Estudiante] ID: ${this.id} | Nombre: ${this.nombre} | Edad: ${this.edad} | Email: ${this.email} | ${infoPromedio}`);
    }

    contarEstudiantes() {
        return 1;
    }

    buscarPorId(id) {
        return this.id === id ? this : null;
    }

    obtenerEstudiantes() {
        return [this];
    }
}

module.exports = Estudiante;
