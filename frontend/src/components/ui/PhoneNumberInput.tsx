"use client";

import {useEffect,useRef,type InputHTMLAttributes} from "react";
import styles from "./PhoneNumberInput.module.css";
import {useTranslations} from "next-intl";
import {parsePhoneNumberFromString,getCountryCallingCode,type CountryCode} from "libphonenumber-js/max";

type Props=InputHTMLAttributes<HTMLInputElement>&{country?:CountryCode;onRejectedInput?:()=>void};

/** Digit-only editing with country-aware format validation. No verification message is sent. */
export function PhoneNumberInput({onChange,onBlur,value,defaultValue,country,onRejectedInput,...props}:Props){
 const inputRef=useRef<HTMLInputElement>(null),t=useTranslations("errors"),message=t("invalid_phone");
 const clean=(v:typeof value)=>typeof v==="string"?v.replace(/[^0-9]/g,""):v;
 const validate=(input:HTMLInputElement)=>{const valid=Boolean(input.value)&&validPhoneNumber(input.value,country);input.dataset.phoneValid=String(valid);input.setCustomValidity(!input.value||valid?"":message)};
 useEffect(()=>{if(inputRef.current){const input=inputRef.current;const valid=Boolean(input.value)&&validPhoneNumber(input.value,country);input.dataset.phoneValid=String(valid);input.setCustomValidity(!input.value||valid?"":message)}},[value,defaultValue,country,message]);
 return <input {...props} className={[styles.input,props.className].filter(Boolean).join(" ")} ref={inputRef} type="tel" inputMode="numeric" pattern={props.pattern??"[0-9]*"} value={clean(value)} defaultValue={clean(defaultValue)} onBlur={event=>{validate(event.currentTarget);onBlur?.(event)}} onChange={event=>{
  const input=event.currentTarget,raw=input.value,position=input.selectionStart;
  const digits=raw.replace(/[^0-9]/g,"");
  if(raw!==digits){if(/[a-zA-Z\p{L}]/u.test(raw))onRejectedInput?.();input.value=digits;if(position!==null){const next=raw.slice(0,position).replace(/[^0-9]/g,"").length;input.setSelectionRange(next,next)}}
  validate(input);onChange?.(event);
 }}/>;
}

/** Restore the international prefix for full numbers entered without a calling-code picker. */
export function contactPhoneNumber(value:string){
 const digits=value.replace(/[^0-9]/g,"");
 return !digits||digits.startsWith("0")||digits.startsWith("62")?digits:"+"+digits;
}

/** Validate numbering-plan length and prefixes, rather than checking length alone. */
export function validPhoneNumber(value:string,country?:CountryCode){
 const parsed=parsePhoneNumberFromString(country?value:contactPhoneNumber(value),country??"ID");
 return Boolean(parsed?.isValid()&&(!country||parsed.countryCallingCode===getCountryCallingCode(country)));
}
