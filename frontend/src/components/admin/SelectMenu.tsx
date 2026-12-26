"use client";
import {useEffect,useId,useRef,useState,type KeyboardEvent} from "react";
import {Check,ChevronDown,type LucideIcon} from "lucide-react";
import styles from "./SelectMenu.module.css";
export type SelectOption={value:string;label:string};
/** Select-only combobox: focus stays on the trigger while arrow keys move through the list. */
export function SelectMenu({label,value,valueLabel,options,onChange,Icon,field=false,className=""}:{label:string;value:string;valueLabel:string;options:SelectOption[];onChange:(value:string)=>void;Icon?:LucideIcon;field?:boolean;className?:string}){
 const id=useId(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),list=useRef<HTMLDivElement>(null),typed=useRef({text:"",at:0});
 const [open,setOpen]=useState(false),[active,setActive]=useState(0);
 useEffect(()=>{
  if(!open)return;
  const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false)};
  document.addEventListener("pointerdown",close);return()=>document.removeEventListener("pointerdown",close);
 },[open]);
 useEffect(()=>{if(open)list.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({block:"nearest"})},[active,open]);
 const show=()=>{setActive(Math.max(0,options.findIndex(option=>option.value===value)));setOpen(true)};
 const choose=(next:string)=>{setOpen(false);trigger.current?.focus();if(next!==value)onChange(next)};
 const onKeyDown=(event:KeyboardEvent<HTMLButtonElement>)=>{
  if(event.ctrlKey||event.metaKey||event.altKey)return;
  const {key}=event,last=options.length-1;
  if(!open){if(["ArrowDown","ArrowUp","Enter"," "].includes(key)){event.preventDefault();show()}return}
  if(key==="Tab"){setOpen(false);return}
  if(key==="Escape"){event.preventDefault();setOpen(false)}
  else if(key==="Enter"||key===" "){event.preventDefault();const option=options[active];if(option)choose(option.value)}
  else if(key==="ArrowDown"){event.preventDefault();setActive(index=>Math.min(last,index+1))}
  else if(key==="ArrowUp"){event.preventDefault();setActive(index=>Math.max(0,index-1))}
  else if(key==="Home"){event.preventDefault();setActive(0)}
  else if(key==="End"){event.preventDefault();setActive(last)}
  else if(key.length===1){
   const text=(event.timeStamp-typed.current.at<600?typed.current.text:"")+key.toLowerCase();typed.current={text,at:event.timeStamp};
   const match=options.findIndex(option=>option.label.toLowerCase().startsWith(text));if(match>=0)setActive(match);
  }
 };
 return <div ref={root} className={`${styles.root} ${field?styles.field:""} ${className}`} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setOpen(false)}}>
  <button ref={trigger} type="button" role="combobox" className={styles.trigger} aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open?`${id}-${active}`:undefined} onClick={()=>{if(open)setOpen(false);else show()}} onKeyDown={onKeyDown}>
   {Icon&&<Icon size={16} aria-hidden="true"/>}<span>{valueLabel}</span><ChevronDown size={14} className={styles.chevron} aria-hidden="true"/>
  </button>
  {open&&<div ref={list} id={`${id}-list`} role="listbox" aria-label={label} className={styles.menu}>{options.map((option,index)=><div key={option.value} id={`${id}-${index}`} role="option" aria-selected={option.value===value} data-active={index===active} className={styles.option} onPointerMove={()=>setActive(index)} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(option.value)}><span>{option.label}</span>{option.value===value&&<Check size={15} aria-hidden="true"/>}</div>)}</div>}
 </div>;
}
