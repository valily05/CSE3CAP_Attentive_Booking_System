"use client";

import {CalendarDays,CheckCircle2,UserRound,X,RefreshCw,BarChart3,Download} from "lucide-react";
import {useId,useState} from "react";
import {useTranslations} from "next-intl";
import {downloadCsv} from "@/lib/reportCsv";
import {useApi} from "@/lib/useApi";
import {useAppLocale} from "@/lib/i18n";
import {todayKey,weekStart,addDays,formatDateWithYear} from "@/lib/time";
import {useAdminBranch,useAdminBranchName,branchLocation} from "./AdminBranch";
import {useDirectory} from "./useDirectory";
import styles from "./Reports.module.css";

type Totals={Sessions:number;Attended:number;NoShows:number;Cancellations:number;NoShowRate:number};
type Report={totals:Totals;byPsychologist:Record<string,Totals>;byPlace:Record<string,Totals>;byService:Record<string,Totals>};
const countLabel=(value:number,locale:string)=>new Intl.NumberFormat(locale).format(value);
const shareLabel=(value:number,total:number,locale:string)=>new Intl.NumberFormat(locale,{style:"percent",minimumFractionDigits:1,maximumFractionDigits:1}).format(total>0?value/total:0);
const monthStart=(date:string)=>date.slice(0,7)+"-01";
const monthEnd=(date:string)=>new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).toISOString().slice(0,10);

export function Reports({today=todayKey()}:{today?:string}){
 const branch=useAdminBranch(),branchName=useAdminBranchName(),t=useTranslations("admin"),ui=useTranslations("reportsUi"),ts=useTranslations("bookings.status"),errors=useTranslations("errors"),locale=useAppLocale();
 const {catalog}=useDirectory();
 const [period,setPeriod]=useState<"week"|"month">("week"),[start,setStart]=useState(()=>weekStart(today));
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
   {activityTotal===0?<section className={styles.empty}><BarChart3 size={27}/><h2>{ui("emptyTitle")}</h2><p>{ui("emptyBody")}</p></section>:<div className={styles.reportGrid}><BreakdownCard title={t("byPsychologist")} dimension="psychologist" rows={report.byPsychologist} label={key=>key} sessionTotal={report.totals.Sessions} locale={locale} primary/><BreakdownCard title={t("byPlace")} dimension="place" rows={report.byPlace} label={key=>key==="online"?t("online"):catalog.locations.find(item=>item.id===key)?.name??key} sessionTotal={report.totals.Sessions} locale={locale}/><BreakdownCard title={t("byService")} dimension="service" rows={report.byService} label={key=>catalog.services.find(item=>item.id===key)?.name??key} sessionTotal={report.totals.Sessions} locale={locale}/></div>}
  </>}
 </div>
}

function OutcomeStrip({totals,confirmed,total,locale}:{totals:Totals;confirmed:number;total:number;locale:string}){
 const ui=useTranslations("reportsUi"),ts=useTranslations("bookings.status");
 const items=[{key:"confirmed",label:ts("confirmed"),value:confirmed},{key:"attended",label:ts("attended"),value:totals.Attended},{key:"no_show",label:ts("no_show"),value:totals.NoShows},{key:"cancelled",label:ts("cancelled"),value:totals.Cancellations}];
 return <div className={styles.outcomes}><header><h3>{ui("outcomes")}</h3><span>{ui("activityCount",{count:total})}</span></header><div className={styles.outcomeChart}><div className={styles.donut} role="img" aria-label={ui("outcomes")} style={{background:`conic-gradient(#3679d3 0 ${confirmed/total*100}%,#2b9b71 ${confirmed/total*100}% ${(confirmed+totals.Attended)/total*100}%,#eb9436 ${(confirmed+totals.Attended)/total*100}% ${(confirmed+totals.Attended+totals.NoShows)/total*100}%,#d65a64 ${(confirmed+totals.Attended+totals.NoShows)/total*100}% 100%)`}}><div><strong>{countLabel(total,locale)}</strong><small>{ui("bookings")}</small></div></div><div className={styles.outcomeTrack} role="img" aria-label={items.map(item=>`${item.label} ${item.value} (${shareLabel(item.value,total,locale)})`).join(", ")}>{items.filter(item=>item.value>0).map(item=><span key={item.key} data-status={item.key} style={{flex:item.value}}/>)}</div><ul>{items.map(item=><li key={item.key}><i data-status={item.key}/><span>{item.label}</span><strong>{countLabel(item.value,locale)}</strong></li>)}</ul></div></div>
}

function BreakdownCard({title,dimension,rows,label,sessionTotal,locale,primary=false}:{title:string;dimension:"psychologist"|"place"|"service";rows:Record<string,Totals>;label:(key:string)=>string;sessionTotal:number;locale:string;primary?:boolean}){
 const t=useTranslations("admin"),ui=useTranslations("reportsUi"),titleId=useId();
 const tableRows=Object.entries(rows).filter(([,totals])=>totals.Sessions>0||totals.Cancellations>0).map(([key,totals])=>({key,name:label(key),totals})).sort((a,b)=>b.totals.Sessions-a.totals.Sessions||a.name.localeCompare(b.name,locale));
 const chartRows=tableRows.slice(0,8);
 return <section className={styles.breakdownPanel} data-primary={primary||undefined} aria-labelledby={titleId}><header><h2 id={titleId}>{title}</h2><span>{ui("groupCount",{count:tableRows.length})}</span></header>{tableRows.length>0&&<ReportChart title={title} dimension={dimension} rows={dimension==="psychologist"?tableRows:chartRows} locale={locale} truncated={dimension!=="psychologist"&&tableRows.length>8}/>}{!tableRows.length?<p className={styles.tableEmpty}>{ui("noBreakdown")}</p>:<div className={styles.tableViewport} role="region" aria-label={ui("tableLabel",{title})} tabIndex={0}><table className={styles.detailTable}><thead><tr><th scope="col">{ui("dimensions."+dimension)}</th><th scope="col">{t("sessions")}</th><th scope="col">{ui("share")}</th><th scope="col">{t("cancellations")}</th><th scope="col">{t("noShowRate")}</th></tr></thead><tbody>{tableRows.map(row=><tr key={row.key}><th scope="row"><span>{row.name}</span></th><td>{countLabel(row.totals.Sessions,locale)}</td><td><span className={styles.share}>{shareLabel(row.totals.Sessions,sessionTotal,locale)}</span></td><td>{countLabel(row.totals.Cancellations,locale)}</td><td>{t("noShowRateValue",{rate:row.totals.NoShowRate})}</td></tr>)}</tbody></table></div>}<p className={styles.breakdownNote}>{ui("shareHint")}</p></section>
}

const reportPalette=['#3679d3','#2b9b71','#eb9436','#d65a64','#7c6bba','#2696a5','#a27742','#bd619a'];
type ChartRow={key:string;name:string;totals:Totals};
function ReportChart({title,dimension,rows,locale,truncated}:{title:string;dimension:string;rows:ChartRow[];locale:string;truncated:boolean}){
 const t=useTranslations('admin'),ui=useTranslations('reportsUi'),status=useTranslations('bookings.status');
 const series=[{key:'confirmed',color:reportPalette[0],label:status('confirmed'),value:(v:Totals)=>Math.max(0,v.Sessions-v.Attended-v.NoShows)},{key:'attended',color:reportPalette[1],label:status('attended'),value:(v:Totals)=>v.Attended},{key:'no_show',color:reportPalette[2],label:status('no_show'),value:(v:Totals)=>v.NoShows},{key:'cancelled',color:reportPalette[3],label:status('cancelled'),value:(v:Totals)=>v.Cancellations}];
 const [chartPage,setChartPage]=useState(0);
 const page=Math.min(chartPage,Math.max(0,Math.ceil(rows.length/8)-1));
 const visibleRows=rows.slice(page*8,page*8+8);
 const maximum=Math.max(1,...rows.flatMap(row=>series.map(item=>item.value(row.totals))));
 const sum=rows.reduce((value,row)=>value+row.totals.Sessions,0);let position=0;
 const segments=rows.map((row,index)=>{const from=position;position+=sum?row.totals.Sessions/sum*100:0;return `${reportPalette[index%reportPalette.length]} ${from}% ${position}%`}).join(',');
 return <figure className={styles.reportChart} aria-label={title+' — '+t('sessions')}><figcaption>{ui(dimension==='psychologist'?'outcomeComparison':dimension==='place'?'sessionDistribution':'serviceDemand')}</figcaption>
 {dimension==='psychologist'?<><ul className={styles.chartLegend}>{series.map(item=><li key={item.key}><i style={{background:item.color}}/>{item.label}</li>)}</ul><ul className={styles.psychChart} aria-label={ui('outcomeComparison')}>{visibleRows.map(row=><li key={row.key}><header><strong>{row.name}</strong><span>{ui('activityCount',{count:row.totals.Sessions+row.totals.Cancellations})}</span></header><div className={styles.psychGroupedBars}>{series.map(item=><div key={item.key} className={styles.psychBarLane} aria-label={`${item.label}: ${item.value(row.totals)}`}><div className={styles.psychBarSpace}><i style={{width:`${item.value(row.totals)/maximum*100}%`,background:item.color}} title={`${item.label}: ${item.value(row.totals)}`}/></div><span>{countLabel(item.value(row.totals),locale)}</span></div>)}</div></li>)}</ul>{rows.length>8&&<div className={styles.chartPagination}><span>{ui('psychologistRange',{from:page*8+1,to:Math.min((page+1)*8,rows.length),total:rows.length})}</span><div><button type="button" disabled={page===0} onClick={()=>setChartPage(page-1)}>{ui('previousChart')}</button><button type="button" disabled={(page+1)*8>=rows.length} onClick={()=>setChartPage(page+1)}>{ui('nextChart')}</button></div></div>}</>:dimension==='place'?<div className={styles.distribution}><div className={styles.categoryDonut} role="img" aria-label={rows.map(row=>row.name+': '+row.totals.Sessions).join(', ')} style={{background:sum?`conic-gradient(${segments})`:'var(--mist)'}}><div><strong>{countLabel(sum,locale)}</strong><small>{t('sessions')}</small></div></div><ul>{rows.map((row,index)=><li key={row.key}><i style={{background:reportPalette[index%reportPalette.length]}}/><span>{row.name}</span><strong>{countLabel(row.totals.Sessions,locale)}</strong><small>{shareLabel(row.totals.Sessions,sum,locale)}</small></li>)}</ul></div>:<div className={styles.serviceBars}>{rows.map((row,index)=><div key={row.key}><div><span>{row.name}</span><strong>{countLabel(row.totals.Sessions,locale)}</strong></div><div className={styles.serviceTrack}><i style={{width:`${row.totals.Sessions/Math.max(1,...rows.map(item=>item.totals.Sessions))*100}%`,background:reportPalette[index%reportPalette.length]}}/></div></div>)}</div>}
 {truncated&&<small className={styles.chartFootnote}>{ui('topEight')}</small>}
 </figure>
}
