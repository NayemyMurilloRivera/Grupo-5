import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import type { LockedBudget, NewDetail, PlanTx, PlansRepository } from '../../../src/application/ports/planes.repository.js'
import { acceptBudget } from '../../../src/application/use-cases/planes/acceptBudget.js'
import { createBudget } from '../../../src/application/use-cases/planes/createBudget.js'
import { createPlan } from '../../../src/application/use-cases/planes/createPlan.js'
import { updatePlan } from '../../../src/application/use-cases/planes/updatePlan.js'
import type { BudgetStatus, PlanStatus } from '../../../src/domain/planes/entities.js'
import { knownPlanError, PlanError } from '../../../src/domain/planes/errors.js'
import { acceptBudgetInput, createPlanInput, listPlansInput, planScope, reviewerInput, updatePlanInput } from '../../../src/interfaces/http/validators/planes.validator.js'

// ---------------------------------------------------------------------------------------------
// 1. Pruebas unitarias con un repositorio en memoria que imita BEGIN/COMMIT/ROLLBACK y el bloqueo
//    FOR UPDATE del plan (una transacción a la vez). No necesitan PostgreSQL.
// ---------------------------------------------------------------------------------------------

const cents = (value: string) => Math.round(Number(value) * 100)
const money = (value: number) => (value / 100).toFixed(2)

function memoryRepo(options: { failObligation?: boolean } = {}) {
  const state = {
    plans: [] as Array<{ id: string; estado: PlanStatus }>,
    details: [] as Array<NewDetail & { id_plan: string }>,
    budgets: [] as Array<LockedBudget>,
    obligations: [] as Array<{ id: string; id_presupuesto: string; importe: string }>,
    seq: 0,
  }
  const catalog = new Map([['1', '100.00'], ['2', '35.50']])
  let queue = Promise.resolve()
  const repo = {
    async transaction<T>(work: (tx: PlanTx) => Promise<T>): Promise<T> {
      let release!: () => void
      const turn = new Promise<void>(resolve => (release = resolve))
      const previous = queue
      queue = queue.then(() => turn)
      await previous
      const snapshot = structuredClone(state)
      const total = (id: string) => money(state.details.filter(d => d.id_plan === id)
        .reduce((sum, d) => sum + Math.round(Number(d.cantidad) * cents(d.precio_acordado)), 0))
      const tx: Partial<PlanTx> = {
        historyExists: async id => id === '1',
        activeDentist: async id => id === '7',
        treatmentPrices: async ids => new Map(ids.filter(id => catalog.has(id)).map(id => [id, catalog.get(id)!])),
        insertPlan: async () => { const id = String(++state.seq); state.plans.push({ id, estado: 'propuesto' }); return id },
        insertDetails: async (id, details) => { state.details.push(...details.map(d => ({ ...d, id_plan: id }))) },
        deleteDetails: async id => { state.details = state.details.filter(d => d.id_plan !== id) },
        lockPlan: async id => {
          const plan = state.plans.find(p => p.id === id)
          return plan ? { id_plan: id, estado: plan.estado, tiene_aceptado: state.budgets.some(b => b.id_plan === id && b.estado === 'aceptado') } : null
        },
        updatePlan: async (id, changes) => { if (changes.estado) state.plans.find(p => p.id === id)!.estado = changes.estado },
        syncDetailStatus: async () => {},
        planTotal: async id => total(id),
        closePendingBudgets: async (id, estado, except) => {
          for (const b of state.budgets) if (b.id_plan === id && b.estado === 'pendiente' && b.id_presupuesto !== except) b.estado = estado
        },
        insertBudget: async (id, importe) => {
          const budget = { id_presupuesto: String(++state.seq), id_plan: id, estado: 'pendiente' as BudgetStatus, importe }
          state.budgets.push(budget); return budget.id_presupuesto
        },
        planOfBudget: async id => state.budgets.find(b => b.id_presupuesto === id)?.id_plan ?? null,
        lockBudget: async id => { const b = state.budgets.find(x => x.id_presupuesto === id); return b ? { ...b } : null },
        setBudgetStatus: async (id, estado) => { state.budgets.find(b => b.id_presupuesto === id)!.estado = estado },
        insertObligation: async input => {
          await new Promise(resolve => setTimeout(resolve, 5))
          if (options.failObligation) throw new Error('fallo simulado al crear la obligación')
          if (state.obligations.some(o => o.id_presupuesto === input.id_presupuesto)) throw Object.assign(new Error('dup'), { code: '23505', constraint: 'uq_obligacion_presupuesto' })
          const id = String(++state.seq); state.obligations.push({ id, id_presupuesto: input.id_presupuesto, importe: input.importe }); return id
        },
        getPlan: async id => ({ id_plan: id, presupuestos: state.budgets.filter(b => b.id_plan === id) }) as never,
        getBudget: async id => state.budgets.find(b => b.id_presupuesto === id) as never,
      }
      try { return await work(tx as PlanTx) } catch (error) { Object.assign(state, snapshot); throw error } finally { release() }
    },
  } as unknown as PlansRepository
  return { repo, state }
}

const newPlan = (detalles: unknown = [{ id_tratamiento: '1', cantidad: '2' }, { id_tratamiento: '2', cantidad: 1, precio_acordado: '30.00' }]) =>
  createPlanInput({ id_historia: '1', id_odontologo: '7', detalles })

test('el validador exige detalles y rechaza un total o importe enviado por el cliente', () => {
  assert.throws(() => createPlanInput({ id_historia: '1', id_odontologo: '7', detalles: [] }), PlanError)
  assert.throws(() => createPlanInput({ id_historia: '1', id_odontologo: '7' }), PlanError)
  assert.throws(() => createPlanInput({ id_historia: '1', id_odontologo: '7', importe: '1.00', detalles: [{ id_tratamiento: '1' }] }), PlanError)
  assert.throws(() => newPlan([{ id_tratamiento: '1', cantidad: '0' }]), PlanError)
  assert.throws(() => newPlan([{ id_tratamiento: '1', precio_acordado: '-5' }]), PlanError)
  assert.throws(() => newPlan([{ id_tratamiento: 'x' }]), PlanError)
  assert.throws(() => newPlan([{ id_tratamiento: '1', total: '9' }]), PlanError)
  assert.throws(() => updatePlanInput({}), PlanError)
  assert.throws(() => updatePlanInput({ estado: 'aprobado' }), PlanError)
  assert.throws(() => updatePlanInput({ id_historia: '2' }), PlanError)
  assert.throws(() => acceptBudgetInput({ fecha_vencimiento: '2020-01-01' }), PlanError)
  assert.throws(() => acceptBudgetInput({ fecha_vencimiento: '2026-02-30' }), PlanError)
  assert.equal(reviewerInput({ id_usuario_revisor: null }), null)
  assert.throws(() => reviewerInput({}), PlanError)
  assert.throws(() => listPlansInput({ desde: '2026-12-31', hasta: '2026-01-01' }), PlanError)
  assert.deepEqual(planScope(undefined), { alcance: 'propio', idPaciente: '0' })
})

test('createPlan calcula el importe en el servidor con el precio acordado o el del catálogo', async () => {
  const { repo, state } = memoryRepo()
  await createPlan(repo, newPlan())
  assert.equal(state.details.length, 2)
  assert.deepEqual(state.details.map(d => d.precio_acordado), ['100.00', '30.00'])
  assert.deepEqual(state.budgets.map(b => [b.estado, b.importe]), [['pendiente', '230.00']])
})

test('createPlan rechaza un tratamiento inexistente sin dejar nada guardado', async () => {
  const { repo, state } = memoryRepo()
  await assert.rejects(createPlan(repo, newPlan([{ id_tratamiento: '1' }, { id_tratamiento: '99' }])), (e: PlanError) => e.status === 404)
  await assert.rejects(createPlan(repo, createPlanInput({ id_historia: '5', id_odontologo: '7', detalles: [{ id_tratamiento: '1' }] })), (e: PlanError) => e.status === 404)
  assert.equal(state.plans.length, 0)
  assert.equal(state.budgets.length, 0)
})

test('una propuesta desfasada o sustituida no puede aceptarse', async () => {
  const { repo, state } = memoryRepo()
  await createPlan(repo, newPlan())
  const first = state.budgets[0].id_presupuesto
  await updatePlan(repo, '1', updatePlanInput({ detalles: [{ id_tratamiento: '1', cantidad: '1' }] }))
  assert.deepEqual(state.budgets.map(b => [b.estado, b.importe]), [['sustituido', '230.00'], ['pendiente', '100.00']])
  await assert.rejects(acceptBudget(repo, first, { fecha_vencimiento: null }), (e: PlanError) => e.code === 'PRESUPUESTO_NO_VIGENTE')
  // Cambio de detalles sin nuevo presupuesto (por ejemplo, un ajuste directo): el importe ya no coincide.
  state.details[0].cantidad = '3'
  await assert.rejects(acceptBudget(repo, state.budgets[1].id_presupuesto, { fecha_vencimiento: null }), (e: PlanError) => e.code === 'PRESUPUESTO_DESFASADO')
  assert.equal(state.obligations.length, 0)
})

test('dos aceptaciones simultáneas generan una sola obligación', async () => {
  const { repo, state } = memoryRepo()
  await createPlan(repo, newPlan())
  const id = state.budgets[0].id_presupuesto
  const results = await Promise.allSettled([acceptBudget(repo, id, { fecha_vencimiento: null }), acceptBudget(repo, id, { fecha_vencimiento: null })])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  const rejected = results.find(r => r.status === 'rejected') as PromiseRejectedResult
  assert.equal((rejected.reason as PlanError).code, 'PRESUPUESTO_YA_ACEPTADO')
  assert.equal(state.obligations.length, 1)
  assert.equal(state.obligations[0].importe, '230.00')
})

test('si falla la creación de la obligación, el presupuesto vuelve a quedar pendiente (rollback)', async () => {
  const { repo, state } = memoryRepo({ failObligation: true })
  await createPlan(repo, newPlan())
  await assert.rejects(acceptBudget(repo, state.budgets[0].id_presupuesto, { fecha_vencimiento: null }), /fallo simulado/)
  assert.equal(state.budgets[0].estado, 'pendiente')
  assert.equal(state.obligations.length, 0)
})

test('tras aceptar se bloquean los cambios económicos y los presupuestos nuevos', async () => {
  const { repo, state } = memoryRepo()
  await createPlan(repo, newPlan())
  await acceptBudget(repo, state.budgets[0].id_presupuesto, { fecha_vencimiento: null })
  await assert.rejects(updatePlan(repo, '1', updatePlanInput({ detalles: [{ id_tratamiento: '1' }] })), (e: PlanError) => e.code === 'PLAN_ACEPTADO')
  await assert.rejects(createBudget(repo, '1'), (e: PlanError) => e.code === 'PRESUPUESTO_YA_ACEPTADO')
  await assert.rejects(updatePlan(repo, '1', updatePlanInput({ estado: 'cancelado' })), (e: PlanError) => e.code === 'PLAN_CON_OBLIGACION')
  await updatePlan(repo, '1', updatePlanInput({ estado: 'en_curso' }))
  await assert.rejects(updatePlan(repo, '1', updatePlanInput({ estado: 'propuesto' })), (e: PlanError) => e.code === 'TRANSICION_INVALIDA')
  assert.equal(state.details.length, 2)
})

test('el formulario del frontend produce el contrato que acepta el backend', async () => {
  const { toPayload, toBudgetAction, toBudgetRows } = await import('../../../../frontend/src/modules/planes/adapters.js')
  const body = toPayload({ id_historia: '3', id_odontologo: '2', detalles: '1 x 2, 4, 5 x 1 @ 80,50', observaciones: '' })
  const input = createPlanInput(body)
  assert.deepEqual(input.detalles.map(d => [d.id_tratamiento, d.cantidad, d.precio_acordado]), [['1', '2', undefined], ['4', '1', undefined], ['5', '1', '80.50']])
  assert.equal(createPlanInput(toPayload({ id_historia: '3', id_odontologo: '2', detalles: '[{"id_tratamiento":"1"}]' })).detalles.length, 1)
  assert.throws(() => toPayload({ id_historia: '3', id_odontologo: '2', detalles: '' }))
  assert.throws(() => toPayload({ id_historia: '3', id_odontologo: '2', detalles: 'limpieza' }))
  assert.deepEqual(acceptBudgetInput(toBudgetAction({ accion: 'aceptar', id: '9', fecha_vencimiento: '' }).body), { fecha_vencimiento: null })
  assert.equal(reviewerInput(toBudgetAction({ accion: 'revisor', id: '9', id_usuario_revisor: '' }).body), null)
  assert.throws(() => toBudgetAction({ accion: 'borrar', id: '9' }))
  assert.equal(toBudgetRows({ paciente: 'X', presupuestos: [{ codigo: 'PRE-1', id_obligacion: '4' }] })[0].obligacion, 'OBL-4')
})

test('los errores de PostgreSQL se traducen sin exponer detalles internos', () => {
  assert.equal(knownPlanError({ code: '23505', constraint: 'uq_presupuesto_aceptado' })?.code, 'PRESUPUESTO_YA_ACEPTADO')
  assert.equal(knownPlanError({ code: '23503' })?.status, 404)
  assert.equal(knownPlanError({ code: '23514' })?.status, 400)
  assert.equal(knownPlanError(new Error('otro')), undefined)
})

// ---------------------------------------------------------------------------------------------
// 2. Integración con PostgreSQL y autorización reales. Se ejecuta solo con una base local VACÍA:
//    set "PLANES_TEST_DATABASE_URL=postgresql://USUARIO:CLAVE@127.0.0.1:5432/sis_god_prueba_planes"
//    npm run test:modules -- planes
// ---------------------------------------------------------------------------------------------

const databaseUrl = process.env.PLANES_TEST_DATABASE_URL

test('API de planes con PostgreSQL, instalador reducido y autorización reales', { skip: !databaseUrl }, async t => {
  const url = new URL(databaseUrl!)
  assert.equal(url.protocol, 'postgresql:')
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.pathname.includes('prueba'),
    'Use una base PostgreSQL local, vacía y con «prueba» en el nombre.')
  process.env.DATABASE_URL = url.toString()
  process.env.DB_SSL_MODE = 'disable'
  process.env.AUTH_TOKEN_SECRET = randomBytes(32).toString('hex')

  const { pool } = await import('../../../src/infrastructure/database/sql/connection.js')
  t.after(() => pool.end())
  assert.equal((await pool.query("SELECT 1 FROM pg_namespace WHERE nspname = 'sis_god'")).rowCount, 0, 'La base de ejecución debe estar vacía.')

  // Se recrea la base con los mismos archivos y en el mismo orden que database/instalar.sql.
  const database = new URL('../../../../database/', import.meta.url)
  const installer = await readFile(new URL('instalar.sql', database), 'utf8')
  for (const file of [...installer.matchAll(/^\\ir (\S+)$/gm)].map(match => match[1])) {
    const sql = await readFile(new URL(file, database), 'utf8')
    if (sql.trim()) await pool.query(sql)
  }

  await t.test('el DDL, las consultas y las pruebas SQL del módulo se ejecutan sobre el esquema', async () => {
    const { rows } = await pool.query(`SELECT indexname FROM pg_indexes WHERE schemaname = 'sis_god'
      AND indexname IN ('idx_plan_historia_fecha', 'idx_presupuesto_plan') ORDER BY 1`)
    assert.deepEqual(rows.map(row => row.indexname), ['idx_plan_historia_fecha', 'idx_presupuesto_plan'])
    await pool.query(await readFile(new URL('queries/asignadas/planes.sql', database), 'utf8'))
    await pool.query(await readFile(new URL('tests/asignadas/planes.sql', database), 'utf8'))
    const { rows: [seed] } = await pool.query(`SELECT count(*)::int AS planes, count(o.id_obligacion)::int AS obligaciones
      FROM sis_god."PLAN_TRATAMIENTO" p JOIN sis_god."PRESUPUESTO" b USING (id_plan)
      LEFT JOIN sis_god."OBLIGACION" o USING (id_presupuesto) WHERE p.observaciones LIKE 'SEMILLA-PLANES%'`)
    assert.deepEqual(seed, { planes: 2, obligaciones: 1 })
  })

  const one = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0]
  const employee = async (doc: string) => (await one('SELECT id_empleado::text AS id FROM sis_god."EMPLEADO" WHERE numero_documento = $1', [doc])).id as string
  const patient = async (doc: string) => (await one('SELECT id_paciente::text AS id FROM sis_god."PACIENTE" WHERE numero_documento = $1', [doc])).id as string
  const history = async (doc: string) => (await one(`SELECT h.id_historia::text AS id FROM sis_god."HISTORIA_CLINICA" h
    JOIN sis_god."PACIENTE" p USING (id_paciente) WHERE p.numero_documento = $1`, [doc])).id as string
  const treatments = (await pool.query('SELECT id_tratamiento::text AS id, precio_referencial::text AS precio FROM sis_god."TRATAMIENTO" ORDER BY 1')).rows
  const { rows: roles } = await pool.query('SELECT id_rol, nombre FROM sis_god."ROL"')
  const roleId = (name: string) => roles.find(row => row.nombre === name)!.id_rol

  const password = 'Prueba local de planes 2026!'
  const { hashPassword } = await import('../../../src/infrastructure/auth/credentials.js')
  const hash = await hashPassword(password)
  const dentist = await employee('99020002')
  const otherDentist = await employee('99020003')
  const owner = await patient('99010003')
  const ownerHistory = await history('99010003')
  for (const [name, role, emp, pat] of [
    ['planes-admin', 'Administrador', await employee('99020001'), null],
    ['planes-odontologo', 'Odontólogo', dentist, null],
    ['planes-otro-odontologo', 'Odontólogo', otherDentist, null],
    ['planes-recepcion', 'Recepcionista', await employee('99020006'), null],
    ['planes-paciente', 'Paciente', null, owner],
    ['planes-otro-paciente', 'Paciente', null, await patient('99010004')],
  ]) {
    await pool.query(`INSERT INTO sis_god."USUARIO" (nombre_acceso, correo, credencial_acceso, id_rol, id_empleado, id_paciente)
      VALUES ($1, $2, $3, $4, $5, $6)`, [name, name + '@example.invalid', hash, roleId(role!), emp, pat])
  }

  const { createApp } = await import('../../../src/app.js')
  const seguridad = await import('../../../src/interfaces/http/controllers/seguridad.controller.js')
  const planes = await import('../../../src/interfaces/http/controllers/planes.controller.js')
  const server = createApp(undefined, { seguridad, planes }).listen(0, '127.0.0.1')
  await new Promise<void>((resolve, reject) => { if (server.listening) resolve(); else server.once('listening', resolve); server.once('error', reject) })
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port + '/api/v1'

  async function call(path: string, options: { token?: string; method?: string; body?: unknown } = {}) {
    const { token, method = 'GET', body } = options
    const response = await fetch(base + path, {
      method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, data: await response.json() }
  }
  async function request(path: string, status: number, options: { token?: string; method?: string; body?: unknown } = {}) {
    const result = await call(path, options)
    assert.equal(result.status, status, `${options.method ?? 'GET'} ${path}: ${JSON.stringify(result.data)}`)
    return result.data
  }
  const tokens: Record<string, string> = {}
  for (const name of ['admin', 'odontologo', 'otro-odontologo', 'recepcion', 'paciente', 'otro-paciente']) {
    tokens[name] = (await request('/auth/login', 200, { method: 'POST', body: { nombre_acceso: 'planes-' + name, password } })).token
  }
  const post = (path: string, body: unknown, status: number, token = tokens.admin) => request(path, status, { token, method: 'POST', body })
  const patch = (path: string, body: unknown, status: number, token = tokens.admin) => request(path, status, { token, method: 'PATCH', body })
  const get = (path: string, status: number, token = tokens.admin) => request(path, status, { token })
  const [t1, t2] = treatments
  const expected = (Math.round(Number(t1.precio) * 2 * 100) + 4550) / 100

  let plan: { id_plan: string; presupuestos: Array<{ id_presupuesto: string; importe: string; estado: string }>; detalles: unknown[] }

  await t.test('crea plan, detalles y presupuesto pendiente con el total calculado en el servidor', async () => {
    // Regla de seguridad común: un odontólogo solo actúa sobre pacientes ya asignados a él por un plan.
    await post('/planes-tratamiento', { id_historia: ownerHistory, id_odontologo: dentist, detalles: [{ id_tratamiento: t1.id }] }, 403, tokens.odontologo)
    plan = await post('/planes-tratamiento', { id_historia: ownerHistory, id_odontologo: dentist, observaciones: 'Plan de prueba',
      detalles: [{ id_tratamiento: t1.id, cantidad: 2 }, { id_tratamiento: t2.id, cantidad: '1', precio_acordado: '45.50' }] }, 201)
    assert.equal(plan.detalles.length, 2)
    assert.equal(plan.presupuestos.length, 1)
    assert.equal(plan.presupuestos[0].estado, 'pendiente')
    assert.equal(Number(plan.presupuestos[0].importe), expected)
  })

  await t.test('rechaza plan sin detalles, total manipulado, tratamiento o historia inexistentes', async () => {
    const body = { id_historia: ownerHistory, id_odontologo: dentist, detalles: [{ id_tratamiento: t1.id }] }
    await post('/planes-tratamiento', { ...body, detalles: [] }, 400)
    await post('/planes-tratamiento', { ...body, importe: '1.00' }, 400)
    await post('/planes-tratamiento', { ...body, detalles: [{ id_tratamiento: '999999' }] }, 404)
    await post('/planes-tratamiento', { ...body, id_historia: '999999' }, 404)
    // Un odontólogo no crea planes a nombre de otro.
    await post('/planes-tratamiento', { ...body, id_odontologo: otherDentist }, 403, tokens.odontologo)
    const { rows: [count] } = await pool.query('SELECT count(*)::int AS n FROM sis_god."PLAN_TRATAMIENTO" WHERE id_historia = $1', [ownerHistory])
    assert.equal(count.n, 1)
  })

  await t.test('el listado respeta titularidad, asignación y paginación', async () => {
    const mine = await get('/planes-tratamiento', 200, tokens.paciente)
    assert.deepEqual(mine.items.map((p: { id_plan: string }) => p.id_plan), [plan.id_plan])
    assert.equal((await get('/planes-tratamiento', 200, tokens['otro-paciente'])).total, 0)
    assert.equal((await get('/planes-tratamiento', 200, tokens['otro-odontologo'])).total, 0)
    const all = await get('/planes-tratamiento?limite=1&pagina=1', 200, tokens.recepcion)
    assert.equal(all.items.length, 1); assert.equal(all.total, 3); assert.equal(all.total_paginas, 3)
    assert.equal((await get('/planes-tratamiento?id_historia=' + ownerHistory, 200)).items[0].importe_vigente, plan.presupuestos[0].importe)
    await get('/planes-tratamiento/' + plan.id_plan, 200, tokens.paciente)
    await get('/planes-tratamiento/' + plan.id_plan, 403, tokens['otro-paciente'])
    await get('/planes-tratamiento/999999', 403, tokens['otro-paciente'])
    await get('/planes-tratamiento/999999', 404)
  })

  await t.test('cambiar detalles sustituye la propuesta; la anterior y una desfasada no se aceptan', async () => {
    const old = plan.presupuestos[0].id_presupuesto
    plan = await patch('/planes-tratamiento/' + plan.id_plan, { detalles: [{ id_tratamiento: t1.id, cantidad: 1 }] }, 200, tokens.odontologo)
    assert.deepEqual(plan.presupuestos.map(b => b.estado), ['pendiente', 'sustituido'])
    assert.equal(Number(plan.presupuestos[0].importe), Number(t1.precio))
    assert.equal((await post(`/presupuestos/${old}/aceptacion`, {}, 409, tokens.paciente)).error.codigo, 'PRESUPUESTO_NO_VIGENTE')
    // Un ajuste que no pasó por la API deja la propuesta desfasada respecto de los detalles actuales.
    await pool.query('UPDATE sis_god."DETALLE_PLAN" SET cantidad = 3 WHERE id_plan = $1', [plan.id_plan])
    assert.equal((await post(`/presupuestos/${plan.presupuestos[0].id_presupuesto}/aceptacion`, {}, 409, tokens.paciente)).error.codigo, 'PRESUPUESTO_DESFASADO')
    await pool.query('UPDATE sis_god."DETALLE_PLAN" SET cantidad = 1 WHERE id_plan = $1', [plan.id_plan])
    // createBudget recalcula y sustituye la pendiente anterior.
    const fresh = await post(`/planes-tratamiento/${plan.id_plan}/presupuestos`, {}, 201, tokens.odontologo)
    await post(`/planes-tratamiento/${plan.id_plan}/presupuestos`, { importe: '1' }, 400, tokens.odontologo)
    plan = await get('/planes-tratamiento/' + plan.id_plan, 200)
    assert.equal(plan.presupuestos[0].id_presupuesto, fresh.id_presupuesto)
    assert.deepEqual(plan.presupuestos.map(b => b.estado), ['pendiente', 'sustituido', 'sustituido'])
  })

  await t.test('si falla la obligación, la aceptación se revierte completa (ROLLBACK)', async () => {
    await pool.query(`CREATE FUNCTION sis_god.prueba_falla_obligacion() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'fallo simulado'; END; $$`)
    await pool.query(`CREATE TRIGGER prueba_falla_obligacion BEFORE INSERT ON sis_god."OBLIGACION"
      FOR EACH ROW EXECUTE FUNCTION sis_god.prueba_falla_obligacion()`)
    try {
      await post(`/presupuestos/${plan.presupuestos[0].id_presupuesto}/aceptacion`, {}, 500, tokens.paciente)
    } finally {
      await pool.query('DROP TRIGGER prueba_falla_obligacion ON sis_god."OBLIGACION"; DROP FUNCTION sis_god.prueba_falla_obligacion()')
    }
    const budget = await one('SELECT estado FROM sis_god."PRESUPUESTO" WHERE id_presupuesto = $1', [plan.presupuestos[0].id_presupuesto])
    assert.equal(budget.estado, 'pendiente')
  })

  let obligationId = ''
  await t.test('dos aceptaciones simultáneas: una crea la obligación y la otra recibe 409', async () => {
    const id = plan.presupuestos[0].id_presupuesto
    const results = await Promise.all([
      call(`/presupuestos/${id}/aceptacion`, { token: tokens.paciente, method: 'POST', body: { fecha_vencimiento: '2099-12-31' } }),
      call(`/presupuestos/${id}/aceptacion`, { token: tokens.odontologo, method: 'POST', body: {} }),
    ])
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409])
    const ok = results.find(r => r.status === 201)!
    obligationId = ok.data.id_obligacion
    const { rows } = await pool.query(`SELECT o.importe::text FROM sis_god."OBLIGACION" o
      JOIN sis_god."PRESUPUESTO" b USING (id_presupuesto) WHERE b.id_plan = $1`, [plan.id_plan])
    assert.equal(rows.length, 1)
    assert.equal(Number(rows[0].importe), Number(t1.precio))
  })

  await t.test('después de aceptar se bloquean los cambios económicos y se avanza el estado', async () => {
    assert.equal((await patch('/planes-tratamiento/' + plan.id_plan, { detalles: [{ id_tratamiento: t2.id }] }, 409)).error.codigo, 'PLAN_ACEPTADO')
    await post(`/planes-tratamiento/${plan.id_plan}/presupuestos`, {}, 409)
    await patch('/planes-tratamiento/' + plan.id_plan, { estado: 'cancelado' }, 409)
    const started = await patch('/planes-tratamiento/' + plan.id_plan, { estado: 'en_curso', observaciones: 'Inicia tratamiento' }, 200, tokens.odontologo)
    assert.equal(started.estado, 'en_curso')
    assert.ok(started.detalles.every((d: { estado: string }) => d.estado === 'en_curso'))
    await patch('/planes-tratamiento/' + plan.id_plan, { estado: 'propuesto' }, 409)
  })

  await t.test('la obligación muestra abonos y saldo calculado, solo para quien corresponde', async () => {
    const method = (await one('SELECT min(id_metodopago)::text AS id FROM sis_god."METODO_PAGO"')).id
    await pool.query(`INSERT INTO sis_god."PAGO" (fecha_hora, importe, id_obligacion, id_metodopago) VALUES (LOCALTIMESTAMP, 10, $1, $2)`, [obligationId, method])
    const debt = await get('/obligaciones/' + obligationId, 200, tokens.paciente)
    assert.equal(debt.abonos.length, 1)
    assert.equal(Number(debt.pagado), 10)
    assert.equal(Number(debt.saldo), Number(t1.precio) - 10)
    assert.equal(debt.fecha_vencimiento, '2099-12-31')
    await get('/obligaciones/' + obligationId, 403, tokens['otro-paciente'])
    await get('/obligaciones/' + obligationId, 200, tokens.odontologo)
    await get('/obligaciones/999999', 404)
  })

  await t.test('el revisor opcional es una cuenta interna activa y puede retirarse', async () => {
    const budget = plan.presupuestos[0].id_presupuesto
    const internal = (await one(`SELECT id_usuario::text AS id FROM sis_god."USUARIO" WHERE nombre_acceso = 'planes-recepcion'`)).id
    const external = (await one(`SELECT id_usuario::text AS id FROM sis_god."USUARIO" WHERE nombre_acceso = 'planes-paciente'`)).id
    const assigned = await patch(`/presupuestos/${budget}/revisor`, { id_usuario_revisor: internal }, 200)
    assert.equal(assigned.revisor, 'planes-recepcion')
    await patch(`/presupuestos/${budget}/revisor`, { id_usuario_revisor: external }, 404)
    await patch(`/presupuestos/${budget}/revisor`, { id_usuario_revisor: internal }, 403, tokens.odontologo)
    assert.equal((await patch(`/presupuestos/${budget}/revisor`, { id_usuario_revisor: null }, 200)).id_usuario_revisor, null)
  })

  await t.test('un plan sin aceptar puede cancelarse y sus pendientes quedan rechazados', async () => {
    const other = await post('/planes-tratamiento', { id_historia: ownerHistory, id_odontologo: dentist, detalles: [{ id_tratamiento: t2.id }] }, 201)
    const cancelled = await patch('/planes-tratamiento/' + other.id_plan, { estado: 'cancelado' }, 200)
    assert.equal(cancelled.presupuestos[0].estado, 'rechazado')
    await patch('/planes-tratamiento/' + other.id_plan, { observaciones: 'tarde' }, 409)
  })
})
