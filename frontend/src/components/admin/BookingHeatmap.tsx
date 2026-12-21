"use client";

import {useId,useState} from "react";
import {useTranslations} from "next-intl";
import {useAppLocale} from "@/lib/i18n";
import {weekdayName} from "@/lib/time";
import styles from "./BookingHeatmap.module.css";

export function BookingHeatmap({cells}:{cells:number[][]}) {
 const t=useTranslations("reportsUi.heatmap"),locale=useAppLocale(),id=useId();
 const [selected,setSelected]=useState<{day:number;hour:number}|null>(null);
 const count=(day:number,hour:number)=>cells[day]?.[hour]??0;
 const max=Math.max(0,...cells.flat());
 const days=Array.from({length:7},(_,day)=>weekdayName((day+1)%7,locale).slice(0,3));
 const activeHours=Array.from({length:24},(_,hour)=>hour).filter(hour=>cells.some(row=>(row[hour]??0)>0));
 const first=Math.min(8,...activeHours),last=Math.max(18,...activeHours);
 const hours=Array.from({length:last-first+1},(_,i)=>first+i);
 const label=(day:number,hour:number)=>t("cell",{day:days[day],hour:String(hour).padStart(2,"0")+":00",end:String(hour+1).padStart(2,"0")+":00",count:count(day,hour)});
 return <section className={styles.panel} aria-labelledby={id}>
  <header><div><h2 id={id}>{t("title")}</h2><p>{t("description")}</p></div><span className={styles.zone}>{t("zone")}</span></header>
  <div className={styles.viewport} role="region" aria-label={t("title")} tabIndex={0}>
   <table className={styles.table}><thead><tr><th scope="col"><span className="visually-hidden">{t("day")}</span></th>{hours.map(hour=><th scope="col" key={hour}>{String(hour).padStart(2,"0")}:00</th>)}</tr></thead>
    <tbody>{days.map((day,index)=><tr key={day}><th scope="row">{day}</th>{hours.map(hour=>{const value=count(index,hour),level=value===0?0:Math.max(1,Math.ceil(value/max*4));return <td key={hour}><button type="button" data-level={level} aria-label={label(index,hour)} title={label(index,hour)} onMouseEnter={()=>setSelected({day:index,hour})} onFocus={()=>setSelected({day:index,hour})} onClick={()=>setSelected({day:index,hour})} /></td>})}</tr>)}</tbody>
   </table>
  </div>
  <footer><p role="status">{selected?label(selected.day,selected.hour):t(max?"hint":"empty")}</p><div className={styles.legend}><span>{t("less")}</span>{[0,1,2,3,4].map(level=><i key={level} data-level={level} aria-hidden="true"/>)}<span>{t("more")}</span></div></footer>
 </section>;
}
