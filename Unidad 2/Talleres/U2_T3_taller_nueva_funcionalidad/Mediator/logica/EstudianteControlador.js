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

    // CREAR ESTUDIANTE (RF-01, RF-05)
    registrar(id, nombre, edadTexto, email) {
        if (this.repositorio.buscarPorId(id)) {
            return { exito: false, mensaje: 'El ID ya está registrado.' };
        }

        const error = this.validarDatos(id, nombre, edadTexto, email);
        if (error) {
            return { exito: false, mensaje: error };
        }

        const estudiante = new Estudiante(id, nombre, Number(edadTexto), email);
        this.repositorio.guardar(estudiante);
        return { exito: true, mensaje: 'Estudiante registrado correctamente.' };
    }

    // LISTAR ESTUDIANTES (RF-04)
    consultarTodos() {
        return this.repositorio.listarTodos();
    }

    // REPORTE DE ESTUDIANTES REPROBADOS
    consultarReprobados() {
        return this.repositorio.listarReprobados();
    }

    // BUSCAR ESTUDIANTE
    consultarPorId(id) {
        return this.repositorio.buscarPorId(id);
    }

    // EDITAR ESTUDIANTE (RF-02, RF-05)
    modificar(id, nombre, edadTexto, email) {
        const estudiante = this.repositorio.buscarPorId(id);
        if (!estudiante) {
            return { exito: false, mensaje: 'Estudiante no encontrado.' };
        }

        const error = this.validarDatos(id, nombre, edadTexto, email);
        if (error) {
            return { exito: false, mensaje: error };
        }

        this.repositorio.actualizar(id, nombre, Number(edadTexto), email);
        return { exito: true, mensaje: 'Estudiante actualizado correctamente.' };
    }

    // REGISTRAR NOTAS DE ESTUDIANTE
    registrarNotas(id, notaP1Texto, notaP2Texto, notaP3Texto) {
        const estudiante = this.repositorio.buscarPorId(id);
        if (!estudiante) {
            return { exito: false, mensaje: 'Estudiante no encontrado.' };
        }

        const error = this.validarNotas(notaP1Texto, notaP2Texto, notaP3Texto);
        if (error) {
            return { exito: false, mensaje: error };
        }

        this.repositorio.registrarNotas(id, Number(notaP1Texto), Number(notaP2Texto), Number(notaP3Texto));
        return {
            exito: true,
            estudiante,
            mensaje: `Promedio: ${estudiante.promedio} - El estudiante ${estudiante.obtenerEstadoAcademico().toLowerCase()}.`
        };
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
