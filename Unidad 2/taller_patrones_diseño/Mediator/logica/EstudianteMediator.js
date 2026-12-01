/**
 * Interfaz / clase base del Mediador que centraliza todas las solicitudes CRUD
 * provenientes de las vistas, desacoplándolas de los componentes concretos.
 */
class EstudianteMediator {
    validarId(id, verificarDuplicado = false) {
        throw new Error('Método validarId() debe ser implementado por el mediador concreto.');
    }

    validarNombre(nombre) {
        throw new Error('Método validarNombre() debe ser implementado por el mediador concreto.');
    }

    validarEdad(edad) {
        throw new Error('Método validarEdad() debe ser implementado por el mediador concreto.');
    }

    validarEmail(email) {
        throw new Error('Método validarEmail() debe ser implementado por el mediador concreto.');
    }

    validarNota(nota, nombreParcial) {
        throw new Error('Método validarNota() debe ser implementado por el mediador concreto.');
    }

    registrar(id, nombre, edad, email) {
        throw new Error('Método registrar() debe ser implementado por el mediador concreto.');
    }

    consultarTodos() {
        throw new Error('Método consultarTodos() debe ser implementado por el mediador concreto.');
    }

    consultarReprobados() {
        throw new Error('Método consultarReprobados() debe ser implementado por el mediador concreto.');
    }

    consultarPorId(id) {
        throw new Error('Método consultarPorId() debe ser implementado por el mediador concreto.');
    }

    modificar(id, nombre, edad, email) {
        throw new Error('Método modificar() debe ser implementado por el mediador concreto.');
    }

    registrarNotas(id, notaP1, notaP2, notaP3) {
        throw new Error('Método registrarNotas() debe ser implementado por el mediador concreto.');
    }

    eliminar(id) {
        throw new Error('Método eliminar() debe ser implementado por el mediador concreto.');
    }
}

module.exports = EstudianteMediator;
