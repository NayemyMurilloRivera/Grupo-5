import type { PatientRepository } from '../../ports/pacientes.repository.js'
import type { Questionnaire } from '../../../domain/pacientes/questionnaire.js'
import type { PatientScope } from '../../../domain/pacientes/entities.js'
import { historyNotFound } from '../../../domain/pacientes/errors.js'

export async function updateQuestionnaire(repo: Pick<PatientRepository, 'updateQuestionnaire'>,
  historyId: string, input: Questionnaire, scope: PatientScope) {
  const result = await repo.updateQuestionnaire(historyId, input, scope)
  if (!result) throw historyNotFound()
  return result
}
