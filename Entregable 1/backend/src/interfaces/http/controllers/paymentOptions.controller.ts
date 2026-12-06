import type { RequestHandler } from 'express'
import { pool } from '../../../infrastructure/database/sql/connection.js'
import type { AuthContext } from '../../../domain/seguridad/entities.js'
export const paymentOptions: RequestHandler = async (_req,res,next) => {
 res.set('Cache-Control','no-store');const auth=res.locals.auth as AuthContext|undefined
 if(!auth?.idEmpleado||auth.idPaciente||!auth.permisos.some(p=>p.recurso==='pagos'&&p.accion==='crear'&&p.alcance==='global')){res.status(403).json({error:{codigo:'ACCESO_DENEGADO',mensaje:'No tiene permiso para registrar pagos.',detalles:[]}});return}
 try{
  const debts=await pool.query(`SELECT o.id_obligacion::text AS value,concat(p.nombres,' ',p.apellidos,' | Obligación ',o.id_obligacion,' | Saldo S/ ',(o.importe-COALESCE(a.total,0))::text) AS label FROM sis_god."OBLIGACION" o JOIN sis_god."PRESUPUESTO" b USING(id_presupuesto) JOIN sis_god."PLAN_TRATAMIENTO" pl USING(id_plan) JOIN sis_god."HISTORIA_CLINICA" h USING(id_historia) JOIN sis_god."PACIENTE" p USING(id_paciente) LEFT JOIN (SELECT id_obligacion,SUM(importe) AS total FROM sis_god."PAGO" GROUP BY id_obligacion) a USING(id_obligacion) WHERE o.importe>COALESCE(a.total,0) ORDER BY p.apellidos,o.id_obligacion`)
  const methods=await pool.query('SELECT id_metodopago::text AS value,nombre AS label FROM sis_god."METODO_PAGO" ORDER BY nombre')
  res.json({id_obligacion:debts.rows,id_metodopago:methods.rows})
 }catch(error){next(error)}
}
