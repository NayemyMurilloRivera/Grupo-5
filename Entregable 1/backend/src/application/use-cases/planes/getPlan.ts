import { notFound } from '../../../domain/planes/errors.js'
import type { PlansRepository } from '../../ports/planes.repository.js'

/** La titularidad o asignación ya la verificó authorizeRequest antes de llegar aquí. */
export async function getPlan(repo: PlansRepository, id: string) {
  const plan = await repo.getPlan(id)
  if (!plan) throw notFound('El plan de tratamiento no existe.')
  return plan
}
