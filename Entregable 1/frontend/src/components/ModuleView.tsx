import { useEffect, useState } from 'react'
import { Search, Plus, ArrowUpRight, X, Download, RefreshCw, AlertCircle } from 'lucide-react'
import type { FieldOption } from '../types/module'
import type { Role, Session } from '../types/session'
import type { Module, Row } from '../data/modules'
import { TreatmentDetailsInput } from './TreatmentDetailsInput'

export function ModuleView({module,session,role,notify}:{module:Module;session:Session|null;role:Role;notify:(s:string)=>void}){
 const [fieldOptions,setFieldOptions]=useState<Record<string,FieldOption[]>>({})
 const [resources,setResources]=useState<FieldOption[]>([])
 const [optionsLoading,setOptionsLoading]=useState(false)
 const [search,setSearch]=useState(''),[rows,setRows]=useState<Row[]>([]),[error,setError]=useState('')
 const [busy,setBusy]=useState(false),[resourceId,setResourceId]=useState(''),[modal,setModal]=useState(false),[detail,setDetail]=useState<Row|null>(null)
 const [values,setValues]=useState<Record<string,string>>({}),[filters,setFilters]=useState<Record<string,string>>({})
 const own=role==='PACIENTE'&&['cuentas','historias'].includes(module.id)
 useEffect(()=>{let active=true
  if(session&&module.loadResources)module.loadResources(session.token).then(data=>{if(active)setResources(data)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'No fue posible obtener las opciones.')})
  return()=>{active=false}
 },[module,session])
 useEffect(()=>{let active=true
  if(modal&&session&&module.loadOptions){setOptionsLoading(true);setFieldOptions({});module.loadOptions(session.token).then(data=>{if(active)setFieldOptions(data)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'No fue posible obtener las opciones.')}).finally(()=>{if(active)setOptionsLoading(false)})}
  return()=>{active=false}
 },[modal,module,session])
 async function load(selectedId=resourceId,selectedFilters=filters){
  if(!session){setRows([]);return}
  if(module.path.includes(':id')&&!selectedId&&!own){setError('Seleccione el registro que desea consultar.');return}
  setBusy(true);setError('')
  try{setRows(await module.load({token:session.token,role:session.user.role,resourceId:own&&module.id==='historias'?session.user.idPaciente??'':selectedId,filters:selectedFilters}))}
  catch(e){setRows([]);setError(e instanceof Error?e.message:'No fue posible obtener los registros.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{if(session&&(!module.path.includes(':id')||own))void load()},[module,session])
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){setModal(false);setDetail(null)}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[])
 const filtered=rows.filter(row=>JSON.stringify(row).toLocaleLowerCase().includes(search.toLocaleLowerCase()))
 async function save(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!session){setModal(false);notify('Validación completada.');return}
  const payload=Object.fromEntries(new FormData(event.currentTarget).entries());setBusy(true);setError('')
  try{
   const result=await module.create!(payload,session.token)
   const id=module.resultId&&result&&typeof result==='object'?String((result as Row)[module.resultId]??''):''
   if(id)setResourceId(id)
   setModal(false);notify(module.successMessage??'Registro creado')
   if(!module.path.includes(':id')||id||resourceId||own)await load(id||resourceId)
  }catch(e){setError(e instanceof Error?e.message:'No fue posible guardar el registro.')}
  finally{setBusy(false)}
 }
 return <section className="d-module" data-module={module.id}>
  <div className="d-page-title"><div><p className="d-eyebrow">CONSULTORIO / GESTIÓN</p><h1>{module.title}</h1><p>{module.caption}</p></div><div className="d-actions">
   {module.download&&<button className="d-button secondary" disabled={!session} onClick={()=>{if(session)void module.download!(session.token,filters).catch(e=>notify(e instanceof Error?e.message:'No fue posible descargar el archivo.'))}}><Download size={18}/>Descargar CSV</button>}
   {module.create&&(!module.actionRoles||module.actionRoles.includes(role))&&<button className="d-button" onClick={()=>{setError('');setValues({});setFieldOptions({});setOptionsLoading(Boolean(session&&module.loadOptions));setModal(true)}}><Plus size={18}/>{module.action}</button>}
  </div></div>
  <div className="d-table-card">
   {module.filters&&<form className="d-report-filters" onSubmit={e=>{e.preventDefault();const next=Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string,string>;setFilters(next);void load(resourceId,next)}}>
    {module.filters.map(f=><label key={f.key}>{f.label}<input name={f.key} type={f.type??'text'} min={f.type==='number'?'0':undefined} step={f.type==='number'?'0.01':undefined}/></label>)}
    <button className="d-button secondary" disabled={busy}>Aplicar filtros</button>
   </form>}
   <div className="d-toolbar"><div className="d-search"><Search size={18}/><input aria-label="Buscar registros" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar en los resultados…"/></div><div className="d-actions">
    {module.idLabel&&!own&&(module.loadResources?<select className="d-resource" aria-label={module.idLabel} value={resourceId} onChange={e=>setResourceId(e.target.value)}><option value="">{module.idLabel}</option>{resources.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input className="d-resource" aria-label={module.idLabel} placeholder={module.idLabel} value={resourceId} onChange={e=>setResourceId(e.target.value)}/>)}
    <button className="d-button secondary" onClick={()=>void load()} disabled={busy}><RefreshCw size={16}/>{busy?'Consultando…':'Consultar'}</button>
   </div></div>
   {error&&<div className="d-alert error" role="alert"><AlertCircle size={18}/>{error}</div>}
   <div className="d-table-scroll"><table><thead><tr>{module.columns.map(([key,label])=><th key={key}>{label}</th>)}<th><span className="d-sr">Detalle</span></th></tr></thead><tbody>{filtered.map((row,index)=><tr key={String(row.id??index)}>{module.columns.map(([key])=><td key={key}>{key==='estado'?<span className="d-badge">{String(row[key]??'—')}</span>:String(row[key]??'—')}</td>)}<td><button className="d-icon-button" aria-label={'Ver detalle '+(index+1)} onClick={()=>setDetail(row)}><ArrowUpRight size={19}/></button></td></tr>)}</tbody></table></div>
   {!filtered.length&&<div className="d-empty"><Search size={28}/><h3>Sin registros disponibles</h3><p>No se encontraron registros para la consulta.</p></div>}
   <div className="d-table-foot"><span>{filtered.length} registros</span></div>
  </div>
  {modal&&<div className="d-overlay" onClick={()=>setModal(false)}><section className="d-modal" role="dialog" aria-modal="true" aria-label={module.action} onClick={e=>e.stopPropagation()}><header><div><p className="d-eyebrow">FORMULARIO</p><h2>{module.action}</h2></div><button aria-label="Cerrar formulario" className="d-icon-button" onClick={()=>setModal(false)}><X/></button></header>
   <form onSubmit={save} onChange={e=>setValues(Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string,string>)}><div className="d-form-grid">
    {module.fields?.filter(f=>(!f.roles||f.roles.includes(role))&&(!f.when||values[f.when.key]===f.when.value)).map(f=>{
     const options=fieldOptions[f.optionsBy?f.key+':'+values[f.optionsBy]:f.key]??f.options??[]
     return <label className={f.type==='treatments'?'d-field-wide':undefined} key={f.key+(f.optionsBy?values[f.optionsBy]:'')}>{f.label}{f.required&&' *'}
      {f.type==='treatments'?<TreatmentDetailsInput name={f.key} options={options}/>:f.type==='select'?<select name={f.key} aria-label={f.label+(f.required?' *':'')} required={f.required} disabled={optionsLoading}><option value="">Seleccione una opción</option>{options.filter(o=>!o.roles||o.roles.includes(role)).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input name={f.key} type={f.type??'text'} required={f.required} min={f.type==='number'?'0':undefined} step={f.type==='number'?'0.01':undefined}/>}
     </label>
    })}
   </div>{error&&<p className="d-alert error" role="alert">{error}</p>}<footer><button type="button" className="d-button secondary" onClick={()=>setModal(false)}>Cancelar</button><button disabled={busy||optionsLoading} className="d-button">{session?'Guardar registro':'Validar datos'}</button></footer></form>
  </section></div>}
  {detail&&<div className="d-overlay" onClick={()=>setDetail(null)}><section className="d-modal" role="dialog" aria-modal="true" aria-label="Detalle del registro" onClick={e=>e.stopPropagation()}><header><h2>Detalle del registro</h2><button className="d-icon-button" aria-label="Cerrar detalle" onClick={()=>setDetail(null)}><X/></button></header><dl className="d-detail">{Object.entries(detail).map(([key,value])=><div key={key}><dt>{key.replaceAll('_',' ')}</dt><dd>{value&&typeof value==='object'?<pre className="d-json">{JSON.stringify(value,null,2)}</pre>:String(value??'—')}</dd></div>)}</dl></section></div>}
 </section>
}
