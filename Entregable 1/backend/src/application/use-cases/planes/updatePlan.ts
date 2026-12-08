import { planTransitions, type UpdatePlanInput } from '../../../domain/planes/entities.js'
import { conflict, notFound } from '../../../domain/planes/errors.js'
import type { PlansRepository } from '../../ports/planes.repository.js'
import { resolveDetails } from './createPlan.js'

/**
 * Modifica el plan con la fila bloqueada (FOR UPDATE), el mismo bloqueo que usa acceptBudget.
 * - Los detalles solo cambian antes de aceptar un presupuesto; al cambiar, los presupuestos
 *   pendientes quedan sustituidos y se emite uno nuevo con el total recalculado.
 * - Estado: propuesto → en_curso (requiere presupuesto aceptado) | cancelado (sin obligación);
 *   en_curso → finalizado. Un plan finalizado o cancelado no se modifica.
 */
export function updatePlan(repo: PlansRepository, id: string, input: UpdatePlanInput) {
  return repo.transaction(async tx => {
    const plan = await tx.lockPlan(id)
    if (!plan) throw notFound('El plan de tratamiento no existe.')
    if (plan.estado === 'finalizado' || plan.estado === 'cancelado') throw conflict('PLAN_CERRADO', `El plan está ${plan.estado} y no admite cambios.`)

    if (input.detalles) {
      if (plan.tiene_aceptado) throw conflict('PLAN_ACEPTADO', 'El presupuesto ya fue aceptado: los detalles y precios no pueden cambiar.')
      const details = await resolveDetails(tx, input.detalles)
      await tx.deleteDetails(id)
      await tx.insertDetails(id, details)
      await tx.closePendingBudgets(id, 'sustituido')
      await tx.insertBudget(id, await tx.planTotal(id))
    }
    if (input.id_odontologo && !await tx.activeDentist(input.id_odontologo)) throw notFound('El odontólogo no existe o está inactivo.')
    if (input.estado && input.estado !== plan.estado) {
      if (!planTransitions[plan.estado].includes(input.estado)) throw conflict('TRANSICION_INVALIDA', `No se puede pasar de ${plan.estado} a ${input.estado}.`)
      if (input.estado === 'en_curso' && !plan.tiene_aceptado) throw conflict('SIN_PRESUPUESTO_ACEPTADO', 'El plan necesita un presupuesto aceptado para iniciar.')
      if (input.estado === 'cancelado') {
        if (plan.tiene_aceptado) throw conflict('PLAN_CON_OBLIGACION', 'El plan tiene un presupuesto aceptado y una obligación: no se anula borrando ni cancelando.')
        await tx.closePendingBudgets(id, 'rechazado')
      }
      await tx.syncDetailStatus(id, input.estado)
    }
    await tx.updatePlan(id, { id_odontologo: input.id_odontologo, observaciones: input.observaciones, estado: input.estado })
    return (await tx.getPlan(id))!
  })
}
