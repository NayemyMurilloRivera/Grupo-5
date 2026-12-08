-- Ejecutar en una base local de ensayo después de instalar.sql y generar_datos.sql.
-- Uso: psql "CONEXION_LOCAL" -v ON_ERROR_STOP=1 -f database/benchmarks/asignados/pacientes.sql
-- Mide la agregación de antecedentes que utiliza GET /pacientes/:id/historia.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ;

DO $$
BEGIN
    IF current_database() NOT LIKE '%prueba%' AND current_database() NOT LIKE '%bench%' THEN
        RAISE EXCEPTION 'Use una base de pruebas o benchmark, no la base compartida';
    END IF;
    IF (SELECT count(*) FROM sis_god."ANTECEDENTE") < 10000 THEN
        RAISE EXCEPTION 'Cargue primero database/benchmarks/asignados/generar_datos.sql';
    END IF;
END;
$$;

SELECT h.id_historia AS historia_medida
FROM sis_god."HISTORIA_CLINICA" h JOIN sis_god."PACIENTE" p USING (id_paciente)
WHERE p.numero_documento = 'BENCH-P-0010000' \gset

PREPARE bench_antecedentes(bigint) AS
SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id_antecedente', a.id_antecedente::text, 'tipo', a.tipo,
    'descripcion', a.descripcion, 'fecha_registro', a.fecha_registro::text)
    ORDER BY a.fecha_registro DESC, a.id_antecedente DESC), '[]'::jsonb) AS antecedentes
FROM sis_god."ANTECEDENTE" a WHERE a.id_historia = $1;

DROP INDEX IF EXISTS sis_god.idx_antecedente_historia_fecha;
ANALYZE sis_god."ANTECEDENTE";
\echo 'ANTES: antecedentes de la historia'
EXPLAIN (ANALYZE, BUFFERS) EXECUTE bench_antecedentes(:historia_medida);

CREATE INDEX idx_antecedente_historia_fecha
    ON sis_god."ANTECEDENTE" (id_historia, fecha_registro DESC, id_antecedente DESC);
ANALYZE sis_god."ANTECEDENTE";
\echo 'DESPUES: misma consulta, historia y datos'
EXPLAIN (ANALYZE, BUFFERS) EXECUTE bench_antecedentes(:historia_medida);

DEALLOCATE bench_antecedentes;
COMMIT;

-- Medición local: PostgreSQL 17.5, 100005 antecedentes, 5 correspondientes a la historia medida.
-- Antes: Seq Scan, 100000 filas descartadas, 1076 bloques, 15.674 ms.
-- Después: Bitmap Index/Heap Scan, 8 bloques, 0.177 ms.
-- Planes completos en database/benchmarks/resultados/pacientes.txt. Los tiempos dependen de caché y equipo.
