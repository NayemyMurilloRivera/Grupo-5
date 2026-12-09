import type { Role } from './session'
export type Row = Record<string, unknown>
export interface FieldOption { value:string;label:string;roles?:Role[] }
export interface Field { key:string;label:string;type?:string;required?:boolean;options?:FieldOption[];roles?:Role[];when?:{key:string;value:string};optionsBy?:string }
export interface LoadContext { token:string;role:Role;resourceId:string;filters?:Record<string,string> }
export interface Module {
 actionRoles?:Role[];successMessage?:string
 id:string;title:string;caption:string;path:string;createPath?:string;idLabel?:string;action?:string
 columns:[string,string][];fields?:Field[];resultId?:string;filters?:Field[]
 loadResources?:(token:string)=>Promise<FieldOption[]>
 loadOptions?:(token:string)=>Promise<Record<string,FieldOption[]>>
 load:(context:LoadContext)=>Promise<Row[]>
 create?:(values:Record<string,unknown>,token:string)=>Promise<unknown>
 download?:(token:string,filters?:Record<string,string>)=>Promise<void>
}
