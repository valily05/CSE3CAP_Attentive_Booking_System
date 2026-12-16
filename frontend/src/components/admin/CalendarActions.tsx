"use client";
import {useEffect,useRef,useState} from "react";
import {useTranslations} from "next-intl";
import {X,Plus,CalendarOff} from "lucide-react";
import {NewBookingForm} from "./NewBookingForm";
import {AdminHours} from "./AdminHours";
import styles from "./CalendarActions.module.css";
export function CalendarActions({psychologistId,onRefresh}:{psychologistId:string;onRefresh:()=>void}){
 const t=useTranslations("newBookingUi"),[action,setAction]=useState<"booking"|"hours"|null>(null);
 return <><button type="button" className="button-quiet" onClick={()=>setAction("booking")}><Plus size={14}/>{t("calendarNew")}</button><button type="button" className="button-quiet" onClick={()=>setAction("hours")}><CalendarOff size={14}/>{t("calendarHours")}</button>{action&&<ActionDialog action={action} psychologistId={psychologistId} onClose={()=>{setAction(null);onRefresh()}}/>}</>
}
function ActionDialog({action,psychologistId,onClose}:{action:"booking"|"hours";psychologistId:string;onClose:()=>void}){
 const t=useTranslations("newBookingUi"),common=useTranslations("common"),ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal();const dialog=ref.current;return()=>dialog?.close()},[]);
 return <dialog ref={ref} className={styles.dialog} aria-label={t(action==="booking"?"calendarNew":"calendarHours")} onCancel={e=>{e.preventDefault();onClose()}}><header><span>{t(action==="booking"?"calendarNew":"calendarHours")}</span><button type="button" aria-label={common("close")} onClick={onClose}><X size={19}/></button></header><div className={styles.body}>{action==="booking"?<NewBookingForm/>:<AdminHours initialId={psychologistId}/>}</div></dialog>
}
