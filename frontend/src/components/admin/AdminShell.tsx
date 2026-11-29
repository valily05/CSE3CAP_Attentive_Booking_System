"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {usePathname,useSearchParams,useRouter} from "next/navigation";
import Image from "next/image";
import type {Catalog} from "@/lib/types";
import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import {LayoutDashboard,Siren,CalendarDays,Users,UserRound,ChartNoAxesCombined,CreditCard,Bot,History,Settings,ScrollText,Plus,Search,MapPin,ChevronDown,Menu,X,LogOut} from "lucide-react";
import {rememberLocale} from "@/lib/locale";
import {useSession} from "@/components/shell/Session";
import {showToast} from "@/lib/toast";
import {useApi} from "@/lib/useApi";
import {AdminBranchContext,AdminBranchNameContext,adminHref,type Branch} from "./AdminBranch";
import {SignInThemeToggle} from "@/components/auth/SignInThemeToggle";
import styles from "./AdminShell.module.css";
const groups=[{label:"overview",items:[{key:"dashboard",href:"/admin",Icon:LayoutDashboard}]},{label:"operations",items:[{key:"urgent",href:"/admin/urgent-requests",Icon:Siren},{key:"schedules",href:"/admin/schedules",Icon:CalendarDays},{key:"clients",href:"/admin/clients",Icon:Users},{key:"psychologists",href:"/admin/psychologists",Icon:UserRound},{key:"reports",href:"/admin/reports",Icon:ChartNoAxesCombined},{key:"payments",href:"/admin/payments",Icon:CreditCard}]},{label:"system",items:[{key:"chatbot",href:"/admin/chatbot",Icon:Bot},{key:"history",href:"/admin/history",Icon:History}]}];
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
export function AdminShell({children}:{children:ReactNode}){
 const locale=useLocale(),all=useTranslations();
 const t=useTranslations("adminPortal"),errors=useTranslations("errors"),path=usePathname(),params=useSearchParams(),router=useRouter(),{me,signOut}=useSession();
 const value=params.get("branch"),branch:Branch=value||"all";
 const catalog=useApi<Catalog>("/api/catalog");
 const branchName=branch==="all"?t("branches.all"):catalog.data?.locations.find(item=>item.id===branch)?.name||branch;
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[debouncedQuery,setDebouncedQuery]=useState(""),[busy,setBusy]=useState(false);const search=useRef<HTMLInputElement>(null),menu=useRef<HTMLButtonElement>(null),aside=useRef<HTMLElement>(null);
 const searchTerm=query.trim(),activeSearch=searchTerm.length>=2;
 useEffect(()=>{const timer=window.setTimeout(()=>setDebouncedQuery(query.trim()),220);return()=>window.clearTimeout(timer)},[query]);
 const searchParams=new URLSearchParams({q:debouncedQuery});if(branch!=="all")searchParams.set("location",branch);
 const searchUrl=activeSearch&&debouncedQuery===searchTerm?"/api/admin/search?"+searchParams.toString():null;
 const searchData=useApi<{results:SearchHit[]}>(searchUrl);
 const pageItems=[...groups.flatMap(group=>group.items),...quickPages];
 const pageMatches=pageItems.filter(item=>t(item.key).toLowerCase().includes(searchTerm.toLowerCase()));
 const categoryLabels={client:t("searchClient"),psychologist:t("searchPsychologist"),booking:t("searchBooking"),urgent:t("searchUrgent"),service:t("searchService"),location:t("searchLocation"),log:t("searchLog")};
 const notices=useApi<{requests:{status:string}[];counts?:Record<string,number>}>("/api/admin/urgent-requests"+(branch==="all"?"":"?location="+branch));const pending=notices.data?.counts?.PENDING??notices.data?.requests.filter(x=>x.status==="PENDING").length??0;
 const href=(url:string)=>adminHref(url,branch);
 const title=path==="/admin/new"?"newBooking":path==="/admin/settings"?"settings":path==="/admin/logs"?"logs":path==="/admin/hours"?"workingHours":groups.flatMap(g=>g.items).find(item=>item.href==="/admin"?path==="/admin":path.startsWith(item.href))?.key||"dashboard";
 useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setOpen(true);requestAnimationFrame(()=>search.current?.focus())}if(e.key==="Escape"){setOpen(false);menu.current?.focus()}};document.addEventListener("keydown",handle);return()=>document.removeEventListener("keydown",handle)},[]);
 useEffect(()=>{if(!open)return;const previous=document.activeElement as HTMLElement|null;search.current?.focus();const onKey=(e:KeyboardEvent)=>{if(e.key!=="Tab")return;const controls=Array.from(aside.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input')||[]),first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}};document.addEventListener('keydown',onKey);return()=>{document.removeEventListener('keydown',onKey);if(previous?.isConnected)previous.focus()}},[open]);
 const close=()=>setOpen(false);
 return <AdminBranchContext.Provider value={branch}><AdminBranchNameContext.Provider value={branchName}><div data-admin-shell className={styles.shell}>
 {open&&<button className={styles.shade} aria-label={t("closeMenu")} onClick={close}/>}
 <aside ref={aside} id="admin-sidebar" className={styles.sidebar} data-open={open||undefined} aria-label={t("navigation")}><div className={styles.brand}><Link href={href("/admin")} onClick={close}><Image src="/brand/attentive-logo.webp" alt={t("brand")} width={168} height={47}/><span>{t("portal")}</span></Link><button type="button" aria-label={t("closeMenu")} onClick={close}><X size={19}/></button></div>
 <div className={styles.menuSearch}><Search size={15}/><input ref={search} aria-label={t("searchMenu")} placeholder={t("searchMenu")} value={query} onChange={e=>setQuery(e.target.value)}/><kbd>{t("shortcut")}</kbd></div>
 {activeSearch?<div className={styles.searchResults} role="region" aria-label={t("searchResults")}>
  {pageMatches.length>0&&<section><h2>{t("searchPages")}</h2>{pageMatches.map(({key,href:url,Icon})=><Link key={key} href={adminHref(url,branch)} onClick={close}><Icon size={15}/><span>{t(key)}</span></Link>)}</section>}
  <section><h2>{t("searchRecords")}</h2>{searchUrl&&!searchData.data&&!searchData.error&&<p className={styles.searchMessage} role="status">{t("searching")}</p>}{searchData.error&&<p className={styles.searchMessage} role="alert">{all(`errors.${searchData.error}`)}</p>}{searchData.data?.results.map(hit=><Link className={styles.searchHit} key={`${hit.kind}:${hit.id}`} href={searchHitHref(hit,branch,searchTerm)} onClick={close}><strong>{hit.title}</strong><small>{categoryLabels[hit.kind]} · {hit.subtitle}</small></Link>)}{searchData.data&&!searchData.data.results.length&&<p className={styles.searchMessage}>{pageMatches.length?t("searchNoRecords"):t("searchNoResults")}</p>}</section>
 </div>:<nav className={styles.nav}>{groups.map(group=>{const items=group.items.filter(item=>t(item.key).toLowerCase().includes(query.trim().toLowerCase()));return items.length?<section key={group.label}><h2>{t(group.label)}</h2>{items.map(({key,href:url,Icon})=><Link key={key} href={href(url)} onClick={close} aria-current={(url==="/admin"?path==="/admin":path.startsWith(url))?"page":undefined}><Icon size={18} strokeWidth={1.6}/><span>{t(key)}</span>{key==="urgent"&&pending>0&&<b>{pending}</b>}</Link>)}</section>:null})}{query&&!groups.some(g=>g.items.some(item=>t(item.key).toLowerCase().includes(query.trim().toLowerCase())))&&<p className={styles.noMenu}>{t("noMenu")}</p>}</nav>}
 <div className={styles.sidebarBottom}><div className={styles.staff}><span>{me?.name.slice(0,1).toUpperCase()}</span><div><strong>{me?.name||t("admin")}</strong><small>{t("admin")}</small></div><button disabled={busy} type="button" aria-label={t("signOut")} onClick={async()=>{if(busy)return;setBusy(true);try{await signOut();router.push('/signin')}catch{showToast(errors("network"),true)}finally{setBusy(false)}}}><LogOut size={17}/></button></div></div></aside>
 <div className={styles.workspace}><header role="banner" className={styles.topbar}><div className={styles.topbarTitle}><button ref={menu} type="button" className={styles.menuButton} aria-label={t("openMenu")} aria-expanded={open} aria-controls="admin-sidebar" onClick={()=>setOpen(true)}><Menu size={21}/></button><span>{t(title)}</span></div><div className={styles.topActions}><label className={styles.branch}><MapPin size={16}/><span className="visually-hidden">{t("branch")}</span><select value={branch} onChange={e=>{const next=new URLSearchParams(params.toString());if(e.target.value==="all")next.delete("branch");else next.set("branch",e.target.value);router.push(path+(next.size?"?"+next.toString():""))}}><option value="all">{t("branches.all")}</option>{catalog.data?.locations.filter(location=>location.active).map(location=><option key={location.id} value={location.id}>{location.name}</option>)}</select><ChevronDown size={14}/></label><span className={styles.topDivider}/><div role="group" aria-label={all("locale.label")} className={styles.language}>{(["en","id"] as const).map(language=><button key={language} type="button" lang={language} aria-label={all("locale."+language)} aria-pressed={locale===language} onClick={()=>{rememberLocale(language);router.refresh()}}>{all(language==="en"?"locale.shortEn":"locale.shortId")}</button>)}</div><Link className={`${styles.iconButton} ${styles.logsButton}`} href={href("/admin/logs")} aria-label={t("logs")}><ScrollText size={18}/></Link><SignInThemeToggle/><Link className={`${styles.iconButton} ${styles.settingsButton}`} href={href("/admin/settings")} aria-label={t("settings")}><Settings size={18}/></Link><Link href={href("/admin/new")} aria-label={t("newBooking")} className={styles.newBooking}><Plus size={17}/><span>{t("newBooking")}</span></Link></div></header>
 <div className={styles.content} key={branch}>{children}</div><footer className={styles.footer}><span>{t("footer")}</span></footer></div>
 </div></AdminBranchNameContext.Provider></AdminBranchContext.Provider>
}
