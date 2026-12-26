"use client";
import {useEffect,useRef,type ReactNode} from "react";
import Image from "next/image";
import Link from "next/link";
import {useTranslations} from "next-intl";
import {ArrowUpRight,CalendarDays,CalendarPlus,Clock,GraduationCap,UserRound,X} from "lucide-react";
import experience from "@/data/attentive-experience-areas.json";
import {localDirectoryProfile} from "@/lib/directory";
import {useAppLocale} from "@/lib/i18n";
import {formatDateTime} from "@/lib/time";
import type {Catalog,Psychologist} from "@/lib/types";
import styles from "./PsychologistDialog.module.css";
const areaLabels=new Map(experience.areas.map(area=>[area.id,area]));

/** Read-only profile for admins: the published facts, plus what is still missing. */
export function PsychologistDialog({psychologist,catalog,hoursHref,bookHref,onClose}:{psychologist:Psychologist;catalog:Catalog;hoursHref:string;bookHref:string;onClose:()=>void}){
 const t=useTranslations("adminPortal.psychDetails"),portal=useTranslations("adminPortal"),all=useTranslations(),locale=useAppLocale();
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const element=dialog.current;element?.showModal();return()=>element?.close()},[]);
 const p=localDirectoryProfile(psychologist);
 const missing=<span className={styles.missing}>{t("missing")}</span>;
 const areas=(p.directoryMetadata?.areasOfExperience??[]).map(id=>{const area=areaLabels.get(id);return {id,label:area?(locale==="en"?area.en:area.idLabel):id}});
 const services=p.serviceIds.flatMap(id=>catalog.services.find(service=>service.id===id)??[]);
 const branches=p.locationIds.map(id=>catalog.locations.find(location=>location.id===id)?.name??id);
 const facts:[string,ReactNode][]=[
  [t("focus"),p.specialty||missing],
  [t("gender"),p.gender&&p.gender!=="not_listed"?all(`directory.gender.${p.gender}`):missing],
  [t("meeting"),p.sessionTypes.map(type=>all(`sessionType.${type}`)).join(" · ")||missing],
  [t("branches"),branches.join(" · ")||t("noBranch")],
  [t("nextOpen"),p.nextOpen?formatDateTime(p.nextOpen,locale):t("noOpen")],
 ];
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby="psychologist-details-title" onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===dialog.current)onClose()}}>
  <div className={styles.content}>
   <header className={styles.head}>
    {p.photoUrl?<Image className={styles.photo} src={p.photoUrl} alt="" width={120} height={150} unoptimized/>:<span className={styles.photo}><UserRound size={44} strokeWidth={1.4} aria-hidden="true"/></span>}
    <div className={styles.identity}>
     <h2 id="psychologist-details-title">{p.name}</h2>
     <ul className={styles.chips}>{p.title&&<li><GraduationCap size={14} aria-hidden="true"/>{p.title}</li>}<li><Clock size={14} aria-hidden="true"/><span>{t("experience")}: {p.experienceLabel||missing}</span></li></ul>
    </div>
    <button type="button" className={styles.close} aria-label={all("common.close")} onClick={onClose}><X size={18} aria-hidden="true"/></button>
   </header>
   <div className={styles.columns}>
    <div className={styles.column}>
     <section><h3>{t("about")}</h3><p className={styles.bio}>{p.bio||missing}</p></section>
     <dl className={styles.facts}>{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>
    <div className={styles.column}>
     <section><h3>{t("areas")}</h3>{areas.length?<ul className={styles.tags}>{areas.map(area=><li key={area.id}>{area.label}</li>)}</ul>:<p>{missing}</p>}</section>
     <section><h3>{t("services")}</h3>{services.length?<ul className={styles.services}>{services.map(service=><li key={service.id}><span>{locale==="id"&&service.nameId||service.name}</span><small>{t("minutes",{minutes:service.lengthMinutes})}</small></li>)}</ul>:<p>{missing}</p>}</section>
    </div>
   </div>
   <footer className={styles.actions}><Link className="button-quiet" href={`/psychologists/${p.id}`} target="_blank">{t("publicProfile")}<ArrowUpRight size={15} aria-hidden="true"/></Link><Link className="button-quiet" href={hoursHref}><CalendarDays size={16} aria-hidden="true"/>{portal("workingHours")}</Link><Link className="button" href={bookHref}><CalendarPlus size={16} aria-hidden="true"/>{t("book")}</Link></footer>
  </div>
 </dialog>;
}
