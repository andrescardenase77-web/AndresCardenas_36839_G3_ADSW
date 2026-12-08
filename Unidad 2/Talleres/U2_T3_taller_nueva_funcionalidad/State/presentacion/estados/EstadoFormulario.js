/**
 * Clase base abstracta que define el contrato de los estados del formulario
 * en la vista de consola (EstadoNuevo vs EstadoEdicion).
 */
class EstadoFormulario {
    obtenerNombreEstado() {
        throw new Error('Método obtenerNombreEstado() debe ser implementado.');
    }

    esEdicion() {
        throw new Error('Método esEdicion() debe ser implementado.');
    }

    idEditable() {
        return !this.esEdicion();
    }

    async ejecutarAccionPrincipal(vista, controlador) {
        throw new Error('Método ejecutarAccionPrincipal() debe ser implementado.');
    }

    async ejecutarEliminacion(vista, controlador) {
        throw new Error('Método ejecutarEliminacion() debe ser implementado.');
    }
}

module.exports = EstadoFormulario;
