"use client";
import {useEffect,useId,useRef,useState,type PointerEvent} from "react";
import {useTranslations} from "next-intl";
import {formatDateWithYear,formatMonthShort,type Locale} from "@/lib/time";
import styles from "./AdminCharts.module.css";
export type TrendDay={date:string;count:number;confirmed?:number;attended?:number;noShows?:number;cancelled?:number;other?:number};
const series=[{key:"confirmed",color:"#0879e9"},{key:"attended",color:"#2aaf68"},{key:"noShows",color:"#f58a28"},{key:"cancelled",color:"#e45894"},{key:"other",color:"#8392a5"}] as const;
export function InteractiveTrendChart({days,locale,title}:{days:TrendDay[];locale:Locale;title:string}){
 const t=useTranslations("adminPortal"),id=useId(),ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(720),[range,setRange]=useState(7),[active,setActive]=useState<number|null>(null),[pinned,setPinned]=useState(false),[hidden,setHidden]=useState<string[]>([]),[pointerY,setPointerY]=useState(70);
 useEffect(()=>{if(!ref.current||typeof ResizeObserver==="undefined")return;const observer=new ResizeObserver(entries=>setWidth(Math.max(280,Math.floor(entries[0].contentRect.width))));observer.observe(ref.current);return()=>observer.disconnect()},[]);
 const points=days.slice(-range).map(d=>({...d,confirmed:d.confirmed??d.count,attended:d.attended??0,noShows:d.noShows??0,cancelled:d.cancelled??0,other:d.other??0}));
 const visible=series.filter(s=>!hidden.includes(s.key));const max=Math.max(4,Math.ceil(Math.max(0,...points.flatMap(p=>visible.map(s=>p[s.key]??0)))/4)*4);
 const left=34,right=14,top=15,bottom=210,h=244,span=Math.max(1,width-left-right);const x=(i:number)=>left+(points.length<=1?span/2:i*span/(points.length-1)),y=(value:number)=>bottom-(bottom-top)*value/max;
 const selected=active===null?null:points[Math.min(active,points.length-1)];const index=active===null?0:Math.min(active,points.length-1);const total=points.reduce((sum,p)=>sum+visible.reduce((n,s)=>n+(p[s.key]??0),0),0);
 const label=(key:string)=>key==="other"?t("chartOther"):t("chartStatus."+key);
 function point(event:PointerEvent<SVGSVGElement>){const rect=event.currentTarget.getBoundingClientRect();const px=(event.clientX-rect.left)/Math.max(1,rect.width)*width;return Math.max(0,Math.min(points.length-1,Math.round((px-left)/span*Math.max(1,points.length-1))))}
 return <div ref={ref} className={styles.interactiveTrend}>
 <div className={styles.lineToolbar}><div><small>{t("chartVisibleBookings")}</small><strong role="status" aria-label={t("chartVisibleBookings")}>{new Intl.NumberFormat(locale).format(total)}</strong></div><div role="group" aria-label={t("chartDateRange")} className={styles.rangeButtons}>{[7,30].map(n=><button key={n} type="button" aria-pressed={range===n} onClick={()=>{setRange(n);setActive(null);setPinned(false)}}>{t("chartDays",{count:n})}</button>)}</div></div>
 {points.length?<div className={styles.linePlot}>
 <svg width="100%" height={h} viewBox={`0 0 ${width} ${h}`} preserveAspectRatio="none" role="img" aria-label={title+". "+t("chartKeyboard")} aria-describedby={selected?id:undefined} tabIndex={0} onFocus={()=>{if(active===null)setActive(0)}} onBlur={()=>{setActive(null);setPinned(false)}} onPointerMove={e=>{if(e.pointerType!=="touch"&&!pinned)setActive(point(e));setPointerY(Math.min(e.clientY-e.currentTarget.getBoundingClientRect().top,window.innerHeight-e.currentTarget.getBoundingClientRect().top-225)-14)}} onPointerDown={e=>{setPointerY(Math.min(e.clientY-e.currentTarget.getBoundingClientRect().top,window.innerHeight-e.currentTarget.getBoundingClientRect().top-225)-14);setActive(point(e));setPinned(e.pointerType==="touch"?true:!pinned)}} onPointerLeave={()=>{if(!pinned)setActive(null)}} onKeyDown={e=>{if(e.key==="Escape"){setActive(null);setPinned(false);return}if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();setPinned(true);setActive(e.key==="Home"?0:e.key==="End"?points.length-1:Math.max(0,Math.min(points.length-1,(active??0)+(e.key==="ArrowRight"?1:-1))))}}>
 {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={width-right} y1={y(max*i/4)} y2={y(max*i/4)} className={styles.lineGrid}/><text x={left-9} y={y(max*i/4)+4} textAnchor="end" className={styles.axisText}>{max*i/4}</text></g>)}
 {visible.map(s=><polyline key={s.key} points={points.map((p,i)=>`${x(i)},${y(p[s.key]??0)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}
 {selected&&<g><line x1={x(index)} x2={x(index)} y1={top} y2={bottom} className={styles.hoverLine}/>{visible.map(s=><circle key={s.key} cx={x(index)} cy={y(selected[s.key]??0)} r="4" fill={s.color} stroke="var(--paper)" strokeWidth="2"/>)}</g>}
 {points.map((p,i)=>(i===0||i===points.length-1||i%Math.ceil(points.length/(width<500?4:7))===0)&&<text key={p.date} x={x(i)} y={234} textAnchor={i===0?"start":i===points.length-1?"end":"middle"} className={styles.axisText}>{formatMonthShort(p.date+"T05:00:00Z",locale)+" "+Number(p.date.slice(-2))}</text>)}
 </svg>
 {selected&&<div id={id} role="tooltip" className={styles.lineTooltip} style={{left:Math.max(6,Math.min(width-246,x(index)+(x(index)>width*.55?-252:16))),top:Math.max(-180,Math.min(90,pointerY+14))}}><header><strong>{visible.reduce((n,s)=>n+(selected[s.key]??0),0)} {t("chartBookings")}</strong><small>{formatDateWithYear(selected.date+"T05:00:00Z",locale)}</small></header>{visible.map(s=><div key={s.key}><i style={{background:s.color}}/><span>{label(s.key)}</span><strong>{selected[s.key]??0}</strong></div>)}<button type="button" aria-label={t("chartCloseTooltip")} onClick={()=>{setActive(null);setPinned(false)}}>×</button></div>}
 </div>:<p className={styles.chartLoading}>{t("chartNoData")}</p>}
 <div className={styles.lineLegend} role="group" aria-label={t("chartSeries")}>{series.map(s=><button key={s.key} type="button" aria-pressed={!hidden.includes(s.key)} onClick={()=>setHidden(v=>v.includes(s.key)?v.filter(k=>k!==s.key):[...v,s.key])}><i style={{background:s.color}}/>{label(s.key)}</button>)}</div>
 <p className={styles.chartHint}>{t("chartKeyboard")}</p>
 </div>
}
