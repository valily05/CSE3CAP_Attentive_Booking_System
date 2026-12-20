"use client";

import {useEffect,useState} from "react";
import {useTranslations} from "next-intl";
import {CalendarDays,Mail,Circle} from "lucide-react";
import {api,errorCode} from "@/lib/api";
import {showToast} from "@/lib/toast";
import {Field} from "@/components/ui/Field";
import {useSession} from "@/components/shell/Session";
import styles from "./SettingsForm.module.css";

type Settings={urgentWaitWarningMinutes:number;minLeadMinutes:number;changeCutoffMinute:number;breakMinutes:number;reminderFirstMinutes:number;reminderSecondMinutes:number;followUpDays:number;followUpCooldownDays:number};
const GROUPS=[
 {key:"bookingRules",hint:"bookingRulesHint",Icon:CalendarDays,fields:["urgentWaitWarningMinutes","minLeadMinutes","changeCutoffMinute","breakMinutes"]},
 {key:"reminderRules",hint:"reminderRulesHint",Icon:Mail,fields:["reminderFirstMinutes","reminderSecondMinutes","followUpCooldownDays"]},
] as const;

export function SettingsForm(){
 const {me}=useSession();const canEdit=me?.superAdmin===true;
 const t=useTranslations("admin"),w=useTranslations("workflow"),ui=useTranslations("settingsUi"),errors=useTranslations("errors");
 const [settings,setSettings]=useState<Settings|null>(null),[saved,setSaved]=useState<Settings|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 useEffect(()=>{let live=true;api.get<Settings>("/api/admin/settings").then(value=>{if(!live)return;const initial={...value,urgentWaitWarningMinutes:value.urgentWaitWarningMinutes??30};setSettings(initial);setSaved(initial)},e=>{if(live)setError(errorCode(e))});return()=>{live=false}},[]);
 const dirty=!!settings&&!!saved&&(Object.keys(settings) as (keyof Settings)[]).some(key=>settings[key]!==saved[key]);
 if(!settings||!saved)return error?<p role="alert">{errors.has(error)?errors(error):errors("internal")}</p>:<p role="status">{w("loadingSettings")}</p>;
 return <form className={styles.form} onSubmit={async event=>{
  event.preventDefault();if(busy||!dirty||!canEdit)return;
  const submitted={...settings};setBusy(true);setError(null);
  try{await api.put("/api/admin/settings",submitted);setSaved(submitted);showToast(t("settingsSaved"),false)}catch(e){setError(errorCode(e))}finally{setBusy(false)}
 }}>
  <div className={styles.groups}>{GROUPS.map(group=><section key={group.key} className={styles.card}>
   <header><span className={styles.icon}><group.Icon size={19} aria-hidden="true"/></span><div><h2>{w(group.key)}</h2><p>{w(group.hint)}</p></div></header>
   <fieldset disabled={busy||!canEdit} className={styles.fields}><legend className="visually-hidden">{w(group.key)}</legend>
    {group.fields.map(key=><Field key={key} label={ui(key)} hint={ui(key+"Hint")} type="number" min={0} value={settings[key]} required onChange={e=>{setSettings({...settings,[key]:Number(e.target.value)});setError(null)}}/>)}
    {group.key==="reminderRules"&&<label className="field"><span>{ui("followUpDays")}</span><select aria-label={ui("followUpDays")} aria-describedby="follow-up-days-hint" value={settings.followUpDays} onChange={e=>{setSettings({...settings,followUpDays:Number(e.target.value)});setError(null)}}>{[30,60,90].map(days=><option key={days} value={days}>{t("days",{days})}</option>)}</select><small id="follow-up-days-hint">{ui("followUpDaysHint")}</small></label>}
   </fieldset>
  </section>)}</div>
  {error&&<p role="alert" className={styles.error}>{errors.has(error)?errors(error):errors("internal")}</p>}
  <footer className={styles.saveBar}><p role="status">{!canEdit?ui("readOnly"):dirty?<><Circle size={15} aria-hidden="true"/>{ui("unsaved")}</>:null}</p>{canEdit&&<div><button type="button" className={styles.reset} disabled={!dirty||busy} onClick={()=>{setSettings({...saved});setError(null)}}>{ui("discard")}</button><button type="submit" className={styles.save} disabled={!dirty||busy} aria-busy={busy}>{busy?w("savingSettings"):t("saveSettings")}</button></div>}</footer>
 </form>
}
