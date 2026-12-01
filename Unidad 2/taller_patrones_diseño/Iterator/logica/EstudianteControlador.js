const Estudiante = require('../modelo/Estudiante');
const RepositorioEstudiante = require('../datos/RepositorioEstudiante');

class EstudianteControlador {

    constructor(vista, repositorio = new RepositorioEstudiante()) {
        this.vista = vista;
        this.repositorio = repositorio;
    }

    // VALIDACIONES INDIVIDUALES POR CAMPO
    validarId(id, verificarDuplicado = false) {
        if (!id || id.trim() === '') {
            return 'Error: El ID es obligatorio y no puede estar vacío.';
        }
        if (verificarDuplicado && this.repositorio.buscarPorId(id.trim())) {
            return 'Error: El ID ya está registrado.';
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
        if (edad === undefined || edad === null || String(edad).trim() === '' || Number.isNaN(edadNumero) || !Number.isInteger(edadNumero) || edadNumero <= 0) {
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

    // VALIDAR DATOS DEL ESTUDIANTE (RF-05)
    validarDatos(id, nombre, edad, email) {
        return this.validarId(id) || this.validarNombre(nombre) || this.validarEdad(edad) || this.validarEmail(email);
    }

    // VALIDAR NOTAS (DECIMAL ENTRE 0 Y 20)
    validarNotas(notaP1, notaP2, notaP3) {
        return (
            this.validarNota(notaP1, 'nota del parcial 1 (notaP1)') ||
            this.validarNota(notaP2, 'nota del parcial 2 (notaP2)') ||
            this.validarNota(notaP3, 'nota del parcial 3 (notaP3)')
        );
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

    // CREAR ESTUDIANTE (RF-01, RF-05)
    async crearEstudiante() {
        const id = await this.solicitarDatoValido(
            'Ingrese el ID: ',
            (v) => this.validarId(v, true)
        );
        const nombre = await this.solicitarDatoValido(
            'Ingrese el nombre: ',
            (v) => this.validarNombre(v)
        );
        const edadTexto = await this.solicitarDatoValido(
            'Ingrese la edad: ',
            (v) => this.validarEdad(v)
        );
        const email = await this.solicitarDatoValido(
            'Ingrese el email (usuario@dominio.com): ',
            (v) => this.validarEmail(v)
        );

        const estudiante = new Estudiante(id, nombre, Number(edadTexto), email);
        this.repositorio.guardar(estudiante);

        this.vista.mostrarMensaje('Estudiante registrado correctamente.');
    }

    // LISTAR ESTUDIANTES (RF-04) usando el iterador directamente
    listarEstudiantes() {
        const iterador = this.repositorio.crearIterador();
        this.vista.mostrarEstudiantes(iterador);
    }

    // BUSCAR ESTUDIANTE
    async buscarEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);
        this.vista.mostrarEstudiante(estudiante);
    }

    // EDITAR ESTUDIANTE (RF-02, RF-05)
    async editarEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID del estudiante: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);

        if (!estudiante) {
            this.vista.mostrarMensaje('Estudiante no encontrado.');
            return;
        }

        const nombre = await this.solicitarDatoValido(
            'Nuevo nombre: ',
            (v) => this.validarNombre(v)
        );
        const edadTexto = await this.solicitarDatoValido(
            'Nueva edad: ',
            (v) => this.validarEdad(v)
        );
        const email = await this.solicitarDatoValido(
            'Nuevo email (usuario@dominio.com): ',
            (v) => this.validarEmail(v)
        );

        this.repositorio.actualizar(id, nombre, Number(edadTexto), email);
        this.vista.mostrarMensaje('Estudiante actualizado correctamente.');
    }

    // INGRESAR NOTAS A ESTUDIANTE
    async ingresarNotas() {
        const id = (await this.vista.solicitarDato('Ingrese el ID del estudiante: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);

        if (!estudiante) {
            this.vista.mostrarMensaje('Estudiante no encontrado.');
            return;
        }

        const notaP1Texto = await this.solicitarDatoValido(
            'Ingrese la nota del Parcial 1 (0 - 20): ',
            (v) => this.validarNota(v, 'nota del parcial 1 (notaP1)')
        );
        const notaP2Texto = await this.solicitarDatoValido(
            'Ingrese la nota del Parcial 2 (0 - 20): ',
            (v) => this.validarNota(v, 'nota del parcial 2 (notaP2)')
        );
        const notaP3Texto = await this.solicitarDatoValido(
            'Ingrese la nota del Parcial 3 (0 - 20): ',
            (v) => this.validarNota(v, 'nota del parcial 3 (notaP3)')
        );

        this.repositorio.registrarNotas(id, Number(notaP1Texto), Number(notaP2Texto), Number(notaP3Texto));
        this.vista.mostrarResultadoNotas(estudiante);
    }

    // MOSTRAR REPORTE DE ESTUDIANTES REPROBADOS USANDO ITERADOR FILTRADO
    mostrarReporteReprobados() {
        const iterador = this.repositorio.crearIteradorReprobados();
        this.vista.mostrarEstudiantes(
            iterador,
            'REPORTE DE ESTUDIANTES REPROBADOS (Iterator)',
            'No existen estudiantes reprobados registrados.'
        );
    }

    // ELIMINAR ESTUDIANTE (RF-03)
    async eliminarEstudiante() {
        const id = (await this.vista.solicitarDato('Ingrese el ID del estudiante: ')).trim();
        const estudiante = this.repositorio.buscarPorId(id);

        if (!estudiante) {
            this.vista.mostrarMensaje('Estudiante no encontrado.');
            return;
        }

        if (estudiante.edad < 18) {
            this.vista.mostrarMensaje('No se puede eliminar al estudiante porque es menor de edad (menor a 18 años).');
            return;
        }

        this.repositorio.eliminar(id);
        this.vista.mostrarMensaje('Estudiante eliminado correctamente.');
    }
}

module.exports = EstudianteControlador;
