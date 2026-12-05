"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useTranslations} from "next-intl";
import {ArrowUpRight,CheckCircle2,Clock3,RefreshCw,Siren,UserRound,Video} from "lucide-react";
import {useApi} from "@/lib/useApi";
import {useAppLocale} from "@/lib/i18n";
import {formatFullDateTime} from "@/lib/time";
import {useAdminBranch,branchLocation,adminHref} from "./AdminBranch";
import styles from "./AdminPortal.module.css";
type AttentionItem={code:string;clientName:string;kind:"waiting"|"meeting_link"|"check_in";start:string|null;submittedAt:string;waitingMinutes:number};
export function DashboardAttention(){
 const t=useTranslations("dashboardAttention"),errors=useTranslations("errors"),branch=useAdminBranch(),locale=useAppLocale();
 const [limit,setLimit]=useState(8);
 const res=useApi<{items:AttentionItem[];total:number;waitWarningMinutes:number}>("/api/admin/attention?"+new URLSearchParams({location:branchLocation(branch)}));
 const reload=res.reload;
 useEffect(()=>{const refresh=()=>{if(!document.hidden)reload()};const timer=setInterval(refresh,30000);window.addEventListener("focus",refresh);return()=>{clearInterval(timer);window.removeEventListener("focus",refresh)}},[reload]);
 const items=res.data?.items??[];
 return <section className={`${styles.panel} ${styles.attentionPanel}`} aria-labelledby="dashboard-attention-title"><header><div><h2 id="dashboard-attention-title">{t("title")}</h2><p>{t("body")}</p></div><div className={styles.attentionHeaderActions}>{res.data&&<span className={styles.count}>{res.data.total}</span>}<button type="button" aria-label={t("refresh")} onClick={reload}><RefreshCw size={15}/></button></div></header>
 {res.error?<div className={styles.attentionMessage} role="alert"><p>{errors.has(res.error)?errors(res.error):errors("internal")}</p><button type="button" className="button-quiet" onClick={reload}>{t("retry")}</button></div>:!res.data?<p className={styles.attentionMessage} role="status">{t("loading")}</p>:!items.length?<div className={styles.attentionClear}><CheckCircle2 size={23}/><div><strong>{t("clearTitle")}</strong><p>{t("clearBody")}</p></div></div>:<><ul className={styles.attentionList}>{items.slice(0,limit).map(item=>{const Icon=item.kind==="waiting"?Siren:item.kind==="check_in"?UserRound:Video;return <li key={item.kind+item.code}><Link href={adminHref("/admin/urgent-requests/"+item.code,branch)} className={styles.attentionRow}><span className={styles.attentionIcon} data-kind={item.kind}><Icon size={18}/></span><div className={styles.attentionText}><strong>{t("kinds."+item.kind)}</strong><span>{item.clientName} · {item.code}</span><small>{item.kind==="waiting"?<><Clock3 size={12}/>{t("waiting",{minutes:item.waitingMinutes})}</>:item.start?formatFullDateTime(item.start,locale):null}</small></div><span className={styles.attentionAction}>{t("actions."+item.kind)}<ArrowUpRight size={15}/></span></Link></li>})}</ul><footer className={styles.attentionFooter}><span>{t("showing",{shown:Math.min(limit,items.length),total:res.data.total})}</span>{items.length>limit&&<button type="button" onClick={()=>setLimit(value=>value+8)}>{t("more")}</button>}<Link href={adminHref("/admin/urgent-requests",branch)}>{t("viewRequests")}<ArrowUpRight size={14}/></Link></footer></>}
 </section>
}
