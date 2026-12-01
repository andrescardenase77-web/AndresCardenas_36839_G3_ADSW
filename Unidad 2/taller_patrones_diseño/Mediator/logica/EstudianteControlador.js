const Estudiante = require('../modelo/Estudiante');
const RepositorioEstudiante = require('../datos/RepositorioEstudiante');
const EstudianteMediator = require('./EstudianteMediator');

/**
 * Mediador concreto: coordina las solicitudes de la vista, las validaciones (RF-05)
 * y las operaciones sobre el repositorio de estudiantes.
 */
class EstudianteControlador extends EstudianteMediator {

    constructor(repositorio = new RepositorioEstudiante()) {
        super();
        this.repositorio = repositorio;
    }

    // VALIDAR DATOS DEL ESTUDIANTE (RF-05)
    validarDatos(id, nombre, edad) {
        if (!id || id.trim() === '') {
            return 'Error: El ID es obligatorio y no puede estar vacío.';
        }

        if (!nombre || nombre.trim() === '') {
            return 'Error: El nombre es obligatorio y no puede estar vacío.';
        }

        const edadNumero = Number(edad);
        if (edad === undefined || edad === null || String(edad).trim() === '' || Number.isNaN(edadNumero) || !Number.isInteger(edadNumero) || edadNumero <= 0) {
            return 'Error: La edad debe ser un número entero positivo válido.';
        }

        return null;
    }

    // CREAR ESTUDIANTE (RF-01, RF-05)
    registrar(id, nombre, edadTexto) {
        if (this.repositorio.buscarPorId(id)) {
            return { exito: false, mensaje: 'El ID ya está registrado.' };
        }

        const error = this.validarDatos(id, nombre, edadTexto);
        if (error) {
            return { exito: false, mensaje: error };
        }

        const estudiante = new Estudiante(id, nombre, Number(edadTexto));
        this.repositorio.guardar(estudiante);
        return { exito: true, mensaje: 'Estudiante registrado correctamente.' };
    }

    // LISTAR ESTUDIANTES (RF-04)
    consultarTodos() {
        return this.repositorio.listarTodos();
    }

    // BUSCAR ESTUDIANTE
    consultarPorId(id) {
        return this.repositorio.buscarPorId(id);
    }

    // EDITAR ESTUDIANTE (RF-02, RF-05)
    modificar(id, nombre, edadTexto) {
        const estudiante = this.repositorio.buscarPorId(id);
        if (!estudiante) {
            return { exito: false, mensaje: 'Estudiante no encontrado.' };
        }

        const error = this.validarDatos(id, nombre, edadTexto);
        if (error) {
            return { exito: false, mensaje: error };
        }

        this.repositorio.actualizar(id, nombre, Number(edadTexto));
        return { exito: true, mensaje: 'Estudiante actualizado correctamente.' };
    }

    // ELIMINAR ESTUDIANTE (RF-03)
    eliminar(id) {
        const estudiante = this.repositorio.buscarPorId(id);
        if (!estudiante) {
            return { exito: false, mensaje: 'Estudiante no encontrado.' };
        }

        if (estudiante.edad < 18) {
            return {
                exito: false,
                mensaje: 'No se puede eliminar al estudiante porque es menor de edad (menor a 18 años).'
            };
        }

        this.repositorio.eliminar(id);
        return { exito: true, mensaje: 'Estudiante eliminado correctamente.' };
    }
}

module.exports = EstudianteControlador;
