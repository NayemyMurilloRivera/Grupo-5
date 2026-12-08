-- Ajustes de esquema del módulo planes (Esaul). Aplicar UNA vez después de SIS_GOD_BASE_20.sql,
-- coordinado con el equipo. La base común ya define PLAN_TRATAMIENTO, DETALLE_PLAN, PRESUPUESTO y
-- OBLIGACION con sus PK/FK, CHECK de estados, cantidades e importes, UNIQUE (id_plan, orden),
-- UNIQUE de la obligación por presupuesto, el índice parcial uq_presupuesto_aceptado (un solo
-- presupuesto aceptado por plan), el disparador diferido que exige al menos un detalle por plan y la
-- FK opcional del revisor con ON DELETE SET NULL. No se crean tablas. Es idempotente.
--
-- PostgreSQL no indexa automáticamente las columnas FK. Los índices siguientes se justifican con las
-- mediciones EXPLAIN de database/benchmarks/asignados/planes.sql (mismos datos antes y después).

-- Consulta medida: planes de una historia en un rango de fechas, ordenados por fecha (listPlans e historial).
-- La columna de igualdad (id_historia) va primero y la de rango/orden (fecha_creacion) después.
CREATE INDEX IF NOT EXISTS idx_plan_historia_fecha
    ON sis_god."PLAN_TRATAMIENTO" (id_historia, fecha_creacion);

-- Presupuestos de un plan: getPlan, el presupuesto vigente del listado y el cierre de pendientes.
CREATE INDEX IF NOT EXISTS idx_presupuesto_plan
    ON sis_god."PRESUPUESTO" (id_plan);
