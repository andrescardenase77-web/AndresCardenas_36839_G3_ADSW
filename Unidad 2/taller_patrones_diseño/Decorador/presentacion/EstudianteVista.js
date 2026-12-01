const readline = require('readline');

class EstudianteVista {

    constructor() {
        this.rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });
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

        console.log('\n===== ESTUDIANTE ENCONTRADO =====');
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

    mostrarEstadisticas(resumen) {
        console.log('\n===== ESTADÍSTICAS DE OPERACIONES (DECORADOR) =====');
        console.log('Creaciones:', resumen.creaciones);
        console.log('Listados:', resumen.listados);
        console.log('Reportes de reprobados:', resumen.reportesReprobados);
        console.log('Búsquedas:', resumen.busquedas);
        console.log('Actualizaciones:', resumen.actualizaciones);
        console.log('Registros de notas:', resumen.registrosNotas);
        console.log('Eliminaciones:', resumen.eliminaciones);
    }

    cerrar() {
        this.rl.close();
    }
}

module.exports = EstudianteVista;
