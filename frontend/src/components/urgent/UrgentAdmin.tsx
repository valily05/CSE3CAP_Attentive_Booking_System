"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/lib/useApi";
import { formatFullDateTime as formatDateTime } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import { urgentStatuses, type UrgentRequest } from "./types";
import {useAdminBranch,adminHref} from "@/components/admin/AdminBranch";
import {Siren,Clock3,UserRound,CalendarCheck,Search,ScanLine,RefreshCw,ChevronDown,Mail,Phone,MapPin,Video,CheckCircle2,X} from "lucide-react";
import {urgentNextAction} from "./progress";
import styles from "./AdminUrgent.module.css";

type QRDetector = { detect: (video: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorConstructor = new (options: { formats: string[] }) => QRDetector;

export function UrgentAdmin({ verify = false }: { verify?: boolean }) {
  const router = useRouter();
  const branch=useAdminBranch();
  const ui=useTranslations("urgentAdminUi");
  const t = useTranslations("urgent");
  const errors = useTranslations("errors");
  const locale = useAppLocale();
  const [now,setNow]=useState(()=>Date.now());
 const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");
  const [sort, setSort] = useState<"oldest" | "latest">("oldest");
  const [lookup, setLookup] = useState<string | null>(verify ? null : "?sort=oldest");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const requestParams = new URLSearchParams(lookup || "");
  if (branch !== "all") requestParams.set("location", branch);
  const requestUrl = lookup === null ? null : `/api/admin/urgent-requests?${requestParams.toString()}`;
  const { data, error: loadError, reload } = useApi<{ requests: UrgentRequest[]; waitWarningMinutes?:number; counts?: Record<string, number>; remainingCodes?: number; offset?: number; hasMore?: boolean }>(requestUrl);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden){setNow(Date.now());reload();} }, 10000);
    return () => clearInterval(timer);
  }, [reload]);
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (status) params.set("status", status);
      if (mode) params.set("mode", mode);
      if (sort) params.set("sort", sort);
      const value = params.toString();
      setLookup(value ? `?${value}` : "");
      setError("");
      setNotice("");
    }, 220);
    return () => clearTimeout(timer);
  }, [query, status, mode, sort]);
  useEffect(() => {
    let live = true;
    if (verify) {
      Promise.resolve(window.location.hash.slice(1)).then((code) => {
        if (!live) return;
        const bookingCode = code.match(/\bATT\d{4}\b/i)?.[0]?.toUpperCase();
        setQuery(bookingCode || "");
        setLookup(bookingCode ? "?q=" + bookingCode : "");
      });
    }
    return () => { live = false; };
  }, [verify]);

  function find(value: string) {
    const trimmed = value.trim();
    const code = trimmed.match(/\bATT\d{4}\b/i)?.[0]?.toUpperCase();
    if (code) { setError(""); setNotice(""); setQuery(code); setScanning(false); return; }
    setError("bad_request");
  }

  useEffect(() => {
    if (!scanning) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    async function scan() {
      try {
        const Detector = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
        if (!Detector) { setNotice(t("cameraFallback")); setScanning(false); return; }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const detector = new Detector({ formats: ["qr_code"] });
        async function tick() {
          if (stopped || !video.current) return;
          try {
            const results = await detector.detect(video.current);
            if (results.length) { find(results[0].rawValue); setScanning(false); return; }
            timer = setTimeout(tick, 300);
          } catch { setNotice(t("cameraFallback")); setScanning(false); }
        }
        await tick();
      } catch { setNotice(t("cameraFallback")); setScanning(false); }
    }
    void scan();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
  }, [scanning, t]);

  const cards=[{key:"PENDING",Icon:Siren},{key:"checkedIn",Icon:UserRound},{key:"ASSIGNED",Icon:Clock3},{key:"CONFIRMED",Icon:CalendarCheck}];
  const requests=data?.requests||[];
  return <div className={styles.admin}>
   <header className={styles.heading}><div><h1>{t("adminTitle")}</h1><p>{ui("intro")}</p></div><div className={styles.headingActions}><span className={styles.live}><span/>{ui("live")}</span><button type="button" className={styles.iconButton} aria-label={ui("refresh")} onClick={reload}><RefreshCw size={17}/></button><button type="button" className={styles.scanButton} onClick={()=>setScanning(!scanning)}><ScanLine size={17}/>{t(scanning?"stopScan":"scan")}</button></div></header>
   <section className={styles.summary} aria-label={t("adminTitle")}>{cards.map(({key,Icon})=><article key={key} data-tone={key}><div><span>{t(key==="checkedIn"?"checkedInCount":`summary.${key}`)}</span><span><Icon size={20}/></span></div><strong>{data?.counts?.[key]??0}</strong></article>)}</section>
   {data?.remainingCodes!==undefined&&data.remainingCodes<1000&&<p className={styles.warning}>{t("capacityWarning")}</p>}
   <section className={styles.queuePanel}><header className={styles.queueHeading}><div><h2>{ui("queue")}</h2><p>{ui("queueBody")}</p></div><span className={styles.queueCount}>{requests.length}</span></header>
   <div className={styles.filters} role="group" aria-label={ui("filters")}>
    <label className={styles.searchField}><span>{t("searchLabel")}</span><span><Search size={17}/><input type="search" value={query} placeholder={ui("searchPlaceholder")} onChange={event=>setQuery(event.target.value)} maxLength={254}/></span></label>
    <label className={styles.selectField}><span>{t("statusLabel")}</span><span><select aria-label={t("statusLabel")} value={status} onChange={event=>setStatus(event.target.value)}><option value="">{t("all")}</option>{urgentStatuses.map(value=><option key={value} value={value}>{t(`statuses.${value}`)}</option>)}</select><ChevronDown size={15}/></span></label>
    <div className={styles.modeFilters}><span>{t("session")}</span><div className={styles.modeOptions} role="group" aria-label={t("session")}>
     {[{value:"",label:t("all")},{value:"online",label:t("online")},{value:"onsite",label:t("onsite")}].map(option=><button key={option.value||"all"} type="button" className={styles.modeButton} data-active={mode===option.value} aria-pressed={mode===option.value} onClick={()=>setMode(option.value)}>{option.label}</button>)}
    </div></div>
    <label className={`${styles.selectField} ${styles.sortField}`}><span>{ui("submissionSort")}</span><span><select aria-label={ui("submissionSort")} value={sort} onChange={event=>setSort(event.target.value as "oldest" | "latest")}><option value="latest">{ui("latestSubmitted")}</option><option value="oldest">{ui("oldestSubmitted")}</option></select><ChevronDown size={15}/></span></label>
    <div className={styles.filterActions}><button type="button" className={styles.clearButton} onClick={()=>{setQuery("");setStatus("");setMode("");setSort("oldest");setError("");setNotice("")}}><X size={14}/>{ui("clear")}</button></div>
   </div>
   {scanning&&<div className={styles.scanner}><p><ScanLine size={17}/>{ui("scanHint")}</p><video ref={video} className={styles.video} muted playsInline aria-label={t("scan")}/></div>}
   {notice&&<p role="status" className={styles.notice}>{notice}</p>}{(error||loadError)&&<p role="alert" className={styles.error}>{errors(error||loadError||"internal")}</p>}
   {!data&&!loadError&&<p role="status" className={styles.loading}>{t("loading")}</p>}
   {data&&requests.length===0?<div className={styles.empty}><span><CheckCircle2 size={32}/></span><h3>{ui("emptyTitle")}</h3><p>{ui("emptyBody")}</p></div>:<div className={styles.tableScroll}><table className={styles.queue}><thead><tr><th>{ui("request")}</th><th>{ui("contact")}</th><th>{ui("session")}</th><th>{ui("submissionTime")}</th><th>{t("statusLabel")}</th></tr></thead><tbody>{requests.map(request=>{
    const waiting=Math.max(0,Math.floor((now-Date.parse(request.workflow.submittedAt))/60000));
 const active=!request.workflow.appointmentId&&!["CANCELLED","COMPLETED"].includes(request.status);const threshold=data?.waitWarningMinutes??30;
 const detailHref=adminHref("/admin/urgent-requests/"+request.bookingCode,branch);
    return <tr data-overdue={active&&threshold>0&&waiting>=threshold||undefined} key={request.id} tabIndex={0} role="link" aria-label={ui("openRequest",{code:request.bookingCode})} onClick={()=>router.push(detailHref)} onKeyDown={event=>{if(event.target!==event.currentTarget)return;if(event.key==="Enter"||event.key===" "){event.preventDefault();router.push(detailHref)}}}>
    <td data-label={ui("request")}><Link className={styles.code} href={detailHref} onClick={event=>event.stopPropagation()}>{request.bookingCode}</Link><strong className={styles.customer}>{request.customerName}</strong><span className={styles.nextAction}>{ui("next."+urgentNextAction(request))}</span></td>
    <td data-label={ui("contact")}><div className={styles.contact}><a href={"mailto:"+request.email} onClick={event=>event.stopPropagation()}><Mail size={13}/><span>{request.email}</span></a>{request.whatsappNumber?<a href={"https://wa.me/"+request.whatsappNumber.slice(1)} target="_blank" rel="noopener noreferrer" onClick={event=>event.stopPropagation()}><Phone size={13}/><span>{request.whatsappNumber}</span></a>:<span className={styles.muted}>{t("unavailable")}</span>}</div></td>
    <td data-label={ui("session")}><div className={styles.session}>{request.sessionType==="online"?<Video size={15}/>:<MapPin size={15}/>}<span>{t(request.sessionType)}</span></div>{request.locationName&&<small className={styles.secondary}>{request.locationName}</small>}</td>
    <td data-label={ui("submissionTime")}><time dateTime={request.workflow.submittedAt}>{formatDateTime(request.workflow.submittedAt,locale)}</time>{active&&<span className={styles.waitingAge} data-overdue={threshold>0&&waiting>=threshold||undefined}><Clock3 size={12}/>{ui("waitingAge",{minutes:waiting})}</span>}</td>
    <td data-label={t("statusLabel")}><span className={styles.status} data-status={request.status}><span/>{t(`statuses.${request.status}`)}</span></td>
   </tr>})}</tbody></table></div>}
   <footer className={styles.queueFooter}><span>{ui("records",{from:requests.length?(data?.offset||0)+1:0,to:(data?.offset||0)+requests.length})}</span><div><button className="button-quiet" disabled={!data?.offset} onClick={()=>{const params=new URLSearchParams(lookup||"");params.set("offset",String(Math.max(0,(data?.offset||0)-200)));setLookup("?"+params.toString())}}>{t("previousPage")}</button><button className="button-quiet" disabled={!data?.hasMore} onClick={()=>{const params=new URLSearchParams(lookup||"");params.set("offset",String((data?.offset||0)+200));setLookup("?"+params.toString())}}>{t("nextPage")}</button></div></footer>
   </section>{data?.remainingCodes!==undefined&&<p className={styles.capacity}>{t("capacity",{remaining:data.remainingCodes})}</p>}
  </div>;
}
