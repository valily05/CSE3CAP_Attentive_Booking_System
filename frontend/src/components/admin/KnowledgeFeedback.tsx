"use client";
import {useState} from "react";
import {ThumbsUp,ThumbsDown} from "lucide-react";
import {useTranslations} from "next-intl";
import {api} from "@/lib/api";
import styles from "./AdminAssistant.module.css";
export function KnowledgeFeedback({conversationId,index,initial}:{conversationId:string;index:number;initial?:{helpful:boolean;reason:string}}){
 const t=useTranslations("knowledge"),[rating,setRating]=useState<boolean|null>(initial?.helpful??null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[reason,setReason]=useState(initial?.reason??"");
 async function save(helpful:boolean,nextReason=""){setBusy(true);setError(false);try{await api.put(`/api/admin/knowledge/conversations/${conversationId}/feedback`,{index,helpful,reason:nextReason});setRating(helpful);setReason(nextReason)}catch{setError(true)}finally{setBusy(false)}}
 return <div className={styles.feedback}><button type="button" aria-label={t("helpful")} aria-pressed={rating===true} disabled={busy} onClick={()=>void save(true)}><ThumbsUp size={14}/></button><button type="button" aria-label={t("notHelpful")} aria-pressed={rating===false} disabled={busy} onClick={()=>void save(false)}><ThumbsDown size={14}/></button>{rating!==null&&<small role="status">{t("feedbackSaved")}</small>}{rating===false&&<select aria-label={t("feedbackReason")} value={reason} disabled={busy} onChange={e=>void save(false,e.target.value)}><option value="">{t("feedbackReason")}</option>{["incorrect","irrelevant","missing_information"].map(v=><option key={v} value={v}>{t("feedbackReasons."+v)}</option>)}</select>}{error&&<small role="alert">{t("feedbackError")}</small>}</div>
}
