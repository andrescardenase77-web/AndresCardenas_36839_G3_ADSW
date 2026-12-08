const EstadoFormulario = require('./EstadoFormulario');

/**
 * Estado Edición: el ID del estudiante seleccionado queda bloqueado (no editable).
 * La acción principal actualiza al estudiante seleccionado y la eliminación queda habilitada.
 */
class EstadoEdicion extends EstadoFormulario {
    constructor(estudianteSeleccionado) {
        super();
        this.estudianteSeleccionado = estudianteSeleccionado;
    }

    obtenerNombreEstado() {
        return `MODO EDICIÓN (ID bloqueado: ${this.estudianteSeleccionado.id} - Actualizar/Eliminar habilitados)`;
    }

    esEdicion() {
        return true;
    }

    async ejecutarAccionPrincipal(vista, controlador) {
        const actualizado = await controlador.editarEstudiantePorId(this.estudianteSeleccionado.id);
        if (actualizado) {
            vista.limpiarSeleccion();
        }
    }

    async ejecutarEliminacion(vista, controlador) {
        const eliminado = controlador.eliminarEstudiantePorId(this.estudianteSeleccionado.id);
        if (eliminado) {
            vista.limpiarSeleccion();
        }
    }
}

module.exports = EstadoEdicion;
