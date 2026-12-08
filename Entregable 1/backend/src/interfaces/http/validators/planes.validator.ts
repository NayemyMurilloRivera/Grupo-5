import { planStatuses, type AcceptBudgetInput, type CreatePlanInput, type DetailInput, type PlanFilters, type PlanScope, type PlanStatus, type UpdatePlanInput } from '../../../domain/planes/entities.js'
import { invalid } from '../../../domain/planes/errors.js'

const MAX_BIGINT = 9223372036854775807n
const MAX_DETAILS = 50

function fields(value: unknown, allowed: readonly string[], what = 'el cuerpo'): Record<string, unknown> {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw invalid(`Envíe ${what} como objeto JSON.`)
  const record = value as Record<string, unknown>
  // Un total o importe enviado por el navegador nunca se acepta: lo calcula el servidor.
  for (const forbidden of ['importe', 'total', 'subtotal', 'total_detalles']) {
    if (forbidden in record) throw invalid('El importe lo calcula el servidor a partir de los detalles; no lo envíe.')
  }
  const extra = Object.keys(record).filter(key => !allowed.includes(key))
  if (extra.length) throw invalid('Campos no permitidos: ' + extra.join(', ') + '.')
  return record
}

/** IDs BIGINT como texto: un number de JavaScript pierde precisión sobre 2^53. */
export function requiredId(value: unknown, field = 'id'): string {
  const raw = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value
  if (typeof raw !== 'string' || !/^[1-9]\d{0,18}$/.test(raw) || BigInt(raw) > MAX_BIGINT) throw invalid(`Identificador inválido: ${field}.`)
  return raw
}

function decimal(value: unknown, field: string, scale: number, positive: boolean): string {
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value) : value
  const pattern = new RegExp(`^\\d{1,9}(\\.\\d{1,${scale}})?$`)
  if (typeof raw !== 'string' || !pattern.test(raw.trim())) throw invalid(`Campo inválido: ${field}. Use un número con hasta ${scale} decimales.`)
  const text = raw.trim()
  if (positive && !/[1-9]/.test(text)) throw invalid(`El campo ${field} debe ser mayor que cero.`)
  return text
}

function optionalText(value: unknown, field: string, max = 2000): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.trim().length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw invalid(`Campo inválido: ${field}.`)
  return value.trim() || null
}

function date(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      Number.isNaN(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value) {
    throw invalid(`Fecha inválida: ${field}. Use AAAA-MM-DD.`)
  }
  return value
}

function status(value: unknown): PlanStatus {
  if (typeof value !== 'string' || !planStatuses.includes(value as PlanStatus)) throw invalid('estado debe ser ' + planStatuses.join(', ') + '.')
  return value as PlanStatus
}

export function detailsInput(value: unknown): DetailInput[] {
  if (!Array.isArray(value) || value.length === 0) throw invalid('El plan necesita al menos un detalle.')
  if (value.length > MAX_DETAILS) throw invalid(`Un plan admite hasta ${MAX_DETAILS} detalles.`)
  return value.map((item, index) => {
    const d = fields(item, ['id_tratamiento', 'cantidad', 'precio_acordado', 'observaciones'], `el detalle ${index + 1}`)
    if (item === undefined || item === null) throw invalid(`El detalle ${index + 1} está vacío.`)
    const detail: DetailInput = {
      id_tratamiento: requiredId(d.id_tratamiento, `detalles[${index}].id_tratamiento`),
      cantidad: d.cantidad === undefined ? '1' : decimal(d.cantidad, `detalles[${index}].cantidad`, 3, true),
      observaciones: optionalText(d.observaciones, `detalles[${index}].observaciones`),
    }
    if (d.precio_acordado !== undefined && d.precio_acordado !== null && d.precio_acordado !== '') {
      detail.precio_acordado = decimal(d.precio_acordado, `detalles[${index}].precio_acordado`, 2, false)
    }
    return detail
  })
}

export function createPlanInput(body: unknown): CreatePlanInput {
  const b = fields(body, ['id_historia', 'id_odontologo', 'observaciones', 'detalles'])
  return {
    id_historia: requiredId(b.id_historia, 'id_historia'),
    id_odontologo: requiredId(b.id_odontologo, 'id_odontologo'),
    observaciones: optionalText(b.observaciones, 'observaciones'),
    detalles: detailsInput(b.detalles),
  }
}

export function updatePlanInput(body: unknown): UpdatePlanInput {
  const b = fields(body, ['id_odontologo', 'observaciones', 'estado', 'detalles'])
  const input: UpdatePlanInput = {}
  if (b.id_odontologo !== undefined) input.id_odontologo = requiredId(b.id_odontologo, 'id_odontologo')
  if (b.observaciones !== undefined) input.observaciones = optionalText(b.observaciones, 'observaciones')
  if (b.estado !== undefined) input.estado = status(b.estado)
  if (b.detalles !== undefined) input.detalles = detailsInput(b.detalles)
  if (!Object.keys(input).length) throw invalid('Indique al menos un cambio: id_odontologo, observaciones, estado o detalles.')
  return input
}

/** createBudget no recibe datos: el importe sale de los detalles vigentes. */
export function createBudgetInput(body: unknown): void {
  fields(body, [])
}

export function acceptBudgetInput(body: unknown): AcceptBudgetInput {
  const b = fields(body, ['fecha_vencimiento'])
  const due = date(b.fecha_vencimiento, 'fecha_vencimiento')
  if (due && due < new Date().toISOString().slice(0, 10)) throw invalid('fecha_vencimiento no puede ser anterior a hoy.')
  return { fecha_vencimiento: due ?? null }
}

export function reviewerInput(body: unknown): string | null {
  const b = fields(body, ['id_usuario_revisor'])
  if (!('id_usuario_revisor' in b)) throw invalid('Envíe id_usuario_revisor (o null para retirarlo).')
  return b.id_usuario_revisor === null || b.id_usuario_revisor === '' ? null : requiredId(b.id_usuario_revisor, 'id_usuario_revisor')
}

function pageNumber(value: unknown, field: string, fallback: number, max: number): number {
  if (value === undefined || value === '') return fallback
  if (typeof value !== 'string' || !/^[1-9]\d{0,6}$/.test(value) || Number(value) > max) throw invalid(`${field} debe ser un entero entre 1 y ${max}.`)
  return Number(value)
}

export function listPlansInput(query: unknown): PlanFilters {
  const q = fields(query ?? {}, ['id_historia', 'id_paciente', 'estado', 'desde', 'hasta', 'pagina', 'limite'], 'los filtros')
  const filters: PlanFilters = { pagina: pageNumber(q.pagina, 'pagina', 1, 1_000_000), limite: pageNumber(q.limite, 'limite', 25, 100) }
  if (q.id_historia !== undefined && q.id_historia !== '') filters.id_historia = requiredId(q.id_historia, 'id_historia')
  if (q.id_paciente !== undefined && q.id_paciente !== '') filters.id_paciente = requiredId(q.id_paciente, 'id_paciente')
  if (q.estado !== undefined && q.estado !== '') filters.estado = status(q.estado)
  filters.desde = date(q.desde, 'desde')
  filters.hasta = date(q.hasta, 'hasta')
  if (filters.desde && filters.hasta && filters.desde > filters.hasta) throw invalid('desde no puede ser posterior a hasta.')
  return filters
}

/** Alcance que authorizeRequest dejó en res.locals.authorization; sin él no se devuelve nada ajeno. */
export function planScope(value: unknown): PlanScope {
  const scope = value as PlanScope | undefined
  if (scope?.alcance === 'global') return { alcance: 'global' }
  if (scope?.alcance === 'propio' && scope.idPaciente) return { alcance: 'propio', idPaciente: scope.idPaciente }
  if (scope?.alcance === 'asignado' && scope.idEmpleado) return { alcance: 'asignado', idEmpleado: scope.idEmpleado }
  return { alcance: 'propio', idPaciente: '0' }
}
