"use client";
import Link from "next/link";
import {CheckCircle2,Siren} from "lucide-react";
import {useTranslations} from "next-intl";
import {useApi} from "@/lib/useApi";
import {useAppLocale} from "@/lib/i18n";
import {formatDateNumeric,formatTime} from "@/lib/time";
import {useAdminBranch,branchLocation,adminHref} from "./AdminBranch";
import styles from "./AdminPortal.module.css";
type Request={bookingCode:string;customerName:string;sessionType:string;workflow?:{submittedAt?:string};submittedAt?:string;createdAt?:string};
export function AdminPriorityQueue(){
 const t=useTranslations("adminPortal"),all=useTranslations(),locale=useAppLocale(),branch=useAdminBranch();
 const urgent=useApi<{requests:Request[];counts?:Record<string,number>}>("/api/admin/urgent-requests?"+new URLSearchParams({location:branchLocation(branch),status:"PENDING"}));
 const pending=urgent.data?.requests??[];
 return (<section className={styles.panel}>
          <header>
            <Link className={styles.panelHeadingLink} href={adminHref("/admin/urgent-requests", branch)}>
              <div><h2>{t("urgent")}</h2><p>{t("urgentBody")}</p></div>
              <span className={styles.count}>{urgent.data?.counts?.PENDING ?? pending.length}</span>
            </Link>
          </header>
          {pending.length ? (
            <ul className={styles.urgentList}>
              {pending.slice(0, 5).map((request) => {
                const submittedAt = request.workflow?.submittedAt ?? request.submittedAt ?? request.createdAt;
                return (
                  <li key={request.bookingCode}>
                    <Link className={styles.urgentRow} aria-label={t("openRequest", { code: request.bookingCode })} href={adminHref(`/admin/urgent-requests/${request.bookingCode}`, branch)}>
                      <span><Siren size={17} /></span>
                      <div>
                        <strong>{request.customerName}</strong>
                        <small>{request.bookingCode} · {all(`urgent.${request.sessionType === "online" ? "online" : "onsite"}`)}</small>
                        {submittedAt && <time dateTime={submittedAt}>{formatDateNumeric(submittedAt, locale)} · {formatTime(submittedAt, locale)} {t("timeZoneLabel")}</time>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={styles.empty}><CheckCircle2 size={28} /><h3>{t("queueClear")}</h3><p>{t("queueClearBody")}</p></div>
          )}
        </section>);
}
