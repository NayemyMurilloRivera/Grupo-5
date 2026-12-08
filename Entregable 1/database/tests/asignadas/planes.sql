-- Pruebas de restricciones del módulo planes (Esaul). Ejecutar SOLO en una base de pruebas con el
-- esquema, DATOS_BASE.sql y la semilla de planes. Cada caso termina en NOTICE 'OK ...'; cualquier
-- excepción 'FALLO' indica un error. Todo se revierte al final.
BEGIN;
DO $$
DECLARE
    v_historia BIGINT; v_odontologo BIGINT; v_tratamiento BIGINT; v_plan BIGINT; v_plan2 BIGINT;
    v_pres BIGINT; v_pres2 BIGINT; v_usuario BIGINT; v_rol BIGINT;
BEGIN
    SELECT id_historia INTO v_historia FROM sis_god."HISTORIA_CLINICA" ORDER BY 1 LIMIT 1;
    SELECT id_empleado INTO v_odontologo FROM sis_god."ODONTOLOGO" ORDER BY 1 LIMIT 1;
    SELECT id_tratamiento INTO v_tratamiento FROM sis_god."TRATAMIENTO" ORDER BY 1 LIMIT 1;
    IF v_historia IS NULL OR v_odontologo IS NULL OR v_tratamiento IS NULL THEN
        RAISE EXCEPTION 'Faltan datos base (historia, odontólogo o tratamiento)';
    END IF;

    -- 1. Un plan sin detalles se rechaza al comprobar el disparador diferido.
    INSERT INTO sis_god."PLAN_TRATAMIENTO" (fecha_creacion, id_historia, id_odontologo)
    VALUES (CURRENT_DATE, v_historia, v_odontologo) RETURNING id_plan INTO v_plan;
    BEGIN
        SET CONSTRAINTS sis_god.ct_plan_detalles IMMEDIATE;
        RAISE EXCEPTION 'FALLO: aceptó un plan sin detalles';
    EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK plan exige al menos un detalle';
    END;
    SET CONSTRAINTS sis_god.ct_plan_detalles DEFERRED;
    INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, id_plan, id_tratamiento)
    VALUES (1, 2, 50, v_plan, v_tratamiento);
    SET CONSTRAINTS sis_god.ct_plan_detalles, sis_god.ct_detalle_plan_minimo IMMEDIATE;
    RAISE NOTICE 'OK plan con un detalle válido';

    -- 2. CHECK de detalle: cantidad > 0, precio >= 0, orden > 0 y orden único por plan.
    BEGIN INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, id_plan, id_tratamiento) VALUES (2, 0, 10, v_plan, v_tratamiento);
        RAISE EXCEPTION 'FALLO: aceptó cantidad 0'; EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK cantidad > 0'; END;
    BEGIN INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, id_plan, id_tratamiento) VALUES (2, 1, -1, v_plan, v_tratamiento);
        RAISE EXCEPTION 'FALLO: aceptó precio negativo'; EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK precio_acordado >= 0'; END;
    BEGIN INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, id_plan, id_tratamiento) VALUES (1, 1, 10, v_plan, v_tratamiento);
        RAISE EXCEPTION 'FALLO: aceptó orden repetido'; EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK orden único por plan'; END;

    -- 3. FK: tratamiento, historia y odontólogo inexistentes.
    BEGIN INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, id_plan, id_tratamiento) VALUES (3, 1, 10, v_plan, -1);
        RAISE EXCEPTION 'FALLO: aceptó tratamiento inexistente'; EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK FK de tratamiento'; END;
    BEGIN INSERT INTO sis_god."PLAN_TRATAMIENTO" (fecha_creacion, id_historia, id_odontologo) VALUES (CURRENT_DATE, -1, v_odontologo);
        RAISE EXCEPTION 'FALLO: aceptó historia inexistente'; EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK FK de historia'; END;
    BEGIN INSERT INTO sis_god."PLAN_TRATAMIENTO" (fecha_creacion, estado, id_historia, id_odontologo) VALUES (CURRENT_DATE, 'aprobado', v_historia, v_odontologo);
        RAISE EXCEPTION 'FALLO: aceptó estado desconocido'; EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK estado del plan'; END;

    -- 4. Presupuestos: importe aceptado > 0 y un solo aceptado por plan.
    BEGIN INSERT INTO sis_god."PRESUPUESTO" (fecha_emision, importe, estado, id_plan) VALUES (CURRENT_DATE, 0, 'aceptado', v_plan);
        RAISE EXCEPTION 'FALLO: aceptó presupuesto aceptado de 0'; EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK aceptado exige importe > 0'; END;
    INSERT INTO sis_god."PRESUPUESTO" (fecha_emision, importe, estado, id_plan) VALUES (CURRENT_DATE, 100, 'aceptado', v_plan) RETURNING id_presupuesto INTO v_pres;
    BEGIN INSERT INTO sis_god."PRESUPUESTO" (fecha_emision, importe, estado, id_plan) VALUES (CURRENT_DATE, 100, 'aceptado', v_plan);
        RAISE EXCEPTION 'FALLO: dos presupuestos aceptados en el mismo plan'; EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK un solo presupuesto aceptado por plan'; END;
    INSERT INTO sis_god."PRESUPUESTO" (fecha_emision, importe, estado, id_plan) VALUES (CURRENT_DATE, 80, 'pendiente', v_plan) RETURNING id_presupuesto INTO v_pres2;

    -- 5. Obligación: única por presupuesto, importe > 0 y vencimiento posterior a la emisión.
    INSERT INTO sis_god."OBLIGACION" (fecha_emision, importe, fecha_vencimiento, id_presupuesto) VALUES (CURRENT_DATE, 100, CURRENT_DATE + 30, v_pres);
    BEGIN INSERT INTO sis_god."OBLIGACION" (fecha_emision, importe, id_presupuesto) VALUES (CURRENT_DATE, 100, v_pres);
        RAISE EXCEPTION 'FALLO: dos obligaciones del mismo presupuesto'; EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK una obligación por presupuesto'; END;
    BEGIN INSERT INTO sis_god."OBLIGACION" (fecha_emision, importe, id_presupuesto) VALUES (CURRENT_DATE, 0, v_pres2);
        RAISE EXCEPTION 'FALLO: obligación de importe 0'; EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK obligación > 0'; END;
    BEGIN INSERT INTO sis_god."OBLIGACION" (fecha_emision, importe, fecha_vencimiento, id_presupuesto) VALUES (CURRENT_DATE, 80, CURRENT_DATE - 1, v_pres2);
        RAISE EXCEPTION 'FALLO: vencimiento anterior a la emisión'; EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK vencimiento >= emisión'; END;

    -- 6. Revisor opcional: al eliminar el USUARIO revisor, la FK deja NULL (ON DELETE SET NULL).
    SELECT id_rol INTO v_rol FROM sis_god."ROL" ORDER BY 1 LIMIT 1;
    INSERT INTO sis_god."USUARIO" (nombre_acceso, correo, credencial_acceso, id_rol, id_empleado)
    VALUES ('revisor-prueba-planes', 'revisor-planes@example.invalid', 'sin-uso', v_rol, v_odontologo)
    RETURNING id_usuario INTO v_usuario;
    UPDATE sis_god."PRESUPUESTO" SET id_usuario_revisor = v_usuario WHERE id_presupuesto = v_pres2;
    DELETE FROM sis_god."USUARIO" WHERE id_usuario = v_usuario;
    IF (SELECT id_usuario_revisor FROM sis_god."PRESUPUESTO" WHERE id_presupuesto = v_pres2) IS NOT NULL THEN
        RAISE EXCEPTION 'FALLO: el revisor eliminado no quedó en NULL';
    END IF;
    RAISE NOTICE 'OK revisor con ON DELETE SET NULL';

    -- 7. El precio acordado no cambia al modificar el catálogo.
    UPDATE sis_god."TRATAMIENTO" SET precio_referencial = precio_referencial + 999 WHERE id_tratamiento = v_tratamiento;
    IF (SELECT precio_acordado FROM sis_god."DETALLE_PLAN" WHERE id_plan = v_plan AND orden = 1) <> 50 THEN
        RAISE EXCEPTION 'FALLO: el precio acordado siguió al catálogo';
    END IF;
    RAISE NOTICE 'OK el precio acordado se conserva';
END $$;
ROLLBACK;
