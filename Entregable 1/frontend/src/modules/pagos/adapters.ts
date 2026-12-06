import { responseRows, parseJsonFields } from '../../services/adapters'
export const toRows = responseRows
export function toPayload(values: Record<string, unknown>) {
 const body=parseJsonFields(values,['documento'])
 const tipo=String(body.comprobante_tipo??'')
 const serie=String(body.serie??'').trim()|| (tipo==='factura'?'F001':'B001')
 const receptor=String(body.receptor??'').trim()
 const documento=String(body.documento_receptor??'').trim()
 for(const key of ['comprobante_tipo','serie','receptor','documento_receptor'])delete body[key]
 if(tipo){if(!receptor||!documento)throw new Error('Complete el receptor y su documento.');body.documento=tipo==='boleta'?{tipo,serie,nombre_receptor:receptor,documento_receptor:documento}:{tipo,serie,razon_social_receptor:receptor,ruc_receptor:documento}}
 return body
}
