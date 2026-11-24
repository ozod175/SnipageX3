# Glosario de la IA de Snipage X3

Este fichero se lee en CADA petición al asistente de IA, igual que prompts.md, y vive en la misma carpeta
que él (por defecto %APPDATA%\snipage-x3). Edítalo con el Bloc de notas (guárdalo en UTF-8): los cambios se
aplican en la siguiente petición, sin recompilar ni reiniciar. Todo el texto anterior a la primera entrada
se ignora.

## Cómo funciona

El glosario da a la IA la documentación justa de lo que aparece en el código analizado, sin enviar el
glosario entero y sin gastar la cuota de tokens.

- En cada petición solo se añaden las entradas cuyas claves aparecen en el código del snippet. Las líneas
  del código que empiezan por # (comentarios) no cuentan.
- Una clave coincide si aparece como texto literal, sin distinguir mayúsculas. Los espacios dentro de una
  clave (por ejemplo Local Char) coinciden con uno o más espacios o tabuladores.
- Si la clave empieza o termina en letra, número o guion bajo, no puede haber otra letra, número o guion bajo
  pegada en ese extremo: «OK» no coincide con «BOOK» ni «Read» con «Readme». Si el extremo es un símbolo
  (por ejemplo [F: , date$ o mess( ) no se aplica esa condición.
- Orden de prioridad: primero las entradas con la clave * (siempre se añaden), después las que tienen más
  claves distintas coincidentes y, a igualdad, el orden del fichero.
- Se van añadiendo entradas mientras el bloque completo no supere el máximo de caracteres de Configuración →
  Asistente IA. Una entrada nunca se corta: si no cabe, se salta y se prueba con las siguientes.
- El bloque viaja entre BASE y la sección de la acción (EXPLAIN, BUGS, OPTIMIZE o DOCS). Nunca se mezcla
  con prompts.md.
- Una entrada sin línea de claves, o con las claves vacías, se ignora y queda un aviso en el log.

## Cómo añadir entradas

Añade al final del fichero una entrada como esta (en el fichero real, sin la sangría de cuatro espacios):

    ## TÍTULO DE LA ENTRADA
    claves: palabra1, palabra2, Local Char
    Aquí el cuerpo: sintaxis y funcionamiento, breve y exacto. Llega hasta la siguiente línea que
    empiece por «## ».

- La línea del título contiene únicamente «## » y el título, y empieza en la primera columna.
- La línea siguiente es «claves:» seguida de las claves separadas por comas; con * se añade siempre.
- Escribe cada entrada lo más corta posible: cuanto menos ocupe, más entradas caben en el máximo.
- No pongas aquí API Keys ni contraseñas.
