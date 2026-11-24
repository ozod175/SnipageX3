# Glosario de PRUEBA (fixture de los tests)

Imita la estructura de un glosario.md real para probar el motor. Los cuerpos son marcadores de posición,
NO documentación de Sage X3. Este texto anterior a la primera entrada se ignora.

## Cómo funciona

Explicación del fichero. No lleva línea de claves: se ignora sin generar aviso.

## Cómo añadir entradas

Otra explicación sin línea de claves: se ignora sin generar aviso.

## Sintaxis básica
claves: *
CUERPO-BASICO: marcador de la entrada que siempre se añade.

## Transacciones
claves: Trbegin, Commit, Trbegin, Rollback
CUERPO-TRANSACCIONES: marcador de transacciones.

## Lectura de tablas
claves: Read, Readlock, Filter
CUERPO-LECTURA: marcador de lecturas.

## Variable OK
claves: OK, GOK
CUERPO-OK: marcador de OK/GOK.

## Variables locales
claves: Local Char, Local Integer
CUERPO-LOCALES: marcador de variables locales.

## Clase abierta
claves: [F:, clalev
CUERPO-CLASE: marcador de clases.

## Fechas
claves: date$
CUERPO-FECHAS: marcador de fechas.

## Mensajes
claves: mess(
CUERPO-MENSAJES: marcador de mensajes.

## Entrada sin claves
CUERPO-SIN-CLAVES: esta entrada no tiene línea de claves.

## Entrada con claves vacías
claves:
CUERPO-CLAVES-VACIAS: las claves están vacías.
