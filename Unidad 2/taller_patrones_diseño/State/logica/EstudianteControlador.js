const Estudiante = require('../modelo/Estudiante');
const RepositorioEstudiante = require('../datos/RepositorioEstudiante');

class EstudianteControlador {

    constructor(vista, repositorio = new RepositorioEstudiante()) {
        this.vista = vista;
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
    async crearEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID: ')).trim();

        const existe = this.repositorio.buscarPorId(id);
        if (existe) {
            this.vista.mostrarMensaje('El ID ya está registrado.');
            return false;
        }

        const nombre = (await this.vista.solicitarDato('Ingrese el nombre: ')).trim();
        const edadTexto = (await this.vista.solicitarDato('Ingrese la edad: ')).trim();

        const error = this.validarDatos(id, nombre, edadTexto);
        if (error) {
            this.vista.mostrarMensaje(error);
            return false;
        }

        const estudiante = new Estudiante(id, nombre, Number(edadTexto));
        this.repositorio.guardar(estudiante);

        this.vista.mostrarMensaje('Estudiante registrado correctamente.');
        return true;
    }

    // LISTAR ESTUDIANTES (RF-04)
    listarEstudiantes() {
        const estudiantes = this.repositorio.listarTodos();
        this.vista.mostrarEstudiantes(estudiantes);
    }

    // SELECCIONAR ESTUDIANTE (cambia la vista a EstadoEdicion)
    async seleccionarEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID del estudiante a seleccionar: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);
        this.vista.seleccionarEstudiante(estudiante);
    }

    // EDITAR ESTUDIANTE CON ID BLOQUEADO (RF-02, RF-05)
    async editarEstudiantePorId(id) {
        this.vista.mostrarMensaje(`Editando estudiante con ID bloqueado: ${id}`);
        const nombre = (await this.vista.solicitarDato('Nuevo nombre: ')).trim();
        const edadTexto = (await this.vista.solicitarDato('Nueva edad: ')).trim();

        const error = this.validarDatos(id, nombre, edadTexto);
        if (error) {
            this.vista.mostrarMensaje(error);
            return false;
        }

        this.repositorio.actualizar(id, nombre, Number(edadTexto));
        this.vista.mostrarMensaje('Estudiante actualizado correctamente.');
        return true;
    }

    // ELIMINAR ESTUDIANTE SELECCIONADO (RF-03)
    eliminarEstudiantePorId(id) {
        const estudiante = this.repositorio.buscarPorId(id);
        if (!estudiante) {
            this.vista.mostrarMensaje('Estudiante no encontrado.');
            return false;
        }

        if (estudiante.edad < 18) {
            this.vista.mostrarMensaje('No se puede eliminar al estudiante porque es menor de edad (menor a 18 años).');
            return false;
        }

        this.repositorio.eliminar(id);
        this.vista.mostrarMensaje('Estudiante eliminado correctamente.');
        return true;
    }
}

module.exports = EstudianteControlador;
