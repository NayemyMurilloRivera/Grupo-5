import { questionnaireInput } from '../../../src/interfaces/http/validators/pacientes.validator.js'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createPatient } from '../../../src/application/use-cases/pacientes/createPatient.js'
import { updatePatient } from '../../../src/application/use-cases/pacientes/updatePatient.js'
import { deleteContact } from '../../../src/application/use-cases/pacientes/deleteContact.js'
import { getHistory } from '../../../src/application/use-cases/pacientes/getHistory.js'
import { createAntecedent } from '../../../src/application/use-cases/pacientes/createAntecedent.js'
import { getPatient } from '../../../src/application/use-cases/pacientes/getPatient.js'
import { createPatientInput, createAntecedentInput, updatePatientInput, listPatientsInput, patientId, patientScope } from '../../../src/interfaces/http/validators/pacientes.validator.js'

const isError = (status: number) => (error: unknown) =>
  error instanceof Error && 'status' in error && error.status === status

test('los filtros admiten búsqueda y paginación acotadas sin aceptar campos de autorización', () => {
  assert.deepEqual(listPatientsInput({}), { q: undefined, tipo_documento: undefined,
    numero_documento: undefined, pagina: 1, limite: 25 })
  assert.equal(listPatientsInput({ q: ' Salazar ', pagina: '2', limite: '10' }).q, 'Salazar')
  for (const query of [
    { pagina: '0' }, { pagina: '1.5' }, { pagina: '1000001' }, { limite: '101' },
    { q: ['uno', 'dos'] }, { q: '' }, { q: 'x'.repeat(151) }, { q: 'a\nb' },
    { tipo_documento: 'x'.repeat(21) }, { numero_documento: 'x'.repeat(31) },
    { alcance: 'global' }, { id_paciente: '2' }, { pagina: ['1', '2'] },
  ]) assert.throws(() => listPatientsInput(query), isError(400))
})

test('los identificadores conservan precisión y el alcance se obtiene del middleware', () => {
  assert.equal(patientId('9007199254740993'), '9007199254740993')
  assert.equal(patientId('9223372036854775807'), '9223372036854775807')
  for (const value of ['0', '-1', '1.2', '01', '9223372036854775808', Number.MAX_SAFE_INTEGER + 1, ['1']]) {
    assert.throws(() => patientId(value), isError(400))
  }
  assert.deepEqual(patientScope({ alcance: 'propio', idPaciente: '9' }), { alcance: 'propio', idPaciente: '9' })
  assert.deepEqual(patientScope({ alcance: 'asignado', idEmpleado: '7' }), { alcance: 'asignado', idEmpleado: '7' })
  for (const scope of [undefined, {}, { alcance: 'propio' }, { alcance: 'asignado' }, { alcance: 'otro' }]) {
    assert.throws(() => patientScope(scope), isError(403))
  }
})

test('la consulta de detalle informa que un paciente no está disponible', async () => {
  await assert.rejects(getPatient({ findPatient: async () => null },
    '1', { alcance: 'global' }), isError(404))
})

const basePatient = { tipo_documento: 'DNI', numero_documento: '99110001',
  nombres: 'Paciente', apellidos: 'De prueba', telefono: '900110001' }

test('el alta valida datos personales, fechas y los registros dependientes', () => {
  const result = createPatientInput({ ...basePatient, nombres: ' Paciente ', correo: 'PRUEBA@example.invalid',
    fecha_nacimiento: '2000-02-29', contactos: [{ nombre: 'Familiar', parentesco: 'Hermano', telefono: '900110002' }] })
  assert.equal(result.nombres, 'Paciente'); assert.equal(result.correo, 'prueba@example.invalid')
  assert.equal(result.contactos.length, 1); assert.deepEqual(result.antecedentes, [])
  assert.equal(createPatientInput({ ...basePatient, correo: '', fecha_nacimiento: '', direccion: ' ' }).correo, null)
  for (const changes of [
    { nombres: '' }, { nombres: 'x'.repeat(101) }, { telefono: null }, { numero_documento: 'x'.repeat(31) },
    { fecha_nacimiento: '2025-02-29' }, { fecha_nacimiento: '2999-01-01' }, { fecha_nacimiento: '0000-01-01' },
    { fecha_nacimiento: '2026-04-31' }, { fecha_nacimiento: '2020-01-01T00:00:00Z' }, { correo: 'sin-arroba' },
    { id_paciente: '2' }, { historia: { id_historia: '3' } }, { contactos: null }, { contactos: {} },
    { contactos: Array(21).fill({}) }, { contactos: [{ nombre: 'Familiar', parentesco: 'Otro' }] },
    { contactos: [{ nombre: 'Familiar', parentesco: 'Otro', telefono: '900110002', id_paciente: '2' }] },
    { antecedentes: [{ tipo: 'Alergia' }] }, { antecedentes: Array(101).fill({}) },
    { antecedentes: [{ tipo: 'Alergia', descripcion: 'Dato', fecha_registro: '2026-02-30' }] },
    { antecedentes: [{ tipo: 'Alergia', descripcion: 'Dato', id_historia: '1' }] },
  ]) assert.throws(() => createPatientInput({ ...basePatient, ...changes }), isError(400))
})

test('el caso de uso no registra pacientes sin alcance global ni antecedentes sin permiso', () => {
  const repo = { createPatient: async () => { throw new Error('No debe consultar el repositorio') } }
  const input = createPatientInput(basePatient)
  assert.throws(() => createPatient(repo, input, { alcance: 'propio', idPaciente: '1' }), isError(403))
  assert.throws(() => createPatient(repo, input, { alcance: 'asignado', idEmpleado: '1' }), isError(403))
  assert.throws(() => createPatient(repo, createPatientInput({ ...basePatient,
    antecedentes: [{ tipo: 'Alergia', descripcion: 'Dato de prueba' }] }), { alcance: 'global' }), isError(403))
})

test('la modificación valida campos parciales y referencias a contactos sin aceptar cambios de titular', () => {
  assert.deepEqual(updatePatientInput({ telefono: '900130001' }), { telefono: '900130001' })
  assert.deepEqual(updatePatientInput({ correo: '', direccion: null, fecha_nacimiento: null }),
    { correo: null, direccion: null, fecha_nacimiento: null })
  assert.deepEqual(updatePatientInput({ contactos: [{ id_contacto: '9007199254740993', telefono: '900130002' }] }),
    { contactos: [{ id_contacto: '9007199254740993', telefono: '900130002' }] })
  for (const input of [{}, { id_paciente: '2' }, { historia: {} }, { antecedentes: [] }, { nombres: null },
    { telefono: '' }, { correo: 'no-es-correo' }, { fecha_nacimiento: '2999-01-01' }, { fecha_nacimiento: '2025-02-29' },
    { contactos: null }, { contactos: [{ id_contacto: '1' }] }, { contactos: [{ nombre: 'Incompleto' }] },
    { contactos: [{ id_contacto: '1', telefono: '900130002', id_paciente: '2' }] },
    { contactos: [{ id_contacto: '1', telefono: '900130002' }, { id_contacto: 1, nombre: 'Duplicado' }] },
    { contactos: [{ id_contacto: '9223372036854775808', telefono: '900130002' }] }]) {
    assert.throws(() => updatePatientInput(input), isError(400))
  }
})

test('las modificaciones informan que un paciente no está disponible dentro de su alcance', async () => {
  await assert.rejects(updatePatient({ updatePatient: async () => null }, '1', { telefono: '900130001' },
    { alcance: 'propio', idPaciente: '2' }), isError(404))
  await assert.rejects(deleteContact({ deleteContact: async () => false }, '1', '1',
    { alcance: 'asignado', idEmpleado: '3' }), isError(404))
})

test('un antecedente valida tipo, descripción y fecha sin aceptar referencias a otra historia', () => {
  assert.deepEqual(createAntecedentInput({ tipo: ' Alergia ', descripcion: ' Dato de prueba ' }),
    { tipo: 'Alergia', descripcion: 'Dato de prueba', fecha_registro: null })
  assert.equal(createAntecedentInput({ tipo: 'Otro', descripcion: 'Dato', fecha_registro: '2024-02-29' }).fecha_registro, '2024-02-29')
  for (const input of [null, [], {}, { tipo: 'Otro' }, { tipo: 1, descripcion: 'Dato' },
    { tipo: 'Otro', descripcion: '' }, { tipo: 'x'.repeat(61), descripcion: 'Dato' },
    { tipo: 'Otro', descripcion: 'x'.repeat(10001) }, { tipo: 'Otro', descripcion: 'Dato', fecha_registro: '2025-02-29' },
    { tipo: 'Otro', descripcion: 'Dato', id_historia: '2' }, { tipo: 'Otro', descripcion: 'Dato', id_paciente: '2' }]) {
    assert.throws(() => createAntecedentInput(input), isError(400))
  }
})

test('los casos clínicos informan una historia inexistente sin devolver registros ajenos', async () => {
  await assert.rejects(getHistory({ findHistory: async () => null }, '1', { alcance: 'propio', idPaciente: '2' }), isError(404))
  await assert.rejects(createAntecedent({ createAntecedent: async () => null }, '1',
    { tipo: 'Otro', descripcion: 'Dato ficticio', fecha_registro: null }, { alcance: 'asignado', idEmpleado: '3' }), isError(404))
})

const databaseUrl = process.env.PATIENTS_TEST_DATABASE_URL

test('gestión de pacientes con PostgreSQL y autorización reales', { skip: !databaseUrl }, async t => {
  const url = new URL(databaseUrl!)
  assert.equal(url.protocol, 'postgresql:')
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.pathname.includes('prueba'),
    'Use una base PostgreSQL local, vacía y con «prueba» en el nombre.')
  assert.equal(url.search, '')
  process.env.DATABASE_URL = url.toString()
  process.env.DB_SSL_MODE = 'disable'
  process.env.AUTH_TOKEN_SECRET = randomBytes(32).toString('hex')
  const { pool } = await import('../../../src/infrastructure/database/sql/connection.js')
  t.after(() => pool.end())
  assert.equal((await pool.query("SELECT 1 FROM pg_namespace WHERE nspname='sis_god'")).rowCount, 0,
    'La base de ejecución debe estar vacía.')
  for (const file of ['base/SIS_GOD_BASE_20.sql', 'base/DATOS_BASE.sql', 'ddl/asignados/01_seguridad.sql', 'ddl/asignados/02_pacientes.sql', 'seeds/asignadas/01_seguridad.sql']) {
    await pool.query(await readFile(new URL('../../../../database/' + file, import.meta.url), 'utf8'))
  }
  const { rows: patients } = await pool.query('SELECT id_paciente FROM sis_god."PACIENTE" ORDER BY id_paciente')
  const { rows: employees } = await pool.query('SELECT id_empleado FROM sis_god."EMPLEADO" ORDER BY id_empleado')
  const owner = patients[0].id_paciente as string
  const other = patients[1].id_paciente as string
  const assigned = patients[2].id_paciente as string
  const dentist = employees[1].id_empleado as string
  const { rows: roles } = await pool.query('SELECT id_rol, nombre FROM sis_god."ROL"')
  const roleId = (name: string): string => roles.find(row => row.nombre === name)!.id_rol
  const password = 'Consulta local de pacientes 2026!'
  const { hashPassword } = await import('../../../src/infrastructure/auth/credentials.js')
  const hash = await hashPassword(password)
  for (const [name, role, employee, patient] of [
    ['consulta-admin', 'Administrador', employees[0].id_empleado, null],
    ['consulta-recepcion', 'Recepcionista', employees[3].id_empleado, null],
    ['consulta-odontologo', 'Odontólogo', dentist, null],
    ['consulta-sin-asignacion', 'Odontólogo', employees[2].id_empleado, null],
    ['consulta-asistente', 'Asistente dental', employees[4].id_empleado, null],
    ['consulta-paciente', 'Paciente', null, owner],
  ]) {
    await pool.query(`INSERT INTO sis_god."USUARIO" (nombre_acceso, correo, credencial_acceso, id_rol, id_empleado, id_paciente)
      VALUES ($1,$2,$3,$4,$5,$6)`, [name, name + '@example.invalid', hash, roleId(role!), employee, patient])
  }
  const { withTransaction } = await import('../../../src/infrastructure/database/sql/transaction.js')
  await withTransaction(async client => {
    for (const patient of [owner, owner, assigned]) {
      const { rows: [plan] } = await client.query(`INSERT INTO sis_god."PLAN_TRATAMIENTO" (fecha_creacion, id_historia, id_odontologo)
        SELECT CURRENT_DATE, id_historia, $2 FROM sis_god."HISTORIA_CLINICA" WHERE id_paciente=$1 RETURNING id_plan`, [patient, dentist])
      await client.query(`INSERT INTO sis_god."DETALLE_PLAN" (orden, cantidad, precio_acordado, id_plan, id_tratamiento)
        SELECT 1, 1, 80, $1, min(id_tratamiento) FROM sis_god."TRATAMIENTO"`, [plan.id_plan])
    }
    await client.query(`INSERT INTO sis_god."PACIENTE" (id_paciente,tipo_documento,numero_documento,nombres,apellidos,telefono)
      OVERRIDING SYSTEM VALUE VALUES (9007199254740993,'CE','GRAN-ID','Identificador','Amplio','900000099')`)
    await client.query(`INSERT INTO sis_god."HISTORIA_CLINICA" (fecha_apertura,id_paciente)
      VALUES (CURRENT_DATE,9007199254740993)`)
  })

  const { createApp } = await import('../../../src/app.js')
  const seguridad = await import('../../../src/interfaces/http/controllers/seguridad.controller.js')
  const pacientes = await import('../../../src/interfaces/http/controllers/pacientes.controller.js')
  const server = createApp(undefined, { seguridad, pacientes }).listen(0, '127.0.0.1')
  await new Promise<void>((resolve, reject) => { if (server.listening) resolve(); else server.once('listening', resolve); server.once('error', reject) })
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port + '/api/v1'
  async function request(path: string, status: number, token?: string) {
    const response = await fetch(base + path, { headers: token ? { Authorization: 'Bearer ' + token } : {} })
    const data = await response.json()
    assert.equal(response.status, status, `${path}: ${JSON.stringify(data)}`)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return data
  }
  const tokens: Record<string, string> = {}
  for (const name of ['admin', 'recepcion', 'odontologo', 'sin-asignacion', 'asistente', 'paciente']) {
    const response = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre_acceso: 'consulta-' + name, password }) })
    assert.equal(response.status, 200)
    tokens[name] = (await response.json()).token
  }

  await t.test('paginación estable y total correcto incluso en páginas vacías', async () => {
    const first = await request('/pacientes?limite=2', 200, tokens.admin)
    assert.equal(first.total, 6); assert.equal(first.total_paginas, 3)
    assert.equal(first.pagina, 1); assert.equal(first.limite, 2)
    assert.deepEqual(first.items.map((p: { id_paciente: string }) => p.id_paciente), [owner, other])
    const second = await request('/pacientes?pagina=2&limite=2', 200, tokens.admin)
    assert.equal(second.items[0].id_paciente, assigned)
    const empty = await request('/pacientes?pagina=9&limite=2', 200, tokens.admin)
    assert.deepEqual(empty.items, []); assert.equal(empty.total, 6)
    const last = await request('/pacientes?pagina=3&limite=2', 200, tokens.admin)
    assert.equal(last.items[1].id_paciente, '9007199254740993')
  })

  await t.test('búsqueda literal por nombre/documento y filtros combinados', async () => {
    assert.equal((await request('/pacientes?q=sALAzar', 200, tokens.admin)).items[0].id_paciente, owner)
    assert.equal((await request('/pacientes?q=99010002', 200, tokens.admin)).items[0].id_paciente, other)
    assert.equal((await request('/pacientes?tipo_documento=CE&numero_documento=GRAN-ID', 200, tokens.admin)).total, 1)
    assert.equal((await request('/pacientes?tipo_documento=DNI&numero_documento=GRAN-ID', 200, tokens.admin)).total, 0)
    for (const q of ['%', '_', "' OR 1=1 --"]) {
      assert.equal((await request('/pacientes?q=' + encodeURIComponent(q), 200, tokens.admin)).total, 0)
    }
  })

  await t.test('el detalle administrativo incluye solo los contactos del paciente', async () => {
    const detail = await request('/pacientes/' + owner, 200, tokens.recepcion)
    assert.equal(detail.id_paciente, owner); assert.equal(detail.fecha_nacimiento, '1998-04-12')
    assert.equal(detail.contactos.length, 1)
    const { rows: contacts } = await pool.query('SELECT id_contacto FROM sis_god."CONTACTO" WHERE id_paciente=$1', [owner])
    assert.equal(detail.contactos[0].id_contacto, contacts[0].id_contacto)
    for (const field of ['historia', 'antecedentes', 'observaciones_generales', 'cuestionario_complementario', 'credencial_acceso']) {
      assert.equal(Object.hasOwn(detail, field), false)
    }
    const large = await request('/pacientes/9007199254740993', 200, tokens.admin)
    assert.equal(large.id_paciente, '9007199254740993'); assert.deepEqual(large.contactos, [])
    assert.equal(large.fecha_nacimiento, null)
    assert.equal((await request('/pacientes', 200, tokens.recepcion)).total, 6)
  })

  await t.test('el paciente solo puede listar y consultar sus propios datos', async () => {
    const page = await request('/pacientes', 200, tokens.paciente)
    assert.equal(page.total, 1); assert.equal(page.items[0].id_paciente, owner)
    assert.equal((await request('/pacientes?q=99010002', 200, tokens.paciente)).total, 0)
    const empty = await request('/pacientes?pagina=2&limite=1', 200, tokens.paciente)
    assert.equal(empty.total, 1); assert.deepEqual(empty.items, [])
    await request('/pacientes/' + owner, 200, tokens.paciente)
    await request('/pacientes/' + other, 403, tokens.paciente)
    await request('/pacientes?id_paciente=' + other, 400, tokens.paciente)
    await request('/pacientes?alcance=global', 400, tokens.paciente)
  })

  await t.test('el odontólogo solo recibe pacientes asignados sin duplicarlos por sus planes', async () => {
    const page = await request('/pacientes', 200, tokens.odontologo)
    assert.equal(page.total, 2)
    assert.deepEqual(page.items.map((p: { id_paciente: string }) => p.id_paciente), [owner, assigned])
    await request('/pacientes/' + owner, 200, tokens.odontologo)
    await request('/pacientes/' + other, 403, tokens.odontologo)
    assert.equal((await request('/pacientes', 200, tokens['sin-asignacion'])).total, 0)
    await request('/pacientes', 403, tokens.asistente)
  })

  await t.test('se rechazan sesiones, filtros e identificadores inválidos', async () => {
    await request('/pacientes', 401)
    await request('/pacientes/' + owner, 401, 'token-alterado')
    for (const path of ['/pacientes/0', '/pacientes/no-es-id', '/pacientes/9223372036854775808',
      '/pacientes?limite=0', '/pacientes?pagina=1.5', '/pacientes?limite=101', '/pacientes?q=a&q=b']) {
      await request(path, 400, tokens.admin)
    }
    assert.equal((await request('/pacientes/9223372036854775807', 404, tokens.admin)).error.codigo, 'PACIENTE_NO_EXISTE')
  })

  await t.test('el repositorio mantiene el alcance incluso al consultarlo directamente', async () => {
    const { patientRepository } = await import('../../../src/infrastructure/database/sql/repositories/pacientes.repository.js')
    assert.equal(await patientRepository.findPatient(other, { alcance: 'propio', idPaciente: owner }), null)
    assert.equal(await patientRepository.findPatient(other, { alcance: 'asignado', idEmpleado: dentist }), null)
  })

  async function postPatient(body: unknown, status: number, token: string | undefined = tokens.admin) {
    const response = await fetch(base + '/pacientes', { method: 'POST', headers: {
      'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
    }, body: JSON.stringify(body) })
    const data = await response.json()
    assert.equal(response.status, status, JSON.stringify(data))
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return data
  }
  async function counts() {
    const { rows: [row] } = await pool.query(`SELECT
      (SELECT count(*)::int FROM sis_god."PACIENTE") AS pacientes,
      (SELECT count(*)::int FROM sis_god."HISTORIA_CLINICA") AS historias,
      (SELECT count(*)::int FROM sis_god."CONTACTO") AS contactos,
      (SELECT count(*)::int FROM sis_god."ANTECEDENTE") AS antecedentes`)
    return row
  }

  await t.test('el alta confirma paciente, historia única, contactos y antecedentes', async () => {
    const before = await counts()
    const body = { ...basePatient, fecha_nacimiento: '2000-02-29',
      contactos: [{ nombre: 'Familiar uno', parentesco: 'Hermana', telefono: '900110002' },
        { nombre: 'Familiar dos', parentesco: 'Padre', telefono: '900110003' }],
      antecedentes: [{ tipo: 'Alergia', descripcion: 'Antecedente ficticio', fecha_registro: '2026-01-01' },
        { tipo: 'Otro', descripcion: 'Segundo antecedente ficticio' }] }
    const created = await postPatient(body, 201)
    assert.equal(typeof created.id_paciente, 'string'); assert.equal(typeof created.historia.id_historia, 'string')
    assert.equal(created.contactos.length, 2); assert.equal(created.historia.antecedentes.length, 2)
    const today = (await pool.query('SELECT CURRENT_DATE::text AS fecha')).rows[0].fecha
    assert.equal(created.historia.fecha_apertura, today)
    assert.equal(created.historia.antecedentes[0].fecha_registro, '2026-01-01')
    assert.equal(created.historia.antecedentes[1].fecha_registro, today)
    assert.deepEqual(await counts(), { pacientes: before.pacientes + 1, historias: before.historias + 1,
      contactos: before.contactos + 2, antecedentes: before.antecedentes + 2 })
    const { rows: history } = await pool.query('SELECT id_historia FROM sis_god."HISTORIA_CLINICA" WHERE id_paciente=$1', [created.id_paciente])
    assert.equal(history.length, 1); assert.equal(history[0].id_historia, created.historia.id_historia)
    const { rows: owners } = await pool.query(`SELECT c.id_paciente, a.id_historia FROM sis_god."CONTACTO" c
      JOIN sis_god."ANTECEDENTE" a ON a.id_historia=$2 WHERE c.id_paciente=$1`, [created.id_paciente, created.historia.id_historia])
    assert.equal(owners.length, 4)
    assert.equal((await request('/pacientes/' + created.id_paciente, 200, tokens.admin)).contactos.length, 2)
  })

  await t.test('recepción puede registrar un paciente sin datos opcionales ni crear cuentas', async () => {
    const created = await postPatient({ ...basePatient, numero_documento: '99110002', correo: '', fecha_nacimiento: '' }, 201, tokens.recepcion)
    assert.equal(created.correo, null); assert.equal(created.fecha_nacimiento, null)
    assert.deepEqual(created.contactos, []); assert.deepEqual(created.historia.antecedentes, [])
    assert.equal((await pool.query('SELECT 1 FROM sis_god."USUARIO" WHERE id_paciente=$1', [created.id_paciente])).rowCount, 0)
  })

  await t.test('el alta rechaza duplicados y datos inválidos sin guardar filas parciales', async () => {
    const before = await counts()
    assert.equal((await postPatient(basePatient, 409)).error.codigo, 'DOCUMENTO_DUPLICADO')
    await postPatient({ ...basePatient, numero_documento: '99110003', fecha_nacimiento: '2999-01-01' }, 400)
    await postPatient({ ...basePatient, numero_documento: '99110003', contactos: [{ nombre: 'Sin teléfono', parentesco: 'Otro' }] }, 400)
    assert.deepEqual(await counts(), before)
  })

  await t.test('la autorización del alta distingue datos administrativos y clínicos', async () => {
    const before = await counts()
    for (const role of ['paciente', 'odontologo', 'asistente']) await postPatient({ ...basePatient, numero_documento: '99110004' }, 403, tokens[role])
    const response = await fetch(base + '/pacientes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(basePatient) })
    assert.equal(response.status, 401)
    await postPatient({ ...basePatient, numero_documento: '99110004',
      antecedentes: [{ tipo: 'Alergia', descripcion: 'No autorizado' }] }, 403, tokens.recepcion)
    const { rows: grants } = await pool.query(`DELETE FROM sis_god."ROL_PERMISO" rp USING sis_god."PERMISO" p
      WHERE rp.id_rol=$1 AND rp.id_permiso=p.id_permiso AND p.recurso='antecedentes' AND p.accion='crear'
      RETURNING rp.id_permiso`, [roleId('Administrador')])
    try {
      await postPatient({ ...basePatient, numero_documento: '99110004',
        antecedentes: [{ tipo: 'Alergia', descripcion: 'Permiso retirado' }] }, 403)
    } finally {
      await pool.query(`INSERT INTO sis_god."ROL_PERMISO" (id_rol,id_permiso)
        SELECT $1, unnest($2::bigint[])`, [roleId('Administrador'), grants.map(row => row.id_permiso)])
    }
    assert.deepEqual(await counts(), before)
  })

  await t.test('un error SQL en el segundo contacto revierte el paciente y su historia', async () => {
    const before = await counts()
    await pool.query(`CREATE FUNCTION sis_god.prueba_contacto() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Contacto rechazado en la prueba'; END $$;
      CREATE TRIGGER prueba_contacto BEFORE INSERT ON sis_god."CONTACTO"
      FOR EACH ROW WHEN (NEW.nombre = 'Contacto rechazado') EXECUTE FUNCTION sis_god.prueba_contacto()`)
    try {
      await postPatient({ ...basePatient, numero_documento: '99110005', contactos: [
        { nombre: 'Contacto válido', parentesco: 'Otro', telefono: '900110002' },
        { nombre: 'Contacto rechazado', parentesco: 'Otro', telefono: '900110003' }],
        antecedentes: [{ tipo: 'Otro', descripcion: 'Dato ficticio' }] }, 500)
      assert.deepEqual(await counts(), before)
    } finally {
      await pool.query('DROP TRIGGER prueba_contacto ON sis_god."CONTACTO"; DROP FUNCTION sis_god.prueba_contacto()')
    }
  })

  await t.test('un error en un antecedente revierte también los contactos ya insertados', async () => {
    const before = await counts()
    await pool.query(`CREATE FUNCTION sis_god.prueba_antecedente() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Antecedente rechazado en la prueba'; END $$;
      CREATE TRIGGER prueba_antecedente BEFORE INSERT ON sis_god."ANTECEDENTE"
      FOR EACH ROW WHEN (NEW.tipo = 'Rechazado') EXECUTE FUNCTION sis_god.prueba_antecedente()`)
    try {
      await postPatient({ ...basePatient, numero_documento: '99110006', contactos: [
        { nombre: 'Contacto válido', parentesco: 'Otro', telefono: '900110002' }],
        antecedentes: [{ tipo: 'Válido', descripcion: 'Primer antecedente' },
          { tipo: 'Rechazado', descripcion: 'Segundo antecedente' }] }, 500)
      assert.deepEqual(await counts(), before)
    } finally {
      await pool.query('DROP TRIGGER prueba_antecedente ON sis_god."ANTECEDENTE"; DROP FUNCTION sis_god.prueba_antecedente()')
    }
  })

  await t.test('un fallo diferido al confirmar tampoco deja registros parciales', async () => {
    const before = await counts()
    await pool.query(`CREATE FUNCTION sis_god.prueba_confirmacion() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Confirmación rechazada en la prueba'; END $$;
      CREATE CONSTRAINT TRIGGER prueba_confirmacion AFTER INSERT ON sis_god."PACIENTE"
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.numero_documento = '99110007')
      EXECUTE FUNCTION sis_god.prueba_confirmacion()`)
    try {
      await postPatient({ ...basePatient, numero_documento: '99110007', contactos: [
        { nombre: 'Contacto válido', parentesco: 'Otro', telefono: '900110002' }] }, 500)
      assert.deepEqual(await counts(), before)
    } finally {
      await pool.query('DROP TRIGGER prueba_confirmacion ON sis_god."PACIENTE"; DROP FUNCTION sis_god.prueba_confirmacion()')
    }
  })

  await t.test('dos altas simultáneas con el mismo documento crean un solo paciente', async () => {
    const body = { ...basePatient, numero_documento: '99110008' }
    const before = await counts()
    const results = await Promise.all([1, 2].map(() => fetch(base + '/pacientes', {
      method: 'POST', headers: { Authorization: 'Bearer ' + tokens.admin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })))
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409])
    const after = await counts()
    assert.equal(after.pacientes, before.pacientes + 1); assert.equal(after.historias, before.historias + 1)
    assert.equal(after.contactos, before.contactos); assert.equal(after.antecedentes, before.antecedentes)
  })

  async function changePatient(path: string, status: number, body?: unknown, token = tokens.admin, method = 'PATCH') {
    const response = await fetch(base + path, { method, headers: {
      Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    assert.equal(response.status, status, path + ': ' + await response.clone().text())
    assert.equal(response.headers.get('cache-control'), 'no-store')
    if (status === 204) { assert.equal(await response.text(), ''); assert.equal(response.headers.get('content-type'), null); return }
    return response.json()
  }
  const editable = await postPatient({ ...basePatient, numero_documento: '99130001', fecha_nacimiento: '1999-05-01',
    contactos: [{ nombre: 'Contacto principal', parentesco: 'Hermana', telefono: '900130002' },
      { nombre: 'Contacto secundario', parentesco: 'Padre', telefono: '900130003' }],
    antecedentes: [{ tipo: 'Otro', descripcion: 'Antecedente que se conserva' }] }, 201)
  const editablePath = '/pacientes/' + editable.id_paciente
  const contactId = editable.contactos[0].id_contacto as string
  const foreignContact = (await pool.query('SELECT id_contacto FROM sis_god."CONTACTO" WHERE id_paciente=$1', [other])).rows[0].id_contacto as string
  const initialHistory = (await pool.query('SELECT * FROM sis_god."HISTORIA_CLINICA" WHERE id_paciente=$1', [editable.id_paciente])).rows

  await t.test('la actualización parcial conserva campos y modifica/agrega solo los contactos enviados', async () => {
    const changed = await changePatient(editablePath, 200, { nombres: 'Paciente actualizado', correo: 'ACTUALIZADO@example.invalid',
      contactos: [{ id_contacto: contactId, telefono: '900130004' },
        { nombre: 'Contacto agregado', parentesco: 'Otro', telefono: '900130005' }] }, tokens.recepcion)
    assert.equal(changed.nombres, 'Paciente actualizado'); assert.equal(changed.apellidos, editable.apellidos)
    assert.equal(changed.correo, 'actualizado@example.invalid'); assert.equal(changed.contactos.length, 3)
    const contact = changed.contactos.find((c: { id_contacto: string }) => c.id_contacto === contactId)
    assert.equal(contact.telefono, '900130004'); assert.equal(contact.nombre, 'Contacto principal')
    assert.ok(changed.contactos.some((c: { id_contacto: string }) => c.id_contacto === editable.contactos[1].id_contacto))
    assert.deepEqual(await request(editablePath, 200, tokens.admin), changed)
  })

  await t.test('los valores nulos explícitos limpian datos opcionales sin borrar campos omitidos', async () => {
    const before = await request(editablePath, 200, tokens.admin)
    const changed = await changePatient(editablePath, 200, { correo: null, direccion: '', fecha_nacimiento: null, contactos: [] })
    assert.equal(changed.correo, null); assert.equal(changed.direccion, null); assert.equal(changed.fecha_nacimiento, null)
    assert.equal(changed.telefono, before.telefono); assert.deepEqual(changed.contactos, before.contactos)
  })

  await t.test('documentos duplicados y contactos ajenos o inexistentes no dejan modificaciones parciales', async () => {
    const before = await request(editablePath, 200, tokens.admin)
    const totals = await counts()
    assert.equal((await changePatient(editablePath, 409, { tipo_documento: 'DNI', numero_documento: '99010001',
      contactos: [{ nombre: 'No debe guardarse', parentesco: 'Otro', telefono: '900130006' }] })).error.codigo, 'DOCUMENTO_DUPLICADO')
    for (const id of [foreignContact, '9223372036854775807']) {
      assert.equal((await changePatient(editablePath, 404, { nombres: 'No debe cambiar', contactos: [{ id_contacto: id, telefono: '900130007' }] })).error.codigo, 'CONTACTO_NO_EXISTE')
    }
    assert.deepEqual(await request(editablePath, 200, tokens.admin), before); assert.deepEqual(await counts(), totals)
  })

  await t.test('un error al agregar un contacto revierte los cambios de paciente y contactos previos', async () => {
    const before = await request(editablePath, 200, tokens.admin)
    const totals = await counts()
    await pool.query(`CREATE FUNCTION sis_god.prueba_contacto_patch() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Contacto rechazado durante actualización'; END $$;
      CREATE TRIGGER prueba_contacto_patch BEFORE INSERT ON sis_god."CONTACTO"
      FOR EACH ROW WHEN (NEW.nombre = 'Contacto rechazado') EXECUTE FUNCTION sis_god.prueba_contacto_patch()`)
    try {
      await changePatient(editablePath, 500, { telefono: '900130008', contactos: [
        { id_contacto: contactId, nombre: 'No debe cambiar' },
        { nombre: 'Contacto rechazado', parentesco: 'Otro', telefono: '900130009' }] })
      assert.deepEqual(await request(editablePath, 200, tokens.admin), before); assert.deepEqual(await counts(), totals)
    } finally {
      await pool.query('DROP TRIGGER prueba_contacto_patch ON sis_god."CONTACTO"; DROP FUNCTION sis_god.prueba_contacto_patch()')
    }
  })

  await t.test('la baja comprueba pertenencia y devuelve 204 sin eliminar al paciente ni su historia', async () => {
    const before = await counts()
    const secondary = editable.contactos[1].id_contacto
    const path = editablePath + '/contactos/' + secondary
    await changePatient(editablePath + '/contactos/' + foreignContact, 404, undefined, tokens.recepcion, 'DELETE')
    await changePatient(path, 204, undefined, tokens.recepcion, 'DELETE')
    await changePatient(path, 404, undefined, tokens.recepcion, 'DELETE')
    const after = await counts()
    assert.deepEqual(after, { ...before, contactos: before.contactos - 1 })
    assert.equal((await request(editablePath, 200, tokens.admin)).contactos.length, 2)
    assert.deepEqual((await pool.query('SELECT * FROM sis_god."HISTORIA_CLINICA" WHERE id_paciente=$1', [editable.id_paciente])).rows, initialHistory)
    assert.equal((await pool.query('SELECT 1 FROM sis_god."CONTACTO" WHERE id_contacto=$1 AND id_paciente=$2', [foreignContact, other])).rowCount, 1)
  })

  await t.test('las modificaciones respetan los permisos y el alcance asignado del odontólogo', async () => {
    const ownContact = (await pool.query('SELECT id_contacto FROM sis_god."CONTACTO" WHERE id_paciente=$1', [owner])).rows[0].id_contacto
    for (const role of ['paciente', 'asistente', 'odontologo']) {
      await changePatient('/pacientes/' + owner, 403, { telefono: '900130010' }, tokens[role])
      await changePatient('/pacientes/' + owner + '/contactos/' + ownContact, 403, undefined, tokens[role], 'DELETE')
    }
    const { rows: [permission] } = await pool.query(`INSERT INTO sis_god."PERMISO" (recurso,accion,alcance)
      VALUES ('pacientes','actualizar','asignado') RETURNING id_permiso`)
    await pool.query('INSERT INTO sis_god."ROL_PERMISO" (id_rol,id_permiso) VALUES ($1,$2)', [roleId('Odontólogo'), permission.id_permiso])
    try {
      await changePatient('/pacientes/' + owner, 200, { telefono: '900130011' }, tokens.odontologo)
      await changePatient('/pacientes/' + other, 403, { telefono: '900130011' }, tokens.odontologo)
      await changePatient('/pacientes/' + owner, 404, { contactos: [{ id_contacto: foreignContact, telefono: '900130011' }] }, tokens.odontologo)
    } finally { await pool.query('DELETE FROM sis_god."PERMISO" WHERE id_permiso=$1', [permission.id_permiso]) }
    const { patientRepository } = await import('../../../src/infrastructure/database/sql/repositories/pacientes.repository.js')
    assert.equal(await patientRepository.updatePatient(other, { telefono: '900130012' }, { alcance: 'propio', idPaciente: owner }), null)
    assert.equal(await patientRepository.deleteContact(other, foreignContact, { alcance: 'asignado', idEmpleado: dentist }), false)
  })

  await t.test('dos modificaciones simultáneas de campos diferentes conservan ambos cambios', async () => {
    await Promise.all([
      changePatient(editablePath, 200, { telefono: '900130013', contactos: [{ id_contacto: contactId, nombre: 'Nombre concurrente' }] }),
      changePatient(editablePath, 200, { direccion: 'Dirección concurrente', contactos: [{ id_contacto: contactId, telefono: '900130014' }] }),
    ])
    const changed = await request(editablePath, 200, tokens.admin)
    assert.equal(changed.telefono, '900130013'); assert.equal(changed.direccion, 'Dirección concurrente')
    const contact = changed.contactos.find((c: { id_contacto: string }) => c.id_contacto === contactId)
    assert.equal(contact.nombre, 'Nombre concurrente'); assert.equal(contact.telefono, '900130014')
  })

  await t.test('un error diferido al confirmar revierte también una modificación del agregado', async () => {
    const before = await request(editablePath, 200, tokens.admin)
    const totals = await counts()
    await pool.query(`CREATE FUNCTION sis_god.prueba_patch_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Confirmación rechazada durante actualización'; END $$;
      CREATE CONSTRAINT TRIGGER prueba_patch_commit AFTER UPDATE ON sis_god."PACIENTE"
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.telefono = '900139999')
      EXECUTE FUNCTION sis_god.prueba_patch_commit()`)
    try {
      await changePatient(editablePath, 500, { telefono: '900139999', contactos: [{ id_contacto: contactId, nombre: 'No confirmar' }] })
      assert.deepEqual(await request(editablePath, 200, tokens.admin), before); assert.deepEqual(await counts(), totals)
    } finally { await pool.query('DROP TRIGGER prueba_patch_commit ON sis_god."PACIENTE"; DROP FUNCTION sis_god.prueba_patch_commit()') }
  })

  await t.test('modificaciones inválidas e identificadores inexistentes reciben errores específicos', async () => {
    await changePatient('/pacientes/0', 400, { telefono: '900130015' })
    await changePatient(editablePath, 400, {})
    await changePatient(editablePath, 400, { id_paciente: other })
    await changePatient(editablePath, 400, { fecha_nacimiento: '2999-01-01' })
    await changePatient('/pacientes/9223372036854775807', 404, { telefono: '900130015' })
    await changePatient(editablePath + '/contactos/no-es-id', 400, undefined, tokens.admin, 'DELETE')
    await changePatient('/pacientes/9223372036854775807/contactos/1', 404, undefined, tokens.admin, 'DELETE')
    const response = await fetch(base + editablePath, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    assert.equal(response.status, 401)
  })

  await t.test('la historia incluye sus datos clínicos y solo los antecedentes vinculados a ella', async () => {
    const history = await request('/pacientes/' + owner + '/historia', 200, tokens.admin)
    assert.equal(history.id_paciente, owner); assert.equal(typeof history.id_historia, 'string')
    assert.equal(history.paciente, 'Lucía Salazar Ríos')
    const { rows: [stored] } = await pool.query(`SELECT id_historia, fecha_apertura::text, observaciones_generales,
      cuestionario_complementario FROM sis_god."HISTORIA_CLINICA" WHERE id_paciente=$1`, [owner])
    assert.equal(history.id_historia, stored.id_historia); assert.equal(history.fecha_apertura, stored.fecha_apertura)
    assert.equal(history.observaciones_generales, stored.observaciones_generales)
    assert.deepEqual(history.cuestionario_complementario, stored.cuestionario_complementario)
    const { rows: records } = await pool.query('SELECT id_antecedente FROM sis_god."ANTECEDENTE" WHERE id_historia=$1', [stored.id_historia])
    assert.deepEqual(history.antecedentes.map((a: { id_antecedente: string }) => a.id_antecedente).sort(), records.map(row => row.id_antecedente).sort())
    assert.equal(Object.hasOwn(history, 'contactos'), false); assert.equal(Object.hasOwn(history, 'credencial_acceso'), false)
  })

  await t.test('una historia sin antecedentes conserva su identidad y devuelve un arreglo vacío', async () => {
    const large = await request('/pacientes/9007199254740993/historia', 200, tokens.admin)
    assert.equal(large.id_paciente, '9007199254740993'); assert.notEqual(large.id_historia, large.id_paciente)
    assert.deepEqual(large.antecedentes, [])
    assert.equal(large.observaciones_generales, null); assert.deepEqual(large.cuestionario_complementario, {})
  })

  await t.test('el antecedente se registra en la historia del paciente sin crear o modificar otros registros', async () => {
    const before = await counts()
    const current = await request('/pacientes/' + owner + '/historia', 200, tokens.admin)
    const created = await changePatient('/pacientes/' + owner + '/antecedentes', 201,
      { tipo: 'Alergia', descripcion: 'Antecedente de prueba', fecha_registro: '2026-01-15' }, tokens.admin, 'POST')
    assert.equal(created.id_historia, current.id_historia); assert.equal(typeof created.id_antecedente, 'string')
    assert.equal(created.fecha_registro, '2026-01-15')
    const after = await counts(); assert.deepEqual(after, { ...before, antecedentes: before.antecedentes + 1 })
    const updated = await request('/pacientes/' + owner + '/historia', 200, tokens.admin)
    assert.ok(updated.antecedentes.some((a: { id_antecedente: string }) => a.id_antecedente === created.id_antecedente))
    assert.equal(updated.observaciones_generales, current.observaciones_generales)
    const automatic = await changePatient('/pacientes/9007199254740993/antecedentes', 201,
      { tipo: 'Otro', descripcion: 'Registro con fecha automática' }, tokens.admin, 'POST')
    assert.equal(automatic.fecha_registro, (await pool.query('SELECT CURRENT_DATE::text AS fecha')).rows[0].fecha)
    assert.equal(automatic.id_historia, (await request('/pacientes/9007199254740993/historia', 200, tokens.admin)).id_historia)
  })

  await t.test('el paciente consulta su historia, el odontólogo solo las asignadas y recepción no accede a datos clínicos', async () => {
    await request('/pacientes/' + owner + '/historia', 200, tokens.paciente)
    await request('/pacientes/' + other + '/historia', 403, tokens.paciente)
    await request('/pacientes/' + owner + '/historia', 200, tokens.odontologo)
    await request('/pacientes/' + other + '/historia', 403, tokens.odontologo)
    for (const role of ['recepcion', 'asistente', 'sin-asignacion']) await request('/pacientes/' + owner + '/historia', 403, tokens[role])
    const administrative = await request('/pacientes/' + owner, 200, tokens.recepcion)
    for (const key of ['observaciones_generales', 'cuestionario_complementario', 'antecedentes']) assert.equal(Object.hasOwn(administrative, key), false)
  })

  await t.test('solo el clínico autorizado registra antecedentes en sus pacientes asignados', async () => {
    const path = '/pacientes/' + owner + '/antecedentes'
    const input = { tipo: 'Otro', descripcion: 'Registrado por odontólogo' }
    const created = await changePatient(path, 201, input, tokens.odontologo, 'POST')
    assert.equal(created.tipo, 'Otro')
    await changePatient('/pacientes/' + other + '/antecedentes', 403, input, tokens.odontologo, 'POST')
    for (const role of ['paciente', 'recepcion', 'asistente', 'sin-asignacion']) await changePatient(path, 403, input, tokens[role], 'POST')
    await changePatient(path, 400, { ...input, id_historia: '2' }, tokens.admin, 'POST')
    const { patientRepository } = await import('../../../src/infrastructure/database/sql/repositories/pacientes.repository.js')
    assert.equal(await patientRepository.findHistory(other, { alcance: 'propio', idPaciente: owner }), null)
    assert.equal(await patientRepository.createAntecedent(other, { ...input, fecha_registro: null }, { alcance: 'asignado', idEmpleado: dentist }), null)
  })

  await t.test('los antecedentes se ordenan por fecha e identificador descendentes sin perder precisión', async () => {
    const history = await request('/pacientes/' + owner + '/historia', 200, tokens.admin)
    await pool.query(`INSERT INTO sis_god."ANTECEDENTE" (id_antecedente,tipo,descripcion,fecha_registro,id_historia)
      OVERRIDING SYSTEM VALUE VALUES (9007199254740993,'Otro','Identificador amplio','2026-01-15',$1)`, [history.id_historia])
    const result = await request('/pacientes/' + owner + '/historia', 200, tokens.admin)
    assert.ok(result.antecedentes.some((a: { id_antecedente: string }) => a.id_antecedente === '9007199254740993'))
    for (let i = 1; i < result.antecedentes.length; i++) {
      const previous = result.antecedentes[i - 1], current = result.antecedentes[i]
      assert.ok(previous.fecha_registro > current.fecha_registro ||
        (previous.fecha_registro === current.fecha_registro && BigInt(previous.id_antecedente) > BigInt(current.id_antecedente)))
    }
  })

  await t.test('una falla SQL al registrar el antecedente conserva intacta la historia y las otras tablas', async () => {
    const before = await counts()
    const path = '/pacientes/' + owner
    const history = await request(path + '/historia', 200, tokens.admin)
    await pool.query(`CREATE FUNCTION sis_god.prueba_antecedente_individual() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Antecedente individual rechazado'; END $$;
      CREATE TRIGGER prueba_antecedente_individual BEFORE INSERT ON sis_god."ANTECEDENTE"
      FOR EACH ROW WHEN (NEW.tipo = 'Rechazado') EXECUTE FUNCTION sis_god.prueba_antecedente_individual()`)
    try {
      await changePatient(path + '/antecedentes', 500, { tipo: 'Rechazado', descripcion: 'No se debe guardar' }, tokens.admin, 'POST')
      assert.deepEqual(await counts(), before)
      assert.deepEqual(await request(path + '/historia', 200, tokens.admin), history)
    } finally { await pool.query('DROP TRIGGER prueba_antecedente_individual ON sis_god."ANTECEDENTE"; DROP FUNCTION sis_god.prueba_antecedente_individual()') }
  })

  await t.test('las rutas clínicas rechazan fechas, identificadores y sesiones inválidos', async () => {
    await request('/pacientes/0/historia', 400, tokens.admin)
    assert.equal((await request('/pacientes/9223372036854775807/historia', 404, tokens.admin)).error.codigo, 'HISTORIA_NO_EXISTE')
    await changePatient('/pacientes/9223372036854775807/antecedentes', 404, { tipo: 'Otro', descripcion: 'Dato' }, tokens.admin, 'POST')
    await changePatient('/pacientes/' + owner + '/antecedentes', 400, { tipo: 'Otro', descripcion: 'Dato', fecha_registro: '2026-02-30' }, tokens.admin, 'POST')
    await request('/pacientes/' + owner + '/historia', 401)
    const response = await fetch(base + '/pacientes/' + owner + '/antecedentes', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: 'Otro', descripcion: 'Dato' }) })
    assert.equal(response.status, 401)
  })
  await t.test('cuestionario JSONB: dos versiones, asignación, atomicidad y filtro interno', async () => {
    const path = '/pacientes/' + owner + '/historia'
    const before = await request(path, 200, tokens.admin)
    const endpoint = '/historias/' + before.id_historia + '/cuestionario'
    const v1 = { version: 1, habitos: { bruxismo: true, cepillados_por_dia: 2 } }
    const v2 = { ...v1, version: 2, sintomas: { sangrado_encias: false, sensibilidad: true } }
    const first = await changePatient(endpoint, 200, v1, tokens.admin)
    assert.deepEqual(first.cuestionario_complementario, v1)
    assert.equal(first.id_historia, before.id_historia)
    assert.equal(first.id_paciente, owner)
    const second = await changePatient(endpoint, 200, v2, tokens.odontologo)
    assert.deepEqual(second.cuestionario_complementario, v2)
    await changePatient(endpoint, 403, v1, tokens['sin-asignacion'])
    await changePatient(endpoint, 403, v1, tokens.recepcion)
    await changePatient(endpoint, 403, v1, tokens.paciente)
    await changePatient(endpoint, 401, v1, '')
    await changePatient('/historias/9223372036854775807/cuestionario', 404, v1, tokens.admin)
    await changePatient(endpoint, 400, { ...v1, version: 9 }, tokens.admin)
    const after = await request(path, 200, tokens.admin)
    assert.deepEqual(after.antecedentes, before.antecedentes)
    assert.deepEqual(after.cuestionario_complementario, v2)
    await pool.query(`CREATE FUNCTION sis_god.prueba_cuestionario() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Actualización rechazada en la prueba'; END $$;
      CREATE TRIGGER prueba_cuestionario BEFORE UPDATE OF cuestionario_complementario ON sis_god."HISTORIA_CLINICA"
      FOR EACH ROW EXECUTE FUNCTION sis_god.prueba_cuestionario()`)
    try {
      await changePatient(endpoint, 500, v1, tokens.admin)
      assert.deepEqual((await request(path, 200, tokens.admin)).cuestionario_complementario, v2)
    } finally { await pool.query('DROP TRIGGER prueba_cuestionario ON sis_god."HISTORIA_CLINICA"; DROP FUNCTION sis_god.prueba_cuestionario()') }
    const { rows } = await pool.query(`SELECT id_historia::text FROM sis_god."HISTORIA_CLINICA"
      WHERE cuestionario_complementario @> '{"habitos":{"bruxismo":true}}'::jsonb`)
    assert.ok(rows.some(r => r.id_historia === before.id_historia))
    const { postgresPatientRepository } = await import('../../../src/infrastructure/database/sql/repositories/pacientes.repository.js')
    assert.equal(await postgresPatientRepository().updateQuestionnaire(before.id_historia, questionnaireInput(v1),
      { alcance: 'asignado', idEmpleado: employees[2].id_empleado }), null)
    assert.deepEqual((await request(path, 200, tokens.admin)).cuestionario_complementario, v2)
  })

  await t.test('consultas auxiliares: visor administrativo y opciones de pago sin acceso de pacientes', async () => {
    const overview = await request('/admin/base-datos?tabla=USUARIO', 200, tokens.admin)
    assert.equal(overview.tablas.length, 20)
    assert.ok(!JSON.stringify(overview).includes('credencial_acceso'))
    assert.ok(!JSON.stringify(overview).includes('scrypt-v1'))
    await request('/admin/base-datos', 401)
    await request('/admin/base-datos', 403, tokens.recepcion)
    await request('/admin/base-datos', 403, tokens.paciente)
    await request('/admin/base-datos?tabla=INVALIDA', 400, tokens.admin)
    const options = await request('/pagos/opciones', 200, tokens.admin)
    assert.ok(Array.isArray(options.id_metodopago))
    await request('/pagos/opciones', 200, tokens.recepcion)
    await request('/pagos/opciones', 401)
    const added = await pool.query(`INSERT INTO sis_god."ROL_PERMISO"(id_rol,id_permiso)
      SELECT $1,id_permiso FROM sis_god."PERMISO" WHERE recurso='pagos' AND accion='crear' AND alcance='global'
      ON CONFLICT(id_rol,id_permiso) DO NOTHING RETURNING id_rolpermiso`, [roleId('Paciente')])
    try { await request('/pagos/opciones', 403, tokens.paciente) }
    finally { for (const row of added.rows) await pool.query('DELETE FROM sis_god."ROL_PERMISO" WHERE id_rolpermiso=$1', [row.id_rolpermiso]) }
  })

  await t.test('el índice clínico existe y las pruebas SQL no dejan filas ni cambios', async () => {
    const index = await pool.query(`SELECT 1 FROM pg_indexes WHERE schemaname='sis_god'
      AND indexname='idx_antecedente_historia_fecha'`)
    assert.equal(index.rowCount, 1)
    const snapshot = async () => (await pool.query(`SELECT
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY id_paciente) FROM sis_god."PACIENTE" p) pacientes,
      (SELECT jsonb_agg(to_jsonb(h) ORDER BY id_historia) FROM sis_god."HISTORIA_CLINICA" h) historias,
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY id_contacto) FROM sis_god."CONTACTO" c) contactos,
      (SELECT jsonb_agg(to_jsonb(a) ORDER BY id_antecedente) FROM sis_god."ANTECEDENTE" a) antecedentes`)).rows[0]
    const before = await snapshot()
    const client = await pool.connect()
    try {
      await client.query(await readFile(new URL('../../../../database/tests/asignadas/pacientes.sql', import.meta.url), 'utf8'))
    } finally { await client.query('ROLLBACK'); client.release() }
    assert.deepEqual(await snapshot(), before)
  })

})

test('cuestionarios versionados: tipos, claves, rango y tamaño', () => {
  const v1 = { version: 1, habitos: { bruxismo: true, cepillados_por_dia: 2 } }
  const v2 = { ...v1, version: 2, sintomas: { sangrado_encias: false, sensibilidad: true } }
  assert.deepEqual(questionnaireInput(v1), v1)
  assert.deepEqual(questionnaireInput(v2), v2)
  for (const invalid of [null, [], {}, { ...v1, version: 3 }, { ...v1, id_paciente: '2' },
    { ...v1, habitos: { bruxismo: 'true', cepillados_por_dia: 2 } },
    { ...v1, habitos: { bruxismo: true, cepillados_por_dia: 1.5 } },
    { ...v1, habitos: { bruxismo: true, cepillados_por_dia: 11 } },
    { ...v1, habitos: { ...v1.habitos, desconocido: true } },
    { ...v1, sintomas: v2.sintomas }, { ...v2, sintomas: {} },
    { ...v1, observaciones: 'x'.repeat(9000) }]) assert.throws(() => questionnaireInput(invalid), isError(400))
})
