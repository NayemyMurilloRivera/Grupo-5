import type { Request, RequestHandler, Response } from 'express'
import type { PlansRepository } from '../../../application/ports/planes.repository.js'
import { acceptBudget as accept } from '../../../application/use-cases/planes/acceptBudget.js'
import { createBudget as newBudget } from '../../../application/use-cases/planes/createBudget.js'
import { createPlan as create } from '../../../application/use-cases/planes/createPlan.js'
import { getObligation as obligation } from '../../../application/use-cases/planes/getObligation.js'
import { getPlan as get } from '../../../application/use-cases/planes/getPlan.js'
import { listPlans as list } from '../../../application/use-cases/planes/listPlans.js'
import { updatePlan as update } from '../../../application/use-cases/planes/updatePlan.js'
import { updateReviewer as reviewer } from '../../../application/use-cases/planes/updateReviewer.js'
import { knownPlanError } from '../../../domain/planes/errors.js'
import { plansRepository } from '../../../infrastructure/database/sql/repositories/planes.repository.js'
import { acceptBudgetInput, createBudgetInput, createPlanInput, listPlansInput, planScope, requiredId, reviewerInput, updatePlanInput } from '../validators/planes.validator.js'

export function sendPlanError(error: unknown, res: Response): boolean {
  const known = knownPlanError(error)
  if (!known) return false
  res.set('Cache-Control', 'no-store').status(known.status).json({ error: { codigo: known.code, mensaje: known.message, detalles: [] } })
  return true
}

function handle(status: number, work: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return async (req, res, next) => {
    try {
      const result = await work(req, res)
      res.set('Cache-Control', 'no-store').status(status).json(result)
    } catch (error) {
      if (!sendPlanError(error, res)) next(error)
    }
  }
}

export function planesController(repo: PlansRepository) {
  return {
    createPlan: handle(201, async req => create(repo, createPlanInput(req.body))),
    listPlans: handle(200, async (req, res) => list(repo, listPlansInput(req.query), planScope(res.locals.authorization))),
    getPlan: handle(200, async req => get(repo, requiredId(req.params.id))),
    updatePlan: handle(200, async req => update(repo, requiredId(req.params.id), updatePlanInput(req.body))),
    createBudget: handle(201, async req => { createBudgetInput(req.body); return newBudget(repo, requiredId(req.params.id)) }),
    acceptBudget: handle(201, async req => accept(repo, requiredId(req.params.id), acceptBudgetInput(req.body))),
    getObligation: handle(200, async req => obligation(repo, requiredId(req.params.id))),
    updateReviewer: handle(200, async req => reviewer(repo, requiredId(req.params.id), reviewerInput(req.body))),
  }
}

export const { createPlan, listPlans, getPlan, updatePlan, createBudget, acceptBudget, getObligation, updateReviewer } = planesController(plansRepository)
