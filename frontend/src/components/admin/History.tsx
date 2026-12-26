"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { api, errorCode } from "@/lib/api";
import { formatDateTime } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import {useAdminBranch} from "./AdminBranch";
import {History as HistoryIcon} from "lucide-react";
import {SelectMenu} from "./SelectMenu";
import {AuditDialog,type AuditEntry as Entry} from "./AuditDialog";
import styles from "./History.module.css";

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
  const [selected, setSelected] = useState<Entry | null>(null);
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
    if (a.startsWith("status:")) {
      const to = a.split("→")[1] ?? "";
      return t("admin.action.status", { to: t(`bookings.status.${to}`) });
    }
    if (a === "psychologist:hours") return t("admin.action.psychologistHours");
    if (a === "psychologist:unavailability") return t("admin.action.psychologistUnavailability");
    if (t.has(`adminPortal.audit.actions.${a}`)) return t(`adminPortal.audit.actions.${a}`);
    return a === "created" || a === "reschedule" || a === "settings" ? t(`admin.action.${a}`) : a;
  };

  const sentence = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  const users = [...new Set((entries ?? []).map((entry) => entry.actor))].sort((a, b) => a.localeCompare(b));
  const actions = [...new Set((entries ?? []).map((entry) => entry.action))].sort((a, b) => describe(a).localeCompare(describe(b)));
  const visibleEntries = (entries ?? []).filter((entry) => (!userFilter || entry.actor === userFilter) && (!actionFilter || entry.action === actionFilter));

  return (
    <div className={styles.audit}>
      <div className={styles.filters} role="group" aria-label={t("adminPortal.auditFilters")}>
        <div className={styles.filterLabel}>
          <span aria-hidden="true">{t("adminPortal.auditFilterUser")}</span>
          <SelectMenu field label={t("adminPortal.auditFilterUser")} value={userFilter} valueLabel={userFilter || t("adminPortal.allUsers")} onChange={setUserFilter} options={[{ value: "", label: t("adminPortal.allUsers") }, ...users.map((user) => ({ value: user, label: user }))]} />
        </div>
        <div className={styles.filterLabel}>
          <span aria-hidden="true">{t("adminPortal.auditFilterAction")}</span>
          <SelectMenu field label={t("adminPortal.auditFilterAction")} value={actionFilter} valueLabel={actionFilter ? sentence(describe(actionFilter)) : t("adminPortal.allActions")} onChange={setActionFilter} options={[{ value: "", label: t("adminPortal.allActions") }, ...actions.map((action) => ({ value: action, label: sentence(describe(action)) }))]} />
        </div>
      </div>
      {error ? <p role="alert" className={styles.error}>{t(`errors.${error}`)}</p> : entries === null ? <p role="status" className={styles.empty}>{t("adminPortal.auditLoading")}</p> : visibleEntries.length === 0 ? <p className={styles.empty}>{t("admin.historyEmpty")}</p> :
        <ul className={styles.entries}>
          {visibleEntries.map((e, i) => (
            <li key={`${e.at}:${i}`} className={styles.entry}>
              <span className={styles.entryIcon}><HistoryIcon size={17}/></span>
              <div className={styles.entryBody}>
                <p><strong>{e.actor}</strong> {describe(e.action)}</p>
                <span className={styles.entryMeta}><time dateTime={e.at}>{formatDateTime(e.at, locale)}</time>{(e.detail?.clientName || e.detail?.psychologistName) && <span>{e.detail.clientName || e.detail.psychologistName}</span>}</span>
              </div>
              {e.code && <span className={styles.code}>{e.code}</span>}
              <button type="button" className={styles.entryOpen} aria-haspopup="dialog" aria-label={t("adminPortal.audit.open", { summary: `${e.actor} ${describe(e.action)}` })} onClick={() => setSelected(e)} />
            </li>
          ))}
        </ul>
      }
      {selected && <AuditDialog entry={selected} summary={describe(selected.action)} onClose={() => setSelected(null)} />}
    </div>
  );
}
