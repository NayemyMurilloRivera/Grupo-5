import type { AcceptBudgetInput } from '../../../domain/planes/entities.js'
import { conflict, notFound } from '../../../domain/planes/errors.js'
import type { PlansRepository } from '../../ports/planes.repository.js'

/**
 * Aceptación atómica. Orden de bloqueo: primero el plan (igual que updatePlan y createBudget),
 * luego el presupuesto. Dos aceptaciones simultáneas se serializan: la segunda encuentra el
 * presupuesto ya aceptado y recibe 409. Los índices únicos uq_presupuesto_aceptado y
 * uq_obligacion_presupuesto son la última defensa en la base.
 */
export function acceptBudget(repo: PlansRepository, idPresupuesto: string, input: AcceptBudgetInput) {
  return repo.transaction(async tx => {
    const idPlan = await tx.planOfBudget(idPresupuesto)
    if (!idPlan) throw notFound('El presupuesto no existe.')
    const plan = await tx.lockPlan(idPlan)
    const budget = await tx.lockBudget(idPresupuesto)
    if (!plan || !budget) throw notFound('El presupuesto no existe.')
    if (budget.estado === 'aceptado' || plan.tiene_aceptado) throw conflict('PRESUPUESTO_YA_ACEPTADO', 'El plan ya tiene un presupuesto aceptado con su obligación.')
    if (budget.estado !== 'pendiente') throw conflict('PRESUPUESTO_NO_VIGENTE', `El presupuesto está ${budget.estado} y ya no puede aceptarse.`)
    if (plan.estado !== 'propuesto') throw conflict('PLAN_CERRADO', `El plan está ${plan.estado}.`)
    // La propuesta debe seguir coincidiendo con los detalles actuales (sin confiar en importes del cliente).
    if (await tx.planTotal(idPlan) !== budget.importe) throw conflict('PRESUPUESTO_DESFASADO', 'Los detalles del plan cambiaron: genere un presupuesto nuevo.')
    if (Number(budget.importe) <= 0) throw conflict('IMPORTE_CERO', 'Un presupuesto de importe cero no genera obligación.')

    await tx.setBudgetStatus(idPresupuesto, 'aceptado')
    await tx.closePendingBudgets(idPlan, 'rechazado', idPresupuesto)
    const idObligacion = await tx.insertObligation({ id_presupuesto: idPresupuesto, importe: budget.importe, fecha_vencimiento: input.fecha_vencimiento })
    return { presupuesto: (await tx.getBudget(idPresupuesto))!, id_obligacion: idObligacion, codigo_obligacion: 'OBL-' + idObligacion }
  })
}
