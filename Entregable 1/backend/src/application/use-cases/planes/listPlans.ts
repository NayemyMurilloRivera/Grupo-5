import type { PlanFilters, PlanScope } from '../../../domain/planes/entities.js'
import type { PlansRepository } from '../../ports/planes.repository.js'

/** El alcance limita filas, conteo y paginación: paciente → sus planes; odontólogo → los asignados. */
export function listPlans(repo: PlansRepository, filters: PlanFilters, scope: PlanScope) {
  return repo.listPlans(filters, scope)
}
