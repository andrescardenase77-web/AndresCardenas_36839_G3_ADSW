const EstudianteVista = require('./presentacion/EstudianteVista');
const RepositorioEstudiante = require('./datos/RepositorioEstudiante');
const EstudianteControlador = require('./logica/EstudianteControlador');

const vista = new EstudianteVista();
const repositorio = new RepositorioEstudiante();
const controlador = new EstudianteControlador(vista, repositorio);

async function menu() {

    let opcion;

    do {
        const estado = vista.obtenerEstadoActual();
        console.log('\n===== CRUD DE ESTUDIANTES (PATRÓN STATE) =====');
        console.log(`Estado actual: ${estado.obtenerNombreEstado()}`);
        console.log(estado.esEdicion() ? '1. Actualizar estudiante seleccionado (ID bloqueado)' : '1. Registrar nuevo estudiante (ID editable)');
        console.log('2. Listar estudiantes');
        console.log('3. Seleccionar estudiante por ID (pasar a Modo Edición)');
        console.log('4. Eliminar estudiante seleccionado');
        console.log('5. Limpiar selección (volver a Modo Nuevo)');
        console.log('6. Ingresar notas a estudiante');
        console.log('7. Mostrar reporte de estudiantes reprobados');
        console.log('8. Salir');

        opcion = (await vista.solicitarDato('Seleccione una opción: ')).trim();

        switch (opcion) {

            case '1':
                await estado.ejecutarAccionPrincipal(vista, controlador);
                break;

            case '2':
                controlador.listarEstudiantes();
                break;

            case '3':
                await controlador.seleccionarEstudiante();
                break;

            case '4':
                await estado.ejecutarEliminacion(vista, controlador);
                break;

            case '5':
                vista.limpiarSeleccion();
                break;

            case '6':
                await controlador.ingresarNotas();
                break;

            case '7':
                controlador.mostrarReporteReprobados();
                break;

            case '8':
                vista.mostrarMensaje('Saliendo del sistema...');
                break;

            default:
                vista.mostrarMensaje('Opción no válida.');
        }

    } while (opcion !== '8');

    vista.cerrar();
}

menu();
