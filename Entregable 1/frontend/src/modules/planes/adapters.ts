import { responseRows } from '../../services/adapters'
import type { Row } from '../../types/module'

export const toRows = responseRows

/**
 * Convierte el texto del formulario en la lista de detalles del contrato HTTP. Acepta JSON
 * ([{"id_tratamiento":"1","cantidad":"2"}]) o una forma corta separada por comas o líneas:
 *   «ID», «ID x CANTIDAD» o «ID x CANTIDAD @ PRECIO».  Ejemplo: «1 x 2, 3, 4 x 1 @ 80,50».
 * Una coma seguida de un dígito es decimal; para separar use «, » (coma y espacio), «;» o un salto de línea.
 * El importe total no se envía: lo calcula el servidor.
 */
export function parseDetails(value: unknown): Array<Record<string, string>> {
  const text = String(value ?? '').trim()
  if (!text) throw new Error('Indique al menos un tratamiento del plan.')
  if (text.startsWith('[')) return JSON.parse(text)
  return text.split(/[;\n]+|,(?!\d)/).map(part => part.trim()).filter(Boolean).map(part => {
    const match = /^(\d+)\s*(?:[xX*]\s*(\d+(?:[.,]\d{1,3})?))?\s*(?:@\s*(\d+(?:[.,]\d{1,2})?))?$/.exec(part)
    if (!match) throw new Error(`Detalle no reconocido: «${part}». Use ID, ID x CANTIDAD o ID x CANTIDAD @ PRECIO.`)
    const detail: Record<string, string> = { id_tratamiento: match[1], cantidad: (match[2] ?? '1').replace(',', '.') }
    if (match[3]) detail.precio_acordado = match[3].replace(',', '.')
    return detail
  })
}

export function toPayload(values: Record<string, unknown>) {
  const body: Record<string, unknown> = {
    id_historia: String(values.id_historia ?? '').trim(),
    id_odontologo: String(values.id_odontologo ?? '').trim(),
    detalles: parseDetails(values.detalles),
  }
  const observaciones = String(values.observaciones ?? '').trim()
  if (observaciones) body.observaciones = observaciones
  return body
}

/** La vista Presupuestos consulta un plan y muestra sus propuestas como filas. */
export function toBudgetRows(response: unknown): Row[] {
  const plan = response as { presupuestos?: Row[]; paciente?: string } | null
  if (!plan || !Array.isArray(plan.presupuestos)) return []
  return plan.presupuestos.map(budget => ({
    ...budget,
    paciente: plan.paciente,
    obligacion: budget.id_obligacion ? 'OBL-' + budget.id_obligacion : '—',
    revisor: budget.revisor ?? '—',
  }))
}

export type BudgetAction = { kind: 'aceptar'; id: string; body: Record<string, unknown> }
  | { kind: 'nuevo'; id: string; body: Record<string, unknown> }
  | { kind: 'revisor'; id: string; body: Record<string, unknown> }

/** Un solo formulario para las tres operaciones sobre presupuestos. */
export function toBudgetAction(values: Record<string, unknown>): BudgetAction {
  const kind = String(values.accion ?? '')
  const id = String(values.id ?? '').trim()
  if (!/^[1-9]\d*$/.test(id)) throw new Error('Indique un identificador numérico válido.')
  if (kind === 'aceptar') {
    const due = String(values.fecha_vencimiento ?? '').trim()
    return { kind, id, body: due ? { fecha_vencimiento: due } : {} }
  }
  if (kind === 'nuevo') return { kind, id, body: {} }
  if (kind === 'revisor') {
    const reviewer = String(values.id_usuario_revisor ?? '').trim()
    return { kind, id, body: { id_usuario_revisor: reviewer || null } }
  }
  throw new Error('Seleccione la operación del presupuesto.')
}
