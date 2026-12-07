import React, {useEffect,useState} from 'react';
import {techSession} from '../services/api';
import {WorkTrustPanel} from './WorkTrustPanel';
import 'leaflet/dist/leaflet.css';
const ROOT='/api';
type Interest={technicianId:string;requestedAt?:string;visitAt?:string;visitedAt?:string|boolean;hasProposal?:boolean;proposal?:{activities:string;materials:string;duration:string;conditions:string;price:number};selected?:boolean;technician?:{id:string;name:string;specialtyTitle?:string;category?:string;avatar?:string;verified?:boolean;rating?:number};messages?:ChatMessage[]};
type ChatMessage={id:string;sender:"cliente"|"tecnico";text:string;createdAt:string;image?:{mime:string;data:string;name:string}};
type Need={clientName?:string;id:string;title:string;description:string;category:string;specialty?:string;mode:string;urgent:boolean;sector:string;availableAt:string;status:string;interests:Interest[];selectedTechnicianId?:string;simulatedDeposit?:{amount:number;method:string;confirmedAt:string;reference:string};simulatedFinalPayment?:{amount:number;method:string;confirmedAt:string;reference:string};simulatedPaymentAttempts?:Array<{amount:number;method:string;confirmedAt:string;reference:string;status:string}>;simulatedAdvances?:Array<{id:string;amount:number;method:string;confirmedAt:string;reference:string;status:string}>;clientIdentity?:{type:string;last4:string;verifiedAt?:string}};
type Cat={category:string;specialties:string[]};
const normalizeCategory=(value:string)=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const CATEGORY_ALIASES:Record<string,string>={
 plomeria:'Plomería y gas',electricidad:'Electricidad e iluminación',lavadoras:'Refrigeración y electrodomésticos',neveras:'Refrigeración y electrodomésticos',refrigeracion:'Refrigeración y electrodomésticos',albanileria:'Construcción y obras civiles',construccion:'Construcción y obras civiles',pintura:'Pintura y acabados',carpinteria:'Carpintería y mobiliario',cerrajeria:'Cerrajería y seguridad',computacion:'Tecnología y soporte',tecnologia:'Tecnología y soporte'
};
const canonicalCategory=(value:string)=>CATEGORY_ALIASES[normalizeCategory(value)]||value;
const titleFromDescription=(value:string)=>{
 const clean=value.trim().replace(/\s+/g,' ');
 const sentence=clean.split(/[.!?\n]/)[0].trim()||clean;
 return sentence.length<=100?sentence:sentence.slice(0,97).trimEnd()+'...';
};

const printSimulationReceipt=(need:Need)=>{
 const payment=need.simulatedFinalPayment;
 if(!payment)return;
 const safe=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
 const money=(value:number)=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(value);
 const technician=need.interests.find(i=>i.technicianId===need.selectedTechnicianId)?.technician?.name||'Técnico contratado';
 const date=new Date(payment.confirmedAt);
 const dateLabel=Number.isNaN(date.getTime())?'No disponible':date.toLocaleString('es-CO',{dateStyle:'long',timeStyle:'short'});
 const page=window.open('','_blank','width=820,height=900');
 if(!page){window.alert('El navegador bloqueó la ventana del comprobante. Permite ventanas emergentes para MultiOficios e inténtalo nuevamente.');return;}
 const html=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Comprobante de prueba ${safe(payment.reference)}</title>
 <style>*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;background:#f1f5f9;color:#172554;margin:0;padding:28px}.receipt{max-width:720px;margin:auto;background:white;border:1px solid #dbe4f0;border-radius:16px;padding:36px}.head{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #f97316;padding-bottom:20px}.brand{font-size:26px;font-weight:800;color:#132c61}.brand b{color:#f97316}.subtitle{font-size:12px;color:#64748b;margin-top:4px}.status{font-weight:700;background:#dcfce7;color:#166534;border-radius:999px;padding:9px 14px;font-size:12px}.warning{margin:24px 0;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;border-radius:10px;padding:14px;text-align:center;font-size:13px;font-weight:800}.amount{background:#f1f5f9;border-radius:12px;padding:22px;margin:18px 0;text-align:center}.amount small{display:block;color:#475569;margin-bottom:8px}.amount strong{font-size:32px}.details{width:100%;border-collapse:collapse;margin:16px 0}.details td{border-bottom:1px solid #e2e8f0;padding:12px 5px;vertical-align:top;overflow-wrap:anywhere}.details td:first-child{width:38%;color:#64748b}.foot{font-size:12px;line-height:1.6;color:#475569;border-top:1px solid #e2e8f0;margin-top:22px;padding-top:18px}.actions{text-align:center;margin:22px auto}.actions button{background:#17316b;color:white;border:0;border-radius:9px;padding:12px 22px;cursor:pointer;font-weight:bold}@page{size:A4;margin:16mm}@media print{body{background:white;padding:0}.receipt{border:0;border-radius:0;max-width:none;padding:0}.actions{display:none}.warning,.amount,.status{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head>
 <body><main class="receipt"><div class="head"><div><div class="brand"><b>Multi</b>Oficios</div><div class="subtitle">Comprobante de operación simulada</div></div><div class="status">PAGO SIMULADO APROBADO</div></div>
 <div class="warning">DOCUMENTO DE PRUEBA · SIN VALIDEZ BANCARIA<br>NO CERTIFICA TRANSFERENCIA NI RECEPCIÓN DE DINERO REAL</div>
 <div class="amount"><small>Importe registrado en la simulación</small><strong>${safe(money(payment.amount))}</strong><div>COP · ${safe(payment.method)}</div></div>
 <table class="details"><tbody><tr><td>Referencia de prueba</td><td><strong>${safe(payment.reference)}</strong></td></tr><tr><td>Fecha y hora</td><td>${safe(dateLabel)}</td></tr><tr><td>Estado</td><td>Aprobado (simulado)</td></tr><tr><td>Servicio / obra</td><td>${safe(need.title)}</td></tr><tr><td>Identificador de solicitud</td><td>${safe(need.id)}</td></tr><tr><td>Cliente</td><td>${safe(need.clientName||'No informado')}</td></tr><tr><td>Técnico</td><td>${safe(technician)}</td></tr><tr><td>Medio de pago</td><td>${safe(payment.method)}</td></tr><tr><td>Póliza de seguro</td><td>No incluida</td></tr></tbody></table>
 <div class="foot"><strong>Información importante:</strong> Este comprobante es generado por el entorno de demostración de MultiOficios. No es un recibo bancario, factura electrónica, certificado de recaudo ni prueba de custodia de fondos. No se realizó ningún cargo o transferencia real.</div></main>
 <div class="actions"><button onclick="window.print()">Imprimir o guardar como PDF</button></div></body></html>`;
 page.document.open();page.document.write(html);page.document.close();page.focus();
};

export function OpportunitiesPanel({technicianId,technicianCategories=[],publishOpen=false,onTogglePublish}:{technicianId?:string;technicianCategories?:string[];publishOpen?:boolean;onTogglePublish?:()=>void}){
 const [catalog,setCatalog]=useState<Cat[]>([]),[needs,setNeeds]=useState<Need[]>([]),[selected,setSelected]=useState(''),[detail,setDetail]=useState<Need|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [form,setForm]=useState({clientName:(()=>{try{return sessionStorage.getItem('mo_client_name')||'';}catch{return '';}})(),title:'',description:'',category:'',specialty:'',mode:'normal',urgent:false,sector:'',availableAt:''});
 useEffect(()=>{try{sessionStorage.setItem('mo_client_name',form.clientName);}catch{}},[form.clientName]);
 const [hireIntent,setHireIntent]=useState<{technicianId:string;technicianName:string;category?:string;specialty?:string}|null>(null);
 useEffect(()=>{
   if(!publishOpen||technicianId)return;
   try {
     const raw=sessionStorage.getItem('mo_hire_intent');
     if(!raw)return;
     sessionStorage.removeItem('mo_hire_intent');
     const intent=JSON.parse(raw);
     if(!intent?.technicianId||!intent?.technicianName)return;
     setHireIntent(intent);
   } catch {}
 },[publishOpen,technicianId]);
 const [categoryFilter,setCategoryFilter]=useState(()=>{try{return sessionStorage.getItem('mo_filter_category')||'Todas';}catch{return 'Todas';}});
 const [serviceFilter,setServiceFilter]=useState(()=>{try{return sessionStorage.getItem('mo_filter_service')||'Todos';}catch{return 'Todos';}});
 const [attentionFilter,setAttentionFilter]=useState(()=>{try{return sessionStorage.getItem('mo_filter_attention')||'sin-atender';}catch{return 'sin-atender';}});
 const [searchFilter,setSearchFilter]=useState('');
 const [advanceAmount,setAdvanceAmount]=useState('');
 const [identityType,setIdentityType]=useState('CC');
 const [identityNumber,setIdentityNumber]=useState('');
 const [paymentScenario,setPaymentScenario]=useState<'approved'|'rejected'|'pending'>('approved');
 const [sortFilter,setSortFilter]=useState<'recientes'|'antiguas'|'urgentes'>('recientes');
 const [alertsOpen,setAlertsOpen]=useState(false);
 const [recoveryOpen,setRecoveryOpen]=useState(false);
 const [recoveryId,setRecoveryId]=useState('');
 const [recoveryToken,setRecoveryToken]=useState('');
 const [recoveryBusy,setRecoveryBusy]=useState(false);
 const [recoveryError,setRecoveryError]=useState('');
 const [credentialsFor,setCredentialsFor]=useState('');
 const [credentialsVisible,setCredentialsVisible]=useState(false);
 const [credentialsCopied,setCredentialsCopied]=useState('');
 const [newNeedCredentials,setNewNeedCredentials]=useState<{id:string;token:string}|null>(null);
 const copyCredential=async(value:string,field:string)=>{
   try{await navigator.clipboard.writeText(value);setCredentialsCopied(field);}
   catch{setCredentialsCopied('No se pudo copiar automáticamente. Selecciona y copia el texto manualmente.');}
 };
 const toggleCredentials=(id:string)=>{
   setCredentialsFor(previous=>previous===id?'':id);
   setCredentialsVisible(false);setCredentialsCopied('');
 };

 useEffect(()=>{
   try{
     sessionStorage.setItem('mo_filter_category',categoryFilter);
     sessionStorage.setItem('mo_filter_service',serviceFilter);
     sessionStorage.setItem('mo_filter_attention',attentionFilter);
   }catch{}
 },[categoryFilter,serviceFilter,attentionFilter]);
 const [profileWarning,setProfileWarning]=useState('');
 const [chatWith,setChatWith]=useState('');
 const [chatMessages,setChatMessages]=useState<ChatMessage[]>([]);
 const [chatText,setChatText]=useState('');
 const [chatImage,setChatImage]=useState<{mime:string;data:string;name:string}|null>(null);
 const [mapOpen,setMapOpen]=useState(false);
 const [assignedLoading,setAssignedLoading]=useState(false);
 const [assignedError,setAssignedError]=useState('');
 const [assignedTechs,setAssignedTechs]=useState<Array<{id:string;name:string;specialtyTitle:string;location:{lat:number;lng:number;neighborhood:string;city:string};needId:string;title:string}>>([]);
 const [chatError,setChatError]=useState('');
 const [unreadClient,setUnreadClient]=useState<Record<string,number>>({});
 const [unreadTech,setUnreadTech]=useState<Record<string,number>>({});
 const [myStatus,setMyStatus]=useState<Record<string,{selected:boolean;hasInterest:boolean;hasProposal:boolean;messages:number;unread:number}>>({});
 const [visitAt,setVisitAt]=useState('');const [proposal,setProposal]=useState({activities:'',materials:'',duration:'',conditions:'',price:''});
 const [sendingProposal,setSendingProposal]=useState(false);
 const chatPanelRef=React.useRef<HTMLDivElement>(null);
 const tokenFor=(id:string)=>localStorage.getItem('mo_need_'+id)||'';
 const headersFor=(id:string)=>({'X-Need-Token':tokenFor(id)});
 const auth=()=>({Authorization:`Bearer ${techSession.get()||''}`});
 const refresh=async()=>{try{const r=await fetch(ROOT+'/necesidades');if(!r.ok)throw Error('No se pudieron cargar solicitudes');setNeeds(await r.json());}catch(e){setError(String(e));}};
 useEffect(()=>{fetch(ROOT+'/catalogo').then(r=>r.json()).then(setCatalog).catch(()=>{});refresh();},[]);
 const request=async(url:string,method:string,body:any,headers:Record<string,string>={})=>{setError('');setNotice('');try{const r=await fetch(ROOT+url,{method,headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||`Error HTTP ${r.status}`);setNotice(d.notice||'Operación registrada');await refresh();return d;}catch(e){setError(String(e));return null;}};
 const loadDetail=async(id:string)=>{setError('');setDetail(null);try{const r=await fetch(ROOT+'/necesidades/'+id+'/gestion',{headers:headersFor(id)});const d=await r.json();if(!r.ok)throw Error(d.error||'No autorizado');setDetail(d);}catch(e){setError(String(e));}};
 const operate=async(id:string,url:string,method:string,body:any,headers:Record<string,string>)=>{const d=await request(url,method,body,headers);if(d && !technicianId){if(body?.action==='cancelar'){setSelected('');setDetail(null);}else await loadDetail(id);}return d;};
 const chatHeaders=(id:string)=>technicianId?auth():headersFor(id);
 const openConversation=(techId:string)=>{setChatWith(techId);setChatMessages([]);setChatText('');setChatError('');setTimeout(()=>chatPanelRef.current?.scrollIntoView({behavior:'smooth',block:'nearest'}),80);};
 const submitProposal=async(need:Need)=>{
  if(sendingProposal)return;
  const fields=['activities','materials','duration','conditions'] as const;
  if(fields.some(k=>!proposal[k].trim())){setError('Completa actividades, materiales, duración y condiciones antes de enviar la propuesta. Si algún dato no aplica, escribe «No aplica».');return;}
  if(!/^\d+$/.test(proposal.price)||!Number.isSafeInteger(Number(proposal.price))||Number(proposal.price)<=0){setError('Ingresa un valor válido mayor que cero, en pesos colombianos.');return;}
  const interest=need.interests?.find(i=>i.technicianId===technicianId);
  if(need.mode==='visita'&&!interest?.visitedAt){setError('Para enviar esta propuesta, primero debe agendarse y confirmarse la visita realizada.');return;}
  setSendingProposal(true);
  try{const result=await operate(need.id,'/necesidades/'+need.id+'/propuestas','POST',{...proposal,price:Number(proposal.price),technicianId},auth());
   if(result){setNotice('Propuesta enviada correctamente. El cliente podrá verla en «Mis solicitudes» → «Propuestas recibidas».');setProposal({activities:'',materials:'',duration:'',conditions:'',price:''});}
  }finally{setSendingProposal(false);}
 };
 useEffect(()=>{if(technicianId||!selected||!tokenFor(selected))return;const interval=setInterval(()=>{if(document.visibilityState==='visible')loadDetail(selected);},12000);return()=>clearInterval(interval);},[selected,technicianId]);
 const updateUnread=async()=>{
  if(technicianId)return;
  const owned=needs.filter(n=>!!tokenFor(n.id));
  const results=await Promise.all(owned.map(async n=>{
   try{const r=await fetch(`${ROOT}/necesidades/${encodeURIComponent(n.id)}/mensajes-pendientes`,{headers:headersFor(n.id)});
    if(!r.ok)return null;const d=await r.json();return [n.id,d.conversations||[]] as const;}catch{return null;}
  }));
  const perNeed:Record<string,number>={},perTech:Record<string,number>={};
  for(const row of results){if(!row)continue;perNeed[row[0]]=0;for(const c of row[1]){const count=Number(c.unread)||0;perNeed[row[0]]+=count;perTech[`${row[0]}:${c.technicianId}`]=count;}}
  setUnreadClient(perNeed);setUnreadTech(perTech);
 };
 const markRead=async(needId:string,techId:string)=>{
  try{await fetch(`${ROOT}/necesidades/${encodeURIComponent(needId)}/conversacion/${encodeURIComponent(techId)}/leido`,{method:'POST',headers:chatHeaders(needId)});
   if(technicianId)setMyStatus(prev=>({...prev,[needId]:{...prev[needId],unread:0}}));
   else{setUnreadClient(prev=>({...prev,[needId]:Math.max(0,(prev[needId]||0)-(unreadTech[`${needId}:${techId}`]||0))}));setUnreadTech(prev=>({...prev,[`${needId}:${techId}`]:0}));}
  }catch{}
 };
 const loadChat=async(needId:string,techId:string)=>{
  try{const r=await fetch(`${ROOT}/necesidades/${encodeURIComponent(needId)}/conversacion/${encodeURIComponent(techId)}`,{headers:chatHeaders(needId)});
   const d=await r.json();if(!r.ok)throw Error(d.error||`HTTP ${r.status}`);setChatMessages(d.messages||[]);setChatError('');await markRead(needId,techId);}
  catch(e){setChatError(String(e));}
 };
 const sendChat=async(needId:string,techId:string)=>{
  if(!chatText.trim()&&!chatImage)return;try{const r=await fetch(`${ROOT}/necesidades/${encodeURIComponent(needId)}/conversacion/${encodeURIComponent(techId)}`,{method:'POST',headers:{'Content-Type':'application/json',...chatHeaders(needId)},body:JSON.stringify({text:chatText.trim(),...(chatImage?{image:chatImage}:{})})});
   const d=await r.json();if(!r.ok)throw Error(d.error||`HTTP ${r.status}`);setChatText('');setChatImage(null);await loadChat(needId,techId);}
  catch(e){setChatError(String(e));}
 };
 useEffect(()=>{if(!selected||!chatWith)return;loadChat(selected,chatWith);const interval=setInterval(()=>loadChat(selected,chatWith),12000);return()=>clearInterval(interval);},[selected,chatWith,technicianId]);
 useEffect(()=>{if(!technicianId)return;const update=async()=>{const rows=await Promise.all(needs.map(async n=>{try{const r=await fetch(`${ROOT}/necesidades/${n.id}/mi-estado?technicianId=${encodeURIComponent(technicianId)}`,{headers:auth()});return r.ok?[n.id,await r.json()] as const:null;}catch{return null;}}));setMyStatus(Object.fromEntries(rows.filter((r):r is NonNullable<typeof r>=>r!==null)));};update();const interval=setInterval(()=>{refresh();update();},15000);return()=>clearInterval(interval);},[technicianId,needs.length]);
 useEffect(()=>{if(technicianId)return;updateUnread();const interval=setInterval(()=>{refresh();updateUnread();},12000);return()=>clearInterval(interval);},[technicianId,needs.length]);
  const normalized=(v:string)=>String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const myNeeds=needs.filter(n=>!!tokenFor(n.id));
 const isClosed=(status:string)=>['cancelada','cancelado','finalizada','finalizado','completada','completado','terminada','terminado'].includes(normalized(status));
 const activeNeeds=myNeeds.filter(n=>!isClosed(n.status));
 const notificationItems=technicianId
   ? needs.filter(n=>Number(myStatus[n.id]?.unread)>0).map(n=>({id:n.id,title:n.title,count:Number(myStatus[n.id]?.unread)||0,kind:'Mensajes nuevos'}))
   : myNeeds.flatMap(n=>{
       const messages=unreadClient[n.id]||0;
       const proposalsCount=(n.interests||[]).filter(i=>i.hasProposal||!!i.proposal).length;
       return [...(messages?[{id:n.id,title:n.title,count:messages,kind:'Mensajes nuevos'}]:[]),
         ...(proposalsCount&&!isClosed(n.status)?[{id:n.id,title:n.title,count:proposalsCount,kind:'Propuestas recibidas'}]:[])];
     });
 const notificationTotal=notificationItems.reduce((sum,item)=>sum+item.count,0);
 const restoreAccess=async()=>{
   const id=recoveryId.trim(),token=recoveryToken.trim();
   if(!/^[a-zA-Z0-9_-]{4,120}$/.test(id)||token.length<16||token.length>2048){setRecoveryError('Revisa el identificador y el código privado de recuperación.');return;}
   setRecoveryBusy(true);setRecoveryError('');
   try{
     const r=await fetch(`${ROOT}/necesidades/${encodeURIComponent(id)}/gestion`,{headers:{'X-Need-Token':token}});
     if(!r.ok)throw new Error('El identificador o el código privado no son válidos.');
     const d=await r.json();
     if(!d||d.id!==id)throw new Error('No fue posible verificar la solicitud.');
     localStorage.setItem('mo_need_'+id,token);
     setRecoveryOpen(false);setRecoveryToken('');setRecoveryId('');setSelected(id);setCredentialsFor(id);setCredentialsVisible(false);
     await refresh();setDetail(d);setNotice('Acceso recuperado. Conserva tu código privado en un lugar seguro.');
   }catch(e){setRecoveryError(String(e instanceof Error?e.message:e));}
   finally{setRecoveryBusy(false);}
 };
 const historicalNeeds=myNeeds.filter(n=>isClosed(n.status));
 const loadAssignedMap=async()=>{
  setAssignedLoading(true);
  setAssignedError('');
  setAssignedTechs([]);
  const assigned=activeNeeds.filter(n=>Boolean(n.selectedTechnicianId));
  if(!assigned.length){setAssignedLoading(false);return;}
  const rows=await Promise.all(assigned.map(async n=>{
    try{
      const r=await fetch(`${ROOT}/necesidades/${encodeURIComponent(n.id)}/tecnico-asignado`,{headers:headersFor(n.id)});
      if(!r.ok)throw new Error(`Solicitud ${n.title}: HTTP ${r.status}`);
      const d=await r.json();return {technician:d.technician||null,error:''};
    }catch(e){return {technician:null,error:String(e)};}
  }));
  const errors=rows.map(x=>x.error).filter(Boolean);
  if(errors.length)setAssignedError('No se pudo consultar la ubicación de algunas solicitudes. '+errors.join('; '));
  const unique=new Map<string,(typeof assignedTechs)[number]>();
  for(const row of rows){if(row.technician&&Number.isFinite(row.technician.location?.lat)&&Number.isFinite(row.technician.location?.lng))unique.set(`${row.technician.needId}:${row.technician.id}`,row.technician);}
  setAssignedTechs([...unique.values()]);
  setAssignedLoading(false);
 };
 useEffect(()=>{if(mapOpen&&!technicianId)loadAssignedMap();},[mapOpen,needs]);

 const matches=(needCategory:string)=>technicianCategories.some(cat=>{
   const a=normalized(canonicalCategory(cat)),b=normalized(canonicalCategory(needCategory));
   return a===b || a.includes(b) || b.includes(a);
 });
 const availableNeeds=needs.filter(n=>!isClosed(n.status) && !n.selectedTechnicianId);
 const visible=technicianId?availableNeeds.filter(n=>
   (categoryFilter==='Todas'||n.category===categoryFilter) &&
   (serviceFilter==='Todos'||n.specialty===serviceFilter) &&
   (attentionFilter!=='mis-especialidades'||matches(n.category)) &&
   (attentionFilter!=='sin-propuestas'||!n.interests?.some(i=>i.hasProposal||i.proposal)) &&
   (attentionFilter!=='urgentes'||n.urgent) &&
   (!searchFilter.trim()||normalized([n.title,n.description,n.category,n.specialty||'',n.sector].join(' ')).includes(normalized(searchFilter)))
 ).sort((a,b)=>sortFilter==='urgentes'?(Number(b.urgent)-Number(a.urgent))||String(b.id).localeCompare(String(a.id)):sortFilter==='antiguas'?String(a.id).localeCompare(String(b.id)):String(b.id).localeCompare(String(a.id))):activeNeeds;
 const displayedNeeds=technicianId?visible:[...activeNeeds,...historicalNeeds];
 const current=displayedNeeds.find(n=>n.id===selected);
 const details=(!technicianId&&detail?.id===selected)?detail:current;
 const interests=details?.interests||[];
 const proposals=interests.filter(i=>!!i.proposal);
 return <section id="mf-oportunidades" className="mx-auto max-w-6xl p-3 sm:p-4 space-y-6" aria-label="Gestión de necesidades">
 <div className="rounded-xl border border-blue-100 bg-white p-3 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <strong className="text-sm text-blue-950">Centro de notificaciones</strong>
   <div className="flex flex-wrap gap-2">
    <button type="button" aria-expanded={alertsOpen} onClick={()=>setAlertsOpen(v=>!v)} className="rounded-lg border border-blue-700 px-3 py-2 text-sm text-blue-900">Avisos {notificationTotal>0?`(${notificationTotal})`:''}</button>
    {!technicianId&&<button type="button" aria-expanded={recoveryOpen} onClick={()=>setRecoveryOpen(v=>!v)} className="rounded-lg border border-blue-700 px-3 py-2 text-sm text-blue-900">Recuperar solicitud</button>}
   </div>
  </div>
  {alertsOpen&&<div role="region" aria-label="Notificaciones de solicitudes" className="space-y-2">
    {notificationItems.length===0?<p className="text-sm text-slate-600">No hay avisos pendientes.</p>:notificationItems.map((item,i)=><button key={`${item.id}-${item.kind}-${i}`} type="button" className="w-full rounded-lg bg-blue-50 p-3 text-left text-sm hover:bg-blue-100" onClick={()=>{setSelected(item.id);if(!technicianId)loadDetail(item.id);setAlertsOpen(false);document.getElementById('mf-oportunidades')?.scrollIntoView({behavior:'smooth'});}}><strong>{item.kind} ({item.count})</strong> · {item.title}</button>)}
  </div>}
  {!technicianId&&recoveryOpen&&<form className="grid gap-2 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void restoreAccess();}}>
    <p className="sm:col-span-2 text-sm text-slate-700">Para recuperar una solicitud en otro navegador necesitas su identificador y su código privado original. No se recupera solo con el nombre o teléfono.</p>
    <label className="text-sm">Identificador de solicitud<input required value={recoveryId} onChange={e=>setRecoveryId(e.target.value)} className="mt-1 w-full rounded border p-2" autoComplete="off"/></label>
    <label className="text-sm">Código privado de acceso<input required type="password" value={recoveryToken} onChange={e=>setRecoveryToken(e.target.value)} className="mt-1 w-full rounded border p-2" autoComplete="off"/></label>
    {recoveryError&&<p role="alert" className="sm:col-span-2 text-sm text-red-700">{recoveryError}</p>}
    <button disabled={recoveryBusy} className="rounded-lg bg-blue-900 px-3 py-2 text-white sm:col-span-2" type="submit">{recoveryBusy?'Verificando…':'Verificar y recuperar acceso'}</button>
   </form>}
 </div>
 {error&&<p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3">{error}</p>}{notice&&<p role="status" className="rounded-lg bg-green-50 text-green-800 p-3">{notice}</p>}
 {!technicianId&&newNeedCredentials&&<div className="rounded-xl border-2 border-green-300 bg-green-50 p-4 space-y-3" role="region" aria-label="Datos de recuperación de la nueva solicitud">
  <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-green-950">Solicitud publicada correctamente · Guarda tus datos de recuperación</strong><button type="button" className="rounded border border-green-800 px-3 py-2 text-sm" onClick={()=>{setNewNeedCredentials(null);setCredentialsVisible(false);}}>Ocultar tarjeta</button></div>
  <p className="text-sm text-green-950">Estos datos permiten gestionar tu solicitud desde otro dispositivo. El código privado equivale a una contraseña: no lo compartas.</p>
  <div className="grid gap-3 sm:grid-cols-2">
   <div className="space-y-1 min-w-0"><label className="text-sm font-semibold">Identificador de solicitud</label><div className="flex flex-wrap gap-2"><input aria-label="Identificador de solicitud creada" readOnly value={newNeedCredentials.id} className="min-w-0 flex-1 rounded border bg-white p-2 text-xs"/><button type="button" className="rounded border border-green-800 px-3 py-2 text-sm" onClick={()=>void copyCredential(newNeedCredentials.id,'Identificador copiado')}>Copiar ID</button></div></div>
   <div className="space-y-1 min-w-0"><label className="text-sm font-semibold">Código privado de acceso</label><div className="flex flex-wrap gap-2"><input aria-label="Código privado de solicitud creada" readOnly type={credentialsVisible?'text':'password'} value={newNeedCredentials.token} className="min-w-0 flex-1 rounded border bg-white p-2 text-xs"/><button type="button" className="rounded border border-green-800 px-3 py-2 text-sm" onClick={()=>setCredentialsVisible(v=>!v)}>{credentialsVisible?'Ocultar':'Mostrar'}</button><button type="button" className="rounded border border-green-800 px-3 py-2 text-sm" onClick={()=>void copyCredential(newNeedCredentials.token,'Código copiado')}>Copiar código</button></div></div>
  </div>
  {credentialsCopied&&<p role="status" className="text-sm text-green-900">{credentialsCopied}</p>}
 </div>}
 {!technicianId&&<><header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl sm:text-2xl font-extrabold">Publicar una necesidad</h2>{publishOpen&&<p className="text-sm text-slate-600">Sin registro y sin presupuesto previo. Conserva este navegador para gestionar tus solicitudes.</p>}</div><button type="button" aria-expanded={publishOpen} className="rounded-lg border border-blue-800 px-4 py-2 text-blue-900 font-semibold" onClick={onTogglePublish}>{publishOpen?'Cerrar formulario':'Abrir formulario'}</button></header>
 {publishOpen&&hireIntent&&<div role="status" className="mx-3 mt-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
  Has consultado a <strong>{hireIntent.technicianName}</strong>. Publica tu solicitud para recibir propuestas.
  La contratación solo se formaliza cuando aceptes una propuesta; este técnico debe manifestar interés y cumplir las categorías de su perfil.
  <button type="button" className="ml-3 underline" onClick={()=>setHireIntent(null)}>Quitar referencia</button>
 </div>}
 {publishOpen&&<form className="bg-white rounded-xl p-3 sm:p-4 grid gap-3 md:grid-cols-2" onSubmit={async e=>{e.preventDefault();const d=await request('/necesidades','POST',{...form,title:titleFromDescription(form.description)});if(d?.accessToken){localStorage.setItem('mo_need_'+d.need.id,d.accessToken);setSelected(d.need.id);setNewNeedCredentials({id:d.need.id,token:d.accessToken});setCredentialsFor(d.need.id);setCredentialsVisible(false);setNotice('Solicitud publicada correctamente. Guarda sus datos privados de recuperación antes de cerrar esta página.');await refresh();await loadDetail(d.need.id);setForm(previous=>({...previous,title:'',description:'',category:'',specialty:'',mode:'normal',urgent:false,sector:'',availableAt:''}));onTogglePublish?.();}}}>
 <label className="grid gap-1 text-sm font-semibold">1. Nombre del cliente *
 <input required maxLength={120} className="border p-3 rounded-lg font-normal" placeholder="Escribe tu nombre o apodo" value={form.clientName} onChange={e=>setForm({...form,clientName:e.target.value})}/><span className="text-xs font-normal text-slate-500">No necesitas registrarte. Tu nombre se conservará durante esta sesión.</span></label>
 <label className="grid gap-1 text-sm font-semibold">2. Categoría del servicio *
 <select required className="border p-3 rounded-lg font-normal" value={form.category} onChange={e=>setForm({...form,category:e.target.value,specialty:'',title:''})}><option value="">Selecciona una categoría</option>{catalog.map(c=><option key={c.category} value={c.category}>{c.category}</option>)}</select></label>
 <label className="grid gap-1 text-sm font-semibold">3. Servicio específico *
 <select required className="border p-3 rounded-lg font-normal" value={form.specialty} disabled={!form.category} onChange={e=>setForm({...form,specialty:e.target.value,title:''})}><option value="">{form.category?'Selecciona un servicio':'Primero selecciona una categoría'}</option>{(catalog.find(c=>c.category===form.category)?.specialties||[]).map(service=><option key={service} value={service}>{service}</option>)}</select></label>
 <label className="grid gap-1 text-sm font-semibold md:col-span-2">4. Descripción del trabajo *
 <textarea required maxLength={3000} rows={4} className="border p-3 rounded-lg font-normal" placeholder="Ej. Mi lavadora no centrifuga y hace mucho ruido. Necesito revisión y reparación." value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/><span className="text-xs font-normal text-slate-500">Escribe qué necesitas. El título de la solicitud se generará automáticamente a partir de la primera frase.</span></label>
 <label className="grid gap-1 text-sm font-semibold md:col-span-2">5. Ubicación del servicio (sector o barrio) *
 <input required maxLength={120} className="border p-3 rounded-lg font-normal" placeholder="Barrio o sector donde se realizará el trabajo" value={form.sector} onChange={e=>setForm({...form,sector:e.target.value})}/></label>
 <label className="grid gap-1 text-sm font-semibold">6. Fecha deseada *
 <input required type="datetime-local" className="border p-3 rounded-lg font-normal" value={form.availableAt} onChange={e=>setForm({...form,availableAt:e.target.value})}/></label>
 <label className="grid gap-1 text-sm font-semibold">7. Tipo de servicio
 <select className="border p-3 rounded-lg font-normal" value={form.mode} onChange={e=>setForm({...form,mode:e.target.value})}><option value="normal">Servicio normal</option><option value="visita">Requiere visita técnica</option></select></label>
 <label className="flex gap-2 items-center"><input type="checkbox" checked={form.urgent} onChange={e=>setForm({...form,urgent:e.target.checked})}/> Necesito atención urgente</label>
 <button className="bg-orange-500 text-white font-bold rounded-lg p-3">Publicar necesidad</button></form>}</>}
 <div className="space-y-3"><h3 className="text-xl font-bold">{technicianId?'Tablero de oportunidades':'Mis solicitudes'} {((technicianId?Object.values(myStatus).reduce((sum,x)=>sum+(x.unread||0),0):Object.values(unreadClient).reduce((sum,x)=>sum+x,0))>0)&&<span role="status" className="ml-2 inline-flex rounded-full bg-orange-500 px-2 py-0.5 text-sm text-white">🔔 {technicianId?Object.values(myStatus).reduce((sum,x)=>sum+(x.unread||0),0):Object.values(unreadClient).reduce((sum,x)=>sum+x,0)} sin leer</span>}</h3>
 {!technicianId&&<div className="space-y-3"><button type="button" className="rounded-lg border border-blue-800 px-4 py-2 text-blue-900" onClick={()=>setMapOpen(v=>!v)}>{mapOpen?'Cerrar mapa de técnicos contratados':'Ver técnicos contratados en el mapa'}</button>{mapOpen&&<div className="rounded-xl border p-3 space-y-3"><p className="text-sm text-slate-600">Solo se muestran las ubicaciones profesionales de técnicos con propuestas aceptadas en tus solicitudes activas.</p>{assignedLoading?<p role="status" className="text-sm text-slate-600">Consultando técnicos contratados…</p>:<><p className="text-sm font-semibold text-blue-900">{assignedTechs.length} técnico(s) contratado(s) con ubicación disponible</p>{assignedError&&<p role="alert" className="text-sm text-red-700">{assignedError}</p>}<AssignedTechniciansMap technicians={assignedTechs}/></>}</div>}</div>}
 {technicianId&&<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 rounded-xl bg-slate-50 p-3"><label className="text-sm font-semibold">Buscar solicitud<input className="mt-1 w-full border rounded p-2 font-normal" placeholder="Servicio o barrio" value={searchFilter} onChange={e=>setSearchFilter(e.target.value)}/></label><label className="text-sm font-semibold">Categoría<select className="mt-1 w-full border rounded p-2 font-normal" value={categoryFilter} onChange={e=>{setCategoryFilter(e.target.value);setServiceFilter('Todos');}}><option value="Todas">Todas las categorías</option>{[...new Set(needs.map(n=>n.category))].sort().map(cat=><option key={cat} value={cat}>{cat}</option>)}</select></label><label className="text-sm font-semibold">Servicio<select className="mt-1 w-full border rounded p-2 font-normal" value={serviceFilter} onChange={e=>setServiceFilter(e.target.value)}><option value="Todos">Todos los servicios</option>{[...new Set(needs.filter(n=>categoryFilter==='Todas'||n.category===categoryFilter).map(n=>n.specialty).filter((v):v is string=>!!v))].sort().map(service=><option key={service} value={service}>{service}</option>)}</select></label><label className="text-sm font-semibold">Mostrar<select className="mt-1 w-full border rounded p-2 font-normal" value={attentionFilter} onChange={e=>setAttentionFilter(e.target.value)}><option value="sin-atender">Sin atender (abiertas)</option><option value="mis-especialidades">Mis especialidades</option><option value="sin-propuestas">Sin propuestas</option><option value="urgentes">Urgentes</option></select></label><label className="text-sm font-semibold sm:col-span-2">Ordenar<select value={sortFilter} onChange={e=>setSortFilter(e.target.value as 'recientes'|'antiguas'|'urgentes')} className="mt-1 w-full rounded border p-2 font-normal"><option value="recientes">Más recientes</option><option value="antiguas">Más antiguas</option><option value="urgentes">Urgentes primero</option></select></label><button type="button" className="self-end rounded border border-slate-300 p-2 text-sm sm:col-span-2" onClick={()=>{setCategoryFilter('Todas');setServiceFilter('Todos');setAttentionFilter('sin-atender');setSearchFilter('');setSortFilter('recientes');}}>Limpiar filtros</button><p className="sm:col-span-2 lg:col-span-4 text-xs text-slate-600">{visible.length} solicitudes abiertas. Puedes consultar todas, pero solo participar en las categorías registradas en tu perfil.</p></div>}
 {!visible.length&&<p className="text-sm text-slate-600">{technicianId?'No hay solicitudes abiertas que coincidan con los filtros seleccionados.':historicalNeeds.length?'No tienes solicitudes activas. Consulta las canceladas o finalizadas en el historial.':'Todavía no tienes solicitudes guardadas en este navegador.'}</p>}
 {displayedNeeds.map((n,index)=><React.Fragment key={n.id}>{!technicianId&&index===activeNeeds.length&&historicalNeeds.length>0&&<div className="border-t pt-5 mt-6 space-y-1"><h3 className="text-xl font-bold">Historial de solicitudes</h3><p className="text-sm text-slate-600">Solicitudes canceladas y finalizadas. Se conservan para consulta y trazabilidad.</p></div>}<article className="bg-white rounded-xl p-4 border space-y-3">
 <div className="flex flex-wrap justify-between gap-2"><strong>{n.title} {((technicianId?myStatus[n.id]?.unread:unreadClient[n.id])||0)>0&&<span className="ml-2 rounded-full bg-orange-500 text-white text-xs px-2 py-1">{technicianId?myStatus[n.id]?.unread:unreadClient[n.id]} nuevo(s)</span>}</strong><span className="text-sm rounded-full bg-blue-50 text-blue-900 px-3 py-1">{n.status}</span></div>
 <p className="text-sm">{n.description}</p><p className="text-sm text-slate-600">Cliente: {n.clientName || "No informado"}</p><p className="text-sm text-slate-600">{n.category}{n.specialty&&n.specialty!==n.category?` · ${n.specialty}`:''} · {n.sector} · {n.mode==='visita'?'Visita técnica':'Servicio normal'}</p>
 {!technicianId&&<div className="space-y-2"><button type="button" className="rounded-lg border border-blue-700 px-3 py-2 text-sm text-blue-900" aria-expanded={credentialsFor===n.id} onClick={()=>toggleCredentials(n.id)}>{credentialsFor===n.id?'Ocultar datos de recuperación':'Mis datos de recuperación'}</button>
 {credentialsFor===n.id&&<div className="rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-3" aria-label={`Datos privados de recuperación de ${n.title}`}>
  <p className="text-sm text-blue-950">Solo consulta estos datos en un dispositivo de confianza. No compartas el código privado.</p>
  <div className="grid gap-3 sm:grid-cols-2">
   <div className="space-y-1 min-w-0"><label className="text-sm font-semibold">Identificador de solicitud</label><div className="flex flex-wrap gap-2"><input readOnly aria-label="Identificador para recuperar solicitud" value={n.id} className="min-w-0 flex-1 rounded border bg-white p-2 text-xs"/><button type="button" className="rounded border border-blue-700 px-3 py-2 text-sm" onClick={()=>void copyCredential(n.id,'Identificador copiado')}>Copiar ID</button></div></div>
   <div className="space-y-1 min-w-0"><label className="text-sm font-semibold">Código privado de acceso</label>{tokenFor(n.id)?<div className="flex flex-wrap gap-2"><input readOnly aria-label="Código privado para recuperar solicitud" type={credentialsVisible?'text':'password'} value={tokenFor(n.id)} className="min-w-0 flex-1 rounded border bg-white p-2 text-xs"/><button type="button" className="rounded border border-blue-700 px-3 py-2 text-sm" onClick={()=>setCredentialsVisible(v=>!v)}>{credentialsVisible?'Ocultar':'Mostrar'}</button><button type="button" className="rounded border border-blue-700 px-3 py-2 text-sm" onClick={()=>void copyCredential(tokenFor(n.id),'Código copiado')}>Copiar código</button></div>:<p className="text-sm text-red-700">Este navegador no tiene el código privado de esta solicitud.</p>}</div>
  </div>
  {credentialsCopied&&<p role="status" className="text-sm text-blue-900">{credentialsCopied}</p>}
 </div>}</div>}
 <button className="rounded-lg bg-blue-950 text-white px-4 py-2" onClick={async()=>{setProfileWarning('');if(technicianId&&!matches(n.category)){setProfileWarning(n.id);}if(selected===n.id){setSelected('');setDetail(null);setChatWith('');}else{setSelected(n.id);if(!technicianId)await loadDetail(n.id);}}}>{selected===n.id?'Cerrar':technicianId?'Ver oportunidad':'Gestionar mi solicitud'}</button>
 {technicianId&&myStatus[n.id]?.hasInterest&&selected!==n.id&&<button className="ml-2 rounded-lg bg-orange-500 text-white px-4 py-2" onClick={()=>{setSelected(n.id);setChatWith(technicianId);setChatMessages([]);setChatError('');}}>Mensajes de esta solicitud{myStatus[n.id]?.unread?` (🔔 ${myStatus[n.id].unread} sin leer)`:''}</button>}
 {selected===n.id&&technicianId&&profileWarning===n.id&&<p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900 text-sm">Esta solicitud pertenece a «{n.category}», una categoría que no figura en tu perfil. Puedes consultarla, pero para manifestar interés debes actualizar tus especialidades en tu perfil de técnico y completar la validación correspondiente.</p>}
 {selected===n.id&&<div className="border-t pt-4 space-y-4">
 {!technicianId&&detail?.id!==n.id&&<p role="status">Cargando información privada de la solicitud…</p>}
 {(!technicianId?detail?.id===n.id:true)&&<>
 <WorkTrustPanel key={`${n.id}-${technicianId||'cliente'}`} needId={n.id} technicianId={technicianId} selectedTechnicianId={details?.selectedTechnicianId||n.selectedTechnicianId} status={details?.status||n.status} accessToken={!technicianId?tokenFor(n.id):undefined}/>
 <div className="grid grid-cols-2 gap-3"><div className="rounded-lg bg-blue-50 p-3"><p className="text-sm">Técnicos interesados</p><strong className="text-2xl">{interests.length}</strong></div><div className="rounded-lg bg-orange-50 p-3"><p className="text-sm">Propuestas recibidas</p><strong className="text-2xl">{proposals.length}</strong></div></div>
 {!technicianId?<>
 <h4 className="font-bold">Técnicos interesados y propuestas</h4>
 {!interests.length&&<p className="text-sm text-slate-600">Aún no hay técnicos interesados.</p>}
 {interests.map(i=><div key={i.technicianId} className="rounded-lg border p-3 space-y-2"><div className="flex items-center gap-3">{i.technician?.avatar&&<img src={i.technician.avatar} alt="Foto del técnico" className="w-12 h-12 rounded-full object-cover"/>}<div><strong>{i.technician?.name||'Técnico no disponible'}</strong><p className="text-sm text-slate-600">{i.technician?.specialtyTitle||i.technician?.category||'Oficio no informado'}</p></div></div><p className="text-sm">{i.proposal?'Propuesta recibida':i.visitAt?'Visita agendada':'Interés recibido'}</p>
 {i.proposal&&<div className="rounded-lg bg-slate-50 p-3 space-y-1 text-sm"><p><b>Actividades:</b> {i.proposal.activities}</p><p><b>Materiales:</b> {i.proposal.materials}</p><p><b>Duración:</b> {i.proposal.duration}</p><p><b>Condiciones:</b> {i.proposal.conditions}</p><p><b>Valor:</b> {i.proposal.price===0?'Pendiente de cotización':i.proposal.price.toLocaleString('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0})}</p></div>}
 {n.mode==='visita'&&!i.visitedAt&&!details?.selectedTechnicianId&&<div className="flex flex-wrap gap-2"><input aria-label="Fecha de visita" type="datetime-local" className="border rounded p-2" value={visitAt} onChange={e=>setVisitAt(e.target.value)}/><button disabled={!visitAt} className="rounded bg-blue-700 text-white p-2 disabled:opacity-40" onClick={()=>operate(n.id,'/necesidades/'+n.id+'/visita','PATCH',{technicianId:i.technicianId,action:'agendar',visitAt},headersFor(n.id))}>Agendar visita</button></div>}
 {i.proposal&&i.proposal.price>0&&!details?.selectedTechnicianId&&<button className="rounded bg-orange-500 text-white p-2" onClick={()=>{if(window.confirm('¿Aceptar esta propuesta?'))operate(n.id,'/necesidades/'+n.id+'/seleccionar','POST',{technicianId:i.technicianId},headersFor(n.id));}}>Aceptar propuesta</button>}
 {i.proposal?.price===0&&!i.selected&&<p className="text-sm text-amber-800">Cotización pendiente: coordina la visita y acuerda el valor antes de aceptar.</p>}{i.selected&&<p className="text-green-800 font-semibold">Propuesta aceptada. Coordina el servicio mediante el chat.</p>}<button className="rounded border border-blue-800 text-blue-900 px-3 py-2" onClick={()=>openConversation(i.technicianId)}>Abrir conversación con el técnico {unreadTech[`${n.id}:${i.technicianId}`]>0?`(🔔 ${unreadTech[`${n.id}:${i.technicianId}`]} nuevos)`:''}</button></div>)}
 {details?.selectedTechnicianId&&n.status==='Propuesta aceptada'&&<p className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-sm">La propuesta está aceptada. El técnico puede iniciar sin pago anticipado; pagarás después de aprobar la entrega.</p>}
 {!technicianId&&n.selectedTechnicianId&&!isClosed(n.status)&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2"><h4 className="font-semibold">Abonos parciales · Solo simulación</h4><p className="text-xs">Registra anticipos ficticios antes del pago final. No se realiza ningún cargo bancario.</p><label className="block text-sm">Importe del abono en COP<input aria-label="Valor del abono simulado" type="number" min="1" step="1" value={advanceAmount} onChange={e=>setAdvanceAmount(e.target.value)} className="mt-1 w-full rounded border p-2"/></label><div className="flex flex-wrap gap-2">{['Bre-B (llaves)','PSE','Tarjeta'].map(method=><button key={method} type="button" className="rounded border border-amber-700 bg-white px-3 py-2 text-sm" onClick={()=>{const amount=Number(advanceAmount);if(!Number.isSafeInteger(amount)||amount<=0){window.alert('Indica un importe entero positivo.');return;}if(window.confirm(`Registrar abono ficticio de $${amount.toLocaleString('es-CO')} por ${method}?`))void operate(n.id,'/necesidades/'+n.id+'/abonos-simulados','POST',{amount,method,scenario:paymentScenario},headersFor(n.id));}}>Abonar con {method}</button>)}</div><p className="text-xs">Resultado de simulación: {paymentScenario==='approved'?'Aprobado':paymentScenario==='rejected'?'Rechazado':'Pendiente'} (selector de pago final).</p></div>}
 {!!details?.simulatedAdvances?.length&&<div className="rounded-lg border p-3"><h4 className="font-semibold text-sm">Historial de abonos simulados</h4>{details.simulatedAdvances.map(a=><p className="text-xs py-1" key={a.id}>{new Date(a.confirmedAt).toLocaleString('es-CO')} · {a.method} · ${a.amount.toLocaleString('es-CO')} · {a.status} · {a.reference}</p>)}</div>}
 {!technicianId&&<div className="rounded-xl border border-blue-200 p-3 space-y-2"><h4 className="font-semibold">Identificación del cliente</h4><p className="text-xs">Opcional. La identidad solo se considera verificada tras revisión administrativa. No se guarda el número completo.</p><p className="text-xs">Estado: {details?.clientIdentity?.verifiedAt?'Verificada':details?.clientIdentity?'Pendiente de revisión':'Sin identificación'}</p><div className="flex flex-wrap gap-2"><select aria-label="Tipo de documento" value={identityType} onChange={e=>setIdentityType(e.target.value)} className="rounded border p-2"><option>CC</option><option>CE</option><option>PAS</option></select><input aria-label="Número de identificación" type="text" autoComplete="off" placeholder="Número de documento" value={identityNumber} onChange={e=>setIdentityNumber(e.target.value)} className="min-w-0 flex-1 rounded border p-2"/><button type="button" className="rounded bg-blue-950 px-3 py-2 text-white" onClick={()=>{if(!window.confirm('Enviar identificación para revisión administrativa?'))return;void operate(n.id,'/necesidades/'+n.id+'/identificacion','POST',{type:identityType,number:identityNumber},headersFor(n.id));setIdentityNumber('');}}>Enviar para revisión</button></div></div>}
 {n.status==='Pendiente de pago'&&<div className="rounded-xl border border-green-300 bg-green-50 p-3 space-y-3"><h4 className="font-bold text-green-950">Trabajo recibido conforme · Pago al finalizar</h4><p className="text-sm">Saldo por pagar: ${Math.max(0,Number(details?.interests.find(i=>i.selected)?.proposal?.price||0)-(details?.simulatedAdvances||[]).filter(a=>a.status==='aprobado').reduce((v,a)=>v+a.amount,0)).toLocaleString('es-CO')} COP. No incluye póliza ni seguros. Todos los pagos son ficticios.</p><label className="block text-sm font-semibold">Escenario de prueba<select aria-label="Resultado simulado" className="mt-1 block rounded border bg-white p-2" value={paymentScenario} onChange={e=>setPaymentScenario(e.target.value as 'approved'|'rejected'|'pending')}><option value="approved">Pago aprobado</option><option value="rejected">Pago rechazado</option><option value="pending">Pago pendiente</option></select></label><div className="flex flex-wrap gap-2">{['Bre-B (llaves)','PSE','Tarjeta'].map(method=><button key={method} className="rounded-lg bg-green-700 text-white px-3 py-2" onClick={()=>{if(window.confirm(`¿Simular ${paymentScenario==='approved'?'aprobación':paymentScenario==='rejected'?'rechazo':'pago pendiente'} con ${method}? No se moverá dinero real.`))operate(n.id,'/necesidades/'+n.id+'/pago-final-simulado','POST',{method,scenario:paymentScenario},headersFor(n.id));}}>Simular con {method}</button>)}</div></div>}
 {details?.simulatedFinalPayment&&<div className="rounded-xl border border-green-300 bg-white p-3 space-y-2"><h4 className="font-bold">Comprobante de pago simulado</h4><p className="text-xs text-red-700 font-semibold">DOCUMENTO DE PRUEBA · SIN VALIDEZ BANCARIA</p><p className="text-sm">Referencia: {details.simulatedFinalPayment.reference}</p><p className="text-sm">Valor: ${details.simulatedFinalPayment.amount.toLocaleString('es-CO')} COP · {details.simulatedFinalPayment.method}</p><p className="text-sm">Fecha: {new Date(details.simulatedFinalPayment.confirmedAt).toLocaleString('es-CO')}</p><button type="button" className="rounded border border-blue-700 px-3 py-2 text-sm" onClick={()=>printSimulationReceipt(details)}>Imprimir comprobante de prueba</button></div>}
 {!!details?.simulatedPaymentAttempts?.length&&<div className="rounded-xl border p-3 space-y-2"><h4 className="font-bold">Historial de operaciones ficticias</h4><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">Fecha</th><th className="p-2">Medio</th><th className="p-2">Estado</th><th className="p-2">Valor</th><th className="p-2">Referencia</th></tr></thead><tbody>{details.simulatedPaymentAttempts.map((tx,i)=><tr key={`${tx.reference}-${i}`} className="border-t"><td className="p-2">{new Date(tx.confirmedAt).toLocaleString('es-CO')}</td><td className="p-2">{tx.method}</td><td className="p-2">{tx.status}</td><td className="p-2">${tx.amount.toLocaleString('es-CO')}</td><td className="p-2">{tx.reference}</td></tr>)}</tbody></table></div></div>}
 {n.status==='Pendiente de confirmación'&&<div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2"><p className="font-semibold">El técnico marcó el trabajo como terminado. Confirma la entrega o reporta que hay ajustes pendientes.</p><div className="flex flex-wrap gap-2"><button className="rounded bg-green-700 text-white px-3 py-2" onClick={()=>{if(window.confirm('¿Confirmas que recibiste el trabajo conforme? Se habilitará el pago final simulado.'))operate(n.id,'/necesidades/'+n.id+'/confirmar-entrega','PATCH',{action:'confirmar'},headersFor(n.id));}}>Confirmar trabajo recibido</button><button className="rounded border border-amber-700 text-amber-900 px-3 py-2" onClick={()=>{if(window.confirm('¿Devolver el trabajo a En ejecución para solicitar ajustes?'))operate(n.id,'/necesidades/'+n.id+'/confirmar-entrega','PATCH',{action:'reportar'},headersFor(n.id));}}>Solicitar ajustes</button></div></div>}
 {!details?.selectedTechnicianId&&!isClosed(n.status)&&<div className="space-y-2"><h4 className="font-bold">Editar mi solicitud</h4><textarea aria-label="Descripción actualizada" className="w-full border rounded p-2" value={detail?.description||''} onChange={e=>setDetail(d=>d?{...d,description:e.target.value}:d)}/><input aria-label="Nueva fecha" type="datetime-local" className="border rounded p-2" value={detail?.availableAt||''} onChange={e=>setDetail(d=>d?{...d,availableAt:e.target.value}:d)}/><div className="flex flex-wrap gap-2"><button className="rounded bg-blue-700 text-white p-2" onClick={()=>operate(n.id,'/necesidades/'+n.id+'/cliente','PATCH',{action:'actualizar',description:detail?.description,availableAt:detail?.availableAt},headersFor(n.id))}>Guardar cambios</button><button className="rounded border border-red-400 text-red-700 p-2" onClick={()=>{if(window.confirm('¿Cancelar esta necesidad?'))operate(n.id,'/necesidades/'+n.id+'/cliente','PATCH',{action:'cancelar'},headersFor(n.id));}}>Cancelar solicitud</button></div></div>}
 </>:<>
 <h4 className="font-bold">Gestión del técnico</h4>{myStatus[n.id]?.unread>0&&<p role="status" className="rounded-lg bg-blue-50 p-3 text-blue-900">🔔 Tienes {myStatus[n.id].unread} mensaje(s) nuevo(s) del cliente.</p>}{myStatus[n.id]?.selected&&<p role="status" className="rounded-lg bg-green-50 p-3 text-green-800 font-semibold">¡El cliente aceptó tu propuesta! Abre la conversación para coordinar el servicio.</p>}
 {matches(n.category)&&!interests.some(i=>i.technicianId===technicianId)&&!n.selectedTechnicianId&&n.status!=='Cancelada'&&<button className="rounded bg-orange-500 text-white p-3" onClick={()=>operate(n.id,'/necesidades/'+n.id+'/interes','POST',{technicianId},auth())}>Manifestar interés</button>}
 {interests.some(i=>i.technicianId===technicianId)&&<>
 {n.mode==='visita'&&<div className="space-y-2"><p className="text-sm">{interests.find(i=>i.technicianId===technicianId)?.visitAt?'Visita agendada: '+interests.find(i=>i.technicianId===technicianId)?.visitAt:'Esperando que el cliente agende la visita'}</p><button disabled={!interests.find(i=>i.technicianId===technicianId)?.visitAt||!!interests.find(i=>i.technicianId===technicianId)?.visitedAt} className="border rounded p-2 disabled:opacity-40" onClick={()=>operate(n.id,'/necesidades/'+n.id+'/visita','PATCH',{technicianId,action:'realizada'},auth())}>Confirmar visita realizada</button></div>}
 {!n.selectedTechnicianId&&<div className="space-y-2"><h4 className="font-bold">Presentar propuesta</h4><div className="grid sm:grid-cols-2 gap-2">{(['activities','materials','duration','conditions'] as const).map(k=><input key={k} className="border p-2 rounded" placeholder={{activities:'Actividades',materials:'Materiales',duration:'Duración',conditions:'Condiciones'}[k]} value={proposal[k]} onChange={e=>setProposal({...proposal,[k]:e.target.value})}/>)}</div><label className="block text-sm font-semibold">Valor de la propuesta (COP) *<input aria-label="Precio en pesos colombianos" inputMode="numeric" type="text" pattern="[0-9]*" placeholder="Ej. 300000" className="mt-1 block border p-2 rounded font-normal" value={proposal.price} onChange={e=>setProposal({...proposal,price:e.target.value.replace(/\D/g,'').replace(/^0+(?=\d)/,'')})}/></label><button disabled={sendingProposal} className="rounded bg-blue-950 text-white p-3 disabled:opacity-50" onClick={()=>submitProposal(n)}>{sendingProposal?'Enviando…':'Enviar propuesta'}</button><p className="text-xs text-slate-600">Todos los campos son obligatorios. Si algo no aplica, escribe «No aplica». La propuesta aparecerá en Mis solicitudes del cliente.</p><p className="text-xs text-slate-600">Para servicios con visita, el servidor exige confirmar la inspección antes de presentar la propuesta.</p></div>}
 {myStatus[n.id]?.hasInterest&&<button className="rounded border border-blue-800 text-blue-900 px-3 py-2" onClick={()=>openConversation(technicianId!)}>Abrir chat con el cliente{myStatus[n.id]?.unread?` (🔔 ${myStatus[n.id].unread} sin leer)`:''}</button>}
 </>}
 </>}
 {chatWith&&selected===n.id&&<div ref={chatPanelRef} className="rounded-xl border border-blue-200 p-3 space-y-3"><div className="flex justify-between items-center"><h4 className="font-bold">Conversación privada · {n.title}</h4><button className="text-sm underline" onClick={()=>setChatWith('')}>Cerrar chat</button></div><p className="text-xs text-slate-600">Solo el cliente de esta solicitud y el técnico participante pueden acceder.</p><div className="max-h-72 overflow-y-auto space-y-2 bg-slate-50 p-3 rounded-lg" aria-live="polite">{!chatMessages.length&&<p className="text-sm text-slate-500">Aún no hay mensajes. Puedes coordinar una visita o aclarar los detalles del trabajo.</p>}{chatMessages.map(m=><div key={m.id} className={`rounded-lg p-2 text-sm ${m.sender===(technicianId?'tecnico':'cliente')?'bg-blue-100 ml-6':'bg-white mr-6'}`}><b>{m.sender==='cliente'?'Cliente':'Técnico'}:</b> {m.text}{m.image&&<img className="block mt-2 max-w-full max-h-64 rounded-lg object-contain" alt="Fotografía de la obra" src={`data:${m.image.mime};base64,${m.image.data}`}/>}<p className="text-xs text-slate-500">{new Date(m.createdAt).toLocaleString('es-CO')}</p></div>)}</div>{chatError&&<p role="alert" className="text-red-700 text-sm">{chatError}</p>}<label className="inline-flex items-center gap-2 text-sm cursor-pointer text-blue-900">📷 Adjuntar fotografía (JPG, PNG o WebP, máximo 1 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className="block text-xs max-w-full" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>1048576){setChatError('La imagen debe pesar como máximo 1 MB');e.target.value='';return;}const reader=new FileReader();reader.onload=()=>{const result=String(reader.result||'');setChatImage({mime:file.type,data:result.split(',')[1]||'',name:file.name});setChatError('');};reader.readAsDataURL(file);}}/></label>{chatImage&&<div className="flex gap-2 items-center text-sm"><span>Imagen lista para enviar</span><button className="underline" onClick={()=>setChatImage(null)}>Quitar imagen</button></div>}<form className="flex gap-2" onSubmit={e=>{e.preventDefault();sendChat(n.id,chatWith);}}><input className="border rounded-lg p-2 flex-1 min-w-0" maxLength={2000} aria-label="Mensaje privado" placeholder="Escribe tu mensaje…" value={chatText} onChange={e=>setChatText(e.target.value)}/><button className="bg-orange-500 text-white rounded-lg px-3" disabled={!chatText.trim()&&!chatImage}>Enviar</button></form></div>}
 </>}
 </div>}</article></React.Fragment>)}
 </div></section>;
}

function AssignedTechniciansMap({technicians}:{technicians:Array<{id:string;name:string;specialtyTitle:string;location:{lat:number;lng:number;neighborhood:string;city:string};needId:string;title:string}>}){
 const ref=React.useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!ref.current||!technicians.length)return;
  let active=true;let map:any;let resizeTimer:ReturnType<typeof setTimeout>|undefined;let resizeObserver:ResizeObserver|undefined;
  import('leaflet').then(L=>{
   if(!active||!ref.current)return;
   const areaBounds=L.latLngBounds([4.480000,-74.300000],[4.950000,-74.000000]);
   const first=technicians.find(t=>areaBounds.contains([t.location.lat,t.location.lng]));
   map=L.map(ref.current,{maxBounds:areaBounds,maxBoundsViscosity:1,zoomSnap:0,minZoom:9}).setView(first?[first.location.lat,first.location.lng]:areaBounds.getCenter(),12);
   const enforceBounds=()=>{const min=map.getBoundsZoom(areaBounds,true);if(Number.isFinite(min)){map.setMinZoom(min);if(map.getZoom()<min)map.setZoom(min,{animate:false});}map.panInsideBounds(areaBounds,{animate:false});};
   enforceBounds();map.on('resize',enforceBounds);
   L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(map);
   const bounds:Array<[number,number]>=[];
   for(const tech of technicians){const {lat,lng}=tech.location;if(!areaBounds.contains([lat,lng]))continue;bounds.push([lat,lng]);const marker=L.circleMarker([lat,lng],{radius:9,color:'#ff6a00',fillColor:'#ff6a00',fillOpacity:.85}).addTo(map);
    const popup=document.createElement('div');const strong=document.createElement('strong');strong.textContent=tech.name;popup.append(strong,document.createElement('br'),document.createTextNode(tech.specialtyTitle||''),document.createElement('br'),document.createTextNode(tech.title));marker.bindPopup(popup);
   }
   if(bounds.length>1)map.fitBounds(bounds,{padding:[30,30]});
   enforceBounds();
   requestAnimationFrame(()=>{if(active)map.invalidateSize(true);});
   resizeTimer=setTimeout(()=>{if(active)map.invalidateSize(true);},250);
   if(typeof ResizeObserver!=='undefined'){resizeObserver=new ResizeObserver(()=>{if(active)map.invalidateSize(true);});resizeObserver.observe(ref.current);}
  }).catch(e=>{console.error('No se pudo cargar Leaflet para técnicos contratados',e);});
  return()=>{active=false;if(resizeTimer)clearTimeout(resizeTimer);resizeObserver?.disconnect();if(map)map.remove();};
 },[technicians]);
 return technicians.length?<div ref={ref} style={{height:340,minHeight:340,width:'100%'}} className="mf-assigned-technicians-map rounded-lg overflow-hidden border border-blue-200" aria-label="Mapa de técnicos contratados"/>:<p className="text-sm text-slate-600">No hay técnicos contratados con ubicación registrada en solicitudes activas.</p>;
}
