# Optimización de consultas con índices

La rúbrica solicita índices justificados y evidencia con `EXPLAIN` antes y después de la mejora. La demostración usa la búsqueda de planes por historia y fecha: se conserva la consulta, el parámetro y los datos, y se compara su ejecución sin el índice candidato y con él.

Todas las rutas de esta guía parten de `Entregable 1`.

## Caso que presenta Esaul

El módulo de planes consulta el historial de una historia clínica. Para ese filtro se definió:

```sql
CREATE INDEX IF NOT EXISTS idx_plan_historia_fecha
ON sis_god."PLAN_TRATAMIENTO" (id_historia, fecha_creacion);
```

La definición está en `database/ddl/asignados/04_planes.sql`. La consulta de negocio se encuentra en `backend/src/infrastructure/database/sql/repositories/planes.repository.ts`, método `listPlans`. El benchmark aísla su filtro y orden para medirlos sobre datos sintéticos; su tiempo no representa la duración completa del endpoint ni de la pantalla.

```sql
SELECT id_plan, fecha_creacion, estado, id_odontologo
FROM sis_god."PLAN_TRATAMIENTO"
WHERE id_historia = 10005
  AND fecha_creacion BETWEEN '2023-01-01' AND '2026-12-31'
ORDER BY fecha_creacion DESC, id_plan DESC;
```

`10005` es el identificador utilizado en la medición guardada. El script obtiene el identificador correspondiente de su propia base sintética; no se debe buscar ese ID en Supabase esperando reproducir la medición.

El índice empieza por `id_historia`, utilizada con igualdad. Después incluye `fecha_creacion`, que restringe el rango y ayuda a ordenar. La consulta también ordena por `id_plan`; el índice no cubre por sí solo ese desempate y el plan medido conserva un `Incremental Sort`.

## Qué muestran EXPLAIN y los resultados

`EXPLAIN (ANALYZE, BUFFERS)` ejecuta la consulta y describe cómo PostgreSQL obtuvo sus resultados.

| Elemento | Cómo interpretarlo |
|---|---|
| `Seq Scan` | Recorre la tabla y filtra las filas. Puede ser adecuado para tablas pequeñas o consultas poco selectivas. |
| `Index Scan Backward` | Recorre el índice en sentido inverso; en este caso ayuda al orden descendente por fecha. |
| `Bitmap Index Scan` / `Bitmap Heap Scan` | Localiza filas mediante el índice y agrupa sus accesos a los bloques de la tabla. |
| `Rows Removed by Filter` | Filas visitadas que no cumplieron el filtro. |
| `actual rows` | Filas producidas por cada nodo. No confundir con la estimación `rows` del optimizador. |
| `Buffers: shared hit/read` | Bloques encontrados en caché o leídos en los buffers compartidos. `read` no demuestra por sí solo una lectura física del disco, porque puede intervenir la caché del sistema operativo. |
| `Execution Time` | Tiempo de esa ejecución. Varía con la máquina, la carga y las cachés. |

Evidencia conservada en `database/benchmarks/resultados/planes_verificacion.txt`, ejecución local del 8 de diciembre de 2026:

| Medida de planes por historia y fecha | Sin índice candidato | Con índice candidato |
|---|---:|---:|
| Acceso principal | `Seq Scan` | `Index Scan Backward` |
| Filas devueltas | 3 | 3 |
| Filas descartadas por el filtro del escaneo | 59 999 | No aparecen en el nodo de acceso por índice |
| Bloques de ejecución compartidos (`hit + read`) | 619 | 7 |
| Tiempo de ejecución | 13.387 ms | 0.136 ms |

El resultado es el mismo, pero el índice reduce el trabajo para esta búsqueda selectiva. Los tiempos no garantizan el mismo rendimiento en Supabase. La medición almacenada y las cifras comentadas al final del script de planes proceden de ejecuciones distintas; comparar siempre el antes y el después de un mismo archivo de resultados.

## Archivos de los otros índices medidos

| Índice | Consulta que justifica su uso | Definición | Benchmark | Evidencia |
|---|---|---|---|---|
| `idx_antecedente_historia_fecha` | Antecedentes de una historia, ordenados por fecha e ID | `database/ddl/asignados/02_pacientes.sql` | `database/benchmarks/asignados/pacientes.sql` | `database/benchmarks/resultados/pacientes.txt` |
| `idx_plan_historia_fecha` | Planes de una historia y un rango de fechas | `database/ddl/asignados/04_planes.sql` | `database/benchmarks/asignados/planes.sql` | `database/benchmarks/resultados/planes_verificacion.txt` |
| `idx_presupuesto_plan` | Presupuestos asociados a un plan | `database/ddl/asignados/04_planes.sql` | Segunda consulta de `database/benchmarks/asignados/planes.sql` | Segunda comparación de `database/benchmarks/resultados/planes_verificacion.txt` |
| `idx_pago_obligacion` | Suma de abonos para calcular el saldo de una obligación | `database/ddl/asignados/05_pagos.sql` | `database/benchmarks/asignados/verificar_pagos.sql` | `database/benchmarks/resultados/pagos_verificacion.txt` |

`verificar_pagos.sql` mide los pagos sintéticos ya cargados; no registra abonos nuevos. El benchmark original `asignados/pagos.sql` conserva su propio procedimiento de preparación y no es el origen de `pagos_verificacion.txt`.

Las claves primarias y las restricciones `UNIQUE` también crean índices para garantizar integridad. No se presentan como evidencia de optimización solo por existir. PostgreSQL no crea automáticamente un índice en la columna hija de cada llave foránea.

## Cómo reproducir las mediciones

Se necesita PostgreSQL local y las herramientas `createdb` y `psql` disponibles en la terminal. Usar una base nueva cuyo nombre contenga `bench` o `prueba`; ajustar usuario y puerto a la instalación local. Los benchmarks quitan y recrean índices, por eso se ejecutan separados de la base compartida de Supabase.

Desde `Entregable 1`, para una instalación local en el puerto 5432:

```sh
createdb -h 127.0.0.1 -p 5432 -U postgres sis_god_bench
psql "postgresql://postgres@127.0.0.1:5432/sis_god_bench" -v ON_ERROR_STOP=1 -f database/instalar.sql
psql "postgresql://postgres@127.0.0.1:5432/sis_god_bench" -v ON_ERROR_STOP=1 -f database/benchmarks/asignados/generar_datos.sql
psql "postgresql://postgres@127.0.0.1:5432/sis_god_bench" -v ON_ERROR_STOP=1 -f database/benchmarks/asignados/planes.sql
```

Instalador y generador se ejecutan una vez sobre la base nueva. El generador incorpora aproximadamente 20 000 pacientes, 100 000 antecedentes y 60 000 planes, además de sus registros relacionados. Rechaza una segunda carga del mismo conjunto.

Para medir los otros casos sobre esa misma base:

```sh
psql "postgresql://postgres@127.0.0.1:5432/sis_god_bench" -v ON_ERROR_STOP=1 -f database/benchmarks/asignados/pacientes.sql
psql "postgresql://postgres@127.0.0.1:5432/sis_god_bench" -v ON_ERROR_STOP=1 -f database/benchmarks/asignados/verificar_pagos.sql
```

Cada script conserva la consulta y sus parámetros, elimina el índice candidato, actualiza estadísticas con `ANALYZE`, mide, crea el índice, actualiza estadísticas y repite la medición. Los demás índices y las restricciones permanecen: no se compara contra una tabla completamente desprovista de índices.

## Verificación y explicación durante la exposición

1. Abrir esta guía y `database/ddl/asignados/04_planes.sql`. Explicar qué filtro resuelve el índice.
2. Abrir `database/benchmarks/asignados/planes.sql`. Mostrar la consulta preparada y ambos `EXPLAIN`.
3. Abrir `database/benchmarks/resultados/planes_verificacion.txt`. Comparar las tres filas, el tipo de acceso, los bloques y el tiempo del mismo ensayo.
4. En Supabase, ejecutar únicamente la consulta de lectura siguiente para comprobar que el índice está instalado:

```sql
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'sis_god'
  AND indexname = 'idx_plan_historia_fecha';
```

5. Relacionar la consulta con los planes que utiliza la aplicación. La web no activa el índice con un botón: el optimizador elige el plan. Ver una página rápida o un índice instalado no sustituye la evidencia antes/después.

Texto para acompañar la comparación:

> El índice empieza por la historia y continúa con la fecha porque esos son los filtros de la consulta. Con los mismos datos, sin el índice se recorrieron muchas filas para devolver tres. Después se encontraron esas tres mediante el índice y bajaron los bloques utilizados. El tiempo también bajó en esta ejecución, pero no lo presentamos como una garantía para cualquier consulta o equipo.

Los índices ocupan espacio y añaden trabajo a las escrituras. Se justifican para estas búsquedas concretas; añadir más índices sin medir no implica una mejora.
