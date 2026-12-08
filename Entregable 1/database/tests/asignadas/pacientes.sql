-- Pruebas de integridad SQL de pacientes. No sustituye la autorización ni las pruebas HTTP.
-- psql "CONEXION_LOCAL" -v ON_ERROR_STOP=1 -f database/tests/asignadas/pacientes.sql
BEGIN;
DO $$
DECLARE
    v_paciente BIGINT;
    v_historia BIGINT;
    v_documento TEXT := 'PRUEBA-PAC-' || txid_current();
BEGIN
    IF current_database() NOT LIKE '%prueba%' AND current_database() NOT LIKE '%bench%' THEN
        RAISE EXCEPTION 'Ejecute las pruebas en una base separada';
    END IF;

    INSERT INTO sis_god."PACIENTE" (tipo_documento, numero_documento, nombres, apellidos, telefono)
    VALUES ('PRUEBA', v_documento, 'Paciente', 'Ensayo SQL', '900000001') RETURNING id_paciente INTO v_paciente;
    BEGIN
        SET CONSTRAINTS sis_god.ct_paciente_historia IMMEDIATE;
        RAISE EXCEPTION 'FALLO: se aceptó un paciente sin historia';
    EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK historia obligatoria';
    END;
    SET CONSTRAINTS sis_god.ct_paciente_historia DEFERRED;

    INSERT INTO sis_god."HISTORIA_CLINICA" (fecha_apertura, id_paciente)
    VALUES (CURRENT_DATE, v_paciente) RETURNING id_historia INTO v_historia;
    SET CONSTRAINTS ALL IMMEDIATE;

    BEGIN
        INSERT INTO sis_god."PACIENTE" (tipo_documento, numero_documento, nombres, apellidos, telefono)
        VALUES ('PRUEBA', v_documento, 'Duplicado', 'Ensayo SQL', '900000002');
        RAISE EXCEPTION 'FALLO: documento duplicado';
    EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK documento único';
    END;
    BEGIN
        INSERT INTO sis_god."HISTORIA_CLINICA" (fecha_apertura, id_paciente) VALUES (CURRENT_DATE, v_paciente);
        RAISE EXCEPTION 'FALLO: segunda historia';
    EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK historia única';
    END;
    BEGIN
        UPDATE sis_god."PACIENTE" SET nombres = NULL WHERE id_paciente = v_paciente;
        RAISE EXCEPTION 'FALLO: nombres nulos';
    EXCEPTION WHEN not_null_violation THEN RAISE NOTICE 'OK datos obligatorios';
    END;
    BEGIN
        UPDATE sis_god."PACIENTE" SET fecha_nacimiento = CURRENT_DATE + 1 WHERE id_paciente = v_paciente;
        RAISE EXCEPTION 'FALLO: nacimiento futuro';
    EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK fecha de nacimiento';
    END;
    BEGIN
        INSERT INTO sis_god."CONTACTO" (nombre, parentesco, telefono, id_paciente)
        VALUES ('Sin titular', 'Otro', '900000003', 9223372036854775807);
        RAISE EXCEPTION 'FALLO: contacto sin paciente';
    EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK referencia de contacto';
    END;
    BEGIN
        INSERT INTO sis_god."ANTECEDENTE" (tipo, descripcion, fecha_registro, id_historia)
        VALUES ('Ensayo', 'Sin historia', CURRENT_DATE, 9223372036854775807);
        RAISE EXCEPTION 'FALLO: antecedente sin historia';
    EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK referencia de antecedente';
    END;
    BEGIN
        UPDATE sis_god."HISTORIA_CLINICA" SET cuestionario_complementario = '[]'::jsonb WHERE id_historia = v_historia;
        RAISE EXCEPTION 'FALLO: cuestionario no es objeto';
    EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK cuestionario como objeto JSONB';
    END;

    UPDATE sis_god."HISTORIA_CLINICA"
    SET cuestionario_complementario = '{"version":1,"habitos":{"bruxismo":true,"cepillados_por_dia":2}}'::jsonb
    WHERE id_historia = v_historia;
    IF NOT EXISTS (SELECT 1 FROM sis_god."HISTORIA_CLINICA" WHERE id_historia = v_historia
        AND cuestionario_complementario @> '{"habitos":{"bruxismo":true}}'::jsonb) THEN
        RAISE EXCEPTION 'FALLO: consulta de propiedad interna JSONB';
    END IF;
    RAISE NOTICE 'OK filtro de propiedad interna JSONB';

    -- El bloque interno revierte las cuatro inserciones al producirse un error posterior.
    SET CONSTRAINTS ALL DEFERRED;
    BEGIN
        INSERT INTO sis_god."PACIENTE" (tipo_documento, numero_documento, nombres, apellidos, telefono)
        VALUES ('PRUEBA', v_documento || '-R', 'Rollback', 'Ensayo SQL', '900000004') RETURNING id_paciente INTO v_paciente;
        INSERT INTO sis_god."HISTORIA_CLINICA" (fecha_apertura, id_paciente)
        VALUES (CURRENT_DATE, v_paciente) RETURNING id_historia INTO v_historia;
        INSERT INTO sis_god."CONTACTO" (nombre, parentesco, telefono, id_paciente)
        VALUES ('Ensayo', 'Otro', '900000005', v_paciente);
        INSERT INTO sis_god."ANTECEDENTE" (tipo, descripcion, fecha_registro, id_historia)
        VALUES ('Ensayo', 'Debe revertirse', CURRENT_DATE, v_historia);
        RAISE EXCEPTION 'Falla de ensayo' USING ERRCODE = 'P9001';
    EXCEPTION WHEN SQLSTATE 'P9001' THEN NULL;
    END;
    IF EXISTS (SELECT 1 FROM sis_god."PACIENTE" WHERE numero_documento = v_documento || '-R')
        OR EXISTS (SELECT 1 FROM sis_god."HISTORIA_CLINICA" WHERE id_paciente = v_paciente)
        OR EXISTS (SELECT 1 FROM sis_god."CONTACTO" WHERE id_paciente = v_paciente)
        OR EXISTS (SELECT 1 FROM sis_god."ANTECEDENTE" WHERE id_historia = v_historia) THEN
        RAISE EXCEPTION 'FALLO: quedaron filas del agregado revertido';
    END IF;
    RAISE NOTICE 'OK rollback del agregado de cuatro tablas';
END;
$$;
ROLLBACK;
