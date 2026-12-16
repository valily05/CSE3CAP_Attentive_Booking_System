"use client";

import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import {useTranslations} from "next-intl";
import {BookOpen,ChevronDown,X} from "lucide-react";
import {AdminAssistant} from "./AdminAssistant";
import styles from "./KnowledgeAssistantWidget.module.css";

const subscribe=()=>()=>{};

export function KnowledgeAssistantWidget(){
 const t=useTranslations("knowledge"),[open,setOpen]=useState(false),[loaded,setLoaded]=useState(false);
 const launcher=useRef<HTMLButtonElement>(null),close=useRef<HTMLButtonElement>(null);
 const mounted=useSyncExternalStore(subscribe,()=>true,()=>false);
 useEffect(()=>{if(open)close.current?.focus()},[open]);
 function hide(){setOpen(false);launcher.current?.focus()}
 if(!mounted)return null;
 return createPortal(<div className={styles.widget}>
  {loaded&&<section id="admin-knowledge-assistant" role="dialog" aria-modal="false" aria-labelledby="knowledge-widget-title" className={styles.panel} hidden={!open} onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();hide()}}}>
   <header className={styles.header}><div><BookOpen size={20}/><h2 id="knowledge-widget-title">{t("title")}</h2></div><button ref={close} type="button" onClick={hide} aria-label={t("widgetClose")}><X size={19}/></button></header>
   <AdminAssistant onNavigate={hide}/>
  </section>}
  <button ref={launcher} type="button" className={styles.launcher} aria-expanded={open} aria-controls={loaded?"admin-knowledge-assistant":undefined} onClick={()=>{if(open)hide();else{setLoaded(true);setOpen(true)}}}>{open?<ChevronDown size={19}/>:<BookOpen size={19}/>}<span>{t("title")}</span></button>
 </div>,document.body);
}
