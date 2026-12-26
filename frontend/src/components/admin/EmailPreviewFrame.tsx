"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "./EmailPreviewFrame.module.css";

/** The email layout is a 560px card with 16px side padding. */
const EMAIL_WIDTH=592;
/** Below this the 16px email copy is too small to read, so the dialog may scroll instead. */
const MIN_SCALE=0.6;
/** On narrow screens the email reflows, as it does in a phone inbox, instead of shrinking this far. */
const REFLOW_SCALE=0.8;
/** The email sits beside the form from this width up; below it, only the width has to fit. */
const SIDE_BY_SIDE="(min-width: 60rem)";

type Size={scale:number;width:number;height:number};

export function fitEmail(email:{width:number;height:number},room:{width:number;height:number}){
 const byWidth=Math.min(1,room.width/email.width);
 return Math.min(byWidth,Math.max(MIN_SCALE,room.height/email.height));
}

/** Shows a whole email at once: the frame grows to its content, then is scaled to the free space. */
export function EmailPreviewFrame({title,html}:{title:string;html:string}){
 const stage=useRef<HTMLDivElement>(null),frame=useRef<HTMLIFrameElement>(null);
 const [size,setSize]=useState<Size|null>(null);
 const measure=useCallback(()=>{
  const box=stage.current,element=frame.current,body=element?.contentDocument?.body;
  if(!box||!element||!body||!box.clientWidth)return;
  element.style.width=`${Math.min(EMAIL_WIDTH,Math.round(box.clientWidth/REFLOW_SCALE))}px`;
  const width=element.contentDocument!.documentElement.scrollWidth;element.style.width=`${width}px`;
  const height=Math.ceil(body.getBoundingClientRect().height);if(!height)return;
  const dialog=box.closest("dialog");
  let free=Infinity;
  if(dialog&&window.matchMedia(SIDE_BY_SIDE).matches){
   const top=box.getBoundingClientRect().top-dialog.getBoundingClientRect().top+dialog.scrollTop;
   const gap=parseFloat(getComputedStyle(document.documentElement).fontSize)*4;
   free=window.innerHeight-top-gap;
  }
  const scale=fitEmail({width,height},{width:box.clientWidth,height:free});
  setSize(current=>current&&current.scale===scale&&current.width===width&&current.height===height?current:{scale,width,height});
 },[]);
 useEffect(()=>{
  window.addEventListener("resize",measure);
  const observer=typeof ResizeObserver==="undefined"?null:new ResizeObserver(measure);
  if(stage.current)observer?.observe(stage.current);
  return()=>{window.removeEventListener("resize",measure);observer?.disconnect()};
 },[measure]);
 // allow-same-origin only lets this component read the content height; scripts stay blocked.
 return <div ref={stage} className={styles.stage}>
  <div className={styles.sheet} style={size?{width:size.width*size.scale,height:size.height*size.scale}:undefined}>
   <iframe ref={frame} title={title} className={styles.frame} sandbox="allow-same-origin" scrolling="no" tabIndex={-1} srcDoc={html} onLoad={measure} style={{width:size?.width??EMAIL_WIDTH,height:size?.height,transform:`scale(${size?.scale??1})`}}/>
  </div>
 </div>;
}
