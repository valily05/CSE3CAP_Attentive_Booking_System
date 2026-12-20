"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { api, errorCode } from "@/lib/api";
import { formatDateTime,formatFullDateTime } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import {useAdminBranch} from "./AdminBranch";
import {ChevronDown,History as HistoryIcon} from "lucide-react";
import styles from "./History.module.css";

type Entry = { at: string; actor: string; action: string; code?: string;previousStart?:string;newStart?:string };

/** The history of changes: who did what, and when (G09-9). */
export function History() {
  const branch=useAdminBranch();
  const searchParams = useSearchParams();
  const query = searchParams.get("q")?.trim() ?? "";
  const t = useTranslations();
  const locale = useAppLocale();
  const [result, setResult] = useState<{ requestKey: string; entries: Entry[] } | null>(null);
  const [failure, setFailure] = useState<{ requestKey: string; error: string } | null>(null);
  const [userFilter, setUserFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const requestKey = `${branch}\n${query}`;

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams();
    if (branch !== "all") params.set("location", branch);
    if (query) params.set("q", query);
    const suffix = params.size ? `?${params.toString()}` : "";
    api.get<{ entries: Entry[] }>(`/api/admin/history${suffix}`).then(
      (r) => { if (live) setResult({ requestKey, entries: r.entries }); },
      (e) => { if (live) setFailure({ requestKey, error: errorCode(e) }); },
    );
    return () => { live = false; };
  }, [branch, query, requestKey]);

  const entries = result?.requestKey === requestKey ? result.entries : null;
  const error = failure?.requestKey === requestKey ? failure.error : null;

  const describe = (a: string) => {
 if(a.startsWith("admin:")&&t.has("staffAdmin.actions."+a.slice(6)))return t("staffAdmin.actions."+a.slice(6));
    if (a.startsWith("status:")) {
      const to = a.split("→")[1] ?? "";
      return t("admin.action.status", { to: t(`bookings.status.${to}`) });
    }
    if (a === "psychologist:hours") return t("admin.action.psychologistHours");
    if (a === "psychologist:unavailability") return t("admin.action.psychologistUnavailability");
    return a === "created" || a === "reschedule" || a === "settings" ? t(`admin.action.${a}`) : a;
  };

  const users = [...new Set((entries ?? []).map((entry) => entry.actor))].sort((a, b) => a.localeCompare(b));
  const actions = [...new Set((entries ?? []).map((entry) => entry.action))].sort((a, b) => describe(a).localeCompare(describe(b)));
  const visibleEntries = (entries ?? []).filter((entry) => (!userFilter || entry.actor === userFilter) && (!actionFilter || entry.action === actionFilter));

  return (
    <div className={styles.audit}>
      <div className={styles.filters} role="group" aria-label={t("adminPortal.auditFilters")}>
        <label className={styles.filterLabel}>
          <span>{t("adminPortal.auditFilterUser")}</span>
          <span className={styles.selectWrap}><select value={userFilter} onChange={(event) => setUserFilter(event.target.value)}>
            <option value="">{t("adminPortal.allUsers")}</option>
            {users.map((user) => <option key={user} value={user}>{user}</option>)}
          </select><ChevronDown size={15}/></span>
        </label>
        <label className={styles.filterLabel}>
          <span>{t("adminPortal.auditFilterAction")}</span>
          <span className={styles.selectWrap}><select value={actionFilter} onChange={(event) => setActionFilter(event.target.value)}>
            <option value="">{t("adminPortal.allActions")}</option>
            {actions.map((action) => <option key={action} value={action}>{describe(action)}</option>)}
          </select><ChevronDown size={15}/></span>
        </label>
      </div>
      {error ? <p role="alert" className={styles.error}>{t(`errors.${error}`)}</p> : entries === null ? <p role="status" className={styles.empty}>{t("adminPortal.auditLoading")}</p> : visibleEntries.length === 0 ? <p className={styles.empty}>{t("admin.historyEmpty")}</p> :
        <ul className={styles.entries}>
          {visibleEntries.map((e, i) => (
            <li key={`${e.at}:${i}`} className={styles.entry}>
              <span className={styles.entryIcon}><HistoryIcon size={17}/></span>
              <div className={styles.entryBody}>
                <p><strong>{e.actor}</strong> {describe(e.action)}</p>
                {e.previousStart&&e.newStart&&<dl className={styles.changeTimes}><div><dt>{t("workflow.previousTime")}</dt><dd>{formatFullDateTime(e.previousStart,locale)}</dd></div><div><dt>{t("workflow.newTime")}</dt><dd>{formatFullDateTime(e.newStart,locale)}</dd></div></dl>}
                <time dateTime={e.at}>{formatDateTime(e.at, locale)}</time>
              </div>
              {e.code && <span className={styles.code}>{e.code}</span>}
            </li>
          ))}
        </ul>
      }
    </div>
  );
}
