export class PlanError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409, readonly code: string, message: string) {
    super(message)
    this.name = 'PlanError'
  }
}

export const invalid = (message: string) => new PlanError(400, 'ENTRADA_INVALIDA', message)
export const forbidden = () => new PlanError(403, 'PROHIBIDO', 'No tiene permiso para esta operación.')
export const notFound = (message: string) => new PlanError(404, 'NO_ENCONTRADO', message)
export const conflict = (code: string, message: string) => new PlanError(409, code, message)

/**
 * Traduce un PlanError o un error de PostgreSQL conocido. Los mensajes no exponen nombres
 * internos de tablas o restricciones; el resto de errores sigue al manejador común (500).
 */
export function knownPlanError(error: unknown): PlanError | undefined {
  if (error instanceof PlanError) return error
  const e = error as { code?: string; constraint?: string } | null
  if (!e || typeof e.code !== 'string') return undefined
  if (e.code === '23505' && (e.constraint === 'uq_presupuesto_aceptado' || e.constraint === 'uq_obligacion_presupuesto')) {
    return conflict('PRESUPUESTO_YA_ACEPTADO', 'El plan ya tiene un presupuesto aceptado con su obligación.')
  }
  if (e.code === '23505' && e.constraint === 'uq_detalle_plan_orden') return conflict('ORDEN_DUPLICADO', 'El orden de los detalles se repite.')
  if (e.code === '23503') return notFound('Una de las referencias indicadas no existe.')
  if (e.code === '23514' || e.code === '22003') return invalid('Los datos no cumplen las restricciones del plan (cantidades, precios o importes).')
  return undefined
}
