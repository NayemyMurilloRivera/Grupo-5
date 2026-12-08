import type { Budget, BudgetStatus, Obligation, Page, Plan, PlanFilters, PlanScope, PlanStatus, PlanSummary } from '../../domain/planes/entities.js'

/** Detalle listo para insertar: el precio ya fue resuelto (acordado o tomado del catálogo). */
export interface NewDetail { id_tratamiento: string; cantidad: string; precio_acordado: string; observaciones: string | null }

export interface LockedPlan { id_plan: string; estado: PlanStatus; tiene_aceptado: boolean }
export interface LockedBudget { id_presupuesto: string; id_plan: string; estado: BudgetStatus; importe: string }

/**
 * Operaciones que comparten un único cliente desde BEGIN hasta COMMIT o ROLLBACK.
 * lockPlan y lockBudget usan SELECT ... FOR UPDATE: los comandos que cambian detalles
 * y los que aceptan presupuestos se serializan sobre la misma fila de PLAN_TRATAMIENTO.
 */
export interface PlanTx {
  historyExists(id: string): Promise<boolean>
  activeDentist(id: string): Promise<boolean>
  /** precio_referencial vigente de cada tratamiento existente, indexado por id. */
  treatmentPrices(ids: string[]): Promise<Map<string, string>>
  insertPlan(input: { id_historia: string; id_odontologo: string; observaciones: string | null }): Promise<string>
  insertDetails(idPlan: string, details: NewDetail[]): Promise<void>
  deleteDetails(idPlan: string): Promise<void>
  lockPlan(id: string): Promise<LockedPlan | null>
  updatePlan(id: string, changes: { id_odontologo?: string; observaciones?: string | null; estado?: PlanStatus }): Promise<void>
  /** Copia el estado del plan a sus detalles no cancelados. */
  syncDetailStatus(idPlan: string, estado: PlanStatus): Promise<void>
  /** Total calculado en el servidor: SUM(ROUND(cantidad * precio_acordado, 2)) de los detalles vigentes. */
  planTotal(idPlan: string): Promise<string>
  /** Cambia a `estado` los presupuestos pendientes del plan, salvo `exceptId`. */
  closePendingBudgets(idPlan: string, estado: 'sustituido' | 'rechazado', exceptId?: string): Promise<void>
  insertBudget(idPlan: string, importe: string): Promise<string>
  planOfBudget(idPresupuesto: string): Promise<string | null>
  lockBudget(id: string): Promise<LockedBudget | null>
  setBudgetStatus(id: string, estado: BudgetStatus): Promise<void>
  insertObligation(input: { id_presupuesto: string; importe: string; fecha_vencimiento: string | null }): Promise<string>
  internalActiveUser(id: string): Promise<boolean>
  setReviewer(idPresupuesto: string, idUsuario: string | null): Promise<void>
  getPlan(id: string): Promise<Plan | null>
  getBudget(id: string): Promise<Budget | null>
}

export interface PlansRepository {
  transaction<T>(work: (tx: PlanTx) => Promise<T>): Promise<T>
  listPlans(filters: PlanFilters, scope: PlanScope): Promise<Page<PlanSummary>>
  getPlan(id: string): Promise<Plan | null>
  getObligation(id: string): Promise<Obligation | null>
}
