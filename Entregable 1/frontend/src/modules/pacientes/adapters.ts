import { responseRows, parseJsonFields } from '../../services/adapters'

export function toRows(response: unknown) {
  return responseRows(response).map(row => typeof row.nombres === 'string' && typeof row.apellidos === 'string'
    ? { ...row, nombre: `${row.nombres} ${row.apellidos}`, documento: `${row.tipo_documento} ${row.numero_documento}` }
    : row)
}

export function toPayload(values: Record<string, unknown>) {
  const body = parseJsonFields(values, [])
  const contact = { nombre: String(body.contacto_nombre??'').trim(), parentesco: String(body.contacto_parentesco??'').trim(), telefono: String(body.contacto_telefono??'').trim() }
  for(const key of ['contacto_nombre','contacto_parentesco','contacto_telefono'])delete body[key]
  if(Object.values(contact).some(Boolean)) { if(!Object.values(contact).every(Boolean))throw new Error('Complete nombre, parentesco y teléfono del contacto.');body.contactos=[contact] }
  const antecedent={tipo:String(body.antecedente_tipo??'').trim(),descripcion:String(body.antecedente_descripcion??'').trim()}
  delete body.antecedente_tipo;delete body.antecedente_descripcion
  if(Object.values(antecedent).some(Boolean)){if(!Object.values(antecedent).every(Boolean))throw new Error('Complete el tipo y la descripción del antecedente.');body.antecedentes=[antecedent]}
  return body
}

export function toHistoryRows(response: unknown) {
  return responseRows(response).map(row => ({ ...row, cantidad_antecedentes: Array.isArray(row.antecedentes) ? row.antecedentes.length : 0 }))
}

export function toQuestionnairePayload(values: Record<string, unknown>) {
  const version = Number(values.version)
  if (version !== 1 && version !== 2) throw new Error('Seleccione una versión válida.')
  const boolean = (key: string) => {
    if (values[key] !== 'true' && values[key] !== 'false') throw new Error('Complete los campos del cuestionario seleccionado.')
    return values[key] === 'true'
  }
  const brushings = Number(values.cepillados_por_dia)
  if (values.cepillados_por_dia === '' || !Number.isInteger(brushings) || brushings < 0 || brushings > 10) {
    throw new Error('Indique cepillados por día entre 0 y 10.')
  }
  return { version, habitos: { bruxismo: boolean('bruxismo'), cepillados_por_dia: brushings },
    ...(version === 2 ? { sintomas: { sangrado_encias: boolean('sangrado_encias'), sensibilidad: boolean('sensibilidad') } } : {}),
    ...(String(values.observaciones ?? '').trim() ? { observaciones: String(values.observaciones).trim() } : {}) }
}
