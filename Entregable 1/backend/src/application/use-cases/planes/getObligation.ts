import { notFound } from '../../../domain/planes/errors.js'
import type { PlansRepository } from '../../ports/planes.repository.js'

/** El saldo se calcula al consultar (importe − abonos); no se almacena de forma redundante. */
export async function getObligation(repo: PlansRepository, id: string) {
  const obligation = await repo.getObligation(id)
  if (!obligation) throw notFound('La obligación no existe.')
  return obligation
}
