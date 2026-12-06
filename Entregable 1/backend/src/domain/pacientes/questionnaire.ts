export interface Questionnaire {
  version: 1 | 2
  habitos: { bruxismo: boolean; cepillados_por_dia: number }
  sintomas?: { sangrado_encias: boolean; sensibilidad: boolean }
  observaciones?: string
}
export interface UpdatedQuestionnaire {
  id_historia: string
  id_paciente: string
  cuestionario_complementario: Questionnaire
}
