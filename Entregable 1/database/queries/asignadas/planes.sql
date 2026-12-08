-- Consultas reales del módulo planes (Esaul), tomadas de
-- backend/src/infrastructure/database/sql/repositories/planes.repository.ts.
-- Todos los valores van parametrizados; los IDs BIGINT viajan como texto en la API.
-- Se declaran con PREPARE para que PostgreSQL valide su sintaxis al cargar este archivo.

-- Q1. Planes de una historia por rango de fechas (consulta medida en benchmarks/asignados/planes.sql).
-- $1 id_historia, $2 desde, $3 hasta. Usa idx_plan_historia_fecha (id_historia, fecha_creacion).
PREPARE planes_por_historia_fecha(bigint, date, date) AS
SELECT id_plan, fecha_creacion, estado, id_odontologo
FROM sis_god."PLAN_TRATAMIENTO"
WHERE id_historia = $1 AND fecha_creacion BETWEEN $2 AND $3
ORDER BY fecha_creacion DESC, id_plan DESC;

-- Q2. Listado paginado con alcance (listPlans). $1 id_historia, $2 id_paciente (paciente: el propio),
-- $3 id_odontologo (odontólogo: el asignado), $4 estado, $5 desde, $6 hasta, $7 límite, $8 desplazamiento.
-- El alcance va en el WHERE de «filtrados», así limita filas, conteo y paginación por igual.
-- El presupuesto vigente se elige con LATERAL: el aceptado o, si no hay, el pendiente más reciente.
PREPARE planes_listar(bigint, bigint, bigint, text, date, date, integer, integer) AS
WITH filtrados AS (
    SELECT pl.id_plan FROM sis_god."PLAN_TRATAMIENTO" pl
    JOIN sis_god."HISTORIA_CLINICA" h ON h.id_historia = pl.id_historia
    WHERE ($1::bigint IS NULL OR pl.id_historia = $1) AND ($2::bigint IS NULL OR h.id_paciente = $2)
      AND ($3::bigint IS NULL OR pl.id_odontologo = $3) AND ($4::text IS NULL OR pl.estado = $4)
      AND ($5::date IS NULL OR pl.fecha_creacion >= $5) AND ($6::date IS NULL OR pl.fecha_creacion <= $6)
)
SELECT pl.id_plan, pl.fecha_creacion, pl.estado, pa.nombres || ' ' || pa.apellidos AS paciente,
       e.nombres || ' ' || e.apellidos AS odontologo, vigente.importe AS importe_vigente, vigente.estado AS estado_presupuesto,
       (SELECT count(*) FROM filtrados) AS total
FROM sis_god."PLAN_TRATAMIENTO" pl
JOIN sis_god."HISTORIA_CLINICA" h ON h.id_historia = pl.id_historia
JOIN sis_god."PACIENTE" pa ON pa.id_paciente = h.id_paciente
JOIN sis_god."EMPLEADO" e ON e.id_empleado = pl.id_odontologo
LEFT JOIN LATERAL (
    SELECT b.importe, b.estado FROM sis_god."PRESUPUESTO" b
    WHERE b.id_plan = pl.id_plan AND b.estado IN ('aceptado', 'pendiente')
    ORDER BY (b.estado = 'aceptado') DESC, b.id_presupuesto DESC LIMIT 1
) vigente ON TRUE
WHERE pl.id_plan IN (SELECT id_plan FROM filtrados)
ORDER BY pl.fecha_creacion DESC, pl.id_plan DESC LIMIT $7 OFFSET $8;

-- Q3. Detalles de un plan con su subtotal (getPlan). $1 id_plan.
PREPARE planes_detalles(bigint) AS
SELECT d.id_detalleplan, d.orden, d.id_tratamiento, t.nombre AS tratamiento, d.cantidad, d.precio_acordado,
       ROUND(d.cantidad * d.precio_acordado, 2) AS subtotal, d.estado
FROM sis_god."DETALLE_PLAN" d JOIN sis_god."TRATAMIENTO" t ON t.id_tratamiento = d.id_tratamiento
WHERE d.id_plan = $1 ORDER BY d.orden;

-- Q4. Total calculado en el servidor a partir de los detalles vigentes (createPlan, updatePlan,
-- createBudget y la comprobación de desfase en acceptBudget). $1 id_plan.
PREPARE planes_total(bigint) AS
SELECT COALESCE(SUM(ROUND(cantidad * precio_acordado, 2)), 0)::numeric(12,2) AS total
FROM sis_god."DETALLE_PLAN" WHERE id_plan = $1 AND estado <> 'cancelado';

-- Q5. Bloqueo del plan (updatePlan, createBudget y acceptBudget usan EL MISMO bloqueo).
-- $1 id_plan. Se ejecuta dentro de BEGIN ... COMMIT con el mismo cliente.
PREPARE planes_bloquear_plan(bigint) AS
SELECT pl.id_plan, pl.estado,
       EXISTS (SELECT 1 FROM sis_god."PRESUPUESTO" b WHERE b.id_plan = pl.id_plan AND b.estado = 'aceptado') AS tiene_aceptado
FROM sis_god."PLAN_TRATAMIENTO" pl WHERE pl.id_plan = $1 FOR UPDATE OF pl;

-- Q6. Aceptación (acceptBudget), en la misma transacción y en este orden:
--   a) planes_bloquear_plan; b) planes_bloquear_presupuesto; c) comprobar pendiente y total = importe;
--   d) planes_aceptar; e) planes_rechazar_otros; f) planes_crear_obligacion. COMMIT o ROLLBACK.
PREPARE planes_bloquear_presupuesto(bigint) AS
SELECT id_presupuesto, id_plan, estado, importe FROM sis_god."PRESUPUESTO" WHERE id_presupuesto = $1 FOR UPDATE;

PREPARE planes_aceptar(bigint) AS
UPDATE sis_god."PRESUPUESTO" SET estado = 'aceptado' WHERE id_presupuesto = $1 AND estado = 'pendiente';

-- $1 id_plan, $2 estado final ('sustituido' al emitir otro, 'rechazado' al aceptar uno), $3 id que se conserva.
PREPARE planes_rechazar_otros(bigint, text, bigint) AS
UPDATE sis_god."PRESUPUESTO" SET estado = $2
WHERE id_plan = $1 AND estado = 'pendiente' AND ($3::bigint IS NULL OR id_presupuesto <> $3);

-- $1 importe aceptado, $2 fecha de vencimiento (o NULL), $3 id_presupuesto. UNIQUE impide una segunda obligación.
PREPARE planes_crear_obligacion(numeric, date, bigint) AS
INSERT INTO sis_god."OBLIGACION" (fecha_emision, importe, fecha_vencimiento, id_presupuesto)
VALUES (CURRENT_DATE, $1, $2, $3) RETURNING id_obligacion;

-- Q7. Obligación con abonos y saldo calculado al consultar (getObligation). $1 id_obligacion.
PREPARE planes_obligacion_saldo(bigint) AS
SELECT o.id_obligacion, o.importe, o.fecha_emision, o.fecha_vencimiento,
       COALESCE(SUM(p.importe), 0) AS pagado, o.importe - COALESCE(SUM(p.importe), 0) AS saldo
FROM sis_god."OBLIGACION" o
LEFT JOIN sis_god."PAGO" p ON p.id_obligacion = o.id_obligacion
WHERE o.id_obligacion = $1
GROUP BY o.id_obligacion;

-- Q8. Revisor opcional (updateReviewer): cuenta interna y activa. $1 id_presupuesto, $2 id_usuario o NULL.
PREPARE planes_asignar_revisor(bigint, bigint) AS
UPDATE sis_god."PRESUPUESTO" b SET id_usuario_revisor = $2
WHERE b.id_presupuesto = $1
  AND ($2::bigint IS NULL OR EXISTS (SELECT 1 FROM sis_god."USUARIO" u
       WHERE u.id_usuario = $2 AND u.estado = 'activo' AND u.id_empleado IS NOT NULL));

-- Se liberan para poder volver a cargar el archivo en la misma sesión.
DEALLOCATE planes_por_historia_fecha; DEALLOCATE planes_listar; DEALLOCATE planes_detalles; DEALLOCATE planes_total;
DEALLOCATE planes_bloquear_plan; DEALLOCATE planes_bloquear_presupuesto; DEALLOCATE planes_aceptar;
DEALLOCATE planes_rechazar_otros; DEALLOCATE planes_crear_obligacion; DEALLOCATE planes_obligacion_saldo;
DEALLOCATE planes_asignar_revisor;
