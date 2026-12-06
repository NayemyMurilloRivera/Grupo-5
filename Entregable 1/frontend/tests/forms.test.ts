import assert from 'node:assert/strict'
import test from 'node:test'
import {toPayload as patientPayload} from '../src/modules/pacientes/adapters'
import {toPayload as paymentPayload} from '../src/modules/pagos/adapters'
import {createPatientInput} from '../../backend/src/interfaces/http/validators/pacientes.validator'
import {paymentInput} from '../../backend/src/interfaces/http/validators/pagos.validator'

test('el formulario de paciente genera un agregado válido con contacto y antecedente',()=>{
 const body=patientPayload({tipo_documento:'DNI',numero_documento:'99887766',nombres:'Prueba',apellidos:'Local',telefono:'900000001',contacto_nombre:'Familiar',contacto_parentesco:'Hermana',contacto_telefono:'900000002',antecedente_tipo:'General',antecedente_descripcion:'Dato ficticio'})
 const input=createPatientInput(body);assert.equal(input.contactos.length,1);assert.equal(input.antecedentes.length,1);assert.equal(Object.hasOwn(body,'contacto_nombre'),false)
 assert.throws(()=>patientPayload({contacto_nombre:'Incompleto'}))
})
test('los campos normales de boleta y factura respetan el contrato HTTP',()=>{
 const base={id_obligacion:'1',id_metodopago:'1',importe:'10.00',receptor:'Receptor',documento_receptor:'99887766',comprobante_tipo:'boleta'}
 const receipt=paymentInput(paymentPayload(base));assert.equal(receipt.documento?.tipo,'boleta')
 const invoice=paymentInput(paymentPayload({...base,comprobante_tipo:'factura',documento_receptor:'20999999991'}));assert.equal(invoice.documento?.tipo,'factura')
 assert.throws(()=>paymentPayload({...base,receptor:''}))
})

test('el formulario de cuestionario conserva las dos versiones del documento JSONB', async () => {
  const { toQuestionnairePayload } = await import('../src/modules/pacientes/adapters.ts')
  const { questionnaireInput } = await import('../../backend/src/interfaces/http/validators/pacientes.validator.ts')
  for (const version of ['1', '2']) {
    const values = { version, bruxismo: 'true', cepillados_por_dia: '2', sangrado_encias: 'false', sensibilidad: 'true' }
    const body = toQuestionnairePayload(values)
    assert.deepEqual(questionnaireInput(body), body)
    assert.equal(body.habitos.bruxismo, true)
  }
  assert.throws(() => toQuestionnairePayload({ version: '2', bruxismo: 'true', cepillados_por_dia: '2' }))
})
