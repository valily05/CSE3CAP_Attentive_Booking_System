"use client";
import {useState} from "react";
import {useTranslations} from "next-intl";
import {useApi} from "@/lib/useApi";
import {formatDateTime} from "@/lib/time";
import {useAppLocale} from "@/lib/i18n";
import styles from "./AdminPortal.module.css";
export function AdminMessageLog(){const t=useTranslations("messageDelivery"),[open,setOpen]=useState(false);return <details className={styles.panel} onToggle={e=>setOpen(e.currentTarget.open)}><summary className={styles.deliverySummary}>{t("title")}</summary>{open&&<DeliveryRows/>}</details>}
function DeliveryRows(){const t=useTranslations("messageDelivery"),errors=useTranslations("errors"),locale=useAppLocale(),res=useApi<{messages:{clientName:string;code:string;kind:string;sentAt:string}[]}>("/api/admin/messages");return <div><p className={styles.deliveryBody}>{t("body")}</p><button type="button" className="button-quiet" onClick={res.reload}>{t("refresh")}</button>{res.error?<p role="alert">{errors.has(res.error)?errors(res.error):errors("internal")}</p>:res.data?.messages.length===0?<p className={styles.deliveryBody}>{t("empty")}</p>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("client")}</th><th>{t("code")}</th><th>{t("type")}</th><th>{t("sent")}</th></tr></thead><tbody>{res.data?.messages.map((row,i)=><tr key={i}><td>{row.clientName}</td><td>{row.code||"—"}</td><td>{t.has("kinds."+row.kind)?t("kinds."+row.kind):row.kind}</td><td>{formatDateTime(row.sentAt,locale)}</td></tr>)}</tbody></table></div>}</div>}
