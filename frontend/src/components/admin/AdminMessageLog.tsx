"use client";
import {useState} from "react";
import {ChevronDown,RefreshCw,RotateCcw,Mail,Search,X,CheckCircle2,Clock3,CircleX,MinusCircle} from "lucide-react";
import {api,errorCode} from "@/lib/api";
import {showToast} from "@/lib/toast";
import {useTranslations} from "next-intl";
import {useApi} from "@/lib/useApi";
import {formatDateTime} from "@/lib/time";
import {useAppLocale} from "@/lib/i18n";
import styles from "./AdminMessageLog.module.css";

export function AdminMessageLog(){
 const t=useTranslations("messageDelivery"),ui=useTranslations("settingsUi"),[open,setOpen]=useState(false);
 return <details className={styles.panel} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className={styles.summary}><span className={styles.mailIcon}><Mail size={19} aria-hidden="true"/></span><span className={styles.heading}><strong>{t("title")}</strong><small>{ui("deliverySubtitle")}</small></span><ChevronDown size={18} className={styles.chevron} aria-hidden="true"/></summary>
  {open&&<DeliveryRows/>}
 </details>
}

type Delivery={id?:string;clientName:string;code:string;kind:string;sentAt:string;status?:string;attempts?:number;canRetry?:boolean};
const STATUS_ICONS={sent:CheckCircle2,pending:Clock3,failed:CircleX,skipped:MinusCircle};
function DeliveryRows(){
 const t=useTranslations("messageDelivery"),w=useTranslations("workflow"),ui=useTranslations("settingsUi"),errors=useTranslations("errors"),locale=useAppLocale();
 const res=useApi<{messages:Delivery[]}>("/api/admin/messages");
 const [status,setStatus]=useState(""),[query,setQuery]=useState(""),[confirm,setConfirm]=useState<string|null>(null),[busy,setBusy]=useState(false),[failure,setFailure]=useState("");
 const rows=res.data?.messages.filter(row=>(!status||(row.status??"sent")===status)&&(!query.trim()||`${row.clientName} ${row.code}`.toLowerCase().includes(query.trim().toLowerCase())))??[];
 async function retry(id:string){setBusy(true);setFailure("");try{await api.post(`/api/admin/messages/${id}/retry`,{confirm:true});setConfirm(null);res.reload();showToast(w("retrySuccess"),false)}catch(e){setFailure(errorCode(e)==="not_changeable"?w("retryNotEligible"):errors.has(errorCode(e))?errors(errorCode(e)):errors("internal"));res.reload()}finally{setBusy(false)}}
 return <div className={styles.content}>
  <div className={styles.toolbar}>
   <label className={styles.search}><Search size={16} aria-hidden="true"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label={w("searchDelivery")} placeholder={w("searchDelivery")}/>{query&&<button type="button" aria-label={ui("clearSearch")} onClick={()=>setQuery("")}><X size={15}/></button>}</label>
   <select className={styles.statusFilter} value={status} onChange={e=>setStatus(e.target.value)} aria-label={w("deliveryStatus")}><option value="">{w("allStatuses")}</option>{["sent","pending","failed","skipped"].map(key=><option key={key} value={key}>{w("delivery_"+key)}</option>)}</select>
   <button type="button" className={styles.refresh} onClick={res.reload} aria-label={t("refresh")}><RefreshCw size={15} aria-hidden="true"/>{ui("refresh")}</button>
  </div>
  {failure&&<p role="alert" className={styles.error}>{failure}</p>}
  {confirm&&<div className={styles.confirm}><p>{w("retryConfirm")}</p><div><button type="button" disabled={busy} onClick={()=>void retry(confirm)}>{busy?w("sending"):w("confirmRetry")}</button><button type="button" disabled={busy} onClick={()=>setConfirm(null)}>{w("keep")}</button></div></div>}
  {res.error?<p role="alert" className={styles.error}>{errors.has(res.error)?errors(res.error):errors("internal")}</p>:!res.data?<p role="status" className={styles.loading}>{w("loadingDeliveries")}</p>:!rows.length?<div className={styles.empty}><span><Mail size={23} aria-hidden="true"/></span><strong>{query||status?w("noDeliveries"):ui("emailEmpty")}</strong><p>{query||status?w("noDeliveriesHint"):ui("emailEmptyHint")}</p>{(query||status)&&<button type="button" className={styles.refresh} onClick={()=>{setQuery("");setStatus("")}}>{w("clearFilters")}</button>}</div>:<div className={styles.tableWrap} role="region" tabIndex={0} aria-label={t("title")}><table className={styles.table}><thead><tr><th scope="col">{t("client")}</th><th scope="col">{t("code")}</th><th scope="col">{t("type")}</th><th scope="col">{w("deliveryStatus")}</th><th scope="col">{w("lastAttempt")}</th><th scope="col">{w("actions")}</th></tr></thead><tbody>{rows.map((row,i)=>{
   const state=(row.status??"sent") as keyof typeof STATUS_ICONS,Icon=STATUS_ICONS[state]??Mail;
   return <tr key={row.id??i}><td className={styles.client}>{row.clientName}</td><td><span className={row.code?styles.code:undefined}>{row.code||"—"}</span></td><td>{t.has("kinds."+row.kind)?t("kinds."+row.kind):row.kind}<small className={styles.attempts}>{w("attemptCount",{count:row.attempts??1})}</small></td><td><span className={styles.badge} data-status={state}><Icon size={13} aria-hidden="true"/>{w("delivery_"+state)}</span></td><td><time dateTime={row.sentAt}>{formatDateTime(row.sentAt,locale)}</time></td><td>{row.canRetry&&row.id?<button type="button" className={styles.retry} disabled={busy} onClick={()=>{setConfirm(row.id!);setFailure("")}}><RotateCcw size={14} aria-hidden="true"/>{w("retry")}</button>:row.status==="pending"?<small className={styles.review}>{w("pendingHint")}</small>:<span className={styles.muted}>—</span>}</td></tr>
  })}</tbody></table></div>}
  <footer className={styles.footer}><p>{ui("deliveryNote")}</p><details><summary>{ui("retryPolicy")}</summary><p>{w("deliveryScope")}</p><p>{w("providerNote")}</p></details></footer>
 </div>
}
