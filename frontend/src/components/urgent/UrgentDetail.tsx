"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useApi } from "@/lib/useApi";
import { api, errorCode } from "@/lib/api";
import { useAppLocale } from "@/lib/i18n";
import { formatFullDateTime as formatDateTime, todayKey } from "@/lib/time";
import { useDirectory } from "@/components/admin/useDirectory";
import type { Day } from "@/lib/types";
import type { UrgentRequest } from "./types";
import Link from "next/link";
import {ArrowLeft,ClipboardList,Users,CalendarDays,CalendarCheck,History,Mail,Phone,UserRound,Link2,MapPin,CheckCircle2,Download} from "lucide-react";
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
 const [pendingLinkId, setPendingLinkId] = useState("");
 const [linkVerified, setLinkVerified] = useState(false);
 const [pendingGuest, setPendingGuest] = useState(false);
 const [guestVerified, setGuestVerified] = useState(false);
 const [activationConsent, setActivationConsent] = useState(false);
 const [emailConsent, setEmailConsent] = useState(false);
 const [emailSentTo, setEmailSentTo] = useState("");
 const [emailError, setEmailError] = useState("");
 const [psychId, setPsychId] = useState("");
 const [serviceId, setServiceId] = useState("");
 const [channel, setChannel] = useState("");
 const [from, setFrom] = useState(todayKey);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState("");
 const hits = useApi<{ clients: ClientHit[] }>(clientQuery.length >= 2 ? "/api/admin/clients?q=" + encodeURIComponent(clientQuery) : null);
 const request = data?.request;
 const psych = psychologists.find((item) => item.id === psychId);
 const mode = request?.sessionType === "onsite" ? "in_person" : "online";
 const slotQuery = new URLSearchParams({ service: serviceId, from, days: "7", mode, location: request?.locationId || "" });
 const slots = useApi<{ days: Day[] }>(psychId && serviceId ? `/api/psychologists/${psychId}/slots?${slotQuery}` : null);
 useEffect(() => {
  const timer = setInterval(() => { if (!document.hidden) reload(); }, 10000);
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
 async function assign(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const start = String(fields.get("start") ?? "");
  await action("assign", { psychologistId: psychId, serviceId, channel: mode === "online" ? channel : "", start });
 }
 if (!request) return <p role={loadError ? "alert" : "status"}>{loadError ? errors(loadError) : t("loading")}</p>;
  const currentRequest = request;
 const w = request.workflow;
 const terminal = ["COMPLETED", "CANCELLED"].includes(request.status);
 const eligible = psychologists.filter((item) => mode === "in_person" ? item.sessionTypes.includes("in_person") && item.locationIds.includes(request.locationId) : item.sessionTypes.some((value) => value !== "in_person"));
 const requestedService = w.serviceId ? catalog.services.find((item) => item.id === w.serviceId)?.name ?? w.serviceId : t("serviceNotSelected");
 async function confirmAppointment() {
  await action("confirm");
 }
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
    <dl className={`${styles.facts} ${styles.requestFacts}`}>
     <div><dt><span className={styles.requestFactIcon}><ClipboardList size={19}/></span>{t("requestCode")}</dt><dd>{request.bookingCode}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><CalendarDays size={19}/></span>{ui("createdAtLabel")}</dt><dd>{formatDateTime(request.createdAt, locale)}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><CalendarCheck size={19}/></span>{t("requestType")}</dt><dd>{t(request.sessionType)}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><MapPin size={19}/></span>{t("location")}</dt><dd>{request.locationName || t("online")}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><CalendarCheck size={19}/></span>{ui("requestedService")}</dt><dd>{requestedService}</dd></div>
     <div><dt><span className={styles.requestFactIcon}><CheckCircle2 size={19}/></span>{t("statusLabel")}</dt><dd><span className={styles.requestStatus} data-status={request.status}>{request.status === "PENDING" ? t("submittedStatus") : t(`statuses.${request.status}`)}</span></dd></div>
    </dl>
    <div className={`${styles.actions} ${styles.requestActions}`}>
     {request.sessionType === "onsite" && <button className="button" disabled={busy || terminal || Boolean(w.checkedInAt)} onClick={() => action("check-in")}>{t("checkIn")}</button>}
     <button type="button" className={`button-quiet ${styles.downloadSummary}`} onClick={downloadRequestSummary}><Download size={17}/>{ui("downloadSummary")}</button>
     {w.appointmentId && <button className="button-quiet" disabled={busy || terminal} onClick={() => action("complete")}>{t("complete")}</button>}
     <button className="button-danger" disabled={busy || terminal} onClick={() => { if (window.confirm(t("cancelConfirm"))) void action("cancel"); }}>{t("cancel")}</button>
    </div>
   </section>

   <section className={`${styles.card} ${styles.identityCard}`}>
    <header className={styles.cardHeading}><span><Users size={20}/></span><div><h2>{t("linkClient")}</h2><p>{ui("linkBody")}</p></div></header>
    <div className={styles.identityCompare}>
     <article className={styles.identityPanel}>
      <header className={styles.identityPanelHeading}><div><h3>{ui("requestContact")}</h3><p>{ui("requestContactBody")}</p></div><span className={styles.identityPill} data-linked="false" data-submitted="true" role="img" title={ui("submitted")} aria-label={ui("submitted")}><CheckCircle2 size={14} aria-hidden="true"/></span></header>
      <strong className={styles.identityName}>{request.customerName}</strong>
      <div className={styles.identityMethods}><a href={"mailto:"+request.email}><Mail size={14}/>{request.email}</a>{request.whatsappNumber?<a href={"https://wa.me/"+request.whatsappNumber.slice(1)} target="_blank" rel="noopener noreferrer"><Phone size={14}/>{request.whatsappNumber}</a>:<span><Phone size={14}/>{t("unavailable")}</span>}</div>
     </article>
     <article className={styles.identityPanel}>
      <header className={styles.identityPanelHeading}><div><h3>{ui("linkedProfile")}</h3><p>{ui("linkedProfileBody")}</p></div><span className={styles.identityPill} data-linked={Boolean(w.clientId)}>{w.clientId?ui("linked"):ui("notLinked")}</span></header>
      {w.clientId?<><strong className={styles.identityName}>{w.clientName||w.clientEmail||ui("linked")}</strong><div className={styles.identityMethods}>{w.clientEmail&&<a href={"mailto:"+w.clientEmail}><Mail size={14}/>{w.clientEmail}</a>}{w.linkedAt&&<span><Link2 size={14}/>{formatDateTime(w.linkedAt,locale)}</span>}</div></>:<p className={styles.identityEmpty}><UserRound size={16}/>{ui("noLinkedProfile")}</p>}
     </article>
    </div>
    <>
     <form onSubmit={(event) => { event.preventDefault(); setClientQuery(String(new FormData(event.currentTarget).get("query")).trim()); }}>
      <label className="field"><span>{ui("findExistingClient")}</span><input name="query" minLength={2} required /></label>
      <button className="button-quiet">{t("search")}</button>
     </form>
     {hits.error && <p role="alert">{errors(hits.error)}</p>}
     <ul className={styles.list}>{hits.data?.clients.map((client) => <li key={client.id}>
      <div className={styles.identityResult}><strong>{client.name}</strong><span>{client.email}</span><span>{client.phone}</span></div>
      {pendingLinkId !== client.id && <button type="button" className="button-quiet" disabled={busy} onClick={() => {setPendingLinkId(client.id);setLinkVerified(false)}}>{t("reviewClientLink")}</button>}
      {pendingLinkId === client.id && <div className={styles.linkConfirmation}>
       <p>{t("confirmClientLink", { name: client.name, email: client.email })}</p>
       <label className={styles.ack}><input type="checkbox" checked={linkVerified} onChange={(event) => setLinkVerified(event.target.checked)} /><span>{t("identityVerified")}</span></label>
       <div className={styles.confirmActions}>
        <button type="button" className="button-quiet" disabled={!linkVerified || busy} onClick={() => {
         if (w.clientId && w.clientId !== client.id && !window.confirm(t("relinkConfirm"))) return;
         void action("link-client", { value: client.id, verified: linkVerified }).then((saved) => {if(saved){setPendingLinkId("");setLinkVerified(false)}});
        }}>{t("linkThisClient")}</button>
        <button type="button" className={styles.cancelConfirm} onClick={() => {setPendingLinkId("");setLinkVerified(false)}}>{t("cancelLinkReview")}</button>
       </div>
      </div>}
     </li>)}</ul>
     {!w.clientId && !pendingGuest && <button type="button" className="button-quiet" disabled={busy || terminal} onClick={() => {setPendingGuest(true);setGuestVerified(false)}}>{t("createGuest")}</button>}
     {!w.clientId && pendingGuest && <div className={styles.linkConfirmation}>
      <p>{t("guestConfirmBody")}</p>
      <label className={styles.ack}><input type="checkbox" checked={guestVerified} onChange={(event) => setGuestVerified(event.target.checked)} /><span>{t("guestIdentityConfirmation")}</span></label>
      <div className={styles.confirmActions}>
       <button type="button" className="button-quiet" disabled={!guestVerified || busy || terminal} onClick={() => {void action("guest-client", { verified: guestVerified }).then((saved) => {if(saved){setPendingGuest(false);setGuestVerified(false)}})}}>{t("confirmGuestClient")}</button>
       <button type="button" className={styles.cancelConfirm} onClick={() => {setPendingGuest(false);setGuestVerified(false)}}>{t("cancelLinkReview")}</button>
      </div>
     </div>}
    </>
    {w.clientId && <>
     <div className={styles.accountAction}>
      <header><h3>{t("invite")}</h3><p>{t("activationInviteBody")}</p></header>
      <label className={styles.ack}><input type="checkbox" checked={activationConsent} onChange={(event) => setActivationConsent(event.target.checked)} /><span>{t("accessConsent")}</span></label>
      <button type="button" className="button-quiet" disabled={!activationConsent || busy} onClick={() => {void action("invite", { verified: true, consent: activationConsent, locale }).then((saved) => {if(saved)setActivationConsent(false)})}}>{t("invite")}</button>
     </div>
     <form className={styles.emailUpdate} onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const email = String(new FormData(form).get("email") ?? "").trim();
      if (email.toLowerCase() === (w.clientEmail || request.email).toLowerCase()) {setEmailError(t("emailSame"));return;}
      setEmailError("");
      setEmailSentTo("");
      const saved = await action("change-email", { email, consent: emailConsent, verified: true, locale });
      if (saved) { setEmailSentTo(email); setEmailConsent(false); form.reset(); }
     }}>
      <header><h3>{t("emailUpdateTitle")}</h3><p>{t("emailUpdateBody")}</p></header>
      <p className={styles.currentEmail}><span>{t("currentEmail")}</span><strong>{w.clientEmail || request.email}</strong></p>
      <label className="field"><span>{t("newEmail")}</span><input name="email" type="email" required onChange={() => {setEmailError("");setEmailSentTo("")}} /></label>
      <label className={styles.ack}><input type="checkbox" checked={emailConsent} onChange={(event) => setEmailConsent(event.target.checked)} /><span>{t("emailUpdateConsent")}</span></label>
      {emailError && <p role="alert" className={styles.emailError}>{emailError}</p>}
      <button className="button-quiet" disabled={!emailConsent || busy}>{t("sendEmailVerification")}</button>
      {emailSentTo && <p role="status" className={styles.emailSent}><CheckCircle2 size={15}/>{t("emailVerificationSent", { email: emailSentTo })}</p>}
     </form>
    </>}
   </section>
   <section className={`${styles.card} ${styles.assignmentCard}`}>
    <header className={styles.cardHeading}><span><CalendarDays size={20}/></span><div><h2>{t("assignment")}</h2><p>{ui("assignBody")}</p></div></header>
    {w.psychologistId && <p className={styles.assignedSummary}><strong>{ui("currentAssignment")}</strong><span>{psychologists.find((item) => item.id === w.psychologistId)?.name}</span>{w.start&&<span>{formatDateTime(w.start,locale)}</span>}</p>}
    {(!w.appointmentId) && <form onSubmit={assign} className={styles.assignmentForm}>
     <label className="field"><span>{t("psychologist")}</span><select aria-label={t("psychologist")} value={psychId} onChange={(event) => { setPsychId(event.target.value); setServiceId(""); setChannel(""); }} required>
      <option value="">{t("choosePsychologist")}</option>{eligible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
     </select></label>
     <label className="field"><span>{t("service")}</span><select aria-label={t("service")} value={serviceId} onChange={(event) => setServiceId(event.target.value)} required>
      <option value="">{t("chooseService")}</option>{catalog.services.filter((service) => psych?.serviceIds.includes(service.id)).map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
     </select></label>
     {mode === "online" && <label className="field"><span>{t("channel")}</span><select aria-label={t("channel")} value={channel} onChange={(event) => setChannel(event.target.value)} required><option value="">{t("chooseChannel")}</option>{psych?.sessionTypes.filter((value) => value !== "in_person").map((value) => <option key={value} value={value}>{t(`channels.${value}`)}</option>)}</select></label>}
     <label className="field"><span>{t("starting")}</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} required /></label>
     <label className="field"><span>{t("availableSlot")}</span><select aria-label={t("availableSlot")} name="start" required key={psychId + serviceId + from} defaultValue="">
      <option value="">{t("chooseSlot")}</option>{slots.data?.days.flatMap((day) => day.slots.map((slot) => <option key={slot.Start} value={slot.Start}>{formatDateTime(slot.Start, locale)}</option>))}
     </select></label>
     {slots.error && <p role="alert">{errors(slots.error)}</p>}
     <button className="button-quiet" disabled={busy || terminal}>{w.start ? t("proposeAnotherTime") : t("assign")}</button>
    </form>}
    {!w.appointmentId && <button className="button" disabled={busy || terminal || !w.clientId || !w.start || request.status !== "ASSIGNED"} onClick={confirmAppointment}>{t("confirmSchedule")}</button>}
    <p className={styles.muted}>{t("assignmentHint")}</p>
   </section>

   <section className={`${styles.card} ${styles.historyCard}`}>
    <header className={styles.cardHeading}><span><History size={20}/></span><div><h2>{t("activityTitle")}</h2><p>{ui("activityBody")}</p></div></header>
    {!data?.activity.length&&<p className={styles.muted}>{ui("noActivity")}</p>}<ol className={styles.timeline}>{data?.activity.map((entry, index) => <li key={entry.at + index}>
     <p>{t.has("events." + entry.action) ? t("events." + entry.action) : t("updated")}</p>
     <p>{formatDateTime(entry.at, locale)} · {entry.actor === "customer" || entry.actor === "system" ? t("actors." + entry.actor) : entry.actor}</p>
    </li>)}</ol>
   </section>
  </div>
 </div>;
}
