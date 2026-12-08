-- Complementa únicamente los pacientes ficticios de DATOS_BASE.sql. No crea cuentas de acceso.
-- Ejecutar en una base de ensayo. Repetir conserva los registros y cuestionarios existentes.
BEGIN;

INSERT INTO sis_god."CONTACTO" (nombre, parentesco, telefono, id_paciente)
SELECT 'Contacto adicional de ensayo', 'Hermano', '900300099', p.id_paciente
FROM sis_god."PACIENTE" p
WHERE p.tipo_documento = 'DNI' AND p.numero_documento = '99010001'
  AND NOT EXISTS (SELECT 1 FROM sis_god."CONTACTO" c
      WHERE c.id_paciente = p.id_paciente AND c.nombre = 'Contacto adicional de ensayo');

INSERT INTO sis_god."ANTECEDENTE" (tipo, descripcion, fecha_registro, id_historia)
SELECT 'Hábitos de ensayo', 'Bruxismo referido en la entrevista de prueba.', CURRENT_DATE, h.id_historia
FROM sis_god."HISTORIA_CLINICA" h JOIN sis_god."PACIENTE" p USING (id_paciente)
WHERE p.tipo_documento = 'DNI' AND p.numero_documento = '99010001'
  AND NOT EXISTS (SELECT 1 FROM sis_god."ANTECEDENTE" a
      WHERE a.id_historia = h.id_historia AND a.tipo = 'Hábitos de ensayo');

-- Las respuestas variables permanecen en JSONB; contactos y antecedentes conservan sus relaciones.
UPDATE sis_god."HISTORIA_CLINICA" h SET cuestionario_complementario =
    CASE p.numero_documento
        WHEN '99010001' THEN '{"version":1,"habitos":{"bruxismo":true,"cepillados_por_dia":2}}'::jsonb
        ELSE '{"version":2,"habitos":{"bruxismo":false,"cepillados_por_dia":3},"sintomas":{"sangrado_encias":false,"sensibilidad":true}}'::jsonb
    END
FROM sis_god."PACIENTE" p
WHERE h.id_paciente = p.id_paciente AND p.tipo_documento = 'DNI'
  AND p.numero_documento IN ('99010001', '99010002')
  AND h.cuestionario_complementario = '{}'::jsonb;

COMMIT;
