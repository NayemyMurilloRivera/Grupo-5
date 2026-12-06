import type { Role } from './session'
export type Row = Record<string, unknown>
export interface FieldOption { value: string; label: string }
export interface Field { key: string; label: string; type?: string; required?: boolean; options?: FieldOption[]; roles?: Role[] }
export interface LoadContext { token: string; role: Role; resourceId: string }
export interface Module {
 actionRoles?:Role[]
 successMessage?:string
 id: string; title: string; caption: string; path: string; createPath?: string; idLabel?: string; action?: string
 columns: [string, string][]; fields?: Field[]; resultId?: string
 loadOptions?: (token: string) => Promise<Record<string, FieldOption[]>>
 load: (context: LoadContext) => Promise<Row[]>
 create?: (values: Record<string, unknown>, token: string) => Promise<unknown>
 download?: (token: string) => Promise<void>
}
