-- Verificación del índice de pagos con los datos sintéticos ya cargados, sin insertar abonos.
-- Ejecutar solo en una base local de prueba después de generar_datos.sql.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ;
DO $$ BEGIN
 IF current_database() NOT LIKE '%prueba%' AND current_database() NOT LIKE '%bench%' THEN
  RAISE EXCEPTION 'Use una base aislada de prueba';
 END IF;
 IF (SELECT count(*) FROM sis_god."PAGO") < 10000 THEN
  RAISE EXCEPTION 'Cargue los datos sintéticos antes de medir';
 END IF;
END $$;
SELECT min(id_obligacion) AS obligacion_medida FROM sis_god."PAGO" \gset
PREPARE verificar_saldo(bigint) AS
 SELECT COALESCE(SUM(importe),0) FROM sis_god."PAGO" WHERE id_obligacion=$1;
DROP INDEX IF EXISTS sis_god.idx_pago_obligacion;
ANALYZE sis_god."PAGO";
\echo 'ANTES: suma de abonos de una obligación'
EXPLAIN (ANALYZE,BUFFERS) EXECUTE verificar_saldo(:obligacion_medida);
CREATE INDEX idx_pago_obligacion ON sis_god."PAGO"(id_obligacion);
ANALYZE sis_god."PAGO";
\echo 'DESPUES: misma consulta, obligación y datos'
EXPLAIN (ANALYZE,BUFFERS) EXECUTE verificar_saldo(:obligacion_medida);
DEALLOCATE verificar_saldo;
COMMIT;
