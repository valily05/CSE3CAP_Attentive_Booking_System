"use client";

import {useState, useRef, useEffect, type FormEvent, type ChangeEvent} from "react";
import {useAdminBranch} from "./AdminBranch";
import {knowledgeDestination} from "./knowledgeNavigation";
import {useTranslations, useFormatter} from "next-intl";
import {BookOpen, MessageSquare, Plus, Send, FileText, LoaderCircle, Trash2, Upload, ArrowUpRight, RefreshCw, Pin, PinOff, PanelLeft, X} from "lucide-react";
import {KnowledgeScheduleAnswer,type ChatLookup,type LookupChoice} from "./KnowledgeScheduleAnswer";
import {KnowledgeOperationAnswer,type Operation,type OperationChoice} from "./KnowledgeOperationAnswer";
import {KnowledgeGuide} from "./KnowledgeGuide";
import {KnowledgeFeedback} from "./KnowledgeFeedback";
import {api, errorCode} from "@/lib/api";
import {useApi} from "@/lib/useApi";
import styles from "./AdminAssistant.module.css";

type Document = {id:string; title:string; content?:string; approved:boolean; revision:number; updatedAt:string};
type Source = {id:string; citation:string; title:string; content:string; revision:number; ordinal:number; origin?:string; reference?:string};
type Answer = {navigation?:{page:string;href:string};operation?:Operation;feedbackIndex?:number;lookup?:ChatLookup;kind?:string;found:boolean; claims:{text:string;source:string;quote:string}[]; sources:Source[]};
type Turn = {feedback?:{helpful:boolean;reason:string};question:string; answer?:Answer; error?:string;at?:string};
type Conversation={id:string;title:string;pinned:boolean;updatedAt:string;messages?:Turn[];feedback?:Record<string,{helpful:boolean;reason:string}>};
const looksLikeLookup=(q:string)=>/^(?:when is|kapan)\b|\b(today|tomorrow|yesterday|hari ini|besok|kemarin)\b|\b(client|klien)\b.*\b(schedule|session|jadwal|sesi)\b|\b(show|check|find|list)\b.*\b(schedule|booking|appointment|session)\b|\b(bsd|jakarta|malang|tangerang|priority|urgent|clients|klien|coming|datang)\b|\b(psychologist|psikolog)\b|\b(dashboard|overview|report|reports|statistics|payments|invoices|history|activity|logs|settings|hours|services|waiting|waitlist|laporan|pengaturan)\b|^(find|search|cari)\b|@/i.test(q);
const blank = {id:"",title:"",content:"",approved:false,revision:0};

export function AdminAssistant(_props:{onNavigate?:()=>void}={}){
 const t=useTranslations("knowledge"), format=useFormatter(),contextBranch=useAdminBranch();
 const [tab,setTab]=useState<"chat"|"sources">("chat");
 const [sidebarOpen,setSidebarOpen]=useState(false);
 const history=useApi<{conversations:Conversation[]}>("/api/admin/knowledge/conversations");
 const [conversationId,setConversationId]=useState(""),[historyBusy,setHistoryBusy]=useState(false),[historyError,setHistoryError]=useState(false),[savedSnapshot,setSavedSnapshot]=useState(false);
 const status=useApi<{enabled:boolean}>("/api/admin/knowledge/status");
 const system=useApi<{sources:Source[]}>("/api/admin/knowledge/system");
 const docs=useApi<{documents:Document[]}>("/api/admin/knowledge/documents");
 const [question,setQuestion]=useState(""),[turns,setTurns]=useState<Turn[]>([]),[asking,setAsking]=useState(false);
 const [editor,setEditor]=useState(blank),[editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[loadingDoc,setLoadingDoc]=useState(false);
 const [notice,setNotice]=useState(""),[problem,setProblem]=useState(""),[deleteConfirm,setDeleteConfirm]=useState(false);
 const bottom=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null),loadVersion=useRef(0);
 useEffect(()=>{bottom.current?.scrollIntoView?.({block:"nearest",behavior:"smooth"})},[turns,asking]);
 function message(code:string){return t(code==="knowledge_conflict"?"conflict":code==="knowledge_busy"?"busy":code==="knowledge_disabled"?"disabled":code==="knowledge_unavailable"?"unavailable":code==="bad_request"?"validation":code==="forbidden"||code==="unauthenticated"?"unauthorized":"error")}
 async function requestAnswer(current:string,choice?:LookupChoice|OperationChoice){
  current=current.trim();if(!current||asking||historyBusy)return;
  const destination=knowledgeDestination(current);
  if(destination){setQuestion("");setTab("chat");setTurns(v=>[...v,{question:current,answer:{navigation:destination,kind:"navigation",found:true,claims:[],sources:[]}}]);return}
  const lastOperational=[...turns].reverse().find(v=>v.answer?.operation||v.answer?.lookup?.schedule)?.answer;
  const priorOperational=lastOperational?.operation;
  if(!choice&&priorOperational&&/^(what about|how about|and\b|tomorrow|today|besok|bagaimana dengan|bsd$|jakarta$|malang$|all$|online$)/i.test(current)){choice={operation:priorOperational.operation,branch:priorOperational.branch,period:priorOperational.period,status:priorOperational.status,lookupDate:/\b(today|tomorrow|yesterday|besok|kemarin|hari ini)\b|\d{4}-\d{2}-\d{2}/i.test(current)?"":priorOperational.date,offset:0}}
  const pendingLookup=turns.at(-1)?.answer?.lookup;
  if(!choice&&pendingLookup&&!pendingLookup.schedule&&!pendingLookup.needsDate&&!/^(how|what|why|when|can|could|does|do|show|check|find|list|bagaimana|apa|kapan|apakah)\b/i.test(current)){choice={lookupQuery:current,lookupDate:pendingLookup.date}}
  if(!status.data?.enabled&&!choice&&!looksLikeLookup(current))return;
  const lastSchedule=lastOperational?.lookup?.schedule;
  const lastClient=lastSchedule?.psychologist??lastSchedule?.client;
  if(!choice&&lastClient&&looksLikeLookup(current)&&/^(what about|how about|and\b|tomorrow\b|today\b|bagaimana dengan)|\b(this client|that client|klien ini)\b/i.test(current)){choice={...lastSchedule?.psychologist?{psychologistId:lastClient.id}:{clientId:lastClient.id},lookupDate:""}}
  const previous=turns.filter(v=>!v.answer?.lookup&&!v.answer?.operation&&!v.answer?.kind?.startsWith("client_")&&!v.answer?.navigation).slice(-4).map(v=>v.question);setQuestion("");setAsking(true);setTurns(v=>[...v,{question:current}]);
  try{let id=conversationId;if(!id){const chat=await api.post<Conversation>("/api/admin/knowledge/conversations",{});id=chat.id;setConversationId(id)}const answer=await api.post<Answer>("/api/admin/knowledge/ask",{question:current,previous,conversationId:id,contextBranch,...choice});setTurns(v=>[...v.slice(0,-1),{question:current,answer}]);history.reload()}
  catch(e){setTurns(v=>[...v.slice(0,-1),{question:current,error:message(errorCode(e))}])}
  finally{setAsking(false);input.current?.focus()}
 }
 function ask(event:FormEvent){event.preventDefault();void requestAnswer(question)}
 function newChat(){setSidebarOpen(false);setTurns([]);setQuestion("");setConversationId("");setSavedSnapshot(false);setHistoryError(false);setTab("chat")}
 async function openChat(id:string){if(asking||historyBusy)return;setHistoryBusy(true);setHistoryError(false);try{const chat=await api.get<Conversation>(`/api/admin/knowledge/conversations/${id}`);setTurns((chat.messages??[]).map((turn,index)=>({...turn,feedback:chat.feedback?.[index]})));setConversationId(id);setQuestion("");setSavedSnapshot(true);setTab("chat");setSidebarOpen(false)}catch{setHistoryError(true)}finally{setHistoryBusy(false)}}
 async function pinChat(chat:Conversation){setHistoryBusy(true);setHistoryError(false);try{await api.put(`/api/admin/knowledge/conversations/${chat.id}/pin`,{pinned:!chat.pinned});history.reload()}catch{setHistoryError(true)}finally{setHistoryBusy(false)}}
 async function removeChat(id:string){setHistoryBusy(true);setHistoryError(false);try{await api.post(`/api/admin/knowledge/conversations/${id}/delete`);if(conversationId===id){setConversationId("");setTurns([]);setQuestion("");setSavedSnapshot(false)}history.reload()}catch{setHistoryError(true)}finally{setHistoryBusy(false)}}
 function newDocument(){loadVersion.current++;setEditor(blank);setEditing(true);setLoadingDoc(false);setProblem("");setNotice("");setDeleteConfirm(false)}
 async function edit(id:string){
  const version=++loadVersion.current;setLoadingDoc(true);setProblem("");setNotice("");setDeleteConfirm(false);
  try{const doc=await api.get<Document>(`/api/admin/knowledge/documents/${encodeURIComponent(id)}`);if(version===loadVersion.current){setEditor({...doc,content:doc.content??""});setEditing(true)}}
  catch(e){if(version===loadVersion.current)setProblem(message(errorCode(e)))}finally{if(version===loadVersion.current)setLoadingDoc(false)}
 }
 async function upload(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value="";if(!file)return;setProblem("");setNotice("");
  if(!/\.(txt|md)$/i.test(file.name)||file.size>65536||file.size===0){setProblem(t("fileError"));return}
  try{const content=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());newDocument();setEditor({...blank,title:file.name.replace(/\.(txt|md)$/i,""),content})}catch{setProblem(t("fileError"))}
 }
 async function save(event:FormEvent){
  event.preventDefault();setSaving(true);setProblem("");setNotice("");
  try{const body={title:editor.title,content:editor.content,approved:editor.approved,revision:editor.revision};const doc=editor.id?await api.put<Document>(`/api/admin/knowledge/documents/${editor.id}`,body):await api.post<Document>("/api/admin/knowledge/documents",body);setEditor({...doc,content:doc.content??""});docs.reload();setNotice(t("saved"))}
  catch(e){setProblem(message(errorCode(e)))}finally{setSaving(false)}
 }
 async function remove(){
  setSaving(true);setProblem("");setNotice("");try{await api.post(`/api/admin/knowledge/documents/${editor.id}/delete`,{revision:editor.revision});setEditor(blank);setEditing(false);setDeleteConfirm(false);docs.reload();setNotice(t("deleted"))}catch(e){setProblem(message(errorCode(e)))}finally{setSaving(false)}
 }
 return <div className={styles.workspace}>
  <div className={styles.assistantLayout}>
  {sidebarOpen&&<button type="button" className={styles.historyShade} aria-label={t("historyClose")} onClick={()=>setSidebarOpen(false)}/>}
  <aside id="knowledge-history-sidebar" className={styles.historySidebar} data-open={sidebarOpen||undefined} aria-label={t("historyTitle")}>
   <header><span>{t("historyTitle")}</span><button type="button" className={styles.sidebarClose} aria-label={t("historyClose")} onClick={()=>setSidebarOpen(false)}><X size={16}/></button></header>
   <button type="button" className={styles.sidebarNew} disabled={asking||historyBusy} onClick={newChat}><Plus size={16}/>{t("newConversation")}</button>
   <button type="button" aria-pressed={tab==="sources"} disabled={historyBusy} onClick={()=>{setTab("sources");setSidebarOpen(false)}}><BookOpen size={15}/>{t("sources")}</button>
   {(history.error||historyError)&&<p role="alert" className={styles.hint}>{t("historyError")}</p>}
   {(!history.data||historyBusy)&&<p role="status" className={styles.hint}>{t("loading")}</p>}
   {history.data&&history.data.conversations.length===0&&<p className={styles.hint}>{t("historyEmpty")}</p>}
   {[true,false].map(pinned=><section key={String(pinned)} className={styles.chatGroup} aria-label={t(pinned?"historyPinned":"historyRecent")}>{history.data?.conversations.some(chat=>chat.pinned===pinned)&&<h3>{t(pinned?"historyPinned":"historyRecent")}</h3>}<ul>{history.data?.conversations.filter(chat=>chat.pinned===pinned).map(chat=><li key={chat.id} data-active={conversationId===chat.id||undefined}>
    <button type="button" className={styles.historyOpen} disabled={asking||historyBusy} onClick={()=>void openChat(chat.id)}><strong>{chat.pinned&&<Pin size={12}/>} {chat.title||t("newConversation")}</strong><small>{format.dateTime(new Date(chat.updatedAt),{dateStyle:"medium"})}</small></button>
    <div className={styles.historyActions}><button type="button" aria-label={t(chat.pinned?"historyUnpin":"historyPin",{title:chat.title||t("newConversation")})} disabled={historyBusy||asking} onClick={()=>void pinChat(chat)}>{chat.pinned?<PinOff size={14}/>:<Pin size={14}/>}</button><button type="button" aria-label={t("historyDelete",{title:chat.title||t("newConversation")})} disabled={historyBusy||asking} onClick={()=>void removeChat(chat.id)}><Trash2 size={14}/></button></div>
   </li>)}</ul></section>)}<p className={styles.sidebarPrivacy} title={t("historyPrivacy")}>{t("historyPrivateShort")}</p>
  </aside>
  <div className={styles.assistantMain}>
  <header className={styles.assistantMainHeader}><button type="button" aria-label={t("historyToggle")} aria-expanded={sidebarOpen} aria-controls="knowledge-history-sidebar" onClick={()=>setSidebarOpen(v=>!v)}><PanelLeft size={17}/></button><span>{t(tab==="chat"?"chat":"sources")}</span>{tab==="sources"&&<button type="button" onClick={()=>setTab("chat")}><MessageSquare size={15}/>{t("chat")}</button>}</header>
  {tab==="chat"?<section className={styles.chat}>
   {(status.error||docs.error)&&<p role="alert" className={styles.alert}>{message(status.error??docs.error??"")}</p>}
   {status.data&&!status.data.enabled&&<p role="status" className={styles.alert}>{t("disabled")}</p>}
   <div className={`${styles.transcript} ${turns.length===0?styles.transcriptEmpty:""}`} role="log" aria-label={t("conversation")} aria-busy={asking}>
    {savedSnapshot&&<p className={styles.hint}>{t("historySnapshot")}</p>}
    {turns.length===0&&<div className={styles.empty}><span><MessageSquare size={27}/></span><h2>{t("emptyTitle")}</h2><p>{t("emptyText")}</p>{docs.data?.documents.every(d=>!d.approved)&&<button onClick={()=>setTab("sources")}>{t("addFirst")}<ArrowUpRight size={15}/></button>}<div className={styles.suggestions}>{["suggest1","suggest2","suggest3","suggest4"].map(key=><button key={key} onClick={()=>{setQuestion(t(key));input.current?.focus()}}>{t(key)}</button>)}</div></div>}
    {turns.map((turn,i)=><article key={i} className={styles.turn}><p className={styles.question}><span>{t("you")}</span>{turn.question}</p>{turn.error?<p role="alert" className={styles.alert}>{turn.error}</p>:turn.answer?<div className={styles.answer}><strong>{t("assistant")}</strong>{turn.answer.navigation?<KnowledgeGuide destination={turn.answer.navigation}/>:turn.answer.operation?<KnowledgeOperationAnswer result={turn.answer.operation} disabled={asking||historyBusy} onResolve={(choice,label)=>void requestAnswer(label,choice)}/>:turn.answer.lookup?<KnowledgeScheduleAnswer lookup={turn.answer.lookup} disabled={asking||historyBusy} onResolve={(choice,label)=>void requestAnswer(label||turn.question,choice)}/>:turn.answer.kind==="client_lookup"?<div><p>{t("lookupHistoryNotice")}</p><button type="button" onClick={()=>{setQuestion(turn.question);input.current?.focus()}}>{t("lookupAskAgain")}</button></div>:!turn.answer.found?<div className={styles.noAnswer}><p>{t("noMatch")}</p><p>{t("noMatchHelp")}</p><div className={styles.suggestions}>{["suggest1","suggest2","suggest3"].map(key=><button key={key} type="button" disabled={asking||historyBusy} onClick={()=>{setQuestion(t(key));input.current?.focus()}}>{t(key)}</button>)}</div></div>:<>{turn.answer.claims.map((claim,j)=><div key={j} className={styles.claim}><p>{claim.text} <a href={`#evidence-${i}-${claim.source}`}>[{claim.source}]</a></p></div>)}<div className={styles.evidence}><h3>{t("references")}</h3>{turn.answer.sources.map(source=><details key={source.citation} id={`evidence-${i}-${source.citation}`}><summary><FileText size={14}/>{source.citation} · {source.title}<small>{t("revision",{number:source.revision})}</small></summary><p>{source.content}</p></details>)}</div></>}</div>:null}{turn.answer&&!turn.answer.navigation&&conversationId&&(turn.answer.feedbackIndex!==undefined||savedSnapshot)&&<KnowledgeFeedback key={`${conversationId}-${turn.answer.feedbackIndex??i}`} conversationId={conversationId} index={turn.answer.feedbackIndex??i} initial={turn.feedback}/>}</article>)}
    {asking&&<p className={styles.loading} role="status"><LoaderCircle size={16} className={styles.spin}/>{t("thinking")}</p>}<div ref={bottom}/>
   </div>
   <form className={styles.composer} onSubmit={ask}><label htmlFor="knowledge-question">{t("askLabel")}</label><div><textarea ref={input} id="knowledge-question" onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();if(!asking&&question.trim()&&(status.data?.enabled||knowledgeDestination(question)||looksLikeLookup(question)||(turns.at(-1)?.answer?.lookup&&!turns.at(-1)?.answer?.lookup?.schedule)))event.currentTarget.form?.requestSubmit()}}} value={question} onChange={e=>setQuestion(e.target.value)} placeholder={t("placeholder")} maxLength={1000} rows={2} disabled={asking||historyBusy}/><button type="submit" disabled={asking||historyBusy||!question.trim()||(!status.data?.enabled&&!knowledgeDestination(question)&&!looksLikeLookup(question)&&!(turns.at(-1)?.answer?.lookup&&!turns.at(-1)?.answer?.lookup?.schedule))}>{asking?<LoaderCircle size={17} className={styles.spin}/>:<Send size={17}/>}<span>{t("send")}</span></button></div><small>{t("privacy")}</small></form>
  </section>:<section className={styles.library}>
   <aside><details className={styles.systemSources}><summary>{t("systemSources")}</summary><p className={styles.hint}>{t("systemSourcesHint")}</p>{system.error?<p role="alert">{message(system.error)}</p>:system.data?.sources.map(source=><details key={source.id}><summary>{source.title}</summary><p>{source.content}</p></details>)}</details><header><h2>{t("library")}</h2><button type="button" aria-label={t("refresh")} onClick={()=>docs.reload()}><RefreshCw size={15}/></button><button type="button" onClick={newDocument} disabled={saving}><Plus size={16}/>{t("add")}</button></header><label className={styles.upload}><Upload size={16}/>{t("upload")}<input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={upload} disabled={saving}/></label><p className={styles.hint}>{t("fileHint")}</p>{docs.error?<p role="alert">{message(docs.error)}</p>:!docs.data?<p role="status">{t("loading")}</p>:docs.data.documents.length===0?<p className={styles.hint}>{t("noDocuments")}</p>:<ul>{docs.data.documents.map(doc=><li key={doc.id}><button disabled={saving} aria-pressed={editor.id===doc.id} onClick={()=>edit(doc.id)}><FileText size={17}/><span><strong>{doc.title}</strong><small>{doc.approved?t("approved"):t("draft")} · {t("revision",{number:doc.revision})}</small><small>{format.dateTime(new Date(doc.updatedAt),{dateStyle:"medium"})}</small></span></button></li>)}</ul>}</aside>
   <div className={styles.editor}>
    {problem&&<p role="alert" className={styles.alert}>{problem}</p>}{notice&&<p role="status" className={styles.success}>{notice}</p>}
    {loadingDoc?<p role="status">{t("loading")}</p>:editing?<form onSubmit={save}><h2>{editor.id?t("editDocument"):t("newDocument")}</h2><label htmlFor="knowledge-title">{t("documentTitle")}</label><input id="knowledge-title" value={editor.title} required maxLength={160} onChange={e=>setEditor({...editor,title:e.target.value,approved:false})} disabled={saving}/><label htmlFor="knowledge-content">{t("content")}</label><textarea id="knowledge-content" value={editor.content} required maxLength={65536} rows={15} onChange={e=>setEditor({...editor,content:e.target.value,approved:false})} disabled={saving}/><label className={styles.approval}><input type="checkbox" checked={editor.approved} onChange={e=>setEditor({...editor,approved:e.target.checked})} disabled={saving}/><span>{t("approveLabel")}</span></label><p className={styles.hint}>{t("approvalHint")}</p><div className={styles.editorActions}><button type="submit" disabled={saving||!editor.title.trim()||!editor.content.trim()}>{saving?<LoaderCircle className={styles.spin} size={15}/>:<BookOpen size={15}/>} {t("save")}</button>{editor.id&&<button type="button" className={styles.danger} disabled={saving} onClick={()=>setDeleteConfirm(true)}><Trash2 size={15}/>{t("delete")}</button>}</div>{deleteConfirm&&<div className={styles.confirm}><p>{t("deleteConfirm")}</p><button type="button" className={styles.danger} disabled={saving} onClick={remove}>{t("confirmDelete")}</button><button type="button" disabled={saving} onClick={()=>setDeleteConfirm(false)}>{t("keep")}</button></div>}</form>:<div className={styles.empty}><BookOpen size={30}/><h2>{t("libraryEmptyTitle")}</h2><p>{t("libraryEmptyText")}</p></div>}
   </div>
  </section>}
 </div></div></div>
}
