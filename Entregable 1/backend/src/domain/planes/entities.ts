// Tipos del módulo planes: PLAN_TRATAMIENTO, DETALLE_PLAN, PRESUPUESTO y OBLIGACION.
// Los BIGINT y los NUMERIC viajan como texto para no perder precisión con number de JavaScript.

export type PlanStatus = 'propuesto' | 'en_curso' | 'finalizado' | 'cancelado'
export type BudgetStatus = 'pendiente' | 'aceptado' | 'rechazado' | 'sustituido'
export const planStatuses: readonly PlanStatus[] = ['propuesto', 'en_curso', 'finalizado', 'cancelado']

/** Alcance que deja authorizeRequest en res.locals.authorization. */
export interface PlanScope {
  alcance: 'global' | 'propio' | 'asignado'
  idPaciente?: string
  idEmpleado?: string
}

export interface DetailInput {
  id_tratamiento: string
  cantidad: string
  /** Si no se envía, se toma el precio_referencial vigente del catálogo al crear el detalle. */
  precio_acordado?: string
  observaciones: string | null
}

export interface CreatePlanInput {
  id_historia: string
  id_odontologo: string
  observaciones: string | null
  detalles: DetailInput[]
}

export interface UpdatePlanInput {
  id_odontologo?: string
  observaciones?: string | null
  estado?: PlanStatus
  detalles?: DetailInput[]
}

export interface AcceptBudgetInput { fecha_vencimiento: string | null }

export interface PlanFilters {
  id_historia?: string
  id_paciente?: string
  estado?: PlanStatus
  desde?: string
  hasta?: string
  pagina: number
  limite: number
}

export interface PlanSummary {
  id_plan: string
  codigo: string
  fecha_creacion: string
  estado: PlanStatus
  observaciones: string | null
  id_historia: string
  id_paciente: string
  paciente: string
  id_odontologo: string
  odontologo: string
  detalles: number
  importe_vigente: string | null
  estado_presupuesto: BudgetStatus | null
}

export interface PlanDetail {
  id_detalleplan: string
  orden: number
  id_tratamiento: string
  tratamiento: string
  cantidad: string
  precio_acordado: string
  subtotal: string
  estado: PlanStatus
  observaciones: string | null
}

export interface Budget {
  id_presupuesto: string
  codigo: string
  id_plan: string
  plan: string
  fecha_emision: string
  importe: string
  estado: BudgetStatus
  id_usuario_revisor: string | null
  revisor: string | null
  id_obligacion: string | null
}

export interface Plan extends Omit<PlanSummary, 'detalles' | 'importe_vigente' | 'estado_presupuesto'> {
  total_detalles: string
  detalles: PlanDetail[]
  presupuestos: Budget[]
}

export interface Obligation {
  id_obligacion: string
  codigo: string
  fecha_emision: string
  fecha_vencimiento: string | null
  importe: string
  id_presupuesto: string
  id_plan: string
  id_paciente: string
  paciente: string
  pagado: string
  saldo: string
  estado: 'pendiente' | 'pagada'
  abonos: Array<{ id_pago: string; fecha_hora: string; importe: string; metodo: string; referencia: string | null }>
}

export interface Page<T> { items: T[]; total: number; pagina: number; limite: number; total_paginas: number }

/** Transiciones permitidas del estado del plan. El paso a en_curso exige un presupuesto aceptado. */
export const planTransitions: Record<PlanStatus, readonly PlanStatus[]> = {
  propuesto: ['en_curso', 'cancelado'],
  en_curso: ['finalizado'],
  finalizado: [],
  cancelado: [],
}
