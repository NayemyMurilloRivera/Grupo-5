import { conflict, notFound } from '../../../domain/planes/errors.js'
import type { PlansRepository } from '../../ports/planes.repository.js'

/**
 * Nueva propuesta calculada sobre los detalles vigentes. Solo puede haber una pendiente:
 * las anteriores pasan a sustituido. Las versiones aceptadas no se tocan.
 */
export function createBudget(repo: PlansRepository, idPlan: string) {
  return repo.transaction(async tx => {
    const plan = await tx.lockPlan(idPlan)
    if (!plan) throw notFound('El plan de tratamiento no existe.')
    if (plan.tiene_aceptado) throw conflict('PRESUPUESTO_YA_ACEPTADO', 'El plan ya tiene un presupuesto aceptado.')
    if (plan.estado !== 'propuesto') throw conflict('PLAN_CERRADO', `El plan está ${plan.estado} y no admite presupuestos nuevos.`)
    await tx.closePendingBudgets(idPlan, 'sustituido')
    const id = await tx.insertBudget(idPlan, await tx.planTotal(idPlan))
    return (await tx.getBudget(id))!
  })
}
