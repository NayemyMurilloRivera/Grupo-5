import type { Module } from '../../types/module'
import * as api from './api'
import { toBudgetAction, toBudgetRows, toPayload, toRows } from './adapters'

const budgetOperation = async (values: Record<string, unknown>, token: string) => {
  const action = toBudgetAction(values)
  const response = await (action.kind === 'aceptar'
    ? api.acceptBudget({ token, params: { id: action.id }, body: action.body })
    : action.kind === 'nuevo'
      ? api.createBudget({ token, params: { id: action.id }, body: action.body })
      : api.updateReviewer({ token, params: { id: action.id }, body: action.body }))
  // La aceptación envuelve el presupuesto; las otras operaciones lo devuelven directamente.
  const result = response as { id_plan?: string; presupuesto?: { id_plan: string } }
  return { ...result, id_plan: result.presupuesto?.id_plan ?? result.id_plan }
}

export const views: Module[] = [
 {id:'planes',title:'Planes de tratamiento',caption:'Consulta y administración de planes.',path:'/planes-tratamiento',createPath:'/planes-tratamiento',action:'Nuevo plan',actionRoles:['ADMINISTRADOR','ODONTOLOGO'],successMessage:'Plan creado con su presupuesto pendiente',
  columns:[['codigo','Plan'],['paciente','Paciente'],['odontologo','Odontólogo'],['importe_vigente','Importe vigente'],['estado','Estado']],
  fields:[{key:'id_historia',label:'ID de historia',required:true},{key:'id_odontologo',label:'ID de odontólogo',required:true},{key:'detalles',label:'Tratamientos (ID x cantidad @ precio, separados por coma)',required:true},{key:'observaciones',label:'Observaciones'}],
  load: async (context) => toRows(await api.listPlans({ token: context.token })), create: (values, token) => api.createPlan({ token, body: toPayload(values) })},
 {id:'presupuestos',resultId:'id_plan',title:'Presupuestos',caption:'Importes y estados de las propuestas.',path:'/planes-tratamiento/:id',idLabel:'ID del plan',action:'Gestionar presupuesto',successMessage:'Operación registrada',
  columns:[['codigo','Presupuesto'],['plan','Plan'],['importe','Importe'],['estado','Estado'],['obligacion','Obligación']],
  fields:[{key:'accion',label:'Operación',type:'select',required:true,options:[{value:'aceptar',label:'Aceptar presupuesto (ID de presupuesto)'},{value:'nuevo',label:'Nuevo presupuesto (ID de plan)'},{value:'revisor',label:'Asignar o retirar revisor (ID de presupuesto)'}]},{key:'id',label:'ID de presupuesto o de plan',required:true},{key:'fecha_vencimiento',label:'Vencimiento de la obligación',type:'date'},{key:'id_usuario_revisor',label:'ID de usuario revisor (vacío para retirar)',roles:['ADMINISTRADOR']}],
  load: async (context) => toBudgetRows(await api.getPlan({ token: context.token, params: { id: context.resourceId } })), create: budgetOperation},
]
