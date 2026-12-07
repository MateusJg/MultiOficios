import React, {useCallback,useEffect,useState} from 'react';
import {techSession} from '../services/api';

type Evidence={id:string;stage:string;mime:string;data:string;name:string;createdAt:string};
type Incident={id:string;reason:string;status:string;createdAt:string;resolution?:string};
type Review={score:number;comment:string;createdAt:string};
export function WorkTrustPanel({needId,technicianId,selectedTechnicianId,status,accessToken}:{needId:string;technicianId?:string;selectedTechnicianId?:string;status:string;accessToken?:string}){
 const [evidences,setEvidences]=useState<Evidence[]>([]),[incidents,setIncidents]=useState<Incident[]>([]),[review,setReview]=useState<Review|null>(null);
 const [stage,setStage]=useState<'antes'|'durante'|'despues'>('antes'),[image,setImage]=useState<{mime:string;name:string;data:string}|null>(null);
 const [score,setScore]=useState(5),[comment,setComment]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const isTechnician=!!technicianId;
 const headers=useCallback((): Record<string,string>=>isTechnician?{Authorization:`Bearer ${techSession.get()||''}`}:{'X-Need-Token':accessToken||''},[isTechnician,accessToken]);
 const load=useCallback(async()=>{
  try{const qs=isTechnician?`?technicianId=${encodeURIComponent(technicianId||'')}`:'';
   const r=await fetch(`/api/necesidades/${encodeURIComponent(needId)}/control${qs}`,{headers:headers()});
   if(!r.ok)throw Error('No fue posible consultar las evidencias y reclamaciones');
   const d=await r.json();setEvidences(d.evidences||[]);setIncidents(d.incidents||[]);setReview(d.review||null);
  }catch(e){setMessage(String(e));}
 },[needId,technicianId,isTechnician,headers]);
 useEffect(()=>{void load();},[load]);
 const submit=async(path:string,body:object)=>{setBusy(true);setMessage('');try{
  const r=await fetch(`/api/necesidades/${encodeURIComponent(needId)}/${path}`,{method:'POST',headers:{'Content-Type':'application/json',...headers()},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||`Error HTTP ${r.status}`);
  setMessage(d.notice||'Operación registrada');await load();return true;
 }catch(e){setMessage(String(e));return false;}finally{setBusy(false);}};
 const readImage=(file?:File)=>{setImage(null);if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>1048576){setMessage('Selecciona JPG, PNG o WebP de máximo 1 MB');return;}
  const reader=new FileReader();reader.onload=()=>setImage({mime:file.type,name:file.name,data:String(reader.result||'').split(',')[1]||''});reader.readAsDataURL(file);
 };
 if(!selectedTechnicianId)return null;
 return <section className="rounded-xl border border-blue-200 p-3 space-y-3" aria-label="Confianza y control del trabajo">
  <h4 className="font-bold text-blue-950">Evidencias, valoración y reclamaciones</h4>
  {message&&<p role="status" className="rounded bg-blue-50 p-2 text-sm">{message}</p>}
  <div className="space-y-2"><h5 className="font-semibold text-sm">Fotografías del trabajo ({evidences.length}/12)</h5>
   {evidences.length>0&&<div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{evidences.map(e=><figure key={e.id} className="rounded border p-2"><img className="w-full h-28 object-contain" src={`data:${e.mime};base64,${e.data}`} alt={`Evidencia ${e.stage}`}/><figcaption className="text-xs">{e.stage} · {new Date(e.createdAt).toLocaleDateString('es-CO')}</figcaption></figure>)}</div>}
   {!evidences.length&&<p className="text-xs text-slate-600">Todavía no se han registrado fotografías.</p>}
   {isTechnician&&technicianId===selectedTechnicianId&&['Propuesta aceptada','En ejecución','Pendiente de confirmación'].includes(status)&&<div className="grid gap-2 sm:grid-cols-3"><select aria-label="Etapa de evidencia" value={stage} onChange={e=>setStage(e.target.value as typeof stage)} className="rounded border p-2"><option value="antes">Antes</option><option value="durante">Durante</option><option value="despues">Después</option></select><input aria-label="Fotografía de evidencia" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>readImage(e.target.files?.[0])} className="min-w-0 text-sm"/><button disabled={!image||busy||evidences.length>=12} type="button" className="rounded bg-blue-900 px-3 py-2 text-white disabled:opacity-40" onClick={async()=>{if(image&&await submit('evidencias',{technicianId,stage,image}))setImage(null);}}>Guardar evidencia</button></div>}
  </div>
  {!isTechnician&&<div className="space-y-2 border-t pt-3"><h5 className="font-semibold text-sm">Valoración del técnico</h5>
   {review?<p className="text-sm">⭐ {review.score}/5 · {review.comment||'Sin comentario'} (valoración de trabajo finalizado)</p>:status==='Finalizada'?<div className="space-y-2"><select aria-label="Calificación" value={score} onChange={e=>setScore(Number(e.target.value))} className="rounded border p-2">{[5,4,3,2,1].map(x=><option key={x} value={x}>{x} estrellas</option>)}</select><textarea aria-label="Comentario de valoración" maxLength={600} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Comentario opcional" className="w-full rounded border p-2"/><button disabled={busy} type="button" className="rounded bg-blue-900 px-3 py-2 text-white" onClick={async()=>{if(await submit('valoracion',{score,comment}))setComment('');}}>Publicar valoración</button></div>:<p className="text-xs text-slate-600">La valoración se habilita cuando el trabajo esté finalizado y tenga pago simulado registrado.</p>}
  </div>}
  <div className="space-y-2 border-t pt-3"><h5 className="font-semibold text-sm">Incidencias y reclamaciones</h5>
   {incidents.map(i=><div key={i.id} className="rounded bg-amber-50 p-2 text-sm"><b>{i.status}</b> · {i.reason}{i.resolution&&<p>Respuesta administrativa: {i.resolution}</p>}</div>)}
   {!isTechnician&&!(incidents.some(i=>i.status!=='Resuelta'))&&<div className="space-y-2"><textarea aria-label="Descripción de la reclamación" minLength={10} maxLength={1500} className="w-full rounded border p-2" placeholder="Describe el problema (mínimo 10 caracteres)" value={reason} onChange={e=>setReason(e.target.value)}/><button type="button" disabled={busy||reason.trim().length<10} className="rounded border border-amber-700 px-3 py-2 text-sm disabled:opacity-40" onClick={async()=>{if(await submit('incidencias',{reason}))setReason('');}}>Registrar reclamación</button></div>}
  </div>
 </section>;
}
