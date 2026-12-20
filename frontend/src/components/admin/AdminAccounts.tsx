"use client";
import {useEffect,useRef,useState} from "react";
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
 const inviteDialog=useRef<HTMLDialogElement>(null),accessDialog=useRef<HTMLDialogElement>(null);
 const [accessError,setAccessError]=useState("");
 useEffect(()=>{const dialog=accessDialog.current;if(target){dialog?.showModal();dialog?.querySelector<HTMLInputElement>("input[name=confirmPassword]")?.focus()}else{dialog?.close()}},[target]);
 const closeAccess=()=>{if(busy)return;setTarget(null);setConfirmPassword("");setAccessError("")};
 const [pendingEmail,setPendingEmail]=useState<string|null>(null),[inviteError,setInviteError]=useState("");
 useEffect(()=>{const dialog=inviteDialog.current;if(pendingEmail){dialog?.showModal();dialog?.querySelector<HTMLInputElement>("input[name=currentPassword]")?.focus()}else{dialog?.close()}},[pendingEmail]);
 const closeInvite=()=>{if(busy)return;setPendingEmail(null);setPassword("");setInviteError("")};
 if(!me?.superAdmin)return <p role="alert">{errors("forbidden")}</p>;
 const accounts=res.data?.accounts??[],filtered=accounts.filter(account=>account.email.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className={styles.page}>
  <header className={styles.pageHeading}><div><h1>{t("title")}</h1><p>{t("body")}</p></div><span className={styles.ownerLabel}><ShieldCheck size={15} aria-hidden="true"/>{t("superAdmin")}</span></header>
  {error&&<p className={styles.error} role="alert">{error}</p>}
  <div className={styles.layout}>
   <section className={styles.invite} aria-labelledby="invite-admin-title"><header className={styles.cardHeading}><span className={styles.headingIcon}><UserRoundPlus size={20} aria-hidden="true"/></span><div><h2 id="invite-admin-title">{t("inviteTitle")}</h2><p>{t("inviteHint")}</p></div></header>
    <form onSubmit={e=>{e.preventDefault();if(busy)return;setError("");setInviteError("");setPassword("");setPendingEmail(email.trim())}}>
     <label className="field"><span>{t("email")} <span className="required-marker" aria-hidden="true">*</span></span><input ref={emailInput} aria-label={t("email")} type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="off" placeholder={t("emailPlaceholder")}/></label>
     <div className={styles.inviteFooter}><p className={styles.expiry}><Clock3 size={14} aria-hidden="true"/>{t("inviteExpiry")}</p><button type="submit" className={styles.send} disabled={busy||!email.trim()}><Mail size={15} aria-hidden="true"/>{t("sendInvite")}</button></div>
    </form>
   </section>
   <section className={styles.directory} aria-labelledby="admin-directory-title"><header className={styles.cardHeading}><span className={styles.directoryIcon}><ShieldCheck size={20} aria-hidden="true"/></span><div><h2 id="admin-directory-title">{t("accounts")}</h2><p>{res.data?t("memberCount",{count:accounts.length}):t("loading")}</p></div></header>
    <div className={styles.toolbar}><label className={styles.search}><Search size={16} aria-hidden="true"/><input type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label={t("clearSearch")} onClick={()=>setQuery("")}><X size={15}/></button>}</label></div>
    {res.error?<p role="alert" className={styles.empty}>{errors.has(res.error)?errors(res.error):errors("internal")}</p>:!res.data?<p role="status" className={styles.empty}>{t("loading")}</p>:!filtered.length?<div className={styles.empty}><UserRound size={24} aria-hidden="true"/><p>{t("noMatches")}</p>{query&&<button type="button" className="button-quiet" onClick={()=>setQuery("")}>{t("clear")}</button>}</div>:<><div className={styles.columnHead} aria-hidden="true"><span>{t("account")}</span><span>{t("statusLabel")}</span><span>{t("access")}</span></div><ul>{filtered.map(account=><li key={account.id}>
     <div className={styles.identity}><span className={styles.avatar} data-owner={account.superAdmin||undefined}>{account.superAdmin?<ShieldCheck size={19} aria-hidden="true"/>:<UserRound size={18} aria-hidden="true"/>}</span><div><strong>{account.email}</strong><small>{t(account.superAdmin?"superAdmin":"admin")}</small></div></div>
     <span className={styles.status} data-status={account.status}><i aria-hidden="true"/>{t(account.status)}</span>
     <div className={styles.actions}>{account.superAdmin?<span className={styles.protected}><LockKeyhole size={13} aria-hidden="true"/>{t("protected")}</span>:(account.status==="active"||account.status==="disabled")?<button className={styles.accessButton} data-disable={account.status!=="disabled"||undefined} disabled={busy} onClick={()=>{setTarget(account);setError("");setAccessError("");setConfirmPassword("")}}>{t(account.status==="disabled"?"enable":"disable")}</button>:<button className={styles.accessButton} disabled={busy} onClick={()=>{setEmail(account.email);emailInput.current?.focus()}}>{t("resend")}</button>}</div>
    </li>)}</ul></>}
   </section>
  </div>
  {target&&<dialog ref={accessDialog} className={styles.inviteDialog} aria-labelledby="access-confirm-title" aria-describedby="access-confirm-description" onCancel={e=>{e.preventDefault();closeAccess()}}>
   <button type="button" className={styles.dialogClose} aria-label={t("cancel")} disabled={busy} onClick={closeAccess}><X size={19}/></button>
   <h2 id="access-confirm-title">{t(target?.status==="disabled"?"enable":"disable")}</h2>
   <p id="access-confirm-description">{t(target?.status==="disabled"?"enableHint":"disableHint")}</p><strong className={styles.recipient}>{target?.email}</strong>
   <form onSubmit={async e=>{e.preventDefault();if(busy||!target||!confirmPassword)return;setBusy(true);setAccessError("");try{await api.post(`/api/admin/accounts/${target.id}/access`,{currentPassword:confirmPassword,disabled:target.status!=="disabled"});setTarget(null);showToast(t("updated"),false);res.reload()}catch(e){const key=errorCode(e);setAccessError(key==="bad_credentials"?t("wrongPassword"):errors.has(key)?errors(key):errors("internal"))}finally{setConfirmPassword("");setBusy(false)}}}>
    <PasswordField label={t("yourPassword")} name="confirmPassword" value={confirmPassword} onChange={e=>{setConfirmPassword(e.target.value);setAccessError("")}} autoComplete="current-password" required aria-invalid={Boolean(accessError)}/>
    {accessError&&<p className={styles.error} role="alert">{accessError}</p>}
    <div className={styles.dialogActions}><button type="button" className="button-quiet" disabled={busy} onClick={closeAccess}>{t("cancel")}</button><button type="submit" className={styles.send} data-destructive={target?.status!=="disabled"||undefined} disabled={busy||!confirmPassword}>{t(busy?"saving":target?.status==="disabled"?"enable":"disable")}</button></div>
   </form>
  </dialog>}
  <dialog ref={inviteDialog} className={styles.inviteDialog} aria-labelledby="invite-confirm-title" aria-describedby="invite-confirm-description" onCancel={e=>{e.preventDefault();closeInvite()}}>
   <button type="button" className={styles.dialogClose} aria-label={t("cancel")} disabled={busy} onClick={closeInvite}><X size={19}/></button>

   <h2 id="invite-confirm-title">{t("confirmInviteTitle")}</h2>
   <p id="invite-confirm-description">{t("confirmInviteBody")}</p><strong className={styles.recipient}>{pendingEmail}</strong>
   <form onSubmit={async e=>{e.preventDefault();if(busy||!pendingEmail||!password)return;setBusy(true);setInviteError("");try{await api.post("/api/admin/accounts/invite",{email:pendingEmail,currentPassword:password,locale});setPendingEmail(null);setEmail("");showToast(t("inviteSent"),false);res.reload()}catch(e){const key=errorCode(e);setInviteError(key==="bad_credentials"?t("wrongPassword"):errors.has(key)?errors(key):errors("internal"))}finally{setPassword("");setBusy(false)}}}>
    <PasswordField label={t("yourPassword")} name="currentPassword" value={password} onChange={e=>{setPassword(e.target.value);setInviteError("")}} autoComplete="current-password" required aria-invalid={Boolean(inviteError)}/>
    {inviteError&&<p className={styles.error} role="alert">{inviteError}</p>}
    <div className={styles.dialogActions}><button type="button" className="button-quiet" disabled={busy} onClick={closeInvite}>{t("cancel")}</button><button type="submit" className={styles.send} disabled={busy||!password}><Mail size={15} aria-hidden="true"/>{t(busy?"sending":"confirmSend")}</button></div>
   </form>
  </dialog>
 </div>
}
