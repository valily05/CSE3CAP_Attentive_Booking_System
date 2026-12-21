"use client";

import {CalendarDays,CheckCircle2,UserRound,X,RefreshCw,BarChart3,Download} from "lucide-react";
import {useSearchParams} from "next/navigation";
import {useId,useState} from "react";
import {useTranslations} from "next-intl";
import {downloadCsv} from "@/lib/reportCsv";
import {useApi} from "@/lib/useApi";
import {useAppLocale} from "@/lib/i18n";
import {todayKey,weekStart,addDays,dateKey,formatDateWithYear} from "@/lib/time";
import {useAdminBranch,useAdminBranchName,branchLocation} from "./AdminBranch";
import {useDirectory} from "./useDirectory";
import styles from "./Reports.module.css";
import {OutcomeChart,HorizontalChart} from "./AdminCharts";
import {BookingHeatmap} from "./BookingHeatmap";
import {InteractiveBreakdown} from "./InteractiveBreakdown";

type Totals={Sessions:number;Attended:number;NoShows:number;Cancellations:number;NoShowRate:number};
type Report={heatmap?:number[][];totals:Totals;byPsychologist:Record<string,Totals>;byPlace:Record<string,Totals>;byService:Record<string,Totals>};
const countLabel=(value:number,locale:string)=>new Intl.NumberFormat(locale).format(value);
const shareLabel=(value:number,total:number,locale:string)=>new Intl.NumberFormat(locale,{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1}).format(total>0?value/total:0);
const monthStart=(date:string)=>date.slice(0,7)+"-01";
const monthEnd=(date:string)=>new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).toISOString().slice(0,10);

export function Reports({today=todayKey()}:{today?:string}){
 const branch=useAdminBranch(),branchName=useAdminBranchName(),t=useTranslations("admin"),ui=useTranslations("reportsUi"),ts=useTranslations("bookings.status"),errors=useTranslations("errors"),locale=useAppLocale();
 const {catalog}=useDirectory();
 const params=useSearchParams();
 const requestedPeriod=params.get("period")==="month"?"month":"week";
 const candidate=params.get("start")??"";
 const validCandidate=/^\d{4}-\d{2}-\d{2}$/.test(candidate)&&!Number.isNaN(new Date(candidate+"T05:00:00Z").getTime())&&dateKey(candidate+"T05:00:00Z")===candidate;
 const requestedStart=validCandidate?(requestedPeriod==="month"?monthStart(candidate):candidate):requestedPeriod==="month"?monthStart(today):weekStart(today);
 const requestKey=requestedPeriod+"/"+requestedStart;
 const [period,setPeriod]=useState<"week"|"month">(requestedPeriod),[start,setStart]=useState(requestedStart),[previousRequest,setPreviousRequest]=useState(requestKey);
 if(previousRequest!==requestKey){setPreviousRequest(requestKey);setPeriod(requestedPeriod);setStart(requestedStart)}
 const query=new URLSearchParams({period,start,location:branchLocation(branch)});
 const res=useApi<Report>("/api/admin/reports?"+query),report=res.data;
 const end=period==="week"?addDays(start,6):monthEnd(start);
 const range={from:formatDateWithYear(start+"T05:00:00Z",locale),to:formatDateWithYear(end+"T05:00:00Z",locale)};
 const scope=branch==="all"?ui("allBranches"):branchName||catalog.locations.find(item=>item.id===branch)?.name||branch;
 const confirmed=report?Math.max(0,report.totals.Sessions-report.totals.Attended-report.totals.NoShows):0;
 const activityTotal=report?report.totals.Sessions+report.totals.Cancellations:0;
 const totalsId=useId();
 const exportReport=()=>{if(!report)return;const rows:(string|number)[][]=[[t("reportsTitle"),scope],[ui("dateRange",range)],[ui("dimensions.psychologist"),t("sessions"),t("cancellations"),t("noShowRate")]];
 const groups=[{title:ui("summary"),rows:{[ui("summary")]:report.totals},label:(key:string)=>key},{title:t("byPsychologist"),rows:report.byPsychologist,label:(key:string)=>key},{title:t("byPlace"),rows:report.byPlace,label:(key:string)=>key==="online"?t("online"):catalog.locations.find(x=>x.id===key)?.name||key},{title:t("byService"),rows:report.byService,label:(key:string)=>catalog.services.find(x=>x.id===key)?.name||key}];
 rows.splice(2,1);for(const group of groups){rows.push([], [group.title],[ui("dimension"),t("sessions"),ts("attended"),ts("no_show"),t("cancellations"),t("noShowRate")]);for(const [key,value]of Object.entries(group.rows))rows.push([group.label(key),value.Sessions,value.Attended,value.NoShows,value.Cancellations,value.NoShowRate+"%"])}downloadCsv(rows,`attentive-report-${branch.replace(/[^a-z0-9_-]/gi,"_")}-${start}.csv`)};
 const changePeriod=(value:"week"|"month")=>{setPeriod(value);setStart(value==="week"?weekStart(start):monthStart(start))};
 return <div className={styles.page}>
  <header className={styles.pageHeading}><div><h1>{t("reportsTitle")}</h1><p>{ui("intro")}</p></div><span className={styles.scope}>{scope}</span></header>
  <section className={styles.toolbar} aria-label={ui("filters")}><label><span>{t("period")}</span><select value={period} onChange={event=>changePeriod(event.target.value as "week"|"month")}><option value="week">{t("periodWeek")}</option><option value="month">{t("periodMonth")}</option></select></label><label><span>{ui(period==="week"?"weekStarting":"monthStarting")}</span><input type="date" value={start} onChange={event=>{if(event.target.value)setStart(period==="week"?weekStart(event.target.value):monthStart(event.target.value))}}/></label><div className={styles.toolbarActions}><button type="button" disabled={!report||Boolean(res.error)} onClick={exportReport}><Download size={15}/>{ui("exportCsv")}</button><button type="button" onClick={()=>setStart(period==="week"?weekStart(today):monthStart(today))}>{ui(period==="week"?"thisWeek":"thisMonth")}</button><button type="button" className={styles.refresh} aria-label={ui("refresh")} onClick={res.reload}><RefreshCw size={16}/></button></div><p className={styles.periodRange}><CalendarDays size={15}/>{ui("dateRange",range)}</p></section>
  {res.error?<div className={styles.message} role="alert"><p>{errors.has(res.error)?errors(res.error):errors("internal")}</p><button type="button" onClick={res.reload}>{ui("retry")}</button></div>:!report?<div className={styles.message} role="status">{ui("loading")}</div>:<>
   <section aria-labelledby={totalsId} className={styles.reportSummary}><h2 id={totalsId} className="visually-hidden">{t(period==="week"?"periodWeek":"periodMonth")}</h2><div className={styles.metrics}>
    <article><span className={styles.metricIcon}><CalendarDays size={20}/></span><div><span>{t("sessions")}</span><strong>{countLabel(report.totals.Sessions,locale)}</strong><small>{ui("sessionsHint")}</small></div></article>
    <article data-tone="success"><span className={styles.metricIcon}><CheckCircle2 size={20}/></span><div><span>{ts("attended")}</span><strong>{countLabel(report.totals.Attended,locale)}</strong><small>{ui("ofSessions",{share:shareLabel(report.totals.Attended,report.totals.Sessions,locale)})}</small></div></article>
    <article data-tone="danger"><span className={styles.metricIcon}><X size={20}/></span><div><span>{t("cancellations")}</span><strong>{countLabel(report.totals.Cancellations,locale)}</strong><small>{ui("ofActivity",{share:shareLabel(report.totals.Cancellations,activityTotal,locale)})}</small></div></article>
    <article data-tone="gold"><span className={styles.metricIcon}><UserRound size={20}/></span><div><span>{t("noShowRate")}</span><strong>{t("noShowRateValue",{rate:report.totals.NoShowRate})}</strong><small>{ui("completedBasis")}</small></div></article>
   </div>{activityTotal>0&&<OutcomeStrip totals={report.totals} confirmed={confirmed} total={activityTotal} locale={locale}/>}<p className={styles.reportNote}>{t("reportNote")}</p></section>
   {report.heatmap&&<BookingHeatmap cells={report.heatmap}/>}
   {activityTotal===0?<section className={styles.empty}><BarChart3 size={27}/><h2>{ui("emptyTitle")}</h2><p>{ui("emptyBody")}</p></section>:<div className={styles.reportGrid}><BreakdownCard title={t("byPsychologist")} dimension="psychologist" rows={report.byPsychologist} label={key=>key} sessionTotal={report.totals.Sessions} locale={locale} primary/><BreakdownCard title={t("byPlace")} dimension="place" rows={report.byPlace} label={key=>key==="online"?t("online"):catalog.locations.find(item=>item.id===key)?.name??key} sessionTotal={report.totals.Sessions} locale={locale}/><BreakdownCard title={t("byService")} dimension="service" rows={report.byService} label={key=>catalog.services.find(item=>item.id===key)?.name??key} sessionTotal={report.totals.Sessions} locale={locale}/></div>}
  </>}
 </div>
}

function OutcomeStrip({totals,confirmed,total,locale}:{totals:Totals;confirmed:number;total:number;locale:string}){
 const ui=useTranslations("reportsUi");
 return <div className={styles.outcomes}><header><h3>{ui("outcomes")}</h3><span>{ui("activityCount",{count:total})}</span></header><OutcomeChart totals={totals} confirmed={confirmed} total={total} locale={locale}/></div>
}

function BreakdownCard({title,dimension,rows,label,sessionTotal,locale,primary=false}:{title:string;dimension:"psychologist"|"place"|"service";rows:Record<string,Totals>;label:(key:string)=>string;sessionTotal:number;locale:string;primary?:boolean}){
 const t=useTranslations("admin"),ui=useTranslations("reportsUi"),titleId=useId();
 const tableRows=Object.entries(rows).filter(([,totals])=>totals.Sessions>0||totals.Cancellations>0).map(([key,totals])=>({key,name:label(key),totals})).sort((a,b)=>b.totals.Sessions-a.totals.Sessions||a.name.localeCompare(b.name,locale));
 const chartRows=tableRows.slice(0,8);
 return <section className={styles.breakdownPanel} data-primary={primary||undefined} aria-labelledby={titleId}><header><h2 id={titleId}>{title}</h2><span>{ui("groupCount",{count:tableRows.length})}</span></header>{tableRows.length>0&&<ReportChart title={title} dimension={dimension} rows={dimension==="psychologist"?tableRows:chartRows} locale={locale} truncated={dimension!=="psychologist"&&tableRows.length>8}/>}{!tableRows.length?<p className={styles.tableEmpty}>{ui("noBreakdown")}</p>:<div className={styles.tableViewport} role="region" aria-label={ui("tableLabel",{title})} tabIndex={0}><table className={styles.detailTable}><thead><tr><th scope="col">{ui("dimensions."+dimension)}</th><th scope="col">{t("sessions")}</th><th scope="col">{ui("share")}</th><th scope="col">{t("cancellations")}</th><th scope="col">{t("noShowRate")}</th></tr></thead><tbody>{tableRows.map(row=><tr key={row.key}><th scope="row"><span>{row.name}</span></th><td>{countLabel(row.totals.Sessions,locale)}</td><td><span className={styles.share}>{shareLabel(row.totals.Sessions,sessionTotal,locale)}</span></td><td>{countLabel(row.totals.Cancellations,locale)}</td><td>{t("noShowRateValue",{rate:row.totals.NoShowRate})}</td></tr>)}</tbody></table></div>}<p className={styles.breakdownNote}>{ui("shareHint")}</p></section>
}

type ChartRow={key:string;name:string;totals:Totals};
function ReportChart({title,dimension,rows,locale,truncated}:{title:string;dimension:string;rows:ChartRow[];locale:string;truncated:boolean}){
 const ui=useTranslations("reportsUi");
 return <div className={styles.reportChart}>{dimension==="psychologist"?<InteractiveBreakdown rows={rows} locale={locale} title={title}/>:<HorizontalChart title={title} description={ui(dimension==="place"?"sessionDistribution":"serviceDemand")} rows={rows.map(row=>({label:row.name,value:row.totals.Sessions}))} total={rows.reduce((sum,row)=>sum+row.totals.Sessions,0)} loading={false} locale={locale}/>} {truncated&&<small className={styles.chartFootnote}>{ui("topEight")}</small>}</div>
}
