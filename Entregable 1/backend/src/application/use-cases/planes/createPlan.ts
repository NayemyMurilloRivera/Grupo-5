import type { CreatePlanInput, DetailInput } from '../../../domain/planes/entities.js'
import { notFound } from '../../../domain/planes/errors.js'
import type { NewDetail, PlanTx, PlansRepository } from '../../ports/planes.repository.js'

/**
 * Comprueba que todos los tratamientos existan y fija el precio acordado de cada detalle:
 * el enviado o, si falta, el precio_referencial del catálogo en este momento. Después, un
 * cambio del catálogo no altera el precio ya acordado en DETALLE_PLAN.
 */
export async function resolveDetails(tx: PlanTx, details: DetailInput[]): Promise<NewDetail[]> {
  const prices = await tx.treatmentPrices([...new Set(details.map(detail => detail.id_tratamiento))])
  return details.map(detail => {
    const catalog = prices.get(detail.id_tratamiento)
    if (catalog === undefined) throw notFound(`El tratamiento ${detail.id_tratamiento} no existe.`)
    return { id_tratamiento: detail.id_tratamiento, cantidad: detail.cantidad,
      precio_acordado: detail.precio_acordado ?? catalog, observaciones: detail.observaciones }
  })
}

/**
 * Alta compuesta en una transacción: PLAN_TRATAMIENTO + DETALLE_PLAN (mínimo uno) +
 * PRESUPUESTO pendiente con el importe calculado por el servidor. Si algo falla, nada queda guardado.
 */
export function createPlan(repo: PlansRepository, input: CreatePlanInput) {
  return repo.transaction(async tx => {
    if (!await tx.historyExists(input.id_historia)) throw notFound('La historia clínica no existe.')
    if (!await tx.activeDentist(input.id_odontologo)) throw notFound('El odontólogo no existe o está inactivo.')
    const details = await resolveDetails(tx, input.detalles)
    const idPlan = await tx.insertPlan({ id_historia: input.id_historia, id_odontologo: input.id_odontologo, observaciones: input.observaciones })
    await tx.insertDetails(idPlan, details)
    await tx.insertBudget(idPlan, await tx.planTotal(idPlan))
    return (await tx.getPlan(idPlan))!
  })
}
