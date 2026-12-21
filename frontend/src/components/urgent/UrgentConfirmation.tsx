"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import QRCode from "qrcode";
import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon";
import { ArrowLeft, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3, Copy, Download, Info, MapPin, Send, UserRound, Video, Zap } from "lucide-react";
import { api, errorCode } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { useAppLocale } from "@/lib/i18n";
import { formatDateWithYear as formatSessionDate, formatFullDateTime as formatDateTime, formatTime } from "@/lib/time";
import type { UrgentReceipt } from "./types";
import styles from "./Confirmation.module.css";
import { readUrgentNotifications, saveUrgentNotification } from "@/lib/urgentNotifications";

const requestProgressSteps = [
 { title: "progressPendingTitle", body: "progressPendingBody", Icon: Clock3 },
 { title: "progressConfirmedTitle", body: "progressConfirmedBody", Icon: CalendarDays },
 { title: "progressInSessionTitle", body: "progressInSessionBody", Icon: Video },
 { title: "progressCompletedTitle", body: "progressCompletedBody", Icon: CheckCircle2 },
] as const;

export function UrgentConfirmation({ code = "", mode }: { code?: string; mode?: "online" | "onsite" }) {
 const t = useTranslations("urgent");
 const errors = useTranslations("errors");
 const locale = useAppLocale();
 const [receipt, setReceipt] = useState<UrgentReceipt>();
 const [token, setToken] = useState("");
 const [qr, setQr] = useState("");
 const [error, setError] = useState("");
 const [codeCopied, setCodeCopied] = useState(false);
 const copyTimer = useRef<number | null>(null);
 const { data: config } = useApi<{ whatsappNumber: string }>("/api/urgent-requests/config");
 const load = useCallback(async (access: string) => {
   const result = await api.post<UrgentReceipt>("/api/urgent-requests/receipt", { token: access });
   if (code && code !== result.bookingCode) throw new Error();
   return result;
 }, [code]);
 useEffect(() => {
  let live = true;
  let access = window.location.hash.split("#")[1] || readUrgentNotifications().find(item => item.code === code)?.token || "";
  try { access ||= sessionStorage.getItem("urgent-owner-" + code) || ""; } catch { /* Fragment access works without storage. */ }
  load(access).then(async (result) => {
   const image = await QRCode.toDataURL(result.bookingCode, { width: 900, margin: 4, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
   if (live) { saveUrgentNotification(result, access); setToken(access); setReceipt(result); setQr(image); }
  }).catch((exception) => { if (live) setError(errorCode(exception)); });
  return () => { live = false; };
 }, [code, load]);
 useEffect(() => {
  if (!token) return;
  let live = true;
  const refresh = async () => {
   try {
    const updated = await load(token);
    if (live) { saveUrgentNotification(updated, token); setReceipt(updated); }
   } catch { /* Keep the last saved receipt visible during temporary API outages. */ }
  };
  const timer = window.setInterval(() => void refresh(), 30_000);
  return () => { live = false; window.clearInterval(timer); };
 }, [load, token]);
 useEffect(() => () => { if (copyTimer.current !== null) window.clearTimeout(copyTimer.current); }, []);
 if (!receipt) return <div className={styles.page}>
   {error ? <p role="alert">{errors(error)}</p> : <p role="status">{t("loading")}</p>}
   {error && <p>{t("savedAccessUnavailable")}</p>}
   <Link href="/">{t("back")}</Link>
 </div>;
 const onsite = receipt.sessionType === "onsite";
 const workflow = receipt.workflow;
 const message = t(onsite ? "onsiteMessage" : "onlineMessage", { code: receipt.bookingCode, name: receipt.customerName });
 const whatsapp = config?.whatsappNumber ? `https://wa.me/${config.whatsappNumber}?text=${encodeURIComponent(message)}` : "";
 const mapQuery = [t("mapSearchQuery", { location: receipt.locationName }), workflow.address].filter(Boolean).join(", ");
 const maps = workflow.mapsUrl || (onsite && mapQuery ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery)}` : "");
 const mapEmbed = onsite && mapQuery ? `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed` : "";
 const confirmed = receipt.status === "CONFIRMED";
 const cancelled = receipt.status === "CANCELLED";
 const completed = receipt.status === "COMPLETED";
 const inSession = receipt.status === "CHECKED_IN";
 const progressIndex = completed ? 3 : inSession ? 2 : confirmed ? 1 : 0;
 const headingTitle = cancelled ? "requestCancelled" : completed ? "sessionCompleted" : inSession ? "sessionInProgress" : confirmed ? "bookingConfirmed" : "waitingForConfirmation";
 const headingBody = cancelled ? "requestCancelledBody" : completed ? "sessionCompletedBody" : inSession ? "sessionInProgressBody" : confirmed ? "bookingConfirmedBody" : "waitingForConfirmationBody";
 const waitingForConfirmation = headingTitle === "waitingForConfirmation";
 async function copyBookingCode(code: string) {
  try {
   await navigator.clipboard.writeText(code);
   setCodeCopied(true);
   if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
   copyTimer.current = window.setTimeout(() => setCodeCopied(false), 1800);
  } catch { setError("internal"); }
 }
 const actionPanel = <div className={styles.confirmActions}>
  {whatsapp ? <p className={styles.confirmHint}><WhatsAppIcon size={19} aria-hidden="true" />{t("confirmByWhatsapp")}</p> : <p className={styles.confirmHint}><Info size={19} aria-hidden="true" />{t("whatsappMissing")}</p>}
  <div className={styles.actions}>
   {whatsapp && <a className={`${styles.action} ${styles.whatsappAction}`} href={whatsapp} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={24} />{t("contactWhatsapp")}</a>}
   <a className={styles.action} href={qr} download={receipt.bookingCode + "-QR.png"}><Download size={24} aria-hidden="true" />{t("download")}</a>
  </div>
 </div>;
 return <div className={styles.page}>
  <Link href="/" className={styles.back}><ArrowLeft size={19} aria-hidden="true" />{t("backHome")}</Link>
  <div className={styles.heading}>
   <h1>{t(headingTitle)}{waitingForConfirmation && <span className={styles.typingDots} aria-hidden="true"><span>.</span><span>.</span><span>.</span></span>}</h1>
   <p data-booking-confirmed={confirmed||undefined}>{t(headingBody)}</p>
  </div>
  {!cancelled && <ol className={styles.progressSteps} aria-label={t("progressLabel")}>
   {requestProgressSteps.map((step, index) => {
    const StepIcon = step.Icon;
    const state = index < progressIndex ? "complete" : index === progressIndex ? "current" : "upcoming";
    return <li className={styles.progressStep} data-state={state} aria-current={state === "current" ? "step" : undefined} key={step.title}>
     <span className={styles.progressIcon}><StepIcon size={21} aria-hidden="true" /></span>
     <div className={styles.progressText}><strong>{t(step.title)}</strong><p>{t(step.body)}</p></div>
    </li>;
   })}
  </ol>}
  <div className={styles.confirmationGrid} data-session-type={onsite ? "onsite" : "online"}>
   <div className={styles.passColumn}>
    <section className={styles.pass} aria-label={t("bookingPass")}>
     <div className={styles.ticket}>
      <div className={styles.ticketTitle}><span className={styles.brandMark} aria-hidden="true" /><h2>{t("bookingPass")}</h2></div>
      <div className={styles.passCodePanel}>
       <div className={styles.passCodeInfo}><p className={styles.passCodeLabel}>{t("reference")}</p><div className={styles.codeCopyWrap}><strong className={styles.code}><span>{receipt.bookingCode}</span></strong><button type="button" className={styles.copyIcon} aria-label={t("copy")} title={t("copy")} onClick={() => void copyBookingCode(receipt.bookingCode)}>{codeCopied?<Check size={19} aria-hidden="true"/>:<Copy size={19} aria-hidden="true"/>}</button>{codeCopied&&<span className={styles.copyToast} role="status"><Check size={14} aria-hidden="true"/>{t("copied")}</span>}</div></div>
       {/* eslint-disable-next-line @next/next/no-img-element */}
       <img className={styles.qr} src={qr} alt={t("qrAlt", { code: receipt.bookingCode })} width={260} height={260} />
      </div>
      <span className={styles.badge}><Zap size={15} aria-hidden="true" />{t("badge")}</span>
     </div>
     <div className={styles.details}>
      <dl className={styles.facts}>
       <div><UserRound aria-hidden="true" /><div><dt>{t("name")}</dt><dd>{receipt.customerName}</dd></div></div>
       <div><CalendarDays aria-hidden="true" /><div><dt>{t("session")}</dt><dd>{t(receipt.sessionType)}</dd></div></div>
       <div>{onsite ? <MapPin aria-hidden="true" /> : <Video aria-hidden="true" />}<div><dt>{t("location")}</dt><dd>{onsite ? receipt.locationName : t("online")}</dd></div></div>
       <div><Clock3 aria-hidden="true" /><div><dt>{t("urgentBookingMadeOn")}</dt><dd>{formatDateTime(workflow.submittedAt, locale)}</dd></div></div>
      </dl>
     </div>
    </section>
    {actionPanel}
    {receipt.recent && <p className={styles.notice}><Send className={styles.noticeIcon} size={17} aria-hidden="true" /><span>{t("repeatSaved")}</span></p>}
   </div>
   <div className={styles.sessionColumn}>
    <section className={`${styles.panel} ${styles.estimate}`} aria-labelledby="session-estimate-title">
     <div className={styles.estimateHeader}>
      <span className={styles.estimateIcon}><CalendarDays size={23} aria-hidden="true" /></span>
      <div className={styles.estimateHeading}><span className={styles.estimateEyebrow}>{t("estimateEyebrow")}</span><h2 id="session-estimate-title">{t(workflow.scheduled ? "scheduledSessionTime" : "estimatedSessionTime")}</h2></div>
      {!workflow.scheduled && <span className={styles.estimateCurrent}><span className={styles.availabilityPulse} aria-hidden="true" />{t("estimateCurrent")}</span>}
     </div>
     <div className={styles.estimateValue}>
      {workflow.estimatedSessionAt ? <><span className={styles.estimateDate}>{formatSessionDate(workflow.estimatedSessionAt, locale)}</span><strong className={styles.estimateClock}>{formatTime(workflow.estimatedSessionAt, locale)} <span>{t("timeZoneLabel")}</span></strong></> : <p className={styles.estimatePending}><Clock3 size={18} aria-hidden="true" /><span>{t("estimatePending")}</span></p>}
     </div>
     {!workflow.scheduled && <p className={styles.estimateBasis}>{t("estimateBasis", { place: onsite ? receipt.locationName : t("online") })}</p>}
     {workflow.busyToday && !workflow.scheduled && <p className={styles.busyWarning} role="status"><Info size={18} aria-hidden="true" />{t("busyTodayWarning")}</p>}
    </section>
    {onsite && <section className={`${styles.panel} ${styles.mapPanel}`} aria-labelledby="visit-location-title">
     <div className={styles.mapHeading}><span className={styles.mapIcon}><MapPin size={19} aria-hidden="true" /></span><div><span className={styles.locationEyebrow}>{t("location")}</span><h2 id="visit-location-title">{t("mapBranchTitle", { location: receipt.locationName })}</h2><p>{workflow.address}</p></div></div>
     {mapEmbed && <iframe className={styles.map} title={t("mapTitle", { location: receipt.locationName })} src={mapEmbed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
     <p className={styles.waitConfirmation}><Info size={14} aria-hidden="true" />{t("waitConfirmation")}</p>
     {maps && <a className={styles.mapLink} href={maps} target="_blank" rel="noopener noreferrer"><span><Send size={18} aria-hidden="true" />{t("directions")}</span><ChevronRight size={20} aria-hidden="true" /> </a>}
    </section>}
   </div>
  </div>
  {error && <p role="alert" className={styles.error}>{errors(error)}</p>}
  {mode && mode !== receipt.sessionType && <p>{t("correctReceipt")}</p>}
  <p className={styles.footer}>{t("notificationSaved")}</p>
 </div>;
}
