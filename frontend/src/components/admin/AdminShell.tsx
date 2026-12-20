"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {usePathname,useSearchParams,useRouter} from "next/navigation";
import Image from "next/image";
import type {Catalog} from "@/lib/types";
import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import {LayoutDashboard,Siren,CalendarDays,Users,UserRound,ChartNoAxesCombined,CreditCard,Bot,History,Settings,ScrollText,Plus,Search,MapPin,ChevronDown,Menu,PanelLeftClose,PanelLeftOpen,X,LogOut,BellRing,ShieldCheck} from "lucide-react";
import {rememberLocale} from "@/lib/locale";
import {useSession} from "@/components/shell/Session";
import {showToast} from "@/lib/toast";
import {useApi} from "@/lib/useApi";
import {AdminBranchContext,AdminBranchNameContext,adminHref,type Branch} from "./AdminBranch";
import {KnowledgeAssistantWidget} from "./KnowledgeAssistantWidget";
import {SignInThemeToggle} from "@/components/auth/SignInThemeToggle";
import styles from "./AdminShell.module.css";
const baseGroups=[{label:"overview",items:[{key:"dashboard",href:"/admin",Icon:LayoutDashboard}]},{label:"operations",items:[{key:"urgent",href:"/admin/urgent-requests",Icon:Siren},{key:"schedules",href:"/admin/schedules",Icon:CalendarDays},{key:"clients",href:"/admin/clients",Icon:Users},{key:"psychologists",href:"/admin/psychologists",Icon:UserRound},{key:"reports",href:"/admin/reports",Icon:ChartNoAxesCombined},{key:"payments",href:"/admin/payments",Icon:CreditCard}]},{label:"system",items:[{key:"chatbot",href:"/admin/chatbot",Icon:Bot},{key:"history",href:"/admin/history",Icon:History}]}];
const quickPages=[{key:"settings",href:"/admin/settings",Icon:Settings},{key:"logs",href:"/admin/logs",Icon:ScrollText},{key:"newBooking",href:"/admin/new",Icon:Plus},{key:"workingHours",href:"/admin/hours",Icon:CalendarDays}];
type SearchHit={kind:"client"|"psychologist"|"booking"|"urgent"|"service"|"location"|"log";id:string;title:string;subtitle:string;date?:string};
function searchHitHref(hit:SearchHit,branch:Branch,searchTerm:string){
 const params=new URLSearchParams();if(branch!=="all")params.set("branch",branch);
 let path="/admin/reports";
 if(hit.kind==="client"){path="/admin/clients";params.set("search",hit.title)}
 else if(hit.kind==="psychologist"){path="/admin/psychologists";params.set("search",hit.title)}
 else if(hit.kind==="booking"){path="/admin/schedules";params.set("date",hit.date||"");params.set("booking",hit.id)}
 else if(hit.kind==="urgent"){path=`/admin/urgent-requests/${encodeURIComponent(hit.id)}`}
 else if(hit.kind==="log"){path="/admin/logs";params.set("q",searchTerm)}
 const query=params.toString();return path+(query?`?${query}`:"");
}
function SignOutDialog({title,description,cancelLabel,confirmLabel,busy,onClose,onConfirm}:{title:string;description:string;cancelLabel:string;confirmLabel:string;busy:boolean;onClose:()=>void;onConfirm:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),cancel=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const element=dialog.current;element?.showModal();cancel.current?.focus();return()=>element?.close()},[]);
 return <dialog ref={dialog} className={styles.signOutDialog} aria-labelledby="admin-signout-title" aria-describedby="admin-signout-description" onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===dialog.current)onClose()}}>
  <div className={styles.signOutDialogContent}><div className={styles.signOutDialogHeading}><span><LogOut size={20} aria-hidden="true"/></span><h2 id="admin-signout-title">{title}</h2></div><p id="admin-signout-description">{description}</p><div className={styles.signOutDialogActions}><button ref={cancel} type="button" className={styles.signOutStay} disabled={busy} onClick={onClose}>{cancelLabel}</button><button type="button" className={styles.signOutConfirm} disabled={busy} onClick={onConfirm}>{confirmLabel}</button></div></div>
 </dialog>;
}
export function AdminShell({children}:{children:ReactNode}){
 const locale=useLocale(),all=useTranslations();
 const t=useTranslations("adminPortal"),errors=useTranslations("errors"),path=usePathname(),params=useSearchParams(),router=useRouter(),{me,signOut}=useSession();
 const groups=baseGroups.map(group=>group.label==="system"&&me?.superAdmin?{...group,items:[...group.items,{key:"accounts",href:"/admin/accounts",Icon:ShieldCheck}]}:group);
 const value=params.get("branch"),branch:Branch=value||"all";
 const catalog=useApi<Catalog>("/api/catalog");
 const branchName=branch==="all"?t("branches.all"):catalog.data?.locations.find(item=>item.id===branch)?.name||branch;
 const [collapsed,setCollapsed]=useState(false);
 const [open,setOpen]=useState(false),[signOutOpen,setSignOutOpen]=useState(false),[query,setQuery]=useState(""),[debouncedQuery,setDebouncedQuery]=useState(""),[busy,setBusy]=useState(false),[urgentAlert,setUrgentAlert]=useState<{bookingCode:string;customerName:string}|null>(null);const search=useRef<HTMLInputElement>(null),menu=useRef<HTMLButtonElement>(null),aside=useRef<HTMLElement>(null),seenUrgent=useRef<{scope:string;codes:Set<string>}|null>(null),audioContext=useRef<AudioContext|null>(null);
 const searchTerm=query.trim(),activeSearch=searchTerm.length>=2;
 useEffect(()=>{const timer=window.setTimeout(()=>setDebouncedQuery(query.trim()),220);return()=>window.clearTimeout(timer)},[query]);
 const searchParams=new URLSearchParams({q:debouncedQuery});if(branch!=="all")searchParams.set("location",branch);
 const searchUrl=activeSearch&&debouncedQuery===searchTerm?"/api/admin/search?"+searchParams.toString():null;
 const searchData=useApi<{results:SearchHit[]}>(searchUrl);
 const pageItems=[...groups.flatMap(group=>group.items),...quickPages];
 const normalize=(value:string)=>value.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const matches=(value:string)=>normalize(searchTerm).split(/\s+/).every(word=>normalize(value).includes(word));
 const pageMatches=pageItems.filter(item=>matches(t(item.key)+" "+item.key+" "+item.href+" "+groups.filter(group=>group.items.some(entry=>entry.key===item.key)).map(group=>t(group.label)).join(" ")));
 const [headingItems,setHeadingItems]=useState<{label:string;id:string}[]>([]);
 const crossPageSections=[...["dailyOverview","todaySchedule","insightsTitle","chartTrend","chartOutcomes","chartServices","chartLocations"].map(key=>({label:t(key),id:"",url:"/admin"+(key==="todaySchedule"?"":"#dashboard-insights-title")})),...["byPsychologist","byPlace","byService","reportsTitle"].map(key=>({label:all("admin."+key),id:"",url:"/admin/reports"}))];
 const sectionMatches:{label:string;id:string;url?:string}[]=[...headingItems,...crossPageSections.filter(item=>!headingItems.some(heading=>heading.label===item.label))].filter(item=>matches(item.label));
 const headerItems=[{label:t("branch"),hint:[t("branches.all"),...(catalog.data?.locations.map(location=>location.name)??[])].join(" "),selector:`.${styles.branch} select`},{label:all("locale.label"),hint:"English Indonesian Bahasa Indonesia EN ID",selector:`.${styles.language} button`},{label:all("theme.toggle"),hint:"light dark mode tema terang gelap",selector:'button[aria-pressed]:not([lang]):not([role="tab"])'},{label:t(collapsed?"expandSidebar":"collapseSidebar"),hint:"sidebar navigation menu",selector:`.${styles.collapseButton}`},{label:t("signOut"),hint:"logout account",selector:`.${styles.staff} button`}];
 const headerMatches=headerItems.filter(item=>matches(item.label+" "+item.hint));
 function collectHeadings(){setHeadingItems(Array.from(document.querySelectorAll<HTMLElement>(`.${styles.content} h1,.${styles.content} h2,.${styles.content} h3`)).filter(el=>el.getClientRects().length&&el.textContent?.trim()).map((el,index)=>{if(!el.id)el.id=`admin-section-${index}`;return {label:el.textContent!.trim(),id:el.id}}))}
 function focusHeader(selector:string){clearSearch();requestAnimationFrame(()=>{const control=document.querySelector<HTMLElement>(selector);control?.scrollIntoView({block:"nearest"});control?.focus()})}
 const hasNavigationMatches=pageMatches.length+sectionMatches.length+headerMatches.length>0;
 const categoryLabels={client:t("searchClient"),psychologist:t("searchPsychologist"),booking:t("searchBooking"),urgent:t("searchUrgent"),service:t("searchService"),location:t("searchLocation"),log:t("searchLog")};
 const notices=useApi<{requests:{id?:string;bookingCode:string;customerName:string;status:string}[];counts?:Record<string,number>}>("/api/admin/urgent-requests"+(branch==="all"?"":"?location="+branch));const pending=notices.data?.counts?.PENDING??notices.data?.requests.filter(x=>x.status==="PENDING").length??0;
 const href=(url:string)=>adminHref(url,branch);
 useEffect(()=>{const timer=window.setInterval(notices.reload,15000);return()=>window.clearInterval(timer)},[notices.reload]);
 useEffect(()=>{
  const requests=notices.data?.requests;if(!requests)return;
  const current=requests.filter(request=>request.status==="PENDING");
  if(!seenUrgent.current||seenUrgent.current.scope!==branch){seenUrgent.current={scope:branch,codes:new Set(current.map(request=>request.bookingCode))};return}
  const fresh=current.filter(request=>!seenUrgent.current?.codes.has(request.bookingCode));
  if(!fresh.length)return;
  fresh.forEach(request=>seenUrgent.current?.codes.add(request.bookingCode));
  setUrgentAlert(fresh[0]);
  try{
   if(typeof window.AudioContext==="undefined")return;
   const context=audioContext.current??new window.AudioContext();audioContext.current=context;
   const play=()=>{for(const [index,frequency] of [880,1174].entries()){const start=context.currentTime+index*.16,oscillator=context.createOscillator(),gain=context.createGain();oscillator.type="sine";oscillator.frequency.value=frequency;gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(.07,start+.02);gain.gain.exponentialRampToValueAtTime(.0001,start+.14);oscillator.connect(gain);gain.connect(context.destination);oscillator.start(start);oscillator.stop(start+.15)}};
   if(context.state==="running")play();else void context.resume().then(play).catch(()=>{});
  }catch{}
 },[branch,notices.data]);
 useEffect(()=>()=>{if(audioContext.current)void audioContext.current.close()},[]);
 useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setOpen(false);requestAnimationFrame(()=>search.current?.focus())}if(e.key==="Escape"){if(open){setOpen(false);menu.current?.focus()}else if(document.activeElement===search.current){setQuery("");setDebouncedQuery("");search.current?.blur()}}};document.addEventListener("keydown",handle);return()=>document.removeEventListener("keydown",handle)},[open]);
 useEffect(()=>{if(!open)return;const previous=document.activeElement as HTMLElement|null;const controls=Array.from(aside.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input')||[]),first=controls[0],last=controls.at(-1);first?.focus();const onKey=(e:KeyboardEvent)=>{if(e.key!=="Tab")return;if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}};document.addEventListener('keydown',onKey);return()=>{document.removeEventListener('keydown',onKey);if(previous?.isConnected)previous.focus()}},[open]);
 const close=()=>setOpen(false),clearSearch=()=>{setQuery("");setDebouncedQuery("")};
 const confirmSignOut=async()=>{if(busy)return;setBusy(true);try{await signOut();setSignOutOpen(false);router.push('/signin')}catch{showToast(errors("network"),true)}finally{setBusy(false)}};
 return <AdminBranchContext.Provider value={branch}><AdminBranchNameContext.Provider value={branchName}><div data-admin-shell data-collapsed={collapsed||undefined} className={styles.shell}>
 {open&&<button className={styles.shade} aria-label={t("closeMenu")} onClick={close}/>}
 <aside ref={aside} id="admin-sidebar" className={styles.sidebar} data-open={open||undefined} aria-label={t("navigation")}><div className={styles.brand}><Link href={href("/admin")} onClick={close}><Image src="/brand/attentive-logo.webp" alt={t("brand")} width={168} height={47}/><span data-super={me?.superAdmin||undefined}>{me?.superAdmin?t("superPortal"):t("portal")}</span></Link><button type="button" className={styles.closeButton} aria-label={t("closeMenu")} onClick={close}><X size={19}/></button></div>
 <nav className={styles.nav}>{groups.map(group=><section key={group.label}><h2>{t(group.label)}</h2>{group.items.map(({key,href:url,Icon})=><Link key={key} href={href(url)} onClick={close} aria-label={t(key)} title={t(key)} aria-current={(url==="/admin"?path==="/admin":path.startsWith(url))?"page":undefined}><Icon size={18} strokeWidth={1.6}/><span>{t(key)}</span>{key==="urgent"&&pending>0&&<b>{pending}</b>}</Link>)}</section>)}</nav>
 <div className={styles.sidebarBottom}><div className={styles.staff}><span>{me?.name.slice(0,1).toUpperCase()}</span><div><strong>{me?.name||t("admin")}</strong><small>{me?.superAdmin?all("staffAdmin.superAdmin"):t("admin")}</small></div><button disabled={busy} type="button" aria-label={t("signOut")} onClick={()=>setSignOutOpen(true)}><LogOut size={17}/></button></div></div></aside>
 {signOutOpen&&<SignOutDialog title={t("signOutConfirmTitle")} description={t("signOutConfirmBody")} cancelLabel={t("signOutStay")} confirmLabel={t("signOut")} busy={busy} onClose={()=>setSignOutOpen(false)} onConfirm={()=>void confirmSignOut()}/>}
 <div className={styles.workspace}><header role="banner" className={styles.topbar}><div className={styles.headerStart}><button type="button" className={styles.collapseButton} aria-label={t(collapsed?"expandSidebar":"collapseSidebar")} title={t(collapsed?"expandSidebar":"collapseSidebar")} aria-expanded={!collapsed} aria-controls="admin-sidebar" onClick={()=>setCollapsed(value=>!value)}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button><button ref={menu} type="button" className={styles.menuButton} aria-label={t("openMenu")} aria-expanded={open} aria-controls="admin-sidebar" onClick={()=>setOpen(true)}><Menu size={21}/></button><div className={styles.searchArea}><div className={styles.globalSearch}><Search size={18} aria-hidden="true"/><input ref={search} aria-label={t("searchMenu")} placeholder={t("searchMenu")} value={query} onChange={e=>{setQuery(e.target.value);collectHeadings()}}/><kbd>{t("shortcut")}</kbd>{query.length>0&&<button type="button" className={styles.clearSearchButton} aria-label={t("clearSearch")} onClick={()=>{clearSearch();search.current?.focus()}}><X size={15}/></button>}</div>{activeSearch&&<div className={styles.searchResults} role="region" aria-label={t("searchResults")}>{pageMatches.length>0&&<section><h2>{t("searchPages")}</h2>{pageMatches.map(({key,href:url,Icon})=><Link key={key} href={adminHref(url,branch)} onClick={clearSearch}><Icon size={15}/><span>{t(key)}</span></Link>)}</section>}{sectionMatches.length>0&&<section><h2>{t("searchSections")}</h2>{sectionMatches.map(item=><button className={styles.searchOption} type="button" key={item.id||item.label} onClick={()=>{clearSearch();if(item.url){const [url,hash]=item.url.split("#");router.push(adminHref(url,branch)+(hash?"#"+hash:""));return}const heading=document.getElementById(item.id);heading?.scrollIntoView({behavior:"auto",block:"center"});if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}}}><ScrollText size={15}/><span>{item.label}</span></button>)}</section>}{headerMatches.length>0&&<section><h2>{t("searchControls")}</h2>{headerMatches.map(item=><button className={styles.searchOption} type="button" key={item.label} onClick={()=>focusHeader(item.selector)}><Settings size={15}/><span>{item.label}</span></button>)}</section>}<section><h2>{t("searchRecords")}</h2>{searchUrl&&!searchData.data&&!searchData.error&&<p className={styles.searchMessage} role="status">{t("searching")}</p>}{searchData.error&&<p className={styles.searchMessage} role="alert">{all(`errors.${searchData.error}`)}</p>}{searchData.data?.results.map(hit=><Link className={styles.searchHit} key={`${hit.kind}:${hit.id}`} href={searchHitHref(hit,branch,searchTerm)} onClick={clearSearch}><strong>{hit.title}</strong><small>{categoryLabels[hit.kind]} · {hit.subtitle}</small></Link>)}{searchData.data&&!searchData.data.results.length&&<p className={styles.searchMessage}>{hasNavigationMatches?t("searchNoRecords"):t("searchNoResults")}</p>}</section></div>}</div></div><div className={styles.topActions}><label className={styles.branch}><MapPin size={16}/><span className="visually-hidden">{t("branch")}</span><select value={branch} onChange={e=>{const next=new URLSearchParams(params.toString());if(e.target.value==="all")next.delete("branch");else next.set("branch",e.target.value);router.push(path+(next.size?"?"+next.toString():""))}}><option value="all">{t("branches.all")}</option>{catalog.data?.locations.filter(location=>location.active).map(location=><option key={location.id} value={location.id}>{location.name}</option>)}</select><ChevronDown size={14}/></label><span className={styles.topDivider}/><div role="group" aria-label={all("locale.label")} className={styles.language}>{(["en","id"] as const).map(language=><button key={language} type="button" lang={language} aria-label={all("locale."+language)} aria-pressed={locale===language} onClick={()=>{rememberLocale(language);router.refresh()}}>{all(language==="en"?"locale.shortEn":"locale.shortId")}</button>)}</div><Link className={`${styles.iconButton} ${styles.logsButton}`} href={href("/admin/logs")} aria-label={t("logs")}><ScrollText size={18}/></Link><SignInThemeToggle/><Link className={`${styles.iconButton} ${styles.settingsButton}`} href={href("/admin/settings")} aria-label={t("settings")}><Settings size={18}/></Link><Link href={href("/admin/new")} aria-label={t("newBooking")} className={styles.newBooking}><Plus size={17}/><span>{t("newBooking")}</span></Link></div></header>
 <div className={styles.content} key={branch}>{children}</div><footer className={styles.footer}><span>{t("footer")}</span></footer></div>
 {urgentAlert&&<div className={styles.urgentAlert} role="status" aria-live="assertive"><span className={styles.urgentAlertIcon}><BellRing size={19}/></span><div><strong>{t("newUrgentAlert")}</strong><p>{t("urgentAlertBody",{code:urgentAlert.bookingCode,name:urgentAlert.customerName})}</p><Link href={href(`/admin/urgent-requests/${encodeURIComponent(urgentAlert.bookingCode)}`)} onClick={()=>setUrgentAlert(null)}>{t("openUrgentAlert")}</Link></div><button type="button" aria-label={t("dismissAlert")} onClick={()=>setUrgentAlert(null)}><X size={16}/></button></div>}
 {me?.role==="admin"&&<KnowledgeAssistantWidget key={me.email}/>}
 </div></AdminBranchNameContext.Provider></AdminBranchContext.Provider>
}
