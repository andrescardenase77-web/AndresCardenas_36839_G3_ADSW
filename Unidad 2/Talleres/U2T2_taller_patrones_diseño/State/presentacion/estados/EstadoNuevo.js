const EstadoFormulario = require('./EstadoFormulario');

/**
 * Estado Nuevo: el campo ID está habilitado (editable) y la acción principal
 * permite registrar un nuevo estudiante. No se puede eliminar sin seleccionar antes.
 */
class EstadoNuevo extends EstadoFormulario {
    obtenerNombreEstado() {
        return 'MODO NUEVO (ID editable - Registrar habilitado)';
    }

    esEdicion() {
        return false;
    }

    async ejecutarAccionPrincipal(vista, controlador) {
        await controlador.crearEstudiante();
    }

    async ejecutarEliminacion(vista) {
        vista.mostrarMensaje('No hay ningún estudiante seleccionado. Primero seleccione un estudiante para pasar a Modo Edición.');
    }
}

module.exports = EstadoNuevo;
