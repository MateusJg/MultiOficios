import React, {useCallback, useEffect, useState} from 'react';
import {Briefcase, X, MapPin, Filter, RefreshCw} from 'lucide-react';
import {ActiveUserProfile} from '../types';
import {techSession} from '../services/api';

type Need = {id:string;title:string;description:string;clientName?:string;category:string;sector:string;status:string;selectedTechnicianId?:string};
type Row = {need:Need;technicianName?:string;technicianSpecialty?:string};
const ended=(status:string)=>['finalizada','finalizado','cancelada','cancelado'].includes(status.toLowerCase());
const statusLabel=(s:string)=>s==='Propuesta aceptada'?'Contratado':s;

export const HistoryModal: React.FC<{activeProfile?:ActiveUserProfile;onClose:()=>void;contracts?:unknown[];onSelectContract?:(id:string)=>void}> = ({activeProfile,onClose})=>{
 const [filter,setFilter]=useState<'todas'|'activas'|'finalizadas'>('todas');
 const [rows,setRows]=useState<Row[]>([]);
 const [expanded,setExpanded]=useState('');
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const isTech=activeProfile?.role==='colaborador';
 const technicianId=isTech?(activeProfile?.collaboratorId||activeProfile?.id||''):'';
 const reload=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const response=await fetch('/api/necesidades');
   if(!response.ok)throw Error('No se pudieron consultar los trabajos');
   const needs:Need[]=await response.json();
   const selected=needs.filter(n=>!!n.selectedTechnicianId);
   if(isTech){
    if(!technicianId||!techSession.get()){setRows([]);setError('Inicia sesión como técnico para consultar tus trabajos.');return;}
    const mine=selected.filter(n=>n.selectedTechnicianId===technicianId);
    const verified=await Promise.all(mine.map(async (need): Promise<Row|null>=>{
     const r=await fetch(`/api/necesidades/${encodeURIComponent(need.id)}/mi-estado?technicianId=${encodeURIComponent(technicianId)}`,{headers:{Authorization:`Bearer ${techSession.get()}`}});
     return r.ok&&(await r.json()).selected?{need}:null;
    }));
    setRows(verified.filter((r):r is Row=>r!==null));
   }else if(activeProfile?.role==='cliente'){
    const owned=selected.filter(n=>{try{return !!localStorage.getItem('mo_need_'+n.id);}catch{return false;}});
    const verified=await Promise.all(owned.map(async (need): Promise<Row|null>=>{
     const token=localStorage.getItem('mo_need_'+need.id)||'';
     const r=await fetch(`/api/necesidades/${encodeURIComponent(need.id)}/gestion`,{headers:{'X-Need-Token':token}});
     if(!r.ok)return null;
     const d=await r.json();
     const interest=(d.interests||[]).find((i:{technicianId:string})=>i.technicianId===need.selectedTechnicianId);
     return {need,technicianName:interest?.technician?.name||'Técnico contratado',technicianSpecialty:interest?.technician?.specialtyTitle||''};
    }));
    setRows(verified.filter((r):r is Row=>r!==null));
   }else{setRows([]);setError('Selecciona el Modo Cliente o inicia sesión como técnico para consultar tus trabajos reales.');}
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setLoading(false);}
 },[activeProfile?.role,technicianId]);
 useEffect(()=>{reload();},[reload]);
 const filtered=rows.filter(({need})=>filter==='todas'||(filter==='finalizadas'?ended(need.status):!ended(need.status)));
 return <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Historial de Obras y Servicios">
  <div className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]" >
   <div className="bg-blue-950 text-white p-5 flex justify-between items-center gap-3"><div className="flex gap-3 items-center"><span className="rounded-xl bg-orange-500 p-2"><Briefcase size={22}/></span><div><h3 className="text-lg font-black">Historial de Obras y Servicios</h3><p className="text-xs text-blue-100">Solo solicitudes reales con propuestas aceptadas; sin contratos ni pagos de demostración.</p></div></div><button type="button" onClick={onClose} aria-label="Cerrar historial" className="rounded-full bg-white/10 p-2 hover:bg-white/20"><X size={20}/></button></div>
   <div className="flex flex-wrap items-center gap-2 p-4 bg-slate-50 border-b"><Filter size={16}/><span className="text-xs font-bold">Filtrar:</span>{([['todas',`Todas (${rows.length})`],['activas',`En curso (${rows.filter(r=>!ended(r.need.status)).length})`],['finalizadas',`Finalizadas (${rows.filter(r=>ended(r.need.status)).length})`]] as const).map(([key,label])=><button key={key} type="button" onClick={()=>{setFilter(key);setExpanded('');}} className={`rounded-lg px-3 py-2 text-xs font-bold ${filter===key?'bg-orange-500 text-white':'bg-white text-blue-950 border border-blue-100'}`}>{label}</button>)}<button type="button" onClick={reload} aria-label="Actualizar historial" className="ml-auto rounded-lg border p-2"><RefreshCw size={15}/></button></div>
   <div className="overflow-y-auto p-4 sm:p-5 space-y-3">{loading&&<p role="status">Cargando trabajos reales…</p>}{error&&<p role="alert" className="bg-red-50 text-red-800 p-3 rounded-lg">{error}</p>}{!loading&&!error&&filtered.length===0&&<p className="text-slate-500 text-sm py-8 text-center">No hay trabajos reales registrados en esta categoría.</p>}
   {!loading&&filtered.map(({need,technicianName,technicianSpecialty})=><article key={need.id} className="border border-blue-100 rounded-2xl p-4 bg-white space-y-2"><div className="flex justify-between gap-2 items-start"><div><h4 className="font-bold text-blue-950">{need.title}</h4><p className="text-xs text-slate-600">{isTech?`Cliente: ${need.clientName||'No informado'}`:`Técnico: ${technicianName||'Contratado'}`}</p></div><span className="rounded-full bg-blue-50 text-blue-900 px-3 py-1 text-xs">{statusLabel(need.status)}</span></div><p className="text-xs text-slate-600 flex gap-1 items-center"><MapPin size={13}/>{need.category} · {need.sector}</p><button type="button" onClick={()=>setExpanded(expanded===need.id?'':need.id)} className="rounded-lg bg-blue-950 text-white px-4 py-2 text-sm">{expanded===need.id?'Cerrar detalles':'Ver detalles'}</button>{expanded===need.id&&<div className="rounded-xl bg-slate-50 p-3 text-sm space-y-2"><p><b>Trabajo:</b> {need.description}</p><p><b>Estado:</b> {need.status}</p><p><b>Cliente:</b> {need.clientName||'No informado'}</p>{!isTech&&<p><b>Técnico:</b> {technicianName}{technicianSpecialty?` · ${technicianSpecialty}`:''}</p>}<p className="text-xs text-slate-600">Para chatear o gestionar el avance, abre este trabajo desde «Mis trabajos» o «Mis solicitudes».</p></div>}</article>)}
   </div>
  </div>
 </div>;
};
