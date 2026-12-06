import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
const root=new URL('../',import.meta.url)
const envFile=new URL('backend/.env',root)
let env=await readFile(envFile,'utf8')
const current=/^AUTH_TOKEN_SECRET=(.*)$/m.exec(env)?.[1]?.trim()
if(!current||!/^[a-fA-F0-9]{64}$/.test(current)){env=env.replace(/^AUTH_TOKEN_SECRET=.*\r?\n?/gm,'');await writeFile(envFile,env.trimEnd()+'\nAUTH_TOKEN_SECRET='+randomBytes(32).toString('hex')+'\n')}
const privateDir=new URL('INFO_EQUIPO/EXPOSICION/',root);await mkdir(privateDir,{recursive:true})
const accessFile=new URL('accesos.json',privateDir)
let access
try{access=JSON.parse(await readFile(accessFile,'utf8'))}catch{access={cuentas:['admin','recepcion','odontologo','asistente','paciente'].map(rol=>({rol,usuario:'exposicion.'+rol,password:randomBytes(15).toString('base64url')}))};await writeFile(accessFile,JSON.stringify(access,null,2)+'\n')}
const {pool}=await import('../backend/src/infrastructure/database/sql/connection.ts')
const {hashPassword,verifyPassword}=await import('../backend/src/infrastructure/auth/credentials.ts')
const {withTransaction}=await import('../backend/src/infrastructure/database/sql/transaction.ts')
try{
 const hashes=new Map();for(const account of access.cuentas)hashes.set(account.usuario,await hashPassword(account.password))
 const summary=await withTransaction(async client=>{
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('sis-god-exposicion',0))")
  // Las restricciones y permisos se agregan conservando los registros existentes.
  for(const file of ['database/ddl/asignados/01_seguridad.sql','database/seeds/asignadas/01_seguridad.sql','database/seeds/asignadas/03_personal.sql','database/ddl/asignados/05_pagos.sql']){
   const sql=(await readFile(new URL(file,root),'utf8')).replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'')
   if(sql.trim())await client.query(sql)
  }
  const roles=(await client.query('SELECT id_rol,nombre FROM sis_god."ROL"')).rows
  const roleId=name=>roles.find(r=>r.nombre===name)?.id_rol
  const staff=[]
  for(const [index,nombres,apellidos,cargo]of [[0,'Valeria','Rojas','Administración'],[1,'Jorge','León','Recepción'],[2,'Lucía','Paredes',null],[3,'Diego','Flores','Asistencia dental']]){
   const doc=String(99890001+index)
   await client.query(`INSERT INTO sis_god."EMPLEADO"(tipo_documento,numero_documento,nombres,apellidos,telefono) VALUES('DNI',$1,$2,$3,'900890001') ON CONFLICT(tipo_documento,numero_documento) DO NOTHING`,[doc,nombres,apellidos])
   const person=(await client.query(`SELECT id_empleado FROM sis_god."EMPLEADO" WHERE tipo_documento='DNI' AND numero_documento=$1`,[doc])).rows[0];staff.push(person.id_empleado)
   if(cargo)await client.query('INSERT INTO sis_god."PERSONAL_APOYO"(id_empleado,cargo) VALUES($1,$2) ON CONFLICT(id_empleado) DO NOTHING',[person.id_empleado,cargo])
   else await client.query(`INSERT INTO sis_god."ODONTOLOGO"(id_empleado,numero_colegiatura) VALUES($1,'998801') ON CONFLICT(id_empleado) DO NOTHING`,[person.id_empleado])
  }
  const patients=[]
  for(const [i,nombres,apellidos,amount]of [[0,'María','Torres','100.00'],[1,'Carlos','Ramos','180.00'],[2,'Ana','Fernández','200.00'],[3,'Elena','Vargas','100.00']]){
   const document=String(99880001+i)
   await client.query(`INSERT INTO sis_god."PACIENTE"(tipo_documento,numero_documento,nombres,apellidos,telefono,fecha_nacimiento,correo) VALUES('DNI',$1,$2,$3,$4,'1995-06-15',$5) ON CONFLICT(tipo_documento,numero_documento) DO NOTHING`,[document,nombres,apellidos,'90088000'+(i+1),'exposicion.paciente'+i+'@example.invalid'])
   const patient=(await client.query(`SELECT id_paciente FROM sis_god."PACIENTE" WHERE tipo_documento='DNI' AND numero_documento=$1`,[document])).rows[0]
   await client.query('INSERT INTO sis_god."HISTORIA_CLINICA"(id_paciente,fecha_apertura) VALUES($1,CURRENT_DATE) ON CONFLICT(id_paciente) DO NOTHING',[patient.id_paciente])
   const history=(await client.query('SELECT id_historia FROM sis_god."HISTORIA_CLINICA" WHERE id_paciente=$1',[patient.id_paciente])).rows[0]
   await client.query(`INSERT INTO sis_god."CONTACTO"(nombre,parentesco,telefono,id_paciente) SELECT $1,'Hermana','900880099',$2 WHERE NOT EXISTS(SELECT 1 FROM sis_god."CONTACTO" WHERE id_paciente=$2)`,['Familiar de '+nombres,patient.id_paciente])
   await client.query(`INSERT INTO sis_god."ANTECEDENTE"(tipo,descripcion,fecha_registro,id_historia) SELECT 'General','Registro ficticio para práctica académica',CURRENT_DATE,$1 WHERE NOT EXISTS(SELECT 1 FROM sis_god."ANTECEDENTE" WHERE id_historia=$1)`,[history.id_historia])
   let plan=(await client.query(`SELECT id_plan FROM sis_god."PLAN_TRATAMIENTO" WHERE id_historia=$1 AND observaciones='EXPOSICION-2026'`,[history.id_historia])).rows[0]
   if(!plan)plan=(await client.query(`INSERT INTO sis_god."PLAN_TRATAMIENTO"(fecha_creacion,observaciones,id_historia,id_odontologo) VALUES(CURRENT_DATE,'EXPOSICION-2026',$1,$2) RETURNING id_plan`,[history.id_historia,staff[2]])).rows[0]
   await client.query(`INSERT INTO sis_god."DETALLE_PLAN"(orden,cantidad,precio_acordado,id_plan,id_tratamiento) SELECT 1,1,$1,$2,min(id_tratamiento) FROM sis_god."TRATAMIENTO" ON CONFLICT(id_plan,orden) DO NOTHING`,[amount,plan.id_plan])
   let budget=(await client.query('SELECT id_presupuesto FROM sis_god."PRESUPUESTO" WHERE id_plan=$1 ORDER BY id_presupuesto LIMIT 1',[plan.id_plan])).rows[0]
   if(!budget)budget=(await client.query(`INSERT INTO sis_god."PRESUPUESTO"(fecha_emision,importe,estado,id_plan) VALUES(CURRENT_DATE,$1,'aceptado',$2) RETURNING id_presupuesto`,[amount,plan.id_plan])).rows[0]
   await client.query('INSERT INTO sis_god."OBLIGACION"(fecha_emision,fecha_vencimiento,importe,id_presupuesto) VALUES(CURRENT_DATE,CURRENT_DATE+30,$1,$2) ON CONFLICT(id_presupuesto) DO NOTHING',[amount,budget.id_presupuesto])
   const debt=(await client.query('SELECT id_obligacion FROM sis_god."OBLIGACION" WHERE id_presupuesto=$1',[budget.id_presupuesto])).rows[0]
   patients.push({...patient,...history,...debt,nombre:nombres+' '+apellidos})
  }
  const roleNames={admin:'Administrador',recepcion:'Recepcionista',odontologo:'Odontólogo',asistente:'Asistente dental',paciente:'Paciente'}
  for(const [i,account]of access.cuentas.entries()){
   const employee=account.rol==='paciente'?null:staff[['admin','recepcion','odontologo','asistente'].indexOf(account.rol)]
   const patient=account.rol==='paciente'?patients[0].id_paciente:null
   const existing=(await client.query('SELECT id_usuario,credencial_acceso FROM sis_god."USUARIO" WHERE nombre_acceso=$1',[account.usuario])).rows[0]
   if(existing&&!await verifyPassword(account.password,existing.credencial_acceso))throw new Error('Las cuentas de exposición ya existen. Utilice el archivo privado accesos.json original; no se modificaron sus contraseñas.')
   if(!existing)await client.query(`INSERT INTO sis_god."USUARIO"(nombre_acceso,correo,credencial_acceso,id_rol,id_empleado,id_paciente) VALUES($1,$2,$3,$4,$5,$6)`,[account.usuario,account.usuario+'@example.invalid',hashes.get(account.usuario),roleId(roleNames[account.rol]),employee,patient])
  }
  const method=(await client.query('SELECT id_metodopago FROM sis_god."METODO_PAGO" ORDER BY id_metodopago LIMIT 1')).rows[0].id_metodopago
  for(const [index,owner,amount,kind]of [[1,0,'30.00','boleta'],[2,0,'20.00','boleta'],[3,1,'60.00','factura'],[4,2,'200.00','boleta']]){
   const reference='EXPO-INICIAL-'+index
   if((await client.query('SELECT 1 FROM sis_god."PAGO" WHERE referencia=$1',[reference])).rowCount)continue
   const payment=(await client.query(`INSERT INTO sis_god."PAGO"(fecha_hora,importe,referencia,id_obligacion,id_metodopago) VALUES(LOCALTIMESTAMP,$1,$2,$3,$4) RETURNING id_pago`,[amount,reference,patients[owner].id_obligacion,method])).rows[0]
   if(kind==='boleta')await client.query(`INSERT INTO sis_god."BOLETA"(serie,numero,fecha_emision,nombre_receptor,documento_receptor,id_pago) VALUES('EXB1',$1,CURRENT_DATE,$2,$3,$4)`,[index,patients[owner].nombre,String(99880001+owner),payment.id_pago])
   else await client.query(`INSERT INTO sis_god."FACTURA"(serie,numero,fecha_emision,razon_social_receptor,ruc_receptor,id_pago) VALUES('EXF1',1,CURRENT_DATE,'Servicios Dentales de Prueba','20999999991',$1)`,[payment.id_pago])
  }
  return {patients,method}
 })
 await writeFile(new URL('datos.json',privateDir),JSON.stringify(summary,null,2)+'\n')
 const lines=['# Accesos de exposición','', 'Página: http://127.0.0.1:5173','', '## Cuentas ficticias','', '| Rol | Usuario | Contraseña |','|---|---|---|',...access.cuentas.map(a=>`| ${a.rol} | ${a.usuario} | ${a.password} |`),'', '## Recorrido','', '1. Ingresar con la cuenta admin.','2. Pacientes > Nuevo paciente: completar datos y contacto; se crean tres tablas.','3. Pagos y comprobantes > Registrar pago: elegir Elena Vargas, ingresar 30 y una boleta.','4. Registrar otro abono de 20 para Elena. Su saldo inicial de 100 queda en 50.','5. Cuentas por cobrar > Descargar CSV.','6. Base de datos: seleccionar PACIENTE, HISTORIA_CLINICA, CONTACTO, PAGO o BOLETA para ver los registros en Supabase.','', 'Los IDs reales están en datos.json. Los abonos de exposición se guardan en la base compartida; repetir la preparación conserva los pagos y cuentas existentes.','', 'La clave AUTH_TOKEN_SECRET y la conexión PostgreSQL están en backend/.env y no se publican. Cada equipo necesita su .env privado.']
 await writeFile(new URL('ACCESOS_Y_RECORRIDO.md',privateDir),lines.join('\n')+'\n')
 console.log('Datos y permisos de exposición preparados. Accesos privados: INFO_EQUIPO/EXPOSICION/ACCESOS_Y_RECORRIDO.md')
}finally{await pool.end()}
