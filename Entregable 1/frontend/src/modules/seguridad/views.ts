import { records } from '../../services/options'
import type { Module } from '../../types/module'
import * as api from './api'
import { toRows, toPayload, toRoleRows } from './adapters'

export const views: Module[] = [
  {
    id: 'usuarios',
    title: 'Usuarios',
    caption: 'Cuentas de acceso y estado de los usuarios.',
    path: '/usuarios',
    createPath: '/usuarios',
    action: 'Nuevo usuario',
    actionRoles:['ADMINISTRADOR'],
    loadOptions:async token=>{const[roles,employees,patients,users]=await Promise.all([records('/roles',token),records('/empleados?limite=100',token),records('/pacientes?limite=100',token),records('/usuarios?limite=100',token)]);return {id_rol:roles.map(r=>({value:String(r.id_rol),label:String(r.nombre)})),id_empleado:employees.filter(e=>!users.some(u=>String(u.id_empleado)===String(e.id_empleado))).map(e=>({value:String(e.id_empleado),label:String(e.nombres)+' '+String(e.apellidos)})),id_paciente:patients.filter(p=>!users.some(u=>String(u.id_paciente)===String(p.id_paciente))).map(p=>({value:String(p.id_paciente),label:String(p.nombres)+' '+String(p.apellidos)}))}},
    columns: [['nombre_acceso', 'Usuario'], ['titular', 'Titular'], ['correo', 'Correo'], ['rol', 'Rol'], ['estado', 'Estado']],
    fields: [
      { key: 'nombre_acceso', label: 'Usuario', required: true },
      { key: 'correo', label: 'Correo', type: 'email', required: true },
      { key: 'password', label: 'Contraseña (mínimo 12 caracteres)', type: 'password', required: true },
      { key: 'id_rol', label: 'Rol', type:'select', required: true },
      { key: 'id_empleado', label: 'Empleado (cuenta interna)', type:'select' },
      { key: 'id_paciente', label: 'Paciente (cuenta de paciente)', type:'select' },
    ],
    load: async ({ token }) => toRows(await api.listUsers({ token })),
    create: (values, token) => api.createUser({ token, body: toPayload(values) }),
  },
  {
    id: 'roles',
    title: 'Roles y permisos',
    caption: 'Roles y permisos asociados a cada rol.',
    path: '/roles',
    columns: [['id_rol', 'ID de rol'], ['nombre', 'Rol'], ['cantidad_permisos', 'Permisos asociados']],
    load: async ({ token }) => toRoleRows(await api.listRoles({ token })),
  },
]
