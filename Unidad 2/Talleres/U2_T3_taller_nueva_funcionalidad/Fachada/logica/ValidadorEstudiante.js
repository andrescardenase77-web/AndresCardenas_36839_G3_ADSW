/**
 * Subsistema encargado exclusivamente de las reglas de validación
 * y restricciones de negocio de los estudiantes.
 */
class ValidadorEstudiante {

    validarId(id) {
        if (!id || id.trim() === '') {
            return 'Error: El ID es obligatorio y no puede estar vacío.';
        }
        return null;
    }

    validarNombre(nombre) {
        if (!nombre || nombre.trim() === '') {
            return 'Error: El nombre es obligatorio y no puede estar vacío.';
        }
        return null;
    }

    validarEdad(edad) {
        const edadNumero = Number(edad);
        if (
            edad === undefined ||
            edad === null ||
            String(edad).trim() === '' ||
            Number.isNaN(edadNumero) ||
            !Number.isInteger(edadNumero) ||
            edadNumero <= 0
        ) {
            return 'Error: La edad debe ser un número entero positivo válido.';
        }
        return null;
    }

    validarEmail(email) {
        const regexEmail = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
        if (!email || !regexEmail.test(email.trim())) {
            return 'Error: El email debe tener un formato válido (ejemplo: usuario@dominio.com).';
        }
        return null;
    }

    validarNota(nota, nombreParcial) {
        const numero = Number(nota);
        if (
            nota === undefined ||
            nota === null ||
            String(nota).trim() === '' ||
            Number.isNaN(numero) ||
            !Number.isFinite(numero) ||
            numero < 0 ||
            numero > 20
        ) {
            return `Error: La ${nombreParcial} debe ser un número decimal entre 0 y 20.`;
        }
        return null;
    }

    validarDatos(id, nombre, edad, email) {
        return this.validarId(id) || this.validarNombre(nombre) || this.validarEdad(edad) || this.validarEmail(email);
    }

    validarNotas(notaP1, notaP2, notaP3) {
        return (
            this.validarNota(notaP1, 'nota del parcial 1 (notaP1)') ||
            this.validarNota(notaP2, 'nota del parcial 2 (notaP2)') ||
            this.validarNota(notaP3, 'nota del parcial 3 (notaP3)')
        );
    }

    puedeEliminar(estudiante) {
        if (estudiante.edad < 18) {
            return 'No se puede eliminar al estudiante porque es menor de edad (menor a 18 años).';
        }
        return null;
    }
}

module.exports = ValidadorEstudiante;
