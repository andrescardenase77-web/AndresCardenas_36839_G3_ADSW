const Estudiante = require('../modelo/Estudiante');
const RepositorioEstudiante = require('../datos/RepositorioEstudiante');
const ValidadorEstudiante = require('../logica/ValidadorEstudiante');
const EstudianteVista = require('../presentacion/EstudianteVista');

/**
 * Fachada (Facade) que oculta la complejidad de instanciar y coordinar
 * los subsistemas internos: vista, repositorio y validador.
 * El cliente (index.js) interactúa únicamente con esta clase.
 */
class SistemaEstudiantesFachada {

    constructor() {
        this.vista = new EstudianteVista();
        this.repositorio = new RepositorioEstudiante();
        this.validador = new ValidadorEstudiante();
    }

    async solicitarOpcion() {
        return await this.vista.solicitarDato('Seleccione una opción: ');
    }

    mostrarMensaje(mensaje) {
        this.vista.mostrarMensaje(mensaje);
    }

    async solicitarDatoValido(mensaje, validador) {
        while (true) {
            const valor = (await this.vista.solicitarDato(mensaje)).trim();
            const error = validador(valor);
            if (!error) {
                return valor;
            }
            this.vista.mostrarMensaje(error);
        }
    }

    async registrarEstudiante() {
        const id = await this.solicitarDatoValido(
            'Ingrese el ID: ',
            (v) => {
                const error = this.validador.validarId(v);
                if (error) return error;
                if (this.repositorio.buscarPorId(v)) return 'Error: El ID ya está registrado.';
                return null;
            }
        );
        const nombre = await this.solicitarDatoValido(
            'Ingrese el nombre: ',
            (v) => this.validador.validarNombre(v)
        );
        const edadTexto = await this.solicitarDatoValido(
            'Ingrese la edad: ',
            (v) => this.validador.validarEdad(v)
        );
        const email = await this.solicitarDatoValido(
            'Ingrese el email (usuario@dominio.com): ',
            (v) => this.validador.validarEmail(v)
        );

        const estudiante = new Estudiante(id, nombre, Number(edadTexto), email);
        this.repositorio.guardar(estudiante);
        this.vista.mostrarMensaje('Estudiante registrado correctamente.');
    }

    listarEstudiantes() {
        const estudiantes = this.repositorio.listarTodos();
        this.vista.mostrarEstudiantes(estudiantes);
    }

    mostrarReporteReprobados() {
        const reprobados = this.repositorio.listarReprobados();
        this.vista.mostrarEstudiantes(
            reprobados,
            'REPORTE DE ESTUDIANTES REPROBADOS',
            'No existen estudiantes reprobados registrados.'
        );
    }

    async buscarEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);
        this.vista.mostrarEstudiante(estudiante);
    }

    async editarEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID del estudiante: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);

        if (!estudiante) {
            this.vista.mostrarMensaje('Estudiante no encontrado.');
            return;
        }

        const nombre = await this.solicitarDatoValido(
            'Nuevo nombre: ',
            (v) => this.validador.validarNombre(v)
        );
        const edadTexto = await this.solicitarDatoValido(
            'Nueva edad: ',
            (v) => this.validador.validarEdad(v)
        );
        const email = await this.solicitarDatoValido(
            'Nuevo email (usuario@dominio.com): ',
            (v) => this.validador.validarEmail(v)
        );

        this.repositorio.actualizar(id, nombre, Number(edadTexto), email);
        this.vista.mostrarMensaje('Estudiante actualizado correctamente.');
    }

    async ingresarNotasEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID del estudiante: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);

        if (!estudiante) {
            this.vista.mostrarMensaje('Estudiante no encontrado.');
            return;
        }

        const notaP1Texto = await this.solicitarDatoValido(
            'Ingrese la nota del Parcial 1 (0 - 20): ',
            (v) => this.validador.validarNota(v, 'nota del parcial 1 (notaP1)')
        );
        const notaP2Texto = await this.solicitarDatoValido(
            'Ingrese la nota del Parcial 2 (0 - 20): ',
            (v) => this.validador.validarNota(v, 'nota del parcial 2 (notaP2)')
        );
        const notaP3Texto = await this.solicitarDatoValido(
            'Ingrese la nota del Parcial 3 (0 - 20): ',
            (v) => this.validador.validarNota(v, 'nota del parcial 3 (notaP3)')
        );

        this.repositorio.registrarNotas(id, Number(notaP1Texto), Number(notaP2Texto), Number(notaP3Texto));
        this.vista.mostrarResultadoNotas(estudiante);
    }

    async eliminarEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID del estudiante: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);

        if (!estudiante) {
            this.vista.mostrarMensaje('Estudiante no encontrado.');
            return;
        }

        const errorEliminacion = this.validador.puedeEliminar(estudiante);
        if (errorEliminacion) {
            this.vista.mostrarMensaje(errorEliminacion);
            return;
        }

        this.repositorio.eliminar(id);
        this.vista.mostrarMensaje('Estudiante eliminado correctamente.');
    }

    cerrar() {
        this.vista.cerrar();
    }
}

module.exports = SistemaEstudiantesFachada;
