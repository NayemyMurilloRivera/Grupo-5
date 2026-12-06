import type { RequestHandler } from 'express'
import { pool } from '../../../infrastructure/database/sql/connection.js'
import type { AuthContext } from '../../../domain/seguridad/entities.js'
const tables = ['PACIENTE','HISTORIA_CLINICA','CONTACTO','ANTECEDENTE','EMPLEADO','ODONTOLOGO','PERSONAL_APOYO','TRATAMIENTO','ROL','PERMISO','ROL_PERMISO','USUARIO','PLAN_TRATAMIENTO','DETALLE_PLAN','PRESUPUESTO','OBLIGACION','PAGO','METODO_PAGO','BOLETA','FACTURA']
export const databaseOverview: RequestHandler = async (req,res,next) => {
 res.set('Cache-Control','no-store')
 const auth=res.locals.auth as AuthContext|undefined
 if(auth?.role!=='ADMINISTRADOR'||!auth.idEmpleado){res.status(403).json({error:{codigo:'ACCESO_DENEGADO',mensaje:'Consulta reservada a administración.',detalles:[]}});return}
 const selected=req.query.tabla??'PACIENTE'
 if(typeof selected!=='string'||!tables.includes(selected)){res.status(400).json({error:{codigo:'TABLA_INVALIDA',mensaje:'Seleccione una tabla del sistema.',detalles:[]}});return}
 try {
  const counts=await pool.query(tables.map(name=>`SELECT '${name}' AS tabla, count(*)::int AS registros FROM sis_god."${name}"`).join(' UNION ALL '))
  const sample=await pool.query(`SELECT COALESCE(jsonb_agg((SELECT jsonb_object_agg(key,value) FROM jsonb_each_text(to_jsonb(t)-'credencial_acceso'))),'[]'::jsonb) AS items FROM (SELECT * FROM sis_god."${selected}" ORDER BY 1 DESC LIMIT 10) t`)
  res.json({motor:'PostgreSQL',alojamiento:process.env.PGHOST?.includes('supabase')?'Supabase':'PostgreSQL',esquema:'sis_god',tablas:counts.rows,seleccion:selected,items:sample.rows[0].items})
 }catch(error){next(error)}
}
