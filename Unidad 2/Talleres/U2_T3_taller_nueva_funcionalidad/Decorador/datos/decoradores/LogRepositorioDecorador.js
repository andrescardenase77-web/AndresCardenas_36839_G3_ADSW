const RepositorioDecorador = require('./RepositorioDecorador');

/**
 * Decorador concreto que agrega registro de auditoría (logging)
 * a cada operación del repositorio sin modificar su código original.
 */
class LogRepositorioDecorador extends RepositorioDecorador {

    registrarLog(accion, detalle = '') {
        const marcaTiempo = new Date().toLocaleTimeString();
        console.log(`[LOG ${marcaTiempo}] ${accion}${detalle ? ' -> ' + detalle : ''}`);
    }

    guardar(estudiante) {
        this.registrarLog('GUARDAR', `ID=${estudiante.id}, Nombre=${estudiante.nombre}, Edad=${estudiante.edad}, Email=${estudiante.email}`);
        return super.guardar(estudiante);
    }

    listarTodos() {
        const resultado = super.listarTodos();
        this.registrarLog('LISTAR', `Total registros=${resultado.length}`);
        return resultado;
    }

    listarReprobados() {
        const resultado = super.listarReprobados();
        this.registrarLog('REPORTE_REPROBADOS', `Total reprobados=${resultado.length}`);
        return resultado;
    }

    buscarPorId(id) {
        const resultado = super.buscarPorId(id);
        this.registrarLog('BUSCAR', `ID=${id} (${resultado ? 'Encontrado' : 'No encontrado'})`);
        return resultado;
    }

    actualizar(id, nombre, edad, email) {
        const actualizado = super.actualizar(id, nombre, edad, email);
        this.registrarLog('ACTUALIZAR', `ID=${id} (${actualizado ? 'Éxito' : 'Fallido'})`);
        return actualizado;
    }

    registrarNotas(id, notaP1, notaP2, notaP3) {
        const registrado = super.registrarNotas(id, notaP1, notaP2, notaP3);
        this.registrarLog('REGISTRAR_NOTAS', `ID=${id}, P1=${notaP1}, P2=${notaP2}, P3=${notaP3} (${registrado ? 'Éxito' : 'Fallido'})`);
        return registrado;
    }

    eliminar(id) {
        const eliminado = super.eliminar(id);
        this.registrarLog('ELIMINAR', `ID=${id} (${eliminado ? 'Éxito' : 'Fallido'})`);
        return eliminado;
    }
}

module.exports = LogRepositorioDecorador;
