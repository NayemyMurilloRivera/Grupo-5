-- Consulta clínica: antecedentes de una historia, ordenados por fecha e identificador.
-- Mediciones reproducibles en database/benchmarks/asignados/pacientes.sql.
CREATE INDEX IF NOT EXISTS idx_antecedente_historia_fecha
    ON sis_god."ANTECEDENTE" (id_historia, fecha_registro DESC, id_antecedente DESC);
