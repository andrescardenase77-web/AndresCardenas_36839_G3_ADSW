const RepositorioDecorador = require('./RepositorioDecorador');

/**
 * Decorador concreto que contabiliza el número de operaciones
 * realizadas sobre el repositorio.
 */
class EstadisticasRepositorioDecorador extends RepositorioDecorador {

    constructor(repositorio) {
        super(repositorio);
        this.estadisticas = {
            creaciones: 0,
            listados: 0,
            reportesReprobados: 0,
            busquedas: 0,
            actualizaciones: 0,
            registrosNotas: 0,
            eliminaciones: 0
        };
    }

    guardar(estudiante) {
        this.estadisticas.creaciones++;
        return super.guardar(estudiante);
    }

    listarTodos() {
        this.estadisticas.listados++;
        return super.listarTodos();
    }

    listarReprobados() {
        this.estadisticas.reportesReprobados++;
        return super.listarReprobados();
    }

    buscarPorId(id) {
        this.estadisticas.busquedas++;
        return super.buscarPorId(id);
    }

    actualizar(id, nombre, edad, email) {
        const resultado = super.actualizar(id, nombre, edad, email);
        if (resultado) {
            this.estadisticas.actualizaciones++;
        }
        return resultado;
    }

    registrarNotas(id, notaP1, notaP2, notaP3) {
        const resultado = super.registrarNotas(id, notaP1, notaP2, notaP3);
        if (resultado) {
            this.estadisticas.registrosNotas++;
        }
        return resultado;
    }

    eliminar(id) {
        const resultado = super.eliminar(id);
        if (resultado) {
            this.estadisticas.eliminaciones++;
        }
        return resultado;
    }

    obtenerResumen() {
        return { ...this.estadisticas };
    }
}

module.exports = EstadisticasRepositorioDecorador;
