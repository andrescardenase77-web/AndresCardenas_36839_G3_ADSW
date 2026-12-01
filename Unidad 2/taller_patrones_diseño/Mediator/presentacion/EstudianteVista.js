const readline = require('readline');

/**
 * Componente Vista: solo conoce la interfaz EstudianteMediator y canaliza
 * todas las solicitudes a través de él, sin acoplarse al repositorio ni al controlador concreto.
 */
class EstudianteVista {

    constructor(mediador) {
        this.mediador = mediador;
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

    async solicitarDatoValido(mensaje, validador) {
        while (true) {
            const valor = (await this.solicitarDato(mensaje)).trim();
            const error = validador(valor);
            if (!error) {
                return valor;
            }
            this.mostrarMensaje(error);
        }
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

    async iniciar() {
        let opcion;

        do {
            console.log('\n===== CRUD DE ESTUDIANTES (PATRÓN MEDIATOR) =====');
            console.log('1. Registrar estudiante');
            console.log('2. Listar estudiantes');
            console.log('3. Buscar estudiante');
            console.log('4. Editar estudiante');
            console.log('5. Eliminar estudiante');
            console.log('6. Ingresar notas a estudiante');
            console.log('7. Mostrar reporte de estudiantes reprobados');
            console.log('8. Salir');

            opcion = (await this.solicitarDato('Seleccione una opción: ')).trim();

            switch (opcion) {
                case '1': {
                    const id = await this.solicitarDatoValido(
                        'Ingrese el ID: ',
                        (v) => this.mediador.validarId(v, true)
                    );
                    const nombre = await this.solicitarDatoValido(
                        'Ingrese el nombre: ',
                        (v) => this.mediador.validarNombre(v)
                    );
                    const edad = await this.solicitarDatoValido(
                        'Ingrese la edad: ',
                        (v) => this.mediador.validarEdad(v)
                    );
                    const email = await this.solicitarDatoValido(
                        'Ingrese el email (usuario@dominio.com): ',
                        (v) => this.mediador.validarEmail(v)
                    );
                    const resultado = this.mediador.registrar(id, nombre, edad, email);
                    this.mostrarMensaje(resultado.mensaje);
                    break;
                }
                case '2': {
                    const estudiantes = this.mediador.consultarTodos();
                    this.mostrarEstudiantes(estudiantes);
                    break;
                }
                case '3': {
                    const id = (await this.solicitarDato('Ingrese el ID: ')).trim();
                    const estudiante = this.mediador.consultarPorId(id);
                    this.mostrarEstudiante(estudiante);
                    break;
                }
                case '4': {
                    const id = (await this.solicitarDato('Ingrese el ID del estudiante: ')).trim();
                    const estudiante = this.mediador.consultarPorId(id);
                    if (!estudiante) {
                        this.mostrarMensaje('Estudiante no encontrado.');
                        break;
                    }
                    const nombre = await this.solicitarDatoValido(
                        'Nuevo nombre: ',
                        (v) => this.mediador.validarNombre(v)
                    );
                    const edad = await this.solicitarDatoValido(
                        'Nueva edad: ',
                        (v) => this.mediador.validarEdad(v)
                    );
                    const email = await this.solicitarDatoValido(
                        'Nuevo email (usuario@dominio.com): ',
                        (v) => this.mediador.validarEmail(v)
                    );
                    const resultado = this.mediador.modificar(id, nombre, edad, email);
                    this.mostrarMensaje(resultado.mensaje);
                    break;
                }
                case '5': {
                    const id = (await this.solicitarDato('Ingrese el ID del estudiante: ')).trim();
                    const resultado = this.mediador.eliminar(id);
                    this.mostrarMensaje(resultado.mensaje);
                    break;
                }
                case '6': {
                    const id = (await this.solicitarDato('Ingrese el ID del estudiante: ')).trim();
                    const estudiante = this.mediador.consultarPorId(id);
                    if (!estudiante) {
                        this.mostrarMensaje('Estudiante no encontrado.');
                        break;
                    }
                    const notaP1 = await this.solicitarDatoValido(
                        'Ingrese la nota del Parcial 1 (0 - 20): ',
                        (v) => this.mediador.validarNota(v, 'nota del parcial 1 (notaP1)')
                    );
                    const notaP2 = await this.solicitarDatoValido(
                        'Ingrese la nota del Parcial 2 (0 - 20): ',
                        (v) => this.mediador.validarNota(v, 'nota del parcial 2 (notaP2)')
                    );
                    const notaP3 = await this.solicitarDatoValido(
                        'Ingrese la nota del Parcial 3 (0 - 20): ',
                        (v) => this.mediador.validarNota(v, 'nota del parcial 3 (notaP3)')
                    );
                    const resultado = this.mediador.registrarNotas(id, notaP1, notaP2, notaP3);
                    if (resultado.exito) {
                        this.mostrarResultadoNotas(resultado.estudiante);
                    } else {
                        this.mostrarMensaje(resultado.mensaje);
                    }
                    break;
                }
                case '7': {
                    const reprobados = this.mediador.consultarReprobados();
                    this.mostrarEstudiantes(
                        reprobados,
                        'REPORTE DE ESTUDIANTES REPROBADOS',
                        'No existen estudiantes reprobados registrados.'
                    );
                    break;
                }
                case '8':
                    this.mostrarMensaje('Saliendo del sistema...');
                    break;
                default:
                    this.mostrarMensaje('Opción no válida.');
            }
        } while (opcion !== '8');

        this.cerrar();
    }

    cerrar() {
        this.rl.close();
    }
}

module.exports = EstudianteVista;
