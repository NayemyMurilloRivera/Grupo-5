import { useState } from 'react'
import type { FieldOption } from '../types/module'
export function TreatmentDetailsInput({name,options}:{name:string;options:FieldOption[]}){
 const [rows,setRows]=useState([{id_tratamiento:'',cantidad:'1',precio_acordado:''}])
 const change=(index:number,key:string,value:string)=>setRows(old=>old.map((r,i)=>i===index?{...r,[key]:value}:r))
 return <div className="d-treatment-list"><input type="hidden" name={name} value={JSON.stringify(rows.map(r=>({id_tratamiento:r.id_tratamiento,cantidad:r.cantidad,...(r.precio_acordado?{precio_acordado:r.precio_acordado}:{})})))}/>
  {rows.map((row,i)=><div className="d-treatment-row" key={i}>
   <select aria-label={'Tratamiento '+(i+1)} required value={row.id_tratamiento} onChange={e=>change(i,'id_tratamiento',e.target.value)}><option value="">Seleccione tratamiento</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
   <input aria-label={'Cantidad '+(i+1)} required type="number" min="0.001" step="0.001" value={row.cantidad} onChange={e=>change(i,'cantidad',e.target.value)}/>
   <input aria-label={'Precio acordado '+(i+1)} type="number" min="0" step="0.01" placeholder="Precio de catálogo" value={row.precio_acordado} onChange={e=>change(i,'precio_acordado',e.target.value)}/>
   {rows.length>1&&<button type="button" className="d-button secondary" aria-label={'Quitar tratamiento '+(i+1)} onClick={()=>setRows(old=>old.filter((_,index)=>index!==i))}>Quitar</button>}
  </div>)}
  <button type="button" className="d-button secondary" onClick={()=>setRows(old=>[...old,{id_tratamiento:'',cantidad:'1',precio_acordado:''}])}>Añadir tratamiento</button>
 </div>
}
