"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, KeyRound, MailCheck, ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { api, errorCode } from "@/lib/api";
import { passwordChecks } from "@/lib/password";
import { PasswordField } from "@/components/ui/PasswordField";
import styles from "./ClientActivation.module.css";

export function UrgentRecovery() {
 const t=useTranslations("urgent"),errors=useTranslations("errors"),auth=useTranslations("auth"),passwordText=useTranslations("passwordRecovery");
 const [token,setToken]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[purpose,setPurpose]=useState("");
 const [password,setPassword]=useState(""),[confirm,setConfirm]=useState("");
 useEffect(()=>{
  let live=true;
  const read=()=>{if(live){const raw=window.location.hash.slice(1);setToken(raw);setPurpose("");setNotice("");setError(raw?"":"bad_request");setPassword("");setConfirm("")}};
  Promise.resolve().then(read);window.addEventListener("hashchange",read);
  return()=>{live=false;window.removeEventListener("hashchange",read)};
 },[]);
 useEffect(()=>{
  if(!token)return;let live=true;
  api.post<{purpose:string}>("/api/client-access/details",{token}).then(result=>{if(live)setPurpose(result.purpose)},exception=>{if(live)setError(errorCode(exception))});
  return()=>{live=false};
 },[token]);
 const activation=purpose==="activate",validPassword=passwordChecks(password).valid&&password===confirm;
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||!purpose||notice||(activation&&!validPassword))return;
  setBusy(true);setError("");
  try{await api.post("/api/client-access/redeem",{token,password:activation?password:""});setPassword("");setConfirm("");setNotice(t("activationDone"))}
  catch(exception){setError(errorCode(exception))}finally{setBusy(false)}
 }
 return <div className={styles.page}><section className={styles.card} aria-labelledby="client-activation-title">
  <div className={styles.icon} aria-hidden="true">{notice?<Check size={27}/>:activation?<KeyRound size={27}/>:<MailCheck size={27}/>}</div>
  <h1 id="client-activation-title">{t(notice?"activationSuccessTitle":purpose&&!activation?"confirmEmailTitle":"clientActivationTitle")}</h1>
  <p className={styles.description}>{notice||t(activation?"clientActivationBody":purpose?"confirmEmailBody":"activationLoading")}</p>
  {!notice&&<form onSubmit={submit}>
   {activation&&<><PasswordField label={auth("newPassword")} name="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} strength required hideRequiredMarker/>
    <PasswordField label={passwordText("confirm")} name="confirm" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required hideRequiredMarker aria-invalid={Boolean(confirm&&confirm!==password)}/>
    {confirm&&<p className={confirm===password?styles.match:styles.error} aria-live="polite">{passwordText(confirm===password?"match":"mismatch")}</p>}</>}
   {error&&<p role="alert" className={styles.error}>{errors.has(error)?errors(error):errors("internal")}</p>}
   <button type="submit" className="button" disabled={busy||!purpose||(activation&&!validPassword)} aria-busy={busy}>{t(busy?"activationSaving":activation?"activateClient":"activationSubmit")}</button>
  </form>}
  <Link className={styles.login} href="/signin">{auth("continueToLogin")} <ArrowUpRight size={15} aria-hidden="true"/></Link>
  {error&&!purpose&&<Link className={styles.retry} href="/resend-verification">{t("requestActivationLink")}</Link>}
 </section></div>;
}