# Patrón de Diseño: Iterator (Iterador)

## ¿En qué consiste el patrón Iterator?
El patrón **Iterator** es un patrón de diseño de comportamiento que permite recorrer los elementos de una colección secuencialmente sin exponer su representación interna (ya sea un arreglo, una lista enlazada, un árbol o un mapa).

La colección entrega un objeto *iterador* con una interfaz uniforme (`hasNext()` y `next()`). De este modo, el código cliente que recorre los datos queda desacoplado de la estructura interna en la que se almacenan.

---

## Ejemplo claro de cómo funciona
Piensa en una lista de reproducción de música (*Playlist*):
- La `Playlist` guarda las canciones internamente, pero el reproductor no necesita saber si están en un arreglo o en una base de datos.
- Solo pide un iterador y pregunta si hay una canción siguiente (`hasNext()`) y la obtiene (`next()`):

```js
const iterador = playlist.crearIterador();
while (iterador.hasNext()) {
    const cancion = iterador.next();
    console.log('Reproduciendo:', cancion.titulo);
}
```

---

## Justificación de cómo se implementó en el CRUD de Estudiantes
En el taller CRUD original, `RepositorioEstudiante` accedía directamente al arreglo interno `this.estudiantes` usando `.find()`, `.findIndex()` y devolviendo el arreglo crudo a la vista para que hiciera `.forEach()`. Si mañana cambiara la estructura de almacenamiento (por ejemplo a un `Map` o un árbol), habría que modificar el repositorio y la vista.

Al aplicar el patrón **Iterator** (adaptando la propuesta del informe de compañeros a nuestra arquitectura en 4 capas):
1. **Modelo (`modelo/Estudiante.js`):** Incluye el campo `email` validado (`usuario@dominio.com`), las notas parciales (`notaP1`, `notaP2`, `notaP3`) y el promedio privado de solo lectura `#promedio` (máximo 2 decimales), que se calcula automáticamente al ingresar notas e informa si el estudiante aprobó (≥ 14) o reprobó (< 14).
2. **Iterador Concreto (`datos/IteradorEstudiantes.js`):** Mantiene la posición actual del recorrido, soporta un filtro opcional y expone `hasNext()`, `next()` y `reiniciar()`.
3. **Colección Iterable (`datos/ColeccionEstudiantes.js`):** Encapsula el almacenamiento de los estudiantes y provee `crearIterador()` y `crearIteradorReprobados()` (además de soportar `Symbol.iterator` para `for..of`).
4. **Repositorio (`datos/RepositorioEstudiante.js`):** Usa el iterador para verificar IDs duplicados, buscar por ID, listar, actualizar, registrar notas, eliminar y entregar el iterador filtrado de reprobados sin depender directamente de métodos de arreglo.
5. **Controlador y Vista (`logica/EstudianteControlador.js`, `presentacion/EstudianteVista.js`):** Valida inmediatamente cada campo ingresado (`email` y notas decimales entre 0 y 20) y, tanto al listar estudiantes como en la opción **Mostrar reporte de estudiantes reprobados**, obtiene el iterador correspondiente y la vista recorre los elementos mediante `while (iterador.hasNext())`.

### Ejecución
```bash
node index.js
```
