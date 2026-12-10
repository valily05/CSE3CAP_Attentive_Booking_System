"use client";

import { useRef, useState, type FormEvent } from "react";
import {getCountries,getCountryCallingCode,parsePhoneNumberFromString,type CountryCode} from "libphonenumber-js/max";
import {AccountMenu} from "@/components/auth/AccountMenu";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MapPin, Video, Bell, TriangleAlert } from "lucide-react";
import { api, errorCode } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import type { UrgentReceipt } from "./types";
import { useAppLocale } from "@/lib/i18n";
import { saveUrgentNotification } from "@/lib/urgentNotifications";
import {PhoneNumberInput} from "@/components/ui/PhoneNumberInput";
import styles from "./Urgent.module.css";

export function UrgentForm() {
  const t = useTranslations("urgent");
  const errors = useTranslations("errors");
  const auth=useTranslations("auth");
  const router = useRouter();
  const locale = useAppLocale();
  const [phone,setPhone]=useState("");
  const [phoneTouched,setPhoneTouched]=useState(false);
  const [phoneRejected,setPhoneRejected]=useState(false);
  const phoneBox=useRef<HTMLDivElement>(null);
  function rejectPhoneLetters(){
    setPhoneRejected(true);
    if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)phoneBox.current?.animate([{transform:"translateX(0)"},{transform:"translateX(-4px)"},{transform:"translateX(4px)"},{transform:"translateX(-4px)"},{transform:"translateX(0)"}],{duration:300});
  }
  const [phoneCountry,setPhoneCountry]=useState<CountryCode>("ID");
  const parsedPhone=parsePhoneNumberFromString(phone,phoneCountry);
  const phoneValid=!phone||Boolean(parsedPhone?.isValid()&&parsedPhone.countryCallingCode===getCountryCallingCode(phoneCountry));
  const regionNames=new Intl.DisplayNames([locale],{type:"region"});
  const phoneOptions=getCountries().map(code=>({value:code,label:regionNames.of(code)||code,flag:code,detail:"+"+getCountryCallingCode(code)})).sort((a,b)=>a.label.localeCompare(b.label,locale));
  const { data, error: catalogError } = useApi<{ locations: { id: string; name: string; active: boolean }[] }>("/api/catalog");
  const [mode, setMode] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const submissionKey = useRef("");
  const [recent, setRecent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !phoneValid) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    if (!submissionKey.current) {
      try { submissionKey.current = sessionStorage.getItem("urgent-submission-draft") || ""; } catch { /* Storage is optional. */ }
      if (!submissionKey.current) {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        submissionKey.current = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
      }
      try { sessionStorage.setItem("urgent-submission-draft", submissionKey.current); } catch { /* The in-memory key still protects retries. */ }
    }
    try {
      const result = await api.post<{ request: UrgentReceipt; token: string }>("/api/urgent-requests", {
        customerName: fields.get("name"),
        email: fields.get("email"),
        whatsappNumber: phone ? parsedPhone?.number : "",
        sessionType: mode,
        locationId: mode === "onsite" ? fields.get("location") : "",
        acknowledged,
        submissionKey: submissionKey.current,
        locale,
      });
      // The token travels in a fragment, outside server logs and referrer headers.
      saveUrgentNotification(result.request, result.token);
      try {
        sessionStorage.setItem("urgent-owner-" + result.request.bookingCode, result.token);
        sessionStorage.removeItem("urgent-submission-draft");
        localStorage.setItem("urgent-recent-email", JSON.stringify({ email: String(fields.get("email")).trim().toLowerCase(), submittedAt: result.request.workflow.submittedAt }));
      } catch { /* The confirmation fragment remains usable when storage is disabled. */ }
      router.push(`/urgent-confirmation/${result.request.bookingCode}#${result.token}`);
    } catch (exception) {
      setError(errorCode(exception));
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={styles.page+" "+styles.formPage}>
      <header className={styles.formHeader}><h1>{t("title")}</h1><p className={styles.muted}>{t("subtitle")}</p></header>
      <div className={styles.formLayout}>
      <form className={styles.card+" "+styles.requestForm} onSubmit={submit}>
        <h2 className={styles.formSectionTitle}>{t("detailsTitle")}</h2>
        <div className={styles.detailsFields}><label className="field"><span>{t("name")} <span className="required-marker" aria-hidden="true">*</span></span><input placeholder={t("namePlaceholder")} name="name" aria-label={t("name")} autoComplete="name" maxLength={160} required /></label>
        <label className="field"><span>{t("email")} <span className="required-marker" aria-hidden="true">*</span></span><input placeholder={t("emailPlaceholder")} name="email" aria-label={t("email")} type="email" autoComplete="email" maxLength={254} required onBlur={(event) => {
          try {
            const previous = JSON.parse(localStorage.getItem("urgent-recent-email") || "null");
            setRecent(previous?.email === event.target.value.trim().toLowerCase() && Date.now() - Date.parse(previous.submittedAt) < 86400000);
          } catch { setRecent(false); }
        }} /></label>
        </div>
        {recent && <p className={styles.warning}>{t("repeatWarning")}</p>}
        <div className="field">
          <label htmlFor="urgent-phone">{t("phone")}</label>
          <div ref={phoneBox} className={styles.whatsappPhone}>
            <AccountMenu compact label={t("country")} value={phoneCountry} options={phoneOptions} searchLabel={auth("searchOptions")} noResults={auth("noMatchingOptions")} onChange={value=>setPhoneCountry(value as CountryCode)}/>
            <input type="hidden" name="country" value={"+"+getCountryCallingCode(phoneCountry)}/>
            <PhoneNumberInput onRejectedInput={rejectPhoneLetters} country={phoneCountry} value={phone} onChange={event=>{setPhone(event.target.value);if(!/[a-zA-Z]/.test(event.target.value)&&event.target.value!==phone)setPhoneRejected(false)}} onBlur={()=>setPhoneTouched(true)} aria-invalid={phoneTouched&&!phoneValid} id="urgent-phone" name="phone" type="tel" autoComplete="tel-national" inputMode="tel" pattern="[0-9]{6,15}" maxLength={15} aria-describedby="urgent-phone-hint" />
          </div>
          <small id="urgent-phone-hint" role={phoneRejected?"alert":undefined} className={phoneRejected||phoneTouched&&!phoneValid?styles.error:undefined}>{phoneRejected?errors("phone_digits_only"):phoneTouched&&!phoneValid?errors("invalid_phone"):t("phoneHint")}</small>
        </div>
        <fieldset className={styles.modeFieldset}>
          <legend>{t("session")}</legend>
          <div className={styles.choices}>
            <label className={styles.choice}>
              <input type="radio" name="session" value="online" checked={mode === "online"} onChange={() => setMode("online")} required />
              <span><span className={styles.choiceContent}><Video size={21} aria-hidden="true"/>{t("online")}</span><span className={styles.choiceIndicator} aria-hidden="true"/></span>
            </label>
            <label className={styles.choice}>
              <input type="radio" name="session" value="onsite" checked={mode === "onsite"} onChange={() => setMode("onsite")} required />
              <span><span className={styles.choiceContent}><MapPin size={21} aria-hidden="true"/>{t("onsite")}</span><span className={styles.choiceIndicator} aria-hidden="true"/></span>
            </label>
          </div>
        </fieldset>
        {mode === "onsite" && <div className="field"><label htmlFor="urgent-location">{t("location")}</label><select id="urgent-location" name="location" defaultValue="" required>
          <option value="" disabled>{t("chooseLocation")}</option>
          {data?.locations.filter((location) => location.active).map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>{catalogError && <small role="alert">{errors(catalogError)}</small>}</div>}
        <section className={styles.warning}>
          <h2><TriangleAlert size={18} aria-hidden="true"/>{t("warningTitle")}</h2>
          <p>{t("warning")} <a className={styles.crisisLink} href="https://findahelpline.com/countries/id/topics/suicidal-thoughts" target="_blank" rel="noopener noreferrer">{t("crisisSupportLink")}</a></p>
          <label className={styles.ack}><input type="checkbox" required checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} /><span>{t("acknowledgement")}</span></label>
        </section>
        {error && <p role="alert" className={styles.error}>{errors(error)}</p>}
        <button className="button" aria-busy={busy} disabled={!acknowledged || busy}>{t(busy ? "saving" : "submit")}</button>
      </form>
      <aside className={styles.formGuide}>
        <header className={styles.guideIntro}>

          <div><h2>{t("guideTitle")}</h2><p>{t("guideBody")}</p></div>
        </header>
        <ol>{[1,2,3].map(n=><li key={n}><span>{n}</span><div><strong>{t(`guideStep${n}`)}</strong><p>{t(`guideStep${n}Body`)}</p></div></li>)}</ol>
        <div className={styles.guideFoot}><Bell size={17} aria-hidden="true"/><p>{t("guideNotification")}</p></div>
      </aside>
      </div>
    </div>
  );
}
