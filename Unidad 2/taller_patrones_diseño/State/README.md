# Patrón de Diseño: State (Estado)

## ¿En qué consiste el patrón State?
El patrón **State** es un patrón de diseño de comportamiento que permite a un objeto alterar su comportamiento cuando cambia su estado interno. Desde afuera parece como si el objeto hubiera cambiado de clase.

En lugar de llenar el código de condicionales (`if / else` o `switch`) para comprobar en qué modo se encuentra el objeto, cada estado se encapsula en su propia clase independiente, y el contexto delega las acciones al objeto de estado actual.

---

## Ejemplo claro de cómo funciona
Piensa en un **semáforo** o en un **reproductor de audio**:
- Si el reproductor está en `EstadoPausado`, presionar el botón *Play* inicia la reproducción y cambia al `EstadoReproduciendo`.
- Si ya está en `EstadoReproduciendo`, presionar el mismo botón pausa el audio y vuelve a `EstadoPausado`:

```js
class Reproductor {
    constructor() {
        this.estado = new EstadoPausado();
    }
    presionarBoton() {
        this.estado.presionar(this);
    }
}
```

---

## Justificación de cómo se implementó en el CRUD de Estudiantes
En un formulario de CRUD de estudiantes, el comportamiento cambia según si el usuario está creando un registro nuevo o modificando uno ya existente:
- En **Modo Nuevo**, el ID debe poder escribirse libremente y se permite registrar, pero no eliminar.
- En **Modo Edición**, al seleccionar un estudiante existente, su ID debe quedar bloqueado para evitar corromper su identificador, y se habilitan las acciones de actualizar y eliminar.

Al aplicar el patrón **State** (adaptando la propuesta del informe de compañeros a nuestra arquitectura en 4 capas):
1. **Estado Base (`presentacion/estados/EstadoFormulario.js`):** Define la interfaz común (`obtenerNombreEstado`, `esEdicion`, `idEditable`, `ejecutarAccionPrincipal`, `ejecutarEliminacion`).
2. **Estado Nuevo (`presentacion/estados/EstadoNuevo.js`):** Permite registrar un nuevo estudiante con ID editable y bloquea la eliminación directa hasta que se seleccione un registro.
3. **Estado Edición (`presentacion/estados/EstadoEdicion.js`):** Bloquea el ID del estudiante seleccionado, redirige la acción principal a la actualización, habilita la eliminación y retorna automáticamente a `EstadoNuevo` al finalizar.
4. **Contexto (`presentacion/EstudianteVista.js`):** Mantiene `this.estadoFormulario` y ofrece transiciones claras (`seleccionarEstudiante()` → `EstadoEdicion`, `limpiarSeleccion()` → `EstadoNuevo`).

### Ejecución
```bash
node index.js
```
