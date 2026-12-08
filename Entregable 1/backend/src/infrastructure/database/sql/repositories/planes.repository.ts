import type { Pool, PoolClient } from 'pg'
import type { PlanTx, PlansRepository } from '../../../../application/ports/planes.repository.js'
import type { Budget, Obligation, Page, Plan, PlanSummary } from '../../../../domain/planes/entities.js'
import { pool as defaultPool } from '../connection.js'
import { withTransaction } from '../transaction.js'

type Queryable = Pick<PoolClient, 'query'>

const PLAN_FROM = `
  sis_god."PLAN_TRATAMIENTO" pl
  JOIN sis_god."HISTORIA_CLINICA" h ON h.id_historia = pl.id_historia
  JOIN sis_god."PACIENTE" pa ON pa.id_paciente = h.id_paciente
  JOIN sis_god."EMPLEADO" e ON e.id_empleado = pl.id_odontologo`

const PLAN_COLS = `pl.id_plan::text, 'PLN-' || pl.id_plan AS codigo, pl.fecha_creacion::text, pl.estado, pl.observaciones,
  pl.id_historia::text, h.id_paciente::text, pa.nombres || ' ' || pa.apellidos AS paciente,
  pl.id_odontologo::text, e.nombres || ' ' || e.apellidos AS odontologo`

const BUDGET_SELECT = `SELECT b.id_presupuesto::text, 'PRE-' || b.id_presupuesto AS codigo, b.id_plan::text, 'PLN-' || b.id_plan AS plan,
    b.fecha_emision::text, b.importe::text, b.estado, b.id_usuario_revisor::text, u.nombre_acceso AS revisor, o.id_obligacion::text
  FROM sis_god."PRESUPUESTO" b
  LEFT JOIN sis_god."USUARIO" u ON u.id_usuario = b.id_usuario_revisor
  LEFT JOIN sis_god."OBLIGACION" o ON o.id_presupuesto = b.id_presupuesto`

/** Total de los detalles calculado por PostgreSQL con NUMERIC: nunca con float ni con el valor del navegador. */
const TOTAL_SQL = `SELECT COALESCE(SUM(ROUND(cantidad * precio_acordado, 2)), 0)::numeric(12,2)::text AS total
  FROM sis_god."DETALLE_PLAN" WHERE id_plan = $1 AND estado <> 'cancelado'`

async function readPlan(db: Queryable, id: string): Promise<Plan | null> {
  const { rows: [plan] } = await db.query(`SELECT ${PLAN_COLS} FROM ${PLAN_FROM} WHERE pl.id_plan = $1`, [id])
  if (!plan) return null
  const details = await db.query(`SELECT d.id_detalleplan::text, d.orden, d.id_tratamiento::text, t.nombre AS tratamiento,
      d.cantidad::text, d.precio_acordado::text, ROUND(d.cantidad * d.precio_acordado, 2)::numeric(12,2)::text AS subtotal,
      d.estado, d.observaciones
    FROM sis_god."DETALLE_PLAN" d JOIN sis_god."TRATAMIENTO" t ON t.id_tratamiento = d.id_tratamiento
    WHERE d.id_plan = $1 ORDER BY d.orden`, [id])
  const budgets = await db.query(`${BUDGET_SELECT} WHERE b.id_plan = $1 ORDER BY b.id_presupuesto DESC`, [id])
  const { rows: [total] } = await db.query(TOTAL_SQL, [id])
  return { ...plan, total_detalles: total.total, detalles: details.rows, presupuestos: budgets.rows }
}

async function readBudget(db: Queryable, id: string): Promise<Budget | null> {
  const { rows } = await db.query(`${BUDGET_SELECT} WHERE b.id_presupuesto = $1`, [id])
  return rows[0] ?? null
}

function transactionOf(client: PoolClient): PlanTx {
  return {
    async historyExists(id) {
      return ((await client.query('SELECT 1 FROM sis_god."HISTORIA_CLINICA" WHERE id_historia = $1', [id])).rowCount ?? 0) > 0
    },
    async activeDentist(id) {
      const { rowCount } = await client.query(`SELECT 1 FROM sis_god."ODONTOLOGO" o
        JOIN sis_god."EMPLEADO" e ON e.id_empleado = o.id_empleado WHERE o.id_empleado = $1 AND e.estado = 'activo'`, [id])
      return (rowCount ?? 0) > 0
    },
    async treatmentPrices(ids) {
      const { rows } = await client.query<{ id: string; precio: string }>(`SELECT id_tratamiento::text AS id, precio_referencial::text AS precio
        FROM sis_god."TRATAMIENTO" WHERE id_tratamiento = ANY($1::bigint[])`, [ids])
      return new Map(rows.map(row => [row.id, row.precio]))
    },
    async insertPlan(input) {
      const { rows } = await client.query(`INSERT INTO sis_god."PLAN_TRATAMIENTO" (fecha_creacion, estado, observaciones, id_historia, id_odontologo)
        VALUES (CURRENT_DATE, 'propuesto', $1, $2, $3) RETURNING id_plan::text`, [input.observaciones, input.id_historia, input.id_odontologo])
      return rows[0].id_plan
    },
    async insertDetails(idPlan, details) {
      // Un solo INSERT con arreglos paralelos; el orden se numera 1..n según la posición enviada.
      await client.query(`INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, estado, observaciones, id_plan, id_tratamiento)
        SELECT d.orden, d.cantidad, d.precio, 'propuesto', d.observaciones, $1, d.tratamiento
        FROM unnest($2::bigint[], $3::numeric[], $4::numeric[], $5::text[]) WITH ORDINALITY AS d(tratamiento, cantidad, precio, observaciones, orden)`,
        [idPlan, details.map(d => d.id_tratamiento), details.map(d => d.cantidad), details.map(d => d.precio_acordado), details.map(d => d.observaciones)])
    },
    async deleteDetails(idPlan) {
      // Solo se usa antes de aceptar; el disparador diferido exige al menos un detalle al confirmar.
      await client.query('DELETE FROM sis_god."DETALLE_PLAN" WHERE id_plan = $1', [idPlan])
    },
    async lockPlan(id) {
      const { rows } = await client.query(`SELECT pl.id_plan::text, pl.estado,
          EXISTS (SELECT 1 FROM sis_god."PRESUPUESTO" b WHERE b.id_plan = pl.id_plan AND b.estado = 'aceptado') AS tiene_aceptado
        FROM sis_god."PLAN_TRATAMIENTO" pl WHERE pl.id_plan = $1 FOR UPDATE OF pl`, [id])
      return rows[0] ?? null
    },
    async updatePlan(id, changes) {
      const sets: string[] = []
      const values: unknown[] = []
      for (const column of ['id_odontologo', 'observaciones', 'estado'] as const) {
        if (changes[column] === undefined) continue
        values.push(changes[column])
        sets.push(`${column} = $${values.length}`) // nombres de columna fijos, nunca texto del usuario
      }
      if (!sets.length) return
      values.push(id)
      await client.query(`UPDATE sis_god."PLAN_TRATAMIENTO" SET ${sets.join(', ')} WHERE id_plan = $${values.length}`, values)
    },
    async syncDetailStatus(idPlan, estado) {
      await client.query(`UPDATE sis_god."DETALLE_PLAN" SET estado = $2 WHERE id_plan = $1 AND estado <> 'cancelado'`, [idPlan, estado])
    },
    async planTotal(idPlan) {
      return (await client.query(TOTAL_SQL, [idPlan])).rows[0].total
    },
    async closePendingBudgets(idPlan, estado, exceptId) {
      await client.query(`UPDATE sis_god."PRESUPUESTO" SET estado = $2
        WHERE id_plan = $1 AND estado = 'pendiente' AND ($3::bigint IS NULL OR id_presupuesto <> $3)`, [idPlan, estado, exceptId ?? null])
    },
    async insertBudget(idPlan, importe) {
      const { rows } = await client.query(`INSERT INTO sis_god."PRESUPUESTO" (fecha_emision, importe, estado, id_plan)
        VALUES (CURRENT_DATE, $1::numeric, 'pendiente', $2) RETURNING id_presupuesto::text`, [importe, idPlan])
      return rows[0].id_presupuesto
    },
    async planOfBudget(id) {
      const { rows } = await client.query('SELECT id_plan::text FROM sis_god."PRESUPUESTO" WHERE id_presupuesto = $1', [id])
      return rows[0]?.id_plan ?? null
    },
    async lockBudget(id) {
      const { rows } = await client.query(`SELECT id_presupuesto::text, id_plan::text, estado, importe::text
        FROM sis_god."PRESUPUESTO" WHERE id_presupuesto = $1 FOR UPDATE`, [id])
      return rows[0] ?? null
    },
    async setBudgetStatus(id, estado) {
      await client.query('UPDATE sis_god."PRESUPUESTO" SET estado = $2 WHERE id_presupuesto = $1', [id, estado])
    },
    async insertObligation(input) {
      const { rows } = await client.query(`INSERT INTO sis_god."OBLIGACION" (fecha_emision, importe, fecha_vencimiento, id_presupuesto)
        VALUES (CURRENT_DATE, $1::numeric, $2::date, $3) RETURNING id_obligacion::text`, [input.importe, input.fecha_vencimiento, input.id_presupuesto])
      return rows[0].id_obligacion
    },
    async internalActiveUser(id) {
      const { rowCount } = await client.query(`SELECT 1 FROM sis_god."USUARIO"
        WHERE id_usuario = $1 AND estado = 'activo' AND id_empleado IS NOT NULL`, [id])
      return (rowCount ?? 0) > 0
    },
    async setReviewer(id, idUsuario) {
      await client.query('UPDATE sis_god."PRESUPUESTO" SET id_usuario_revisor = $2 WHERE id_presupuesto = $1', [id, idUsuario])
    },
    getPlan: id => readPlan(client, id),
    getBudget: id => readBudget(client, id),
  }
}

export function postgresPlansRepository(source: Pick<Pool, 'connect' | 'query'> = defaultPool): PlansRepository {
  return {
    transaction: work => withTransaction(client => work(transactionOf(client)), source),

    async listPlans(filters, scope) {
      // El alcance se aplica dentro del WHERE: limita filas, conteo y paginación por igual.
      const idPaciente = scope.alcance === 'propio' ? scope.idPaciente ?? '0' : filters.id_paciente ?? null
      const idOdontologo = scope.alcance === 'asignado' ? scope.idEmpleado ?? '0' : null
      const { rows: [page] } = await source.query<{ items: PlanSummary[]; total: number }>(`
        WITH filtered AS (
          SELECT pl.id_plan FROM sis_god."PLAN_TRATAMIENTO" pl
          JOIN sis_god."HISTORIA_CLINICA" h ON h.id_historia = pl.id_historia
          WHERE ($1::bigint IS NULL OR pl.id_historia = $1)
            AND ($2::bigint IS NULL OR h.id_paciente = $2)
            AND ($3::bigint IS NULL OR pl.id_odontologo = $3)
            AND ($4::text IS NULL OR pl.estado = $4)
            AND ($5::date IS NULL OR pl.fecha_creacion >= $5)
            AND ($6::date IS NULL OR pl.fecha_creacion <= $6)
        ), paged AS (
          SELECT ${PLAN_COLS},
            (SELECT count(*)::int FROM sis_god."DETALLE_PLAN" d WHERE d.id_plan = pl.id_plan) AS detalles,
            vigente.importe::text AS importe_vigente, vigente.estado AS estado_presupuesto
          FROM ${PLAN_FROM}
          LEFT JOIN LATERAL (
            SELECT b.importe, b.estado FROM sis_god."PRESUPUESTO" b
            WHERE b.id_plan = pl.id_plan AND b.estado IN ('aceptado', 'pendiente')
            ORDER BY (b.estado = 'aceptado') DESC, b.id_presupuesto DESC LIMIT 1
          ) vigente ON TRUE
          WHERE pl.id_plan IN (SELECT id_plan FROM filtered)
          ORDER BY pl.fecha_creacion DESC, pl.id_plan DESC
          LIMIT $7 OFFSET $8
        )
        SELECT COALESCE((SELECT jsonb_agg(to_jsonb(paged) ORDER BY fecha_creacion DESC, id_plan::bigint DESC) FROM paged), '[]'::jsonb) AS items,
               (SELECT count(*)::int FROM filtered) AS total`,
      [filters.id_historia ?? null, idPaciente, idOdontologo, filters.estado ?? null, filters.desde ?? null, filters.hasta ?? null,
        filters.limite, (filters.pagina - 1) * filters.limite])
      return { items: page.items, total: page.total, pagina: filters.pagina, limite: filters.limite,
        total_paginas: Math.ceil(page.total / filters.limite) } satisfies Page<PlanSummary>
    },

    getPlan: id => readPlan(source, id),

    async getObligation(id) {
      const { rows: [obligation] } = await source.query(`
        SELECT o.id_obligacion::text, 'OBL-' || o.id_obligacion AS codigo, o.fecha_emision::text, o.fecha_vencimiento::text,
               o.importe::text, o.id_presupuesto::text, pl.id_plan::text, h.id_paciente::text, pa.nombres || ' ' || pa.apellidos AS paciente
        FROM sis_god."OBLIGACION" o
        JOIN sis_god."PRESUPUESTO" b ON b.id_presupuesto = o.id_presupuesto
        JOIN sis_god."PLAN_TRATAMIENTO" pl ON pl.id_plan = b.id_plan
        JOIN sis_god."HISTORIA_CLINICA" h ON h.id_historia = pl.id_historia
        JOIN sis_god."PACIENTE" pa ON pa.id_paciente = h.id_paciente
        WHERE o.id_obligacion = $1`, [id])
      if (!obligation) return null
      const { rows: abonos } = await source.query(`SELECT p.id_pago::text, to_char(p.fecha_hora, 'YYYY-MM-DD"T"HH24:MI:SS') AS fecha_hora,
          p.importe::text, m.nombre AS metodo, p.referencia
        FROM sis_god."PAGO" p JOIN sis_god."METODO_PAGO" m ON m.id_metodopago = p.id_metodopago
        WHERE p.id_obligacion = $1 ORDER BY p.fecha_hora, p.id_pago`, [id])
      const { rows: [sum] } = await source.query(`SELECT COALESCE(SUM(importe), 0)::numeric(12,2)::text AS pagado,
          ($2::numeric - COALESCE(SUM(importe), 0))::numeric(12,2)::text AS saldo
        FROM sis_god."PAGO" WHERE id_obligacion = $1`, [id, obligation.importe])
      return { ...obligation, pagado: sum.pagado, saldo: sum.saldo, estado: Number(sum.saldo) <= 0 ? 'pagada' : 'pendiente', abonos } satisfies Obligation
    },
  }
}

export const plansRepository = postgresPlansRepository()
