class IteradorEstudiantes {
    constructor(estudiantes) {
        this.estudiantes = estudiantes;
        this.posicion = 0;
    }

    hasNext() {
        return this.posicion < this.estudiantes.length;
    }

    next() {
        if (!this.hasNext()) {
            throw new Error('No hay más estudiantes en la colección.');
        }
        const estudiante = this.estudiantes[this.posicion];
        this.posicion += 1;
        return estudiante;
    }

    reiniciar() {
        this.posicion = 0;
    }
}

module.exports = IteradorEstudiantes;
