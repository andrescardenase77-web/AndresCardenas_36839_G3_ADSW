/**
 * Interfaz / clase base del Mediador que centraliza todas las solicitudes CRUD
 * provenientes de las vistas, desacoplándolas de los componentes concretos.
 */
class EstudianteMediator {
    registrar(id, nombre, edad) {
        throw new Error('Método registrar() debe ser implementado por el mediador concreto.');
    }

    consultarTodos() {
        throw new Error('Método consultarTodos() debe ser implementado por el mediador concreto.');
    }

    consultarPorId(id) {
        throw new Error('Método consultarPorId() debe ser implementado por el mediador concreto.');
    }

    modificar(id, nombre, edad) {
        throw new Error('Método modificar() debe ser implementado por el mediador concreto.');
    }

    eliminar(id) {
        throw new Error('Método eliminar() debe ser implementado por el mediador concreto.');
    }
}

module.exports = EstudianteMediator;
