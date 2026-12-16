"use client";

import {useState,type FormEvent} from "react";
import {useFormatter,useTranslations} from "next-intl";
import {CalendarDays,ShieldCheck,ArrowUpRight} from "lucide-react";
import styles from "./AdminAssistant.module.css";

type Client={id:string;name:string;email:string;role?:string};
export type ChatLookup={latest?:boolean;subject?:string;query:string;date:string;needsDate?:boolean;limited?:boolean;clients:Client[];schedule?:{client:Client;psychologist?:Client;date:string;timeZone:string;checkedAt:string;confirmed:number;bookings:{id:string;code:string;psychologistName:string;clientName?:string;branchName?:string;serviceName:string;mode:string;locationName?:string;onlineChannel?:string;start:string;end:string;status:string}[]}};
export type LookupChoice={lookupLatest?:boolean;psychologistId?:string;clientId?:string;lookupQuery?:string;lookupDate:string};

export function KnowledgeScheduleAnswer({lookup,disabled,onResolve}:{lookup:ChatLookup;disabled:boolean;onResolve:(choice:LookupChoice,label?:string)=>void}){
 const t=useTranslations("knowledge"),format=useFormatter(),[query,setQuery]=useState(""),[date,setDate]=useState("");
 const time=(value:string)=>format.dateTime(new Date(value),{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:"Asia/Jakarta"});
 function submit(event:FormEvent){event.preventDefault();if(lookup.needsDate){if(date)onResolve({lookupDate:date})}else if(query.trim().length>=2)onResolve({lookupQuery:query.trim(),lookupDate:lookup.date,lookupLatest:lookup.latest},t(lookup.subject==="psychologist"?"lookupPsychQueryQuestion":"lookupQueryQuestion",{name:query.trim(),date:lookup.date}))}
 const result=lookup.schedule;
 return <div className={styles.chatLookup}>
  <div className={styles.operationHeader}><p className={styles.lookupBadge}><ShieldCheck size={14}/>{t("lookupLocalAnswer")}</p>{result?.psychologist&&<a href={`/admin/schedules?date=${result.date}&psychologist=${encodeURIComponent(result.psychologist.id)}`}>{t("viewPsychologistSchedule")}<ArrowUpRight size={14}/></a>}</div>
  {result?<><p className={styles.lookupSummary}><CalendarDays size={17}/>{t(lookup.latest?"lookupLatestSummary":result.psychologist?"lookupPsychChatSummary":"lookupChatSummary",{name:result.psychologist?.name??result.client.name,count:result.confirmed,date:result.date})}</p><p className={styles.hint}>{t("lookupChecked",{time:time(result.checkedAt)})}</p>{result.bookings.length===0?<p>{t(lookup.latest?"lookupNoLatest":"lookupNoSessions")}</p>:<ul className={styles.sessionResults}>{result.bookings.map(booking=><li key={booking.id}><div><strong>{t("lookupTimeRange",{start:time(booking.start),end:time(booking.end)})}</strong><span>{t("lookupStatuses."+booking.status)}</span></div><p>{t(result.psychologist?"lookupClient":"lookupPsychologist")}: {result.psychologist?booking.clientName:booking.psychologistName}</p><p>{booking.serviceName} · {booking.mode==="in_person"?booking.locationName:t("lookupOnline")+(booking.onlineChannel?" · "+booking.onlineChannel:"")}</p>{booking.branchName&&<p>{t("lookupBranch")}: {booking.branchName}</p>}<code>{booking.code}</code><a className={styles.recordLink} href={`/admin/schedules?date=${result.date}&booking=${encodeURIComponent(booking.id)}`}>{t("viewBooking")}<ArrowUpRight size={13}/></a></li>)}</ul>}</>:<>
   <p>{lookup.needsDate?t("lookupAskDate"):lookup.clients.length?t("lookupSelect"):lookup.query?t(lookup.subject==="psychologist"?"lookupPsychNoMatch":"lookupPersonNoMatch",{name:lookup.query}):t(lookup.subject==="psychologist"?"lookupPsychAskName":"lookupAskName")}</p>
   {lookup.limited&&<p className={styles.hint}>{t("lookupLimited")}</p>}
   {!lookup.needsDate&&<div className={styles.inlineClients}>{lookup.clients.map(client=><button type="button" key={client.id} disabled={disabled} onClick={()=>onResolve({...client.role==="psychologist"?{psychologistId:client.id}:{clientId:client.id},lookupDate:lookup.date,lookupLatest:lookup.latest},t("lookupSelectedQuestion",{name:client.name,date:lookup.date}))}><strong>{client.name}</strong><small>{client.role==="psychologist"?t("lookupPsychologist"):client.email||t("lookupNoEmail")}</small></button>)}</div>}
   <form className={styles.lookupReply} onSubmit={submit}>{lookup.needsDate?<input type="date" aria-label={t("lookupChooseDate")} value={date} onChange={e=>setDate(e.target.value)} disabled={disabled}/>:<input aria-label={t(lookup.subject==="psychologist"?"lookupPsychSearchLabel":"lookupSearchLabel")} placeholder={t(lookup.subject==="psychologist"?"lookupPsychReplyPlaceholder":"lookupReplyPlaceholder")} value={query} onChange={e=>setQuery(e.target.value)} minLength={2} maxLength={100} disabled={disabled}/>}<button type="submit" disabled={disabled||(lookup.needsDate?!date:query.trim().length<2)}>{t("lookupReply")}</button></form>
  </>}
 </div>
}
