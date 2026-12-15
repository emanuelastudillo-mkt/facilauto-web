# FACIL AUTO v1.11.0

Sitio de cotización vehicular con actualización mensual centralizada.

## Búsqueda simplificada

1. Escribir modelo, marca o ambos; también se puede incluir el año:
   `Corolla`, `VW Gol Trend 2018`, `Hilux 2019`.
2. Elegir el año si no se indicó en la búsqueda.
3. Confirmar la versión. La lista se limita al año elegido y permite filtrar
   por motor, caja o equipamiento. Los kilómetros son opcionales.

La lista corta prioriza versiones con referencia de mercado. El botón
«Ver todas las versiones» permite acceder a las referencias adicionales.
Cuando la búsqueda solo coincide con referencias oficiales, se muestran
directamente. El catálogo de búsqueda incluye nombres y años disponibles.

La búsqueda tolera acentos, abreviaturas como VW/MB y pequeños errores de
escritura. Agrupa diferencias de escritura como S10 y S-10 Pick-Up sin
combinar sus precios ni cambiar las fórmulas. También conserva la elección
manual por marca y recupera el borrador de una consulta al regresar.

## Consultas y publicación

El sitio estático recibe el índice de vehículos, los parámetros de la operación y
el pulso mensual. Las valuaciones, referencias oficiales e historial por vehículo
se consultan en el servicio privado mediante HTTPS.

Los invitados disponen de dos consultas por IP y mes calendario argentino.
Las cuentas gratuitas tienen diez por mes, más los créditos adicionales disponibles.
El servidor controla el cupo y solo entrega la ficha solicitada.

La actualización con los dos PDF se ejecuta en el proyecto privado. Primero se
publica la versión cifrada del servicio. Después se sincronizan los archivos
generados de búsqueda y portada en `data/catalog.json` y `data/site_meta.json`.
Los dos componentes verifican la misma revisión del catálogo.

## Prueba del buscador

```bash
node tools/test_vehicle_search.cjs
```
