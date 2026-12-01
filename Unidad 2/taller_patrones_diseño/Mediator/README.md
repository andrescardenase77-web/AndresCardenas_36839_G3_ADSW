# Patrón de Diseño: Mediator (Mediador)

## ¿En qué consiste el patrón Mediator?
El patrón **Mediator** es un patrón de diseño de comportamiento que reduce las dependencias caóticas entre objetos, restringiendo la comunicación directa entre ellos y forzándolos a colaborar únicamente a través de un objeto *mediador* central.

De esta forma, los componentes (como distintas vistas, formularios o servicios) no necesitan conocerse ni referenciarse mutuamente: solo le comunican sus solicitudes o eventos al mediador, quien decide cómo coordinarlos.

---

## Ejemplo claro de cómo funciona
Piensa en una **torre de control de un aeropuerto**:
- Los aviones no se comunican directamente entre sí para decidir quién aterriza primero.
- Todos los aviones se comunican únicamente con la `TorreDeControl` (el mediador), y ella coordina los permisos y avisos:

```js
class TorreDeControl {
    solicitarAterrizaje(avion) {
        console.log(`Torre autoriza aterrizaje al vuelo ${avion.codigo}`);
    }
}

class Avion {
    constructor(codigo, torre) {
        this.codigo = codigo;
        this.torre = torre;
    }
    aterrizar() {
        this.torre.solicitarAterrizaje(this);
    }
}
```

---

## Justificación de cómo se implementó en el CRUD de Estudiantes
En el taller CRUD original, `index.js` acoplaba manualmente la vista y el controlador, y si el sistema creciera con múltiples vistas (por ejemplo consola, web o ventana gráfica), cada vista tendría que conocer los detalles internos del controlador concreto y del repositorio.

Al aplicar el patrón **Mediator** (adaptando la propuesta del informe de compañeros a nuestra arquitectura en 4 capas):
1. **Interfaz / Clase Base Mediadora (`logica/EstudianteMediator.js`):** Define el contrato único de solicitudes CRUD (`registrar`, `consultarTodos`, `consultarPorId`, `modificar`, `eliminar`).
2. **Mediador Concreto (`logica/EstudianteControlador.js`):** Extiende `EstudianteMediator`, centraliza las validaciones (RF-05), las reglas de negocio (como impedir eliminar menores de 18 años) y coordina las operaciones con `RepositorioEstudiante`.
3. **Componente Vista (`presentacion/EstudianteVista.js`):** Recibe únicamente una referencia a `EstudianteMediator` y canaliza todas las acciones del usuario a través de él, sin depender del repositorio ni de la implementación concreta del controlador.

### Ejecución
```bash
node index.js
```
