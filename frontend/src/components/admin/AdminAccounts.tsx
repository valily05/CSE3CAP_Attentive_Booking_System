"use client";
import {useRef,useState} from "react";
import {useTranslations} from "next-intl";
import {ShieldCheck,Mail,UserRoundPlus,UserRound,Search,X,LockKeyhole,Clock3} from "lucide-react";
import {api,errorCode} from "@/lib/api";
import {useApi} from "@/lib/useApi";
import {useAppLocale} from "@/lib/i18n";
import {showToast} from "@/lib/toast";
import {useSession} from "@/components/shell/Session";
import {PasswordField} from "@/components/ui/PasswordField";
import styles from "./AdminAccounts.module.css";
type Account={id:string;email:string;superAdmin:boolean;status:string;createdAt:string};
export function AdminAccounts(){
 const t=useTranslations("staffAdmin"),errors=useTranslations("errors"),locale=useAppLocale(),{me}=useSession();
 const res=useApi<{accounts:Account[]}>(me?.superAdmin?"/api/admin/accounts":null);
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [target,setTarget]=useState<Account|null>(null),[confirmPassword,setConfirmPassword]=useState(""),[query,setQuery]=useState("");
 const emailInput=useRef<HTMLInputElement>(null);
 if(!me?.superAdmin)return <p role="alert">{errors("forbidden")}</p>;
 const failure=(e:unknown)=>{const key=errorCode(e);setError(errors.has(key)?errors(key):errors("internal"))};
 const accounts=res.data?.accounts??[],filtered=accounts.filter(account=>account.email.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className={styles.page}>
  <header className={styles.pageHeading}><div><h1>{t("title")}</h1><p>{t("body")}</p></div><span className={styles.ownerLabel}><ShieldCheck size={15} aria-hidden="true"/>{t("superAdmin")}</span></header>
  {error&&<p className={styles.error} role="alert">{error}</p>}
  <div className={styles.layout}>
   <section className={styles.invite} aria-labelledby="invite-admin-title"><header className={styles.cardHeading}><span className={styles.headingIcon}><UserRoundPlus size={20} aria-hidden="true"/></span><div><h2 id="invite-admin-title">{t("inviteTitle")}</h2><p>{t("inviteHint")}</p></div></header>
    <form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError("");try{await api.post("/api/admin/accounts/invite",{email,currentPassword:password,locale});setEmail("");showToast(t("inviteSent"),false)}catch(e){failure(e)}finally{setPassword("");setBusy(false);res.reload()}}}>
     <label className="field"><span>{t("email")} <span className="required-marker" aria-hidden="true">*</span></span><input ref={emailInput} aria-label={t("email")} type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="off" placeholder={t("emailPlaceholder")}/></label>
     <div><PasswordField label={t("yourPassword")} name="currentPassword" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/><p className={styles.fieldHint}>{t("passwordHint")}</p></div>
     <button type="submit" className={styles.send} disabled={busy||!email||!password}><Mail size={15} aria-hidden="true"/>{t(busy?"sending":"sendInvite")}</button>
    </form><p className={styles.expiry}><Clock3 size={14} aria-hidden="true"/>{t("inviteExpiry")}</p>
   </section>
   <section className={styles.directory} aria-labelledby="admin-directory-title"><header className={styles.cardHeading}><span className={styles.directoryIcon}><ShieldCheck size={20} aria-hidden="true"/></span><div><h2 id="admin-directory-title">{t("accounts")}</h2><p>{res.data?t("memberCount",{count:accounts.length}):t("loading")}</p></div></header>
    <div className={styles.toolbar}><label className={styles.search}><Search size={16} aria-hidden="true"/><input type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label={t("clearSearch")} onClick={()=>setQuery("")}><X size={15}/></button>}</label></div>
    {target&&<form className={styles.confirm} onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError("");try{await api.post(`/api/admin/accounts/${target.id}/access`,{currentPassword:confirmPassword,disabled:target.status!=="disabled"});setTarget(null);showToast(t("updated"),false);res.reload()}catch(e){failure(e)}finally{setConfirmPassword("");setBusy(false)}}}><h2>{t(target.status==="disabled"?"enable":"disable")}</h2><strong>{target.email}</strong><p>{t("accessHint")}</p><PasswordField label={t("yourPassword")} name="confirmPassword" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} autoComplete="current-password" required/><div><button className="button" disabled={busy||!confirmPassword}>{t("confirm")}</button><button type="button" className="button-quiet" disabled={busy} onClick={()=>{setTarget(null);setConfirmPassword("")}}>{t("cancel")}</button></div></form>}
    {res.error?<p role="alert" className={styles.empty}>{errors.has(res.error)?errors(res.error):errors("internal")}</p>:!res.data?<p role="status" className={styles.empty}>{t("loading")}</p>:!filtered.length?<div className={styles.empty}><UserRound size={24} aria-hidden="true"/><p>{t("noMatches")}</p>{query&&<button type="button" className="button-quiet" onClick={()=>setQuery("")}>{t("clear")}</button>}</div>:<><div className={styles.columnHead} aria-hidden="true"><span>{t("account")}</span><span>{t("statusLabel")}</span><span>{t("access")}</span></div><ul>{filtered.map(account=><li key={account.id}>
     <div className={styles.identity}><span className={styles.avatar} data-owner={account.superAdmin||undefined}>{account.superAdmin?<ShieldCheck size={19} aria-hidden="true"/>:<UserRound size={18} aria-hidden="true"/>}</span><div><strong>{account.email}</strong><small>{t(account.superAdmin?"superAdmin":"admin")}</small></div></div>
     <span className={styles.status} data-status={account.status}><i aria-hidden="true"/>{t(account.status)}</span>
     <div className={styles.actions}>{account.superAdmin?<span className={styles.protected}><LockKeyhole size={13} aria-hidden="true"/>{t("protected")}</span>:(account.status==="active"||account.status==="disabled")?<button className={styles.accessButton} data-disable={account.status!=="disabled"||undefined} disabled={busy} onClick={()=>{setTarget(account);setError("");setConfirmPassword("")}}>{t(account.status==="disabled"?"enable":"disable")}</button>:<button className={styles.accessButton} disabled={busy} onClick={()=>{setEmail(account.email);emailInput.current?.focus()}}>{t("resend")}</button>}</div>
    </li>)}</ul></>}
   </section>
  </div>
 </div>
}
