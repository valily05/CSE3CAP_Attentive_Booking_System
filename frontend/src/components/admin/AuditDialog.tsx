"use client";
import {useEffect,useRef,type ReactNode} from "react";
import {useTranslations} from "next-intl";
import {ArrowRight,X} from "lucide-react";
import {useAppLocale} from "@/lib/i18n";
import {formatDateTime,formatFullDateTime,weekdayName} from "@/lib/time";
import {useDirectory} from "./useDirectory";
import styles from "./AuditDialog.module.css";

type HoursLine={weekday:number;start:number;end:number;mode:string;locationId:string};
type Change={field:string;from?:unknown;to?:unknown};
export type AuditDetail={changes?:Change[];clientName?:string;fromClientName?:string;psychologistName?:string;serviceId?:string;bookingServiceId?:string;bookingStart?:string;cancelReason?:string;urgentCode?:string;locationId?:string;locationIds?:string[];locale?:string;from?:string;to?:string;start?:string;end?:string;kind?:string;label?:string;slots?:number;optIn?:boolean;value?:string};
export type AuditEntry={at:string;actor:string;action:string;code?:string;detail?:AuditDetail};

/** Actions that edit existing values, so an entry without `changes` predates recording them. */
const EDITS=new Set(["settings","client:update","client:follow_up","client:change_email","client:admin_email_change","follow_up_email_template","location:contact","psychologist:hours"]);
const clock=(minutes:number)=>`${String(Math.floor(minutes/60)).padStart(2,"0")}:${String(minutes%60).padStart(2,"0")}`;

/** One history entry in full: who, when, what it was about, and the values before and after. */
export function AuditDialog({entry,summary,onClose}:{entry:AuditEntry;summary:string;onClose:()=>void}){
 const t=useTranslations("adminPortal.audit"),all=useTranslations(),locale=useAppLocale(),{catalog,psychologists}=useDirectory();
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const element=dialog.current;element?.showModal();return()=>element?.close()},[]);
 const {action}=entry,detail=entry.detail??{};
 const place=(id:string)=>id==="online"||!id?t("online"):catalog.locations.find(item=>item.id===id)?.name??id;
 const service=(id:string)=>{const found=catalog.services.find(item=>item.id===id);return found?(locale==="id"&&found.nameId||found.name):id};
 const hours=(lines:HoursLine[])=>lines.length?<ul className={styles.hours}>{lines.map((line,index)=><li key={index}><span>{weekdayName(line.weekday,locale)}</span><span>{clock(line.start)}–{clock(line.end)}</span><span>{place(line.mode==="online"?"online":line.locationId)}</span></li>)}</ul>:t("noHours");
 const show=(field:string,value:unknown):ReactNode=>{
  if(value===undefined)return <em>{t("notRecorded")}</em>;
  if(value===null)return <em>{t("builtIn")}</em>;
  if(value==="")return <em>{t("empty")}</em>;
  if(typeof value==="boolean")return t(value?"on":"off");
  if(Array.isArray(value))return hours(value as HoursLine[]);
  const text=String(value);
  if(field==="time")return formatDateTime(text,locale);
  if(field==="place")return place(text);
  if(field==="service")return service(text);
  if(field==="psychologist")return psychologists.find(item=>item.id===text)?.name??text;
  if(field==="change_cutoff_minute")return `${text} (${clock(Number(value))})`;
  if(field==="value"&&t.has(`value.${text}`))return t(`value.${text}`);
  return text;
 };
 const settingLabel=(field:string)=>`admin.${field.replace(/_(.)/g,(_,letter:string)=>letter.toUpperCase())}`;
 const label=(field:string)=>t.has(`field.${field}`)?t(`field.${field}`):all.has(settingLabel(field))?all(settingLabel(field)):field;

 const changes:Change[]=[];
 if(action.startsWith("status:")){const [from,to]=action.slice("status:".length).split("→");changes.push({field:"status",from:all(`bookings.status.${from}`),to:all(`bookings.status.${to}`)})}
 if((action==="reschedule"||action==="urgent:assignment-updated")&&detail.from!==detail.to)changes.push({field:"time",from:detail.from,to:detail.to});
 if(action==="client:archive")changes.push({field:"status",from:t("active"),to:t("archived")});
 if(action==="client:restore")changes.push({field:"status",from:t("archived"),to:t("active")});
 if(action==="urgent:link")changes.push({field:"client",from:detail.fromClientName??"",to:detail.clientName});
 if(action.startsWith("urgent:")&&detail.value)changes.push({field:"value",to:detail.value});
 if(action==="client:follow_up"&&!detail.changes&&detail.optIn!==undefined)changes.push({field:"optIn",to:detail.optIn});
 changes.push(...(detail.changes??[]));

 const code=entry.code||detail.urgentCode,serviceId=detail.serviceId??detail.bookingServiceId;
 const start=action==="created"||action==="urgent:assigned"?detail.start:action==="reschedule"||action==="urgent:assignment-updated"?undefined:detail.bookingStart;
 const blocked=action==="psychologist:unavailability";
 const branches=detail.locationIds?.length?detail.locationIds:detail.locationId?[detail.locationId]:[];
 const facts:[string,ReactNode][]=[
  [t("who"),entry.actor],
  [t("when"),formatFullDateTime(entry.at,locale)],
  ...(code?[[t("code"),code] as [string,ReactNode]]:[]),
  ...(detail.clientName&&action!=="urgent:link"?[[t("client"),detail.clientName] as [string,ReactNode]]:[]),
  ...(detail.psychologistName?[[t("psychologist"),detail.psychologistName] as [string,ReactNode]]:[]),
  ...(serviceId?[[t("service"),service(serviceId)] as [string,ReactNode]]:[]),
  ...(start?[[t("session"),formatDateTime(start,locale)] as [string,ReactNode]]:[]),
  ...(blocked&&detail.kind?[[t("type"),t.has(`kind.${detail.kind}`)?t(`kind.${detail.kind}`):detail.kind] as [string,ReactNode]]:[]),
  ...(blocked&&detail.start&&detail.end?[[t("period"),`${formatDateTime(detail.start,locale)} – ${formatDateTime(detail.end,locale)}`] as [string,ReactNode]]:[]),
  ...(blocked&&detail.label?[[t("label"),detail.label] as [string,ReactNode]]:[]),
  ...(detail.slots!==undefined?[[t("slots"),detail.slots] as [string,ReactNode]]:[]),
  ...(branches.length?[[t("branch"),branches.map(place).join(" · ")] as [string,ReactNode]]:[]),
  ...(detail.locale&&t.has(`locale.${detail.locale}`)?[[t("language"),t(`locale.${detail.locale}`)] as [string,ReactNode]]:[]),
  ...(detail.cancelReason?[[t("reason"),all(`bookings.reason.${detail.cancelReason}`)] as [string,ReactNode]]:[]),
 ];
 const note=changes.length?(action==="client:email_requested"?t("emailPending"):null):detail.changes?t("unchanged"):EDITS.has(action)?t("missing"):null;
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby="audit-details-title" onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===dialog.current)onClose()}}>
  <div className={styles.content}>
   <header className={styles.head}><div><p>{t("title")}</p><h2 id="audit-details-title">{summary}</h2></div><button type="button" className={styles.close} aria-label={all("common.close")} onClick={onClose}><X size={18} aria-hidden="true"/></button></header>
   <dl className={styles.facts}>{facts.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
   {(changes.length>0||note)&&<section className={styles.changes}><h3>{t("changes")}</h3>
    {changes.map((change,index)=><div key={`${change.field}:${index}`} className={styles.change}><h4>{label(change.field)}</h4><div className={styles.values}>{change.field!=="value"&&<><div className={styles.before}><small>{t("before")}</small><div>{show(change.field,change.from)}</div></div><ArrowRight size={16} aria-hidden="true"/></>}<div className={styles.after}><small>{t("after")}</small><div>{show(change.field,change.to)}</div></div></div></div>)}
    {note&&<p className={styles.note}>{note}</p>}
   </section>}
  </div>
 </dialog>;
}
