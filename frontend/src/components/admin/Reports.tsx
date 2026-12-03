"use client";

import { CalendarDays, CheckCircle2, UserRound, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { api, errorCode } from "@/lib/api";
import { useAppLocale } from "@/lib/i18n";
import { todayKey, weekStart } from "@/lib/time";
import { useAdminBranch, branchLocation } from "./AdminBranch";
import { useDirectory } from "./useDirectory";
import adminStyles from "./Admin.module.css";
import chartStyles from "./AdminPortal.module.css";
import styles from "./Reports.module.css";

type Totals = { Sessions: number; Attended: number; NoShows: number; Cancellations: number; NoShowRate: number };
type Report = { totals: Totals; byPsychologist: Record<string, Totals>; byPlace: Record<string, Totals>; byService: Record<string, Totals> };

function countLabel(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value);
}

function shareLabel(value: number, total: number, locale: string) {
  const percent = total > 0 ? (value / total) * 100 : 0;
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(percent)}%`;
}

function sumBreakdown(rows: Record<string, Totals>): Totals {
  return Object.values(rows).reduce(
    (acc, row) => ({
      Sessions: acc.Sessions + row.Sessions,
      Attended: acc.Attended + row.Attended,
      NoShows: acc.NoShows + row.NoShows,
      Cancellations: acc.Cancellations + row.Cancellations,
      NoShowRate: 0,
    }),
    { Sessions: 0, Attended: 0, NoShows: 0, Cancellations: 0, NoShowRate: 0 },
  );
}

/** G09-10: numbers only, never client names. */
export function Reports({ today = todayKey() }: { today?: string }) {
  const branch = useAdminBranch();
  const t = useTranslations("admin");
  const ts = useTranslations("bookings.status");
  const te = useTranslations("errors");
  const locale = useAppLocale();
  const { catalog } = useDirectory();
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [start, setStart] = useState(() => weekStart(today));
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const totalsId = useId();

  useEffect(() => {
    api
      .get<Report>(`/api/admin/reports?period=${period}&start=${start}${branch !== "all" ? "&location=" + branchLocation(branch) : ""}`)
      .then(setReport, (e) => setError(errorCode(e)));
  }, [period, start, branch]);

  const placeName = (k: string) => (k === "online" ? t("online") : (catalog.locations.find((l) => l.id === k)?.name ?? k));
  const serviceName = (k: string) => catalog.services.find((s) => s.id === k)?.name ?? k;

  const confirmed = report ? Math.max(0, report.totals.Sessions - report.totals.Attended - report.totals.NoShows) : 0;
  const activityTotal = report ? report.totals.Sessions + report.totals.Cancellations : 0;

  return (
    <div className={adminStyles.stack}>
      <div className={adminStyles.filters}>
        <label className="field">
          <span>{t("period")}</span>
          <select
            value={period}
            onChange={(e) => {
              const p = e.target.value as "week" | "month";
              setPeriod(p);
              setStart(p === "week" ? weekStart(today) : `${today.slice(0, 7)}-01`);
            }}
          >
            <option value="week">{t("periodWeek")}</option>
            <option value="month">{t("periodMonth")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("startDate")}</span>
          <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert">{te(error)}</p>}
      {report && (
        <>
          <section aria-labelledby={totalsId} className={styles.reportSummary}>
            <h2 id={totalsId} className="visually-hidden">
              {period === "week" ? t("periodWeek") : t("periodMonth")}
            </h2>
            <div className={chartStyles.insightStats}>
              <article className={chartStyles.insightStat}>
                <span className={chartStyles.insightStatIcon}>
                  <CalendarDays size={21} />
                </span>
                <div className={chartStyles.insightStatCopy}>
                  <span>{t("sessions")}</span>
                  <strong>{countLabel(report.totals.Sessions, locale)}</strong>
                </div>
              </article>
              <article className={chartStyles.insightStat}>
                <span className={chartStyles.insightStatIcon}>
                  <CheckCircle2 size={21} />
                </span>
                <div className={chartStyles.insightStatCopy}>
                  <span>{ts("attended")}</span>
                  <strong>{countLabel(report.totals.Attended, locale)}</strong>
                  <small>{shareLabel(report.totals.Attended, report.totals.Sessions, locale)}</small>
                </div>
              </article>
              <article className={chartStyles.insightStat}>
                <span className={chartStyles.insightStatIcon}>
                  <X size={21} />
                </span>
                <div className={chartStyles.insightStatCopy}>
                  <span>{t("cancellations")}</span>
                  <strong>{countLabel(report.totals.Cancellations, locale)}</strong>
                  <small>{shareLabel(report.totals.Cancellations, activityTotal, locale)}</small>
                </div>
              </article>
              <article className={chartStyles.insightStat}>
                <span className={chartStyles.insightStatIcon}>
                  <UserRound size={21} />
                </span>
                <div className={chartStyles.insightStatCopy}>
                  <span>{t("noShowRate")}</span>
                  <strong>{t("noShowRateValue", { rate: report.totals.NoShowRate })}</strong>
                </div>
              </article>
            </div>
            <OutcomeStrip
              totals={report.totals}
              confirmed={confirmed}
              total={activityTotal}
              locale={locale}
              labels={{
                attended: ts("attended"),
                noShows: ts("no_show"),
                cancelled: ts("cancelled"),
                confirmed: ts("confirmed"),
              }}
            />
            <p className={styles.reportNote}>{t("reportNote")}</p>
          </section>

          <div className={styles.reportGrid}>
            <BreakdownCard title={t("byPsychologist")} rows={report.byPsychologist} label={(k) => k} sessionTotal={report.totals.Sessions} locale={locale} scrollable />
            <div className={styles.reportSideStack}>
              <BreakdownCard title={t("byPlace")} rows={report.byPlace} label={placeName} sessionTotal={report.totals.Sessions} locale={locale} compact />
              <BreakdownCard title={t("byService")} rows={report.byService} label={serviceName} sessionTotal={report.totals.Sessions} locale={locale} compact />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function OutcomeStrip({
  totals,
  confirmed,
  total,
  locale,
  labels,
}: {
  totals: Totals;
  confirmed: number;
  total: number;
  locale: string;
  labels: { attended: string; noShows: string; cancelled: string; confirmed: string };
}) {
  const items = [
    { key: "attended", label: labels.attended, value: totals.Attended, className: chartStyles.outcomeAttended },
    { key: "noShows", label: labels.noShows, value: totals.NoShows, className: chartStyles.outcomeNoShow },
    { key: "cancelled", label: labels.cancelled, value: totals.Cancellations, className: chartStyles.outcomeCancelled },
    { key: "confirmed", label: labels.confirmed, value: confirmed, className: chartStyles.outcomeConfirmed },
  ];

  return (
    <div className={chartStyles.chartPanel}>
      <div className={styles.reportMix}>
        <div
          className={chartStyles.outcomeStack}
          role="img"
          aria-label={items.map((item) => `${item.label} ${item.value} (${shareLabel(item.value, total, locale)})`).join(", ")}
        >
          {total > 0 ? (
            items
              .filter((item) => item.value > 0)
              .map((item) => (
                <span
                  key={item.key}
                  className={item.className}
                  style={{ flex: item.value }}
                  title={`${item.label}: ${countLabel(item.value, locale)}`}
                />
              ))
          ) : (
            <span className={chartStyles.outcomeEmpty} />
          )}
        </div>
      </div>
      <ul className={styles.reportMixLegend}>
        {items.map((item) => (
          <li key={item.key}>
            <i className={item.className} aria-hidden="true" />
            {item.label}
            <strong>{countLabel(item.value, locale)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BreakdownCard({
  title,
  rows,
  label,
  sessionTotal,
  locale,
  compact = false,
  scrollable = false,
}: {
  title: string;
  rows: Record<string, Totals>;
  label: (k: string) => string;
  sessionTotal: number;
  locale: string;
  compact?: boolean;
  scrollable?: boolean;
}) {
  const t = useTranslations("admin");
  const titleId = useId();
  const summed = sumBreakdown(rows);
  const tableRows = Object.entries(rows)
    .map(([key, totals]) => ({ key, label: label(key), totals }))
    .sort((a, b) => b.totals.Sessions - a.totals.Sessions || a.label.localeCompare(b.label));
  const maximum = Math.max(1, ...tableRows.map((row) => row.totals.Sessions));

  const body = (
    <table className={styles.detailTable} data-compact={compact || undefined}>
      <thead>
        <tr className={styles.breakdownHeadRow}>
          <th scope="col" className={styles.headLead}>
            {t("sessionsCount", { count: summed.Sessions })}
          </th>
          <th scope="col" className={styles.headBar} aria-hidden="true" />
          <th scope="col" className={styles.headSessions}>
            {t("sessions")}
          </th>
          <th scope="col" className={styles.headCancel}>
            {t("cancellations")}
          </th>
          <th scope="col" className={styles.headNoShow}>
            {t("noShowRate")}
          </th>
        </tr>
      </thead>
      <tbody>
        {tableRows.map(({ key, label: rowLabel, totals }) => (
          <tr key={key} className={styles.breakdownRow}>
            <th scope="row">{rowLabel}</th>
            <td className={styles.barCell}>
              <div className={chartStyles.horizontalTrack} aria-hidden="true">
                <i style={{ width: `${(totals.Sessions / maximum) * 100}%` }} />
              </div>
            </td>
            <td className={styles.countCell}>
              <strong>{countLabel(totals.Sessions, locale)}</strong>
            </td>
            <td className={styles.shareCell}>
              <small title={t("sessionsShareHint")}>{shareLabel(totals.Sessions, sessionTotal, locale)}</small>
            </td>
            <td className={styles.metricCell}>{totals.Cancellations}</td>
            <td className={styles.metricCell}>{t("noShowRateValue", { rate: totals.NoShowRate })}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <section
      className={`${chartStyles.chartPanel} ${styles.breakdownPanel}`}
      data-compact={compact || undefined}
      aria-labelledby={titleId}
    >
      <header className={styles.breakdownTitleBar}>
        <h3 id={titleId}>{title}</h3>
      </header>
      {scrollable ? <div className={styles.breakdownScroll}>{body}</div> : body}
    </section>
  );
}
