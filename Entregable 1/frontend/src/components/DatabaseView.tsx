import { useEffect, useState } from 'react'
import { request } from '../services/api'
import type { Session } from '../types/session'
interface Overview { motor:string;alojamiento:string;esquema:string;seleccion:string;tablas:{tabla:string;registros:number}[];items:Record<string,string|null>[] }
export function DatabaseView({session}:{session:Session}){
 const [table,setTable]=useState('PACIENTE');const [data,setData]=useState<Overview|null>(null);const [error,setError]=useState('');const [busy,setBusy]=useState(false)
 async function load(){setBusy(true);setError('');try{setData(await request<Overview>('/admin/base-datos?tabla='+encodeURIComponent(table),{token:session.token}))}catch(e){setError(e instanceof Error?e.message:'No fue posible consultar la base de datos.')}finally{setBusy(false)}}
 useEffect(()=>{void load()},[table,session])
 const columns=data?.items[0]?Object.keys(data.items[0]):[]
 return <section className="d-module"><div className="d-page-title"><div><p className="d-eyebrow">ADMINISTRACIÓN</p><h1>Base de datos</h1><p>{data?`${data.motor} · ${data.alojamiento} · esquema ${data.esquema}`:'Consulta de tablas y registros'}</p></div></div><div className="d-table-card"><div className="d-toolbar"><label>Tabla <select aria-label="Tabla de la base de datos" value={table} onChange={e=>setTable(e.target.value)}>{(data?.tablas??[{tabla:'PACIENTE',registros:0}]).map(t=><option key={t.tabla} value={t.tabla}>{t.tabla} ({t.registros})</option>)}</select></label><button className="d-button secondary" disabled={busy} onClick={()=>void load()}>{busy?'Consultando…':'Actualizar datos'}</button></div>{error&&<p className="d-alert error" role="alert">{error}</p>}<div className="d-table-scroll"><table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{data?.items.map((row,i)=><tr key={i}>{columns.map(c=><td key={c}>{row[c]??'—'}</td>)}</tr>)}</tbody></table></div><div className="d-table-foot"><span>{data?.tablas.find(t=>t.tabla===table)?.registros??0} registros · Se muestran los 10 más recientes · Solo lectura</span></div></div></section>
}
