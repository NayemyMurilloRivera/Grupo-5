import { notFound } from '../../../domain/planes/errors.js'
import type { PlansRepository } from '../../ports/planes.repository.js'

/**
 * Asigna o retira (null) el revisor opcional del presupuesto. Debe ser una cuenta interna
 * (de empleado) activa. No reemplaza al odontólogo responsable ni cambia el importe; por eso
 * se permite en cualquier estado. Si la cuenta se elimina, la FK deja el campo en NULL.
 */
export function updateReviewer(repo: PlansRepository, idPresupuesto: string, idUsuario: string | null) {
  return repo.transaction(async tx => {
    if (!await tx.lockBudget(idPresupuesto)) throw notFound('El presupuesto no existe.')
    if (idUsuario && !await tx.internalActiveUser(idUsuario)) throw notFound('El revisor debe ser una cuenta interna activa.')
    await tx.setReviewer(idPresupuesto, idUsuario)
    return (await tx.getBudget(idPresupuesto))!
  })
}
