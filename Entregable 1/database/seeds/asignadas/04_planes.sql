-- Semilla de ensayo del módulo planes (Esaul). SOLO para una base de pruebas (sis_god_prueba);
-- no ejecutar sobre el Supabase compartido. Requiere DATOS_BASE.sql (historias, odontólogos y catálogo).
-- Crea dos planes marcados con SEMILLA-PLANES:
--   1) primera historia: dos detalles, presupuesto ACEPTADO y su OBLIGACION (la usa la semilla de pagos);
--   2) segunda historia: un detalle y presupuesto PENDIENTE (para probar la aceptación).
-- Plan y detalles van en la misma transacción porque el disparador diferido exige al menos un detalle.
-- El importe se calcula con los mismos detalles (SUM(ROUND(cantidad * precio_acordado, 2))). Idempotente.
BEGIN;

DO $$
DECLARE
    v_historia BIGINT;
    v_odontologo BIGINT;
    v_plan BIGINT;
    v_presupuesto BIGINT;
    v_total NUMERIC(12,2);
    v_n INTEGER := 0;
BEGIN
    IF EXISTS (SELECT 1 FROM sis_god."PLAN_TRATAMIENTO" WHERE observaciones LIKE 'SEMILLA-PLANES%') THEN
        RETURN;
    END IF;
    SELECT o.id_empleado INTO v_odontologo
    FROM sis_god."ODONTOLOGO" o JOIN sis_god."EMPLEADO" e USING (id_empleado)
    WHERE e.estado = 'activo' ORDER BY o.id_empleado LIMIT 1;
    IF v_odontologo IS NULL OR NOT EXISTS (SELECT 1 FROM sis_god."TRATAMIENTO") THEN
        RAISE EXCEPTION 'Cargue DATOS_BASE.sql antes de la semilla de planes';
    END IF;

    FOR v_historia IN SELECT id_historia FROM sis_god."HISTORIA_CLINICA" ORDER BY id_historia LIMIT 2 LOOP
        v_n := v_n + 1;
        INSERT INTO sis_god."PLAN_TRATAMIENTO" (fecha_creacion, estado, observaciones, id_historia, id_odontologo)
        VALUES (CURRENT_DATE, 'propuesto', 'SEMILLA-PLANES ' || v_n, v_historia, v_odontologo)
        RETURNING id_plan INTO v_plan;

        -- El precio acordado se copia del catálogo en este momento.
        INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, id_plan, id_tratamiento)
        SELECT row_number() OVER (ORDER BY t.id_tratamiento), 1, t.precio_referencial, v_plan, t.id_tratamiento
        FROM (SELECT id_tratamiento, precio_referencial FROM sis_god."TRATAMIENTO"
              WHERE precio_referencial > 0 ORDER BY id_tratamiento LIMIT (3 - v_n)) t;

        SELECT SUM(ROUND(cantidad * precio_acordado, 2)) INTO v_total FROM sis_god."DETALLE_PLAN" WHERE id_plan = v_plan;
        INSERT INTO sis_god."PRESUPUESTO" (fecha_emision, importe, estado, id_plan)
        VALUES (CURRENT_DATE, v_total, CASE WHEN v_n = 1 THEN 'aceptado' ELSE 'pendiente' END, v_plan)
        RETURNING id_presupuesto INTO v_presupuesto;

        IF v_n = 1 THEN
            INSERT INTO sis_god."OBLIGACION" (fecha_emision, importe, fecha_vencimiento, id_presupuesto)
            VALUES (CURRENT_DATE, v_total, CURRENT_DATE + 30, v_presupuesto);
        END IF;
    END LOOP;
END;
$$;

COMMIT;
