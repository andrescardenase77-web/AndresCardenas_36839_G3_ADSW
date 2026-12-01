const RepositorioEstudiante = require('./datos/RepositorioEstudiante');
const EstudianteControlador = require('./logica/EstudianteControlador');
const EstudianteVista = require('./presentacion/EstudianteVista');

const repositorio = new RepositorioEstudiante();
const mediador = new EstudianteControlador(repositorio);
const vista = new EstudianteVista(mediador);

vista.iniciar();
