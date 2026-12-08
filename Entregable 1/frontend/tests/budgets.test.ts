import test from 'node:test'
import assert from 'node:assert/strict'
import { views } from '../src/modules/planes/views.ts'

test('las tres acciones de presupuesto identifican el plan que debe recargarse', async () => {
  const view = views.find(view => view.id === 'presupuestos')!
  const original = globalThis.fetch
  const planId = '9007199254740993'
  try {
    for (const action of ['aceptar', 'nuevo', 'revisor']) {
      const id = action === 'nuevo' ? planId : '51'
      let requested = ''
      globalThis.fetch = async (url, options) => {
        requested = String(url)
        assert.equal(options?.method, action === 'revisor' ? 'PATCH' : 'POST')
        const budget = { id_presupuesto: '51', id_plan: planId, estado: action === 'aceptar' ? 'aceptado' : 'pendiente' }
        return Response.json(action === 'aceptar' ? { presupuesto: budget, id_obligacion: '61' } : budget)
      }
      const result = await view.create!({ accion: action, id, id_usuario_revisor: '' }, 'sesion-de-ensayo') as Record<string, unknown>
      assert.equal(result[view.resultId!], planId)
      assert.ok(requested.endsWith(action === 'aceptar' ? '/presupuestos/51/aceptacion' :
        action === 'nuevo' ? '/planes-tratamiento/' + planId + '/presupuestos' : '/presupuestos/51/revisor'))
    }
  } finally { globalThis.fetch = original }
})
