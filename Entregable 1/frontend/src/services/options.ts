import { request } from './api'
import { responseRows } from './adapters'
import type { FieldOption, Row } from '../types/module'
export async function records(path:string,token:string):Promise<Row[]>{return responseRows(await request(path,{token}))}
export async function patientOptions(token:string):Promise<FieldOption[]>{return(await records('/pacientes?limite=100',token)).map(p=>({value:String(p.id_paciente),label:`${p.nombres} ${p.apellidos} · ${p.numero_documento}`}))}
export async function planOptions(token:string):Promise<FieldOption[]>{return(await records('/planes-tratamiento?limite=100',token)).map(p=>({value:String(p.id_plan),label:`${p.codigo} · ${p.paciente} · ${p.estado}`}))}
export async function planFormOptions(token:string){
 const identity=await request<{user:{role:string;idEmpleado?:string;name:string}}>('/auth/me',{token})
 const [patients,treatments]=await Promise.all([patientOptions(token),records('/tratamientos',token)])
 const dentists=identity.user.role==='ODONTOLOGO'?[{value:identity.user.idEmpleado!,label:identity.user.name}]:(await records('/odontologos',token)).map(d=>({value:String(d.id_empleado),label:String(d.nombres)+' '+String(d.apellidos)}))
 return{id_paciente:patients,id_odontologo:dentists,detalles:treatments.map(t=>({value:String(t.id_tratamiento),label:`${t.nombre} · S/ ${t.precio_referencial}`}))}
}
export async function budgetOptions(token:string){
 const plans=await records('/planes-tratamiento?limite=100',token)
 const full=await Promise.all(plans.map(p=>request<{id_plan:string;codigo:string;paciente:string;presupuestos:Row[]}>('/planes-tratamiento/'+p.id_plan,{token})))
 const choices=full.flatMap(p=>p.presupuestos.map(b=>({value:String(b.id_presupuesto),label:`${b.codigo} · ${p.paciente} · S/ ${b.importe} · ${b.estado}`,estado:b.estado})))
 const identity=await request<{user:{role:string}}>('/auth/me',{token})
 const users=identity.user.role==='ADMINISTRADOR'?(await records('/usuarios?limite=100',token)).filter(u=>u.id_empleado&&u.estado==='activo').map(u=>({value:String(u.id_usuario),label:String(u.nombre_acceso)})):[]
 return{'id:aceptar':choices.filter(b=>b.estado==='pendiente'),'id:nuevo':plans.filter(p=>p.estado==='propuesto'&&p.estado_presupuesto!=='aceptado').map(p=>({value:String(p.id_plan),label:`${p.codigo} · ${p.paciente}`})),'id:revisor':choices,id_usuario_revisor:users}
}
