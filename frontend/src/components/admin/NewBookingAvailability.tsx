"use client";
import {useState} from "react";
import {useTranslations} from "next-intl";
import {RefreshCw} from "lucide-react";
import {MonthPicker} from "@/components/booking/MonthPicker";
import {useApi} from "@/lib/useApi";
import {todayKey,addMonths,daysInMonth,formatDateTime} from "@/lib/time";
import {useAppLocale} from "@/lib/i18n";
import type {Day,Slot} from "@/lib/types";
import styles from "./NewBookingForm.module.css";
export function NewBookingAvailability({psychologistId,serviceId,how,selected,onSelect}:{psychologistId:string;serviceId:string;how:string;selected:Slot|null;onSelect:(slot:Slot|null)=>void}){
 const t=useTranslations("newBookingUi"),errors=useTranslations("errors"),locale=useAppLocale(),today=todayKey(),first=today.slice(0,7);
 const [month,setMonth]=useState(first);const [mode,place]=how.split(":");
 const from=month===today.slice(0,7)?today:month+"-01";
 const query=new URLSearchParams({service:serviceId,from,days:String(daysInMonth(month)-Number(from.slice(8))+1),mode});if(mode==="in_person")query.set("location",place);
 const res=useApi<{days:Day[]}>(psychologistId&&serviceId&&how?`/api/admin/psychologists/${psychologistId}/slots?${query}`:null);
 return <div className={styles.availability}><div className={styles.availabilityHeading}><span>{t("availabilityTitle")}</span><button type="button" aria-label={t("refreshAvailability")} disabled={!psychologistId||!serviceId||!how} onClick={()=>{onSelect(null);res.reload()}}><RefreshCw size={15}/></button></div>{!psychologistId||!serviceId||!how?<p className={styles.searchHint}>{t("availabilityHint")}</p>:res.error?<p role="alert" className={styles.error}>{errors.has(res.error)?errors(res.error):errors("internal")}</p>:!res.data?<p role="status" className={styles.searchHint}>{t("loadingAvailability")}</p>:<MonthPicker key={month} allowToday month={month} days={res.data.days??[]} today={today} selected={selected?.Start??null} onSelect={onSelect} canGoBack={month>first} onMonth={delta=>{onSelect(null);setMonth(addMonths(month,delta))}}/>}{selected&&<p className={styles.selection} role="status">{t("selectedTime",{time:formatDateTime(selected.Start,locale)})}</p>}<small className={styles.timeHint}>{t("timeZone")}</small></div>
}
