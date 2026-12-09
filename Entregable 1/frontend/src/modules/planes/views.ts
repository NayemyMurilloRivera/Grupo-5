import { planFormOptions, planOptions, budgetOptions } from '../../services/options'
import { getHistory } from '../pacientes/api'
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
  loadOptions:planFormOptions,fields:[{key:'id_paciente',label:'Paciente',type:'select',required:true},{key:'id_odontologo',label:'Odontólogo responsable',type:'select',required:true},{key:'detalles',label:'Tratamientos',type:'treatments',required:true},{key:'observaciones',label:'Observaciones'}],
  load: async (context) => toRows(await api.listPlans({ token: context.token })), create: async(values,token)=>{const history=await getHistory({token,params:{id:String(values.id_paciente)}}) as {id_historia:string};return api.createPlan({token,body:toPayload({...values,id_historia:history.id_historia})})}},
 {id:'presupuestos',actionRoles:['ADMINISTRADOR','ODONTOLOGO','PACIENTE'],loadResources:planOptions,loadOptions:budgetOptions,resultId:'id_plan',title:'Presupuestos',caption:'Importes y estados de las propuestas.',path:'/planes-tratamiento/:id',idLabel:'Plan de tratamiento',action:'Gestionar presupuesto',successMessage:'Operación registrada',
  columns:[['codigo','Presupuesto'],['plan','Plan'],['importe','Importe'],['estado','Estado'],['obligacion','Obligación']],
  fields:[{key:'accion',label:'Operación',type:'select',required:true,options:[{value:'aceptar',label:'Aceptar presupuesto'},{value:'nuevo',label:'Nueva propuesta',roles:['ADMINISTRADOR','ODONTOLOGO']},{value:'revisor',label:'Asignar o retirar revisor',roles:['ADMINISTRADOR']}]},{key:'id',label:'Presupuesto o plan',type:'select',optionsBy:'accion',required:true},{key:'fecha_vencimiento',label:'Vencimiento de la obligación',type:'date',when:{key:'accion',value:'aceptar'}},{key:'id_usuario_revisor',label:'Revisor (sin selección para retirar)',type:'select',roles:['ADMINISTRADOR'],when:{key:'accion',value:'revisor'}}],
  load: async (context) => toBudgetRows(await api.getPlan({ token: context.token, params: { id: context.resourceId } })), create: budgetOperation},
]
