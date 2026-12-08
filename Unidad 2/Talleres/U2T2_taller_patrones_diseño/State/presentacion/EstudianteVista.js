const readline = require('readline');
const EstadoNuevo = require('./estados/EstadoNuevo');
const EstadoEdicion = require('./estados/EstadoEdicion');

/**
 * Contexto del patrón State: mantiene el estado actual del formulario
 * y delega las acciones de guardar/actualizar y eliminar al estado activo.
 */
class EstudianteVista {

    constructor() {
        this.rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });
        this.estadoFormulario = new EstadoNuevo();
    }

    cambiarEstado(nuevoEstado) {
        this.estadoFormulario = nuevoEstado;
        this.mostrarMensaje(`[Estado] -> ${this.estadoFormulario.obtenerNombreEstado()}`);
    }

    seleccionarEstudiante(estudiante) {
        if (!estudiante) {
            this.mostrarMensaje('Estudiante no encontrado. Se mantiene el estado actual.');
            return;
        }
        this.mostrarEstudiante(estudiante);
        this.cambiarEstado(new EstadoEdicion(estudiante));
    }

    limpiarSeleccion() {
        this.cambiarEstado(new EstadoNuevo());
    }

    obtenerEstadoActual() {
        return this.estadoFormulario;
    }

    solicitarDato(mensaje) {
        return new Promise((resolve) => {
            this.rl.question(mensaje, (respuesta) => {
                resolve(respuesta);
            });
        });
    }

    mostrarMensaje(mensaje) {
        console.log(mensaje);
    }

    mostrarEstudiantes(estudiantes, titulo = 'LISTA DE ESTUDIANTES', mensajeVacio = 'No existen estudiantes registrados.') {
        if (estudiantes.length === 0) {
            console.log(mensajeVacio);
            return;
        }

        console.log(`\n===== ${titulo} =====`);
        estudiantes.forEach((estudiante) => {
            console.log('ID:', estudiante.id);
            console.log('Nombre:', estudiante.nombre);
            console.log('Edad:', estudiante.edad);
            console.log('Email:', estudiante.email);
            if (estudiante.promedio !== null) {
                console.log(`Notas: P1=${estudiante.notaP1} | P2=${estudiante.notaP2} | P3=${estudiante.notaP3}`);
                console.log(`Promedio: ${estudiante.promedio} (${estudiante.obtenerEstadoAcademico()})`);
            } else {
                console.log('Promedio: Sin notas registradas');
            }
            console.log('---------------------------');
        });
    }

    mostrarEstudiante(estudiante) {
        if (!estudiante) {
            console.log('Estudiante no encontrado.');
            return;
        }

        console.log('\n===== ESTUDIANTE SELECCIONADO =====');
        console.log('ID:', estudiante.id);
        console.log('Nombre:', estudiante.nombre);
        console.log('Edad:', estudiante.edad);
        console.log('Email:', estudiante.email);
        if (estudiante.promedio !== null) {
            console.log(`Notas: P1=${estudiante.notaP1} | P2=${estudiante.notaP2} | P3=${estudiante.notaP3}`);
            console.log(`Promedio: ${estudiante.promedio} (${estudiante.obtenerEstadoAcademico()})`);
        } else {
            console.log('Promedio: Sin notas registradas');
        }
    }

    mostrarResultadoNotas(estudiante) {
        console.log('\n===== RESULTADO DE NOTAS =====');
        console.log(`Estudiante: ${estudiante.nombre} (ID: ${estudiante.id})`);
        console.log(`Nota P1: ${estudiante.notaP1} | Nota P2: ${estudiante.notaP2} | Nota P3: ${estudiante.notaP3}`);
        console.log(`Promedio: ${estudiante.promedio}`);
        console.log(`Estado: El estudiante ${estudiante.obtenerEstadoAcademico().toLowerCase()}.`);
    }

    cerrar() {
        this.rl.close();
    }
}

module.exports = EstudianteVista;
