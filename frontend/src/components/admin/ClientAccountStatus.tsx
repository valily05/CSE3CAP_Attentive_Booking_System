"use client";
import {useTranslations} from "next-intl";
import {CircleCheck,Clock3,UserRound} from "lucide-react";
import styles from "./ClientAccountStatus.module.css";
export type AccountState="active"|"verification_pending"|"activation_pending"|"no_account";
export function accountState(client:{hasAccount:boolean;accountStatus?:string}):AccountState{
 return ["active","verification_pending","activation_pending","no_account"].includes(client.accountStatus??"")?client.accountStatus as AccountState:client.hasAccount?"active":"no_account";
}
export function ClientAccountStatus({client}:{client:{hasAccount:boolean;accountStatus?:string}}){
 const t=useTranslations("accountAccess"),state=accountState(client),Icon=state==="active"?CircleCheck:state==="no_account"?UserRound:Clock3;
 return <span className={styles.badge} data-state={state}><Icon size={12} aria-hidden="true"/>{t(state)}</span>
}
