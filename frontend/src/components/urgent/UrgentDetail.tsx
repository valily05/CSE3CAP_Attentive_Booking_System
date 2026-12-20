"use client";

import { useEffect, useState, useRef } from "react";
import { useTranslations } from "next-intl";
import { useApi } from "@/lib/useApi";
import { api, errorCode } from "@/lib/api";
import { useAppLocale } from "@/lib/i18n";
import { formatFullDateTime as formatDateTime } from "@/lib/time";
import { useDirectory } from "@/components/admin/useDirectory";
import {urgentNextAction,urgentProgressSteps} from "./progress";
import {UrgentAvailability} from "./UrgentAvailability";
import type { UrgentRequest } from "./types";
import Link from "next/link";
import {ArrowLeft,ClipboardList,Users,CalendarDays,CalendarCheck,History,Mail,Phone,UserRound,Link2,MapPin,Check,CheckCircle2,Download,Search,X} from "lucide-react";
import {useAdminBranch,adminHref} from "@/components/admin/AdminBranch";
import {showToast} from "@/lib/toast";
import styles from "./AdminUrgent.module.css";

type ClientHit = { id: string; name: string; email: string; phone: string };
type Activity = { action: string; at: string; actor: string };

export function UrgentDetail({ code }: { code: string }) {
 const ui=useTranslations("urgentAdminUi"),branch=useAdminBranch();
 const t = useTranslations("urgent");
 const errors = useTranslations("errors");
 const locale = useAppLocale();
 const { data, error: loadError, reload } = useApi<{ request: UrgentRequest; activity: Activity[] }>("/api/admin/urgent-requests/" + encodeURIComponent(code));
 const { catalog, psychologists } = useDirectory();
 const [clientQuery, setClientQuery] = useState("");
 const [clientSearch,setClientSearch]=useState("");
 const [accountTab,setAccountTab]=useState("access");
 const clientSearchRef=useRef<HTMLInputElement>(null);
 const clearClientSearch=()=>{setClientSearch("");setClientQuery("");setPendingLinkId("");setLinkVerified(false);clientSearchRef.current?.focus()};
 const [pendingLinkId, setPendingLinkId] = useState("");
 const [linkVerified, setLinkVerified] = useState(false);
 const [pendingGuest, setPendingGuest] = useState(false);
 const [guestVerified, setGuestVerified] = useState(false);
 const [activationConsent, setActivationConsent] = useState(false);
 const [emailConsent, setEmailConsent] = useState(false);
 const [emailSentTo, setEmailSentTo] = useState("");
 const [emailError, setEmailError] = useState("");
 const [busy, setBusy] = useState(false);
 const [editingAssignment,setEditingAssignment]=useState(false);
 const [availabilityRevision,setAvailabilityRevision]=useState(0);
 const [now,setNow]=useState(()=>Date.now());
 const [error, setError] = useState("");
 const hits = useApi<{ clients: ClientHit[] }>(clientQuery.length >= 2 ? "/api/admin/clients?q=" + encodeURIComponent(clientQuery) : null);
 const request = data?.request;
 const mode = request?.sessionType === "onsite" ? "in_person" : "online";
 useEffect(() => {
  const timer = setInterval(() => { if (!document.hidden) {setNow(Date.now());reload();} }, 10000);
  return () => clearInterval(timer);
 }, [reload]);

 async function action(name: string, body: object = {}): Promise<boolean> {
  setBusy(true); setError("");
  try {
   await api.post("/api/admin/urgent-requests/" + code + "/" + name, body);
   reload(); showToast(t("updated"),false);
   return true;
  } catch (exception) { setError(errorCode(exception));showToast(errors(errorCode(exception)),true); return false; }
  finally { setBusy(false); }
 }
 if (!request) return <p role={loadError ? "alert" : "status"}>{loadError ? errors(loadError) : t("loading")}</p>;
  const currentRequest = request;
 const w = request.workflow;
 const explicitlyLinked=Boolean(w.clientId&&w.linkedAt);
 const mapQuery=[t("mapSearchQuery",{location:request.locationName}),w.address].filter(Boolean).join(", ");
 const mapEmbed=request.sessionType==="onsite"?`https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`:"";
 const terminal = ["COMPLETED", "CANCELLED"].includes(request.status);
 const nextAction=urgentNextAction(request);
 const stepTargets:Record<string,string>={received:"priority-request-details",scheduled:"priority-session-booking",meeting:"priority-meeting-link",arrived:"priority-arrival-checkin",completed:"priority-activity-history"};
 const canEditAssignment=!terminal&&Boolean(w.start)&&now<Date.parse(w.start!)-3600000;
 const eligible = psychologists.filter((item) => mode === "in_person" ? item.sessionTypes.includes("in_person") && item.locationIds.includes(request.locationId) : item.sessionTypes.some((value) => value !== "in_person"));
 const requestedService = w.serviceId ? catalog.services.find((item) => item.id === w.serviceId)?.name ?? w.serviceId : t("serviceNotSelected");
 function downloadRequestSummary() {
  const contents = [
   t("originalRequest"),
    `${t("requestCode")}: ${currentRequest.bookingCode}`,
    `${ui("createdAtLabel")}: ${formatDateTime(currentRequest.createdAt, locale)}`,
    `${t("requestType")}: ${t(currentRequest.sessionType)}`,
    `${t("location")}: ${currentRequest.locationName || t("online")}`,
   `${ui("requestedService")}: ${requestedService}`,
    `${t("statusLabel")}: ${t(`statuses.${currentRequest.status}`)}`,
  ].join("\n");
  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
   link.download = `${currentRequest.bookingCode}-request-summary.txt`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
 }
 return <div className={styles.admin}>
  <Link className={styles.back} href={adminHref("/admin/urgent-requests",branch)}><ArrowLeft size={16}/>{ui("back")}</Link>
  <header className={styles.detailHeading}><div><span className={styles.badge}>{t("badge")}</span><h1>{request.bookingCode}</h1><p>{ui("detailBody")}</p></div><span className={styles.status} data-status={request.status}><span/>{t(`statuses.${request.status}`)}</span></header>
  {(error || loadError) && <p role="alert" className={styles.error}>{errors(error || loadError || "internal")}</p>}
  <div className={styles.details}>
   <section className={`${styles.card} ${styles.requestCard}`}>
    <header className={styles.cardHeading}><span><ClipboardList size={20}/></span><div><h2>{t("originalRequest")}</h2><p>{ui("careBody")}</p></div></header>
    <dl id="priority-request-details" tabIndex={-1} className={`${styles.facts} ${styles.requestFacts}`}>
     <div><dt><span className={styles.requestFactIcon}><UserRound size={19}/></span>{t("name")}</dt><dd>{request.customerName}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><CalendarDays size={19}/></span>{ui("createdAtLabel")}</dt><dd>{formatDateTime(request.createdAt, locale)}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><CalendarCheck size={19}/></span>{t("requestType")}</dt><dd>{t(request.sessionType)}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><MapPin size={19}/></span>{t("location")}</dt><dd>{request.locationName || t("online")}</dd></div>
    </dl>
    {mapEmbed&&<iframe className={styles.locationMap} src={mapEmbed} title={t("mapTitle",{location:request.locationName})} loading="lazy" referrerPolicy="no-referrer-when-downgrade"/>}
    <section className={styles.urgentProgress} aria-label={ui("progressTitle")}><header><strong>{ui("progressTitle")}</strong></header>

     <ol className={styles.requestStepper} tabIndex={0} aria-label={ui("progressTitle")}>{urgentProgressSteps(request).map((step,index)=>{
      const content=<><span className={styles.stepNumber} aria-hidden="true">{step.done?<Check size={15} strokeWidth={2.5}/>:index+1}</span><div><strong>{ui("progress."+step.key)}</strong><small>{ui(step.done?"reviewStepHint":terminal?"stepNotRecorded":step.key==="completed"?"handledByPsychologist":step.current?"stepCurrent":"stepPending")}</small></div></>;
      return <li key={step.key} data-done={step.done||undefined} data-current={step.current||undefined} aria-current={step.current?"step":undefined}>{step.done?<a className={styles.stepLink} href={"#"+stepTargets[step.key]} aria-label={ui("reviewStep",{step:ui("progress."+step.key)})} onClick={()=>document.getElementById(stepTargets[step.key])?.focus({preventScroll:true})}>{content}</a>:content}</li>;
     })}</ol>
     <div className={styles.nextStepCallout} role="status"><span>{ui(terminal||nextAction==="awaitPsychologist"?"requestStatusLabel":"nextStepLabel")}</span><strong>{ui("next."+nextAction)}</strong><p>{ui("nextHelp."+nextAction)}</p>{nextAction==="chooseSession"&&<a href="#priority-session-booking">{ui("openSessionPicker")}</a>}</div>

     {request.sessionType==="onsite"&&w.arrivalStatus&&<p className={styles.muted}>{t("arrivalChoice")}: {t("arrival."+w.arrivalStatus)}</p>}
     {request.sessionType==="online"&&<div className={styles.progressControls}>{w.appointmentId&&<><form id="priority-meeting-link" tabIndex={-1} onSubmit={async event=>{event.preventDefault();if(terminal)return;const value=String(new FormData(event.currentTarget).get("meetingLink")||"").trim();await action("send-meeting-link",{value})}}><label className="field"><span>{ui("meetingLink")}</span><input type="url" name="meetingLink" placeholder={ui("meetingPlaceholder")} defaultValue={w.meetingLink||""} readOnly={terminal} required maxLength={1000}/></label><button className="button-quiet" disabled={busy||terminal}>{ui(w.meetingLinkSentAt?"resendMeeting":"sendMeeting")}</button></form>{w.meetingLinkSentAt&&<p className={styles.muted}>{ui("meetingSentAt",{time:formatDateTime(w.meetingLinkSentAt,locale)})}</p>}</>}</div>}
    </section>
    <div id="priority-arrival-checkin" tabIndex={-1} className={`${styles.actions} ${styles.requestActions}`}>
     {request.sessionType === "onsite" && <button className="button" disabled={busy || terminal || !w.appointmentId || request.status!=="CONFIRMED" || Boolean(w.checkedInAt)} onClick={() => action("check-in")}>{t("checkIn")}</button>}
     <button type="button" className={`button-quiet ${styles.downloadSummary}`} onClick={downloadRequestSummary}><Download size={17}/>{ui("downloadSummary")}</button>
     <button className="button-danger" disabled={busy || terminal || w.readiness === "ready"} onClick={() => { if (window.confirm(t("cancelConfirm"))) void action("cancel"); }}>{t("cancel")}</button>
    </div>
   </section>

   <section className={`${styles.card} ${styles.identityCard}`}>
    <header className={styles.cardHeading}><span><Users size={20}/></span><div><h2>{t("linkClient")}</h2><p>{ui("linkBody")}</p></div></header>
    <div className={styles.identityCompare}>
     <article className={styles.identityPanel}>
      <header className={styles.identityPanelHeading}><div><h3>{ui("requestContact")}</h3></div><span className={styles.identityPill} data-linked="false" data-submitted="true" role="img" title={ui("submitted")} aria-label={ui("submitted")}><CheckCircle2 size={14} aria-hidden="true"/></span></header>
      <strong className={styles.identityName}>{request.customerName}</strong>
      <div className={styles.identityMethods}><a href={"mailto:"+request.email}><Mail size={14}/>{request.email}</a>{request.whatsappNumber?<a href={"https://wa.me/"+request.whatsappNumber.slice(1)} target="_blank" rel="noopener noreferrer"><Phone size={14}/>{request.whatsappNumber}</a>:<span><Phone size={14}/>{t("unavailable")}</span>}</div>
     </article>
     <article className={styles.identityPanel}>
      <header className={styles.identityPanelHeading}><div><h3>{ui("linkedProfile")}</h3></div><span className={styles.identityPill} data-linked={explicitlyLinked}>{explicitlyLinked?ui("linked"):ui("notLinked")}</span></header>
      {explicitlyLinked?<><strong className={styles.identityName}>{w.clientName||w.clientEmail||ui("linked")}</strong><div className={styles.identityMethods}>{w.clientEmail&&<a href={"mailto:"+w.clientEmail}><Mail size={14}/>{w.clientEmail}</a>}{w.linkedAt&&<span><Link2 size={14}/>{formatDateTime(w.linkedAt,locale)}</span>}</div></>:<p className={styles.identityEmpty}><UserRound size={16}/>{ui("noLinkedProfile")}</p>}
     </article>
    </div>
    <>
     <form className={styles.clientSearchForm} onSubmit={event=>{event.preventDefault();setPendingLinkId("");setLinkVerified(false);setClientQuery(clientSearch.trim());if(clientQuery===clientSearch.trim())hits.reload()}}>
      <label htmlFor="urgent-client-search">{ui("findExistingClient")}</label>
      <div className={styles.clientSearchBar}><Search size={17} aria-hidden="true"/><input id="urgent-client-search" ref={clientSearchRef} name="query" type="search" value={clientSearch} onChange={event=>setClientSearch(event.target.value)} placeholder={ui("clientSearchPlaceholder")} minLength={2} required/>{(clientSearch||clientQuery)&&<button type="button" className={styles.clearClientSearch} aria-label={ui("clearClientSearch")} onClick={clearClientSearch}><X size={16}/></button>}<button className={styles.submitClientSearch} type="submit" aria-label={t("search")}><Search size={16}/><span>{t("search")}</span></button></div>
     </form>
     {clientQuery&&<div className={styles.clientSearchStatus} role="status">{hits.error?errors(hits.error):!hits.data?ui("searchingClients"):ui(hits.data.clients.length?"clientMatches":"noClientMatches",{count:hits.data.clients.length})}</div>}
     <ul className={`${styles.list} ${styles.clientResults}`} aria-label={ui("clientResults")}>{hits.data?.clients.map((client) => <li key={client.id}>
      <div className={styles.identityResult}><strong>{client.name}</strong><a href={"mailto:"+client.email}><Mail size={16}/><span>{client.email}</span></a>{client.phone&&<a href={"tel:"+client.phone}><Phone size={16}/><span>{client.phone}</span></a>}</div>
      {pendingLinkId !== client.id && <button type="button" className={`button-quiet ${styles.reviewClientButton}`} disabled={busy} onClick={() => {setPendingLinkId(client.id);setLinkVerified(false)}}>{t("reviewClientLink")}</button>}
      {pendingLinkId === client.id && <div className={styles.linkConfirmation}>
       <p>{t("confirmClientLink", { name: client.name, email: client.email })}</p>
       <label className={styles.ack}><input type="checkbox" checked={linkVerified} onChange={(event) => setLinkVerified(event.target.checked)} /><span>{t("identityVerified")}</span></label>
       <div className={styles.confirmActions}>
        <button type="button" className={`button-quiet ${styles.confirmClientButton}`} disabled={!linkVerified || busy} onClick={() => {
         if (explicitlyLinked && w.clientId !== client.id && !window.confirm(t("relinkConfirm"))) return;
         void action("link-client", { value: client.id, verified: linkVerified }).then((saved) => {if(saved){setPendingLinkId("");setLinkVerified(false)}});
        }}>{t("linkThisClient")}</button>
        <button type="button" className={styles.cancelConfirm} onClick={() => {setPendingLinkId("");setLinkVerified(false)}}>{t("cancelLinkReview")}</button>
       </div>
      </div>}
     </li>)}</ul>
     {!explicitlyLinked && !pendingGuest && <button type="button" className="button-quiet" disabled={busy || terminal} onClick={() => {setPendingGuest(true);setGuestVerified(false)}}>{w.clientId?ui("confirmBookingContact"):t("createGuest")}</button>}
     {!explicitlyLinked && pendingGuest && <div className={styles.linkConfirmation}>
      <p>{w.clientId?ui("bookingContactHint"):t("guestConfirmBody")}</p>
      <label className={styles.ack}><input type="checkbox" checked={guestVerified} onChange={(event) => setGuestVerified(event.target.checked)} /><span>{t("guestIdentityConfirmation")}</span></label>
      <div className={styles.confirmActions}>
       <button type="button" className="button-quiet" disabled={!guestVerified || busy || terminal} onClick={() => {void action("guest-client", { verified: guestVerified }).then((saved) => {if(saved){setPendingGuest(false);setGuestVerified(false)}})}}>{t("confirmGuestClient")}</button>
       <button type="button" className={styles.cancelConfirm} onClick={() => {setPendingGuest(false);setGuestVerified(false)}}>{t("cancelLinkReview")}</button>
      </div>
     </div>}
    </>
    {explicitlyLinked && <details className={styles.identityOptions}><summary>{ui("accountOptions")}</summary><div className={styles.accountTabs} role="tablist" aria-label={ui("accountOptions")} onKeyDown={event=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();const next=event.key==="Home"?"access":event.key==="End"?"email":accountTab==="access"?"email":"access";setAccountTab(next);event.currentTarget.querySelector<HTMLButtonElement>(`[data-account-tab="${next}"]`)?.focus()}}><button type="button" role="tab" id="account-access-tab" data-account-tab="access" aria-selected={accountTab==="access"} aria-controls="account-access-panel" tabIndex={accountTab==="access"?0:-1} onClick={()=>setAccountTab("access")}><UserRound size={15}/>{ui("accountAccess")}</button><button type="button" role="tab" id="account-email-tab" data-account-tab="email" aria-selected={accountTab==="email"} aria-controls="account-email-panel" tabIndex={accountTab==="email"?0:-1} onClick={()=>setAccountTab("email")}><Mail size={15}/>{ui("accountEmail")}</button></div>
     <div className={`${styles.accountAction} ${styles.accountOptionPanel}`} role="tabpanel" id="account-access-panel" aria-labelledby="account-access-tab" hidden={accountTab!=="access"}>
      <header className={styles.accountOptionHeading}><span data-tone="gold"><UserRound size={19}/></span><div><h3>{t("invite")}</h3><p>{t("activationInviteBody")}</p></div></header><div className={styles.activationRecipient}><Mail size={14}/><span>{w.clientEmail||request.email}</span></div>
      <label className={styles.ack}><input type="checkbox" checked={activationConsent} onChange={(event) => setActivationConsent(event.target.checked)} /><span>{t("accessConsent")}</span></label>
      <button type="button" className="button-quiet" disabled={!activationConsent || busy} onClick={() => {void action("invite", { verified: true, consent: activationConsent, locale }).then((saved) => {if(saved)setActivationConsent(false)})}}>{t("invite")}</button>
     </div>
     <form className={`${styles.emailUpdate} ${styles.accountOptionPanel}`} role="tabpanel" id="account-email-panel" aria-labelledby="account-email-tab" hidden={accountTab!=="email"} onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const email = String(new FormData(form).get("email") ?? "").trim();
      if (email.toLowerCase() === (w.clientEmail || request.email).toLowerCase()) {setEmailError(t("emailSame"));return;}
      setEmailError("");
      setEmailSentTo("");
      const saved = await action("change-email", { email, consent: emailConsent, verified: true, locale });
      if (saved) { setEmailSentTo(email); setEmailConsent(false); form.reset(); }
     }}>
      <header className={styles.accountOptionHeading}><span><Mail size={19}/></span><div><h3>{t("emailUpdateTitle")}</h3><p>{t("emailUpdateBody")}</p></div></header>
      <p className={styles.currentEmail}><span>{t("currentEmail")}</span><strong>{w.clientEmail || request.email}</strong></p>
      <label className="field"><span>{t("newEmail")}</span><input name="email" type="email" required onChange={() => {setEmailError("");setEmailSentTo("")}} /></label>
      <label className={styles.ack}><input type="checkbox" checked={emailConsent} onChange={(event) => setEmailConsent(event.target.checked)} /><span>{t("emailUpdateConsent")}</span></label>
      {emailError && <p role="alert" className={styles.emailError}>{emailError}</p>}
      <button className="button-quiet" disabled={!emailConsent || busy}>{t("sendEmailVerification")}</button>
      {emailSentTo && <p role="status" className={styles.emailSent}><CheckCircle2 size={15}/>{t("emailVerificationSent", { email: emailSentTo })}</p>}
     </form>
    </details>}
   </section>
   <section id="priority-session-booking" tabIndex={-1} className={`${styles.card} ${styles.assignmentCard}`}>
    <header className={styles.cardHeading}><span><CalendarDays size={20}/></span><div><h2>{t("assignment")}</h2><p>{ui("assignBody")}</p></div>{(!w.appointmentId||(editingAssignment&&canEditAssignment))&&<button type="button" className={styles.headerClearFilters} disabled={busy||terminal} onClick={()=>setAvailabilityRevision(value=>value+1)}>{ui("clear")}</button>}</header>
    {w.psychologistId && <div className={styles.assignedSummary}><div className={styles.assignmentSessionInfo}><strong>{w.appointmentId?ui("confirmedSession"):ui("currentAssignment")}</strong><span>{psychologists.find((item) => item.id === w.psychologistId)?.name}</span>{w.start&&<span>{formatDateTime(w.start,locale)}</span>}</div>{w.appointmentId&&<button type="button" className={styles.editSessionLink} disabled={busy||!canEditAssignment} onClick={()=>setEditingAssignment(!editingAssignment)}>{t(editingAssignment?"cancelAssignmentEdit":"editAssignment")}</button>}</div>}
    {w.appointmentId&&<p className={styles.muted}>{t(canEditAssignment?"editAssignmentHint":"assignmentEditClosed")}</p>}
    {(!w.appointmentId||(editingAssignment&&canEditAssignment))&&<UrgentAvailability key={availabilityRevision} showClearFilters={false} code={code} psychologists={eligible} services={catalog.services} online={mode==="online"} busy={busy} disabled={terminal} proposed={Boolean(w.start)} submitLabel={w.appointmentId?t("saveAssignment"):undefined} onPropose={async value=>{const saved=await action(w.appointmentId?"edit-assignment":"book",value);if(saved)setEditingAssignment(false);return saved}}/>}

   </section>

   <section id="priority-activity-history" tabIndex={-1} className={`${styles.card} ${styles.historyCard}`}>
    <header className={styles.cardHeading}><span><History size={20}/></span><div><h2>{t("activityTitle")}</h2><p>{ui("activityBody")}</p></div></header>
    {!data?.activity.length&&<p className={styles.muted}>{ui("noActivity")}</p>}<ol className={styles.timeline}>{data?.activity.map((entry, index) => <li key={entry.at + index}>
     <p>{entry.action.includes("cancelled")||entry.action==="urgent:cancel"?ui("cancelledActivity"):t.has("events." + entry.action) ? t("events." + entry.action) : t("updated")}</p>
     <p>{formatDateTime(entry.at, locale)} · {entry.actor === "customer" || entry.actor === "system" ? t("actors." + entry.actor) : entry.actor}</p>
    </li>)}</ol>
   </section>
  </div>
 </div>;
}
