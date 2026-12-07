import React, {useCallback, useEffect, useState} from 'react';
import {techSession} from '../services/api';
import {WorkTrustPanel} from './WorkTrustPanel';
type Need = {id:string;title:string;description:string;clientName?:string;sector:string;category:string;status:string;selectedTechnicianId?:string;simulatedDeposit?:{amount:number;method:string;confirmedAt:string;reference:string}};
type ChatImage = {mime:string;data:string;name:string};
type ChatMessage = {id:string;sender:string;text:string;createdAt:string;image?:ChatImage};
type State = {selected:boolean;status:string;messages:number;hasProposal:boolean};
const closed = (s:string)=>['finalizada','cancelada','finalizado','cancelado'].includes(s.toLowerCase());
export function AcceptedWorksPanel({technicianId}:{technicianId:string}){
 const [items,setItems]=useState<Array<{need:Need;state:State}>>([]);
 const [error,setError]=useState(''); const [busy,setBusy]=useState('');
 const [chatId,setChatId]=useState('');const [messages,setMessages]=useState<ChatMessage[]>([]);
 const [text,setText]=useState(''); const [chatImage,setChatImage]=useState<ChatImage|null>(null); const [chatError,setChatError]=useState('');
 const headers=useCallback(()=>({Authorization:`Bearer ${techSession.get()||''}`}),[]);
 const reload=useCallback(async()=>{
  if(!technicianId||!techSession.get()) {setItems([]);return;}
  try{
   const r=await fetch('/api/necesidades');if(!r.ok)throw Error('No se pudieron cargar las solicitudes');
   const needs:Need[]=await r.json();
   const rows=await Promise.all(needs.filter(n=>n.selectedTechnicianId===technicianId).map(async need=>{
    const status=await fetch(`/api/necesidades/${encodeURIComponent(need.id)}/mi-estado?technicianId=${encodeURIComponent(technicianId)}`,{headers:headers()});
    return status.ok?{need,state:await status.json() as State}:null;
   }));
   setItems(rows.filter((r):r is {need:Need;state:State}=>r!==null&&r.state.selected));setError('');
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 },[technicianId,headers]);
 useEffect(()=>{reload();const t=setInterval(reload,12000);return()=>clearInterval(t)},[reload]);
 const loadMessages=useCallback(async(id:string)=>{
  try{const r=await fetch(`/api/necesidades/${encodeURIComponent(id)}/conversacion/${encodeURIComponent(technicianId)}`,{headers:headers()});const d=await r.json();if(!r.ok)throw Error(d.error||'No se pudo abrir el chat');setMessages(d.messages||[]);setError('');}
  catch(e){setError(e instanceof Error?e.message:String(e));}
 },[technicianId,headers]);
 useEffect(()=>{if(!chatId)return;loadMessages(chatId);const t=setInterval(()=>loadMessages(chatId),12000);return()=>clearInterval(t)},[chatId,loadMessages]);
 const send=async()=>{if((!text.trim()&&!chatImage)||!chatId)return;setBusy('chat');try{const r=await fetch(`/api/necesidades/${encodeURIComponent(chatId)}/conversacion/${encodeURIComponent(technicianId)}`,{method:'POST',headers:{...headers(),'Content-Type':'application/json'},body:JSON.stringify({text:text.trim(),...(chatImage?{image:chatImage}:{})})});const d=await r.json();if(!r.ok)throw Error(d.error||'No se pudo enviar');setText('');setChatImage(null);setChatError('');await loadMessages(chatId);}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy('')}};
 const advance=async(id:string,action:string)=>{setBusy(id);try{const r=await fetch(`/api/necesidades/${encodeURIComponent(id)}/avance`,{method:'PATCH',headers:{...headers(),'Content-Type':'application/json'},body:JSON.stringify({technicianId,action})});const d=await r.json();if(!r.ok)throw Error(d.error||'No se pudo actualizar');await reload();}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy('')}};
 const active=items.filter(x=>!closed(x.state.status));const historical=items.filter(x=>closed(x.state.status));
 return <section id="mf-tech-jobs" className="space-y-4 scroll-mt-24">
  <h2 className="text-xl font-extrabold text-blue-950">Clientes y Obras Activas <span className="text-orange-600">({active.length})</span></h2>
  <p className="text-sm text-slate-600">Solo solicitudes reales cuya propuesta fue aceptada. Sin contratos ni pagos de demostración.</p>
  {error&&<p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3">{error}</p>}
  {!active.length&&<div className="rounded-2xl border border-blue-100 bg-white p-6 text-slate-600">Aún no tienes propuestas aceptadas. Las solicitudes disponibles aparecen en el Tablero de oportunidades.</div>}
  {active.map(({need,state})=><article key={need.id} className="rounded-2xl border border-blue-100 bg-white p-4 space-y-3 shadow-sm">
   <div className="flex justify-between gap-2 flex-wrap"><h3 className="font-bold text-blue-950">{need.title}</h3><span className="rounded-full bg-blue-50 text-blue-900 px-3 py-1 text-xs">{state.status}</span></div>
   <p className="text-sm">Cliente: {need.clientName||'No informado'} · {need.category} · {need.sector}</p><p className="text-sm text-slate-600">{need.description}</p>
   <div className="flex flex-wrap gap-2"><button className="rounded-lg bg-orange-500 text-white px-4 py-2" onClick={()=>setChatId(chatId===need.id?'':need.id)}>Chatear con Cliente ({state.messages||0})</button>
   
   {state.status==='Propuesta aceptada'&&<button disabled={busy===need.id} className="rounded-lg bg-blue-950 text-white px-4 py-2 disabled:opacity-50" onClick={()=>advance(need.id,'iniciar')}>Iniciar trabajo</button>}
   {state.status==='Pendiente de pago'&&<p role="status" className="text-sm text-amber-800">Entrega aprobada. Esperando pago final simulado del cliente.</p>}
   {state.status==='Pendiente de confirmación'&&<p role="status" className="text-sm text-amber-800">Trabajo terminado. Esperando confirmación del cliente.</p>}
   {state.status==='En ejecución'&&<button disabled={busy===need.id} className="rounded-lg bg-blue-950 text-white px-4 py-2 disabled:opacity-50" onClick={()=>advance(need.id,'terminar')}>Marcar trabajo terminado</button>}</div>
   <WorkTrustPanel key={need.id} needId={need.id} technicianId={technicianId} selectedTechnicianId={need.selectedTechnicianId} status={state.status}/>
   {chatId===need.id&&<div id="mf-tech-inbox" className="border-t pt-3 space-y-3">
    <div className="flex justify-between items-center"><h4 className="font-semibold">Conversación privada · {need.title}</h4><button className="text-sm underline" onClick={()=>{setChatId('');setChatImage(null);setChatError('')}}>Cerrar chat</button></div>
    <p className="text-xs text-slate-600">Solo el cliente de esta solicitud y el técnico participante pueden acceder.</p>
    <div className="max-h-72 overflow-y-auto bg-slate-50 p-3 rounded-lg space-y-2" aria-live="polite">
     {messages.map(m=><div key={m.id} className={`rounded-lg p-2 text-sm ${m.sender==='tecnico'?'bg-blue-100 ml-6':'bg-white mr-6'}`}><b>{m.sender==='cliente'?'Cliente':'Técnico'}:</b> {m.text}{m.image&&<a href={`data:${m.image.mime};base64,${m.image.data}`} target="_blank" rel="noopener noreferrer" aria-label="Abrir fotografía de la obra"><img className="block mt-2 max-w-full max-h-64 rounded-lg object-contain" alt={m.image.name||'Fotografía de la obra'} src={`data:${m.image.mime};base64,${m.image.data}`}/></a>}<p className="text-xs text-slate-500">{new Date(m.createdAt).toLocaleString('es-CO')}</p></div>)}
     {!messages.length&&<p className="text-sm">Sin mensajes todavía.</p>}
    </div>
    {chatError&&<p role="alert" className="text-red-700 text-sm">{chatError}</p>}
    <label className="flex flex-wrap items-center gap-2 text-sm cursor-pointer text-blue-900">📷 Adjuntar fotografía (JPG, PNG o WebP, máximo 1 MB)
     <input type="file" accept="image/jpeg,image/png,image/webp" className="block text-xs max-w-full" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setChatError('Formato de imagen no permitido');e.target.value='';return;}if(file.size>1048576){setChatError('La imagen debe pesar como máximo 1 MB');e.target.value='';return;}const reader=new FileReader();reader.onload=()=>{const result=String(reader.result||'');setChatImage({mime:file.type,data:result.split(',')[1]||'',name:file.name});setChatError('');};reader.onerror=()=>setChatError('No se pudo leer la imagen');reader.readAsDataURL(file);e.target.value='';}}/>
    </label>
    {chatImage&&<div className="flex gap-2 items-center text-sm"><span>Imagen lista para enviar: {chatImage.name}</span><button type="button" className="underline" onClick={()=>setChatImage(null)}>Quitar imagen</button></div>}
    <form onSubmit={e=>{e.preventDefault();send()}} className="flex gap-2"><input aria-label="Escribe tu mensaje" maxLength={2000} placeholder="Escribe tu mensaje..." className="border rounded-lg p-2 flex-1 min-w-0" value={text} onChange={e=>setText(e.target.value)}/><button disabled={(!text.trim()&&!chatImage)||busy==='chat'} className="bg-orange-500 text-white rounded-lg px-4 disabled:opacity-50">Enviar</button></form>
   </div>}
  </article>)}
  {historical.length>0&&<details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">Historial de trabajos ({historical.length})</summary>{historical.map(({need,state})=><p key={need.id} className="p-2 text-sm">{need.title} · {need.clientName||'Cliente'} · {state.status}</p>)}</details>}
 </section>;
}
