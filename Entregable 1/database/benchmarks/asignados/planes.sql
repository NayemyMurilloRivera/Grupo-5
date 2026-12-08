-- Benchmark del módulo planes (Esaul): índices idx_plan_historia_fecha e idx_presupuesto_plan.
-- SOLO en una base separada cuyo nombre contenga «prueba» o «bench», nunca en el Supabase compartido.
-- Requisitos, en este orden y una sola vez:
--   psql ... -f database/instalar.sql
--   psql ... -f database/benchmarks/asignados/generar_datos.sql   (60 000 planes, 60 000 presupuestos)
-- Uso: psql "postgresql://USUARIO@127.0.0.1:5432/sis_god_bench" -f database/benchmarks/asignados/planes.sql
-- Se mide EXACTAMENTE la misma consulta, con los mismos parámetros y los mismos datos, antes y después.
\set ON_ERROR_STOP on

DO $$
BEGIN
    IF current_database() NOT LIKE '%prueba%' AND current_database() NOT LIKE '%bench%' THEN
        RAISE EXCEPTION 'Use una base separada cuyo nombre contenga prueba o bench (actual: %)', current_database();
    END IF;
    IF (SELECT count(*) FROM sis_god."PLAN_TRATAMIENTO") < 10000 THEN
        RAISE EXCEPTION 'Cargue primero generar_datos.sql: hay muy pocos planes para medir';
    END IF;
END;
$$;

-- Parámetros fijos: la historia del paciente sintético BENCH-P-0010000 y un rango de cuatro años.
SELECT h.id_historia AS historia_medida
FROM sis_god."HISTORIA_CLINICA" h JOIN sis_god."PACIENTE" p USING (id_paciente)
WHERE p.numero_documento = 'BENCH-P-0010000' \gset
SELECT min(id_plan) AS plan_medido FROM sis_god."PLAN_TRATAMIENTO"
WHERE id_historia = :historia_medida \gset

-- Consulta 1 (listPlans / historial): planes de una historia por rango de fechas.
PREPARE bench_planes_historia(bigint, date, date) AS
SELECT id_plan, fecha_creacion, estado, id_odontologo
FROM sis_god."PLAN_TRATAMIENTO"
WHERE id_historia = $1 AND fecha_creacion BETWEEN $2 AND $3
ORDER BY fecha_creacion DESC, id_plan DESC;

-- Consulta 2 (getPlan, presupuesto vigente, cierre de pendientes): presupuestos de un plan.
PREPARE bench_presupuestos_plan(bigint) AS
SELECT id_presupuesto, importe, estado FROM sis_god."PRESUPUESTO" WHERE id_plan = $1 ORDER BY id_presupuesto DESC;

-- 1) ANTES: sin los índices candidatos (la PK y uq_presupuesto_aceptado no cubren estas búsquedas).
DROP INDEX IF EXISTS sis_god.idx_plan_historia_fecha;
DROP INDEX IF EXISTS sis_god.idx_presupuesto_plan;
ANALYZE sis_god."PLAN_TRATAMIENTO";
ANALYZE sis_god."PRESUPUESTO";
\echo '===== ANTES: planes por historia y fecha ====='
EXPLAIN (ANALYZE, BUFFERS) EXECUTE bench_planes_historia(:historia_medida, '2023-01-01', '2026-12-31');
\echo '===== ANTES: presupuestos de un plan ====='
EXPLAIN (ANALYZE, BUFFERS) EXECUTE bench_presupuestos_plan(:plan_medido);

-- 2) Se crean los índices de database/ddl/asignados/04_planes.sql y se actualizan las estadísticas.
CREATE INDEX idx_plan_historia_fecha ON sis_god."PLAN_TRATAMIENTO" (id_historia, fecha_creacion);
CREATE INDEX idx_presupuesto_plan ON sis_god."PRESUPUESTO" (id_plan);
ANALYZE sis_god."PLAN_TRATAMIENTO";
ANALYZE sis_god."PRESUPUESTO";

-- 3) DESPUÉS: mismas consultas, mismos parámetros, mismos datos.
\echo '===== DESPUÉS: planes por historia y fecha ====='
EXPLAIN (ANALYZE, BUFFERS) EXECUTE bench_planes_historia(:historia_medida, '2023-01-01', '2026-12-31');
\echo '===== DESPUÉS: presupuestos de un plan ====='
EXPLAIN (ANALYZE, BUFFERS) EXECUTE bench_presupuestos_plan(:plan_medido);

DEALLOCATE bench_planes_historia;
DEALLOCATE bench_presupuestos_plan;
-- Registrar en el informe: tipo de nodo (Seq Scan frente a Index/Bitmap Scan), «Buffers: shared hit/read»
-- y «Execution Time» de ambos casos. Los índices quedan creados, igual que tras aplicar el DDL del módulo.
--
-- Resultados medidos (PostgreSQL 16 local, escala por defecto de generar_datos.sql: 60 000 planes y
-- 60 002 presupuestos; la historia medida tiene 3 planes):
--
--   Consulta                      | Antes                          | Después
--   ------------------------------+--------------------------------+---------------------------------------------
--   Planes por historia y fecha   | Seq Scan, 59 999 filas         | Index Scan Backward idx_plan_historia_fecha
--                                 | descartadas, 619 buffers,      | 7 buffers, 0.039 ms
--                                 | 3.645 ms                       |
--   Presupuestos de un plan       | Seq Scan, 60 001 filas         | Index Scan idx_presupuesto_plan
--                                 | descartadas, 501 buffers,      | 3 buffers, 0.018 ms
--                                 | 2.753 ms                       |
--
-- Justificación: sin índice PostgreSQL recorre la tabla completa aunque devuelva 3 filas o 1 fila, y el
-- costo crece con el número de planes. El índice compuesto pone primero la igualdad (id_historia) y
-- después el rango (fecha_creacion): resuelve el filtro y además entrega las filas ya ordenadas por fecha
-- (Incremental Sort con «Presorted Key»). Los tiempos varían entre ejecuciones; lo estable es el cambio de
-- plan y la caída de buffers leídos (≈ 88× y ≈ 167×). Volver a ejecutar este archivo para reproducirlo.
