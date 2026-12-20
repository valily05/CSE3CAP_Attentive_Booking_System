"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { api, errorCode } from "@/lib/api";
import type { Created,Slot } from "@/lib/types";
import { Field } from "@/components/ui/Field";
import { useDirectory } from "./useDirectory";
import {PhoneNumberInput} from "@/components/ui/PhoneNumberInput";
import {AccountMenu} from "@/components/auth/AccountMenu";
import {getCountries,getCountryCallingCode,parsePhoneNumberFromString,type CountryCode} from "libphonenumber-js/max";
import {useAppLocale} from "@/lib/i18n";
import {UserRound,CalendarDays,Search,X,Check,Info,Mail,Phone} from "lucide-react";
import {ClientAccountStatus,accountState} from "./ClientAccountStatus";
import {NewBookingAvailability} from "./NewBookingAvailability";
import styles from "./NewBookingForm.module.css";

type ClientHit = { id: string; name: string; phone: string; email: string; hasAccount?:boolean;accountStatus?:string };
type ClientDetail = ClientHit & { email: string; phone: string };

/** Admin books for a client, e.g. someone who still uses WhatsApp (G09-9). */
export function NewBookingForm() {
  const t = useTranslations();
  const ui=useTranslations("newBookingUi"),access=useTranslations("accountAccess"),locale=useAppLocale();
  const [phoneCountry,setPhoneCountry]=useState<CountryCode>("ID"),[clientPhone,setClientPhone]=useState("");
  const regionNames=new Intl.DisplayNames([locale],{type:"region"});
  const phoneOptions=getCountries().map(code=>({value:code,label:regionNames.of(code)||code,flag:code,detail:"+"+getCountryCallingCode(code)})).sort((a,b)=>a.label.localeCompare(b.label,locale));
  const [activationConsent,setActivationConsent]=useState(false),[activationBusy,setActivationBusy]=useState(false),[activationSent,setActivationSent]=useState(false);
  const [creatingClient,setCreatingClient]=useState(false);
  const [clientMode,setClientMode]=useState<"search"|"new">("search");
  const { catalog, psychologists } = useDirectory();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ClientHit[]>([]);
  const params = useSearchParams();
  const [client, setClient] = useState<ClientHit | null>(null);
  const [psychId, setPsychId] = useState("");
  const [serviceId,setServiceId]=useState(""),[how,setHow]=useState(""),[selectedSlot,setSelectedSlot]=useState<Slot|null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = params.get("clientId");
    if (!id) return;
    let live = true;
    api.get<ClientDetail>(`/api/admin/clients/${id}`).then(
      (c) => live && setClient({ id: c.id, name: c.name, phone: c.phone, email: c.email,hasAccount:c.hasAccount,accountStatus:c.accountStatus }),
      (e) => live && setError(errorCode(e)),
    );
    return () => {
      live = false;
    };
  }, [params]);

  useEffect(() => {
    if (query.trim().length < 2) return;
    let live=true;
    const id = setTimeout(() => {
      api.get<{ clients: ClientHit[] }>(`/api/admin/clients?q=${encodeURIComponent(query)}`).then((r) => live&&setHits(r.clients), (e) => live&&setError(errorCode(e)));
    }, 200);
    return () => {live=false;clearTimeout(id)};
  }, [query]);

  const psych = psychologists.find((p) => p.id === psychId);
  const services = catalog.services.filter((s) => psych?.serviceIds.includes(s.id));
  const channels = (psych?.sessionTypes ?? []).filter((s) => s !== "in_person");
  const places = psych?.sessionTypes.includes("in_person") ? psych.locationIds : [];

  function getDuplicateEmail(){return document.querySelector<HTMLInputElement>('input[name="cemail"]')?.value.trim()??""}
  async function createClient(fs: HTMLFieldSetElement) {
    if(creatingClient)return;
    const inputs=fs.querySelectorAll<HTMLInputElement>('input[name="cname"],input[name="cemail"],input[name="cphone"]');
    for(const input of inputs){if(input.name!=="cphone")input.value=input.value.trim();if(!input.reportValidity())return;}
    const parsed=parsePhoneNumberFromString(clientPhone,phoneCountry);
    if(!parsed?.isValid()){setError("invalid_phone");return;}
    const phone=parsed.number;
    const get = (n: string) => (fs.querySelector(`[name="${n}"]`) as HTMLInputElement).value;
    setCreatingClient(true);
    try {
      const r = await api.post<{ id: string }>("/api/admin/clients", { name: get("cname"), phone: phone, email: get("cemail") });
      setClient({ id: r.id, name: get("cname"), phone: phone, email: get("cemail"),hasAccount:false });
      setActivationConsent(false);setActivationSent(false);
      setError(null);
    } catch (err) {
      setError(errorCode(err));
    } finally {setCreatingClient(false)}
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!client||!selectedSlot) return;
    const f = new FormData(e.currentTarget);
    const [mode, x] = String(f.get("how")).split(":");
    const start = selectedSlot.Start;
    const body =
      mode === "online"
        ? { clientId: client.id, psychologistId: psychId, serviceId: f.get("service"), mode, onlineChannel: x, start }
        : { clientId: client.id, psychologistId: psychId, serviceId: f.get("service"), mode, locationId: x, start };
    try {
      const r = await api.post<Created>("/api/bookings", body);
      setNotice(t("admin.booked", { code: r.code }));
      setError(null);
    } catch (err) {
      setError(errorCode(err));
    }
  }

  return (
    <form className={styles.page} onSubmit={submit}>
      <header className={styles.heading}><div><h1>{t("admin.newBookingTitle")}</h1><p>{ui("intro")}</p></div><span className={styles.headerTag}><CalendarDays size={15}/>{ui("adminBooking")}</span></header>
      <div className={styles.layout}>
        <section className={styles.card} aria-labelledby="booking-client-title">
          <header><span className={styles.icon}><UserRound size={19}/></span><div><h2 id="booking-client-title">{t("admin.client")}</h2><p>{ui("clientHint")}</p></div><span className={styles.step}>01</span></header>
          <div className={styles.body}>
          {client ? <div className={styles.selected}><div className={styles.selectedHeading}><span className={styles.avatar}>{client.name.trim().slice(0,1).toUpperCase()}</span><div><small>{ui("selectedClient")}</small><strong>{client.name}</strong></div><Check size={18}/></div><div className={styles.contact}>{client.email&&<span><Mail size={14}/>{client.email}</span>}{client.phone&&<span><Phone size={14}/>{client.phone}</span>}</div><button className={styles.textButton} type="button" onClick={()=>{setClient(null);setActivationConsent(false);setActivationSent(false);setQuery("");setHits([])}}>{ui("changeClient")}</button></div> : <>
            <div className={styles.tabs} role="group" aria-label={ui("clientChoice")}><button type="button" aria-pressed={clientMode==="search"} onClick={()=>setClientMode("search")}>{ui("existingClient")}</button><button type="button" aria-pressed={clientMode==="new"} onClick={()=>setClientMode("new")}>{ui("newClient")}</button></div>
            {clientMode==="search"?<div className={styles.searchSection}><label htmlFor="booking-client-search">{t("admin.findClient")}</label><div className={styles.search}><Search size={17}/><input id="booking-client-search" value={query} onChange={e=>{setQuery(e.target.value);setHits([])}} autoComplete="off" placeholder={ui("searchPlaceholder")}/>{query&&<button type="button" aria-label={ui("clearSearch")} onClick={()=>{setQuery("");setHits([])}}><X size={16}/></button>}</div>{hits.length>0?<ul className={styles.hits}>{hits.map(h=><li key={h.id}><button type="button" onClick={async()=>{setClient(h);setActivationConsent(false);setActivationSent(false);try{const details=await api.get<ClientDetail>(`/api/admin/clients/${h.id}`);setClient(current=>current?.id===h.id?{...current,hasAccount:details.hasAccount,accountStatus:details.accountStatus}:current)}catch(e){setError(errorCode(e))}}}><span className={styles.resultAvatar}><UserRound size={16}/></span><span><strong>{h.name}</strong><small>{h.email||h.phone}</small>{h.email&&h.phone&&<small>{h.phone}</small>}</span><span className={styles.choose}>{ui("select")}</span></button></li>)}</ul>:<p className={styles.searchHint}>{ui("searchHint")}</p>}</div>:<fieldset className={styles.newClient}><legend className="visually-hidden">{ui("newClient")}</legend><Field label={t("auth.name")} name="cname" required autoComplete="off" placeholder={ui("namePlaceholder")}/><Field label={t("auth.email")} name="cemail" type="email" required autoComplete="off" placeholder={ui("emailPlaceholder")}/><div className="field"><label htmlFor="admin-new-client-phone">{t("auth.phone")} <span className="required-marker" aria-hidden="true">*</span></label><div className={styles.phoneControl}><AccountMenu compact flip label={t("auth.phoneCountry")} value={phoneCountry} options={phoneOptions} searchLabel={t("auth.searchOptions")} noResults={t("auth.noMatchingOptions")} onChange={value=>setPhoneCountry(value as CountryCode)}/><PhoneNumberInput id="admin-new-client-phone" aria-label={t("auth.phone")} name="cphone" country={phoneCountry} value={clientPhone} onChange={e=>setClientPhone(e.target.value)} required autoComplete="tel-national" placeholder="81234567890"/></div></div><button type="button" className={styles.secondary} disabled={creatingClient} aria-busy={creatingClient} onClick={e=>createClient(e.currentTarget.closest("fieldset")!)}>{t("admin.createClient")}</button>{error==="client_exists"&&<><p role="alert" className={styles.error}>{t("errors.client_exists")}</p><button type="button" className={styles.textButton} onClick={()=>{setQuery(getDuplicateEmail());setHits([]);setClientMode("search");setError(null)}}>{ui("findExistingClient")}</button></>}</fieldset>}
          </>}
          </div>
          {client&&<div className={styles.activation}><h3>{ui("accountAccess")}</h3><ClientAccountStatus client={{...client,hasAccount:!!client.hasAccount}}/><p>{access(accountState({...client,hasAccount:!!client.hasAccount})+"Hint")}</p>{!client.hasAccount&&<><label><input type="checkbox" checked={activationConsent} onChange={e=>setActivationConsent(e.target.checked)}/>{ui("activationConsent")}</label><button type="button" className={styles.secondary} disabled={!client.email||!activationConsent||activationBusy||activationSent} onClick={async()=>{setActivationBusy(true);try{await api.post(`/api/admin/clients/${client.id}/activation`,{consent:activationConsent});setActivationSent(true);setClient(current=>current?{...current,accountStatus:"activation_pending"}:current);setError(null)}catch(e){setError(errorCode(e))}finally{setActivationBusy(false)}}}>{ui(activationSent?"activationSent":"sendActivation")}</button></>}</div>}
        </section>
        <section className={styles.card} aria-labelledby="booking-session-title"><header><span className={styles.icon} data-tone="blue"><CalendarDays size={19}/></span><div><h2 id="booking-session-title">{ui("sessionDetails")}</h2><p>{ui("sessionHint")}</p></div><span className={styles.step}>02</span></header><div className={styles.body}><div className={styles.fields}>
          <label className="field"><span>{t("admin.psychologist")}</span><select value={psychId} onChange={e=>{setPsychId(e.target.value);setServiceId("");setHow("");setSelectedSlot(null)}} required><option value="">{ui("choosePsychologist")}</option>{psychologists.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="field"><span>{t("admin.service")}</span><select name="service" value={serviceId} onChange={e=>{setServiceId(e.target.value);setSelectedSlot(null)}} key={psychId+"service"} required disabled={!psychId}><option value="">{ui("chooseService")}</option>{services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="field"><span>{t("admin.channel")}</span><select name="how" value={how} onChange={e=>{setHow(e.target.value);setSelectedSlot(null)}} key={psychId+"how"} required disabled={!psychId}><option value="">{ui("chooseChannel")}</option>{channels.map(c=><option key={c} value={`online:${c}`}>{t(`sessionType.${c}`)}</option>)}{places.map(l=><option key={l} value={`in_person:${l}`}>{catalog.locations.find(x=>x.id===l)?.name??l}</option>)}</select></label>
          <NewBookingAvailability key={psychId+serviceId+how} psychologistId={psychId} serviceId={serviceId} how={how} selected={selectedSlot} onSelect={setSelectedSlot}/>
        </div></div></section>
      </div>
      <footer className={styles.footer}><p><Info size={17}/><span>{t("admin.ruleBreakNote")}</span></p><button className={styles.primary} disabled={!client||!selectedSlot}>{t("admin.book")}</button></footer>
      {notice&&<p role="status" className={styles.notice}><Check size={16}/>{notice}</p>}
      {error&&error!=="client_exists"&&<p role="alert" className={styles.error}>{t(`errors.${error}`)}</p>}
    </form>
  );
}
