"use client";

import { CalendarDays, CheckCircle2, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatMonth, formatWeekdayShort, type Locale } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import type { Catalog } from "@/lib/types";
import styles from "./AdminPortal.module.css";

type Totals = { Sessions: number; Attended: number; NoShows: number; Cancellations: number; NoShowRate: number };
type Report = { totals: Totals; byService: Record<string, Totals>; byPlace: Record<string, Totals> };
type DayPoint = { date: string; count: number };

const radius = 68;
const circumference = 2 * Math.PI * radius;

function countLabel(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value);
}

function shareLabel(value: number, total: number, locale: string) {
  const percent = total > 0 ? (value / total) * 100 : 0;
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(percent)}%`;
}

export function AdminCharts({ days, report, catalog, month }: { days: DayPoint[] | null; report: Report | null; catalog: Catalog; month: string }) {
  const t = useTranslations("adminPortal");
  const locale = useAppLocale();
  const monthLabel = formatMonth(month, locale);
  const totalBookings = report ? report.totals.Sessions + report.totals.Cancellations : null;
  const confirmed = report ? Math.max(0, report.totals.Sessions - report.totals.Attended - report.totals.NoShows) : null;
  const metrics = [
    { key: "total", label: t("chartTotalBookings"), value: totalBookings, Icon: CalendarDays },
    { key: "attended", label: t("chartStatus.attended"), value: report?.totals.Attended ?? null, Icon: CheckCircle2 },
    { key: "noShows", label: t("chartStatus.noShows"), value: report?.totals.NoShows ?? null, Icon: UserRound },
    { key: "cancelled", label: t("chartStatus.cancelled"), value: report?.totals.Cancellations ?? null, Icon: X },
  ];
  const serviceRows = report
    ? Object.entries(report.byService)
        .map(([id, totals]) => ({ label: catalog.services.find((service) => service.id === id)?.name ?? id, value: totals.Sessions }))
        .filter((row) => row.value > 0)
    : [];
  const placeRows = report
    ? Object.entries(report.byPlace)
        .map(([id, totals]) => ({ label: id === "online" ? t("online") : catalog.locations.find((location) => location.id === id)?.name ?? id, value: totals.Sessions }))
        .filter((row) => row.value > 0)
    : [];

  return (
    <section className={styles.chartSection} aria-labelledby="dashboard-insights-title">
      <header className={styles.chartSectionHeading}>
        <div>
          <p className={styles.eyebrow}>{t("insightsEyebrow")}</p>
          <h2 id="dashboard-insights-title">{t("insightsTitle")}</h2>
          <p>{t("insightsBody", { month: monthLabel })}</p>
        </div>
        <span className={styles.chartPeriod}><CalendarDays size={15} />{monthLabel}</span>
      </header>

      <div className={styles.chartGrid}>
        <section className={styles.chartPanel} aria-labelledby="bookings-trend-title">
          <header>
            <div><h3 id="bookings-trend-title">{t("chartTrend")}</h3><p>{t("chartTrendBody")}</p></div>
          </header>
          {days ? <TrendChart days={days} locale={locale} title={t("chartTrend")} /> : <p className={styles.chartLoading}>{t("chartLoading")}</p>}
        </section>

        <section className={styles.chartPanel} aria-labelledby="session-outcomes-title">
          <header>
            <div><h3 id="session-outcomes-title">{t("chartOutcomes")}</h3><p>{t("chartOutcomesBody", { month: monthLabel })}</p></div>
          </header>
          {report && totalBookings !== null
            ? <OutcomeChart totals={report.totals} confirmed={confirmed ?? 0} total={totalBookings} locale={locale} />
            : <p className={styles.chartLoading}>{t("chartLoading")}</p>}
        </section>

        <HorizontalChart title={t("chartServices")} description={t("chartServicesBody", { month: monthLabel })} rows={serviceRows} total={report?.totals.Sessions ?? null} loading={!report} locale={locale} />
        <HorizontalChart title={t("chartLocations")} description={t("chartLocationsBody", { month: monthLabel })} rows={placeRows} total={report?.totals.Sessions ?? null} loading={!report} locale={locale} />
      </div>

      <div className={styles.insightStats}>
        {metrics.map(({ key, label, value, Icon }) => (
          <article key={key} data-tone={key} className={styles.insightStat}>
            <span className={styles.insightStatIcon}><Icon size={21} /></span>
            <div className={styles.insightStatCopy}>
              <span>{label}</span>
              <strong>{value === null ? t("loadingValue") : countLabel(value, locale)}</strong>
              {key !== "total" && value !== null && totalBookings !== null && <small>{t("chartShare", { pct: shareLabel(value, totalBookings, locale) })}</small>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function TrendChart({ days, locale, title }: { days: DayPoint[]; locale: Locale; title: string }) {
  const t = useTranslations("adminPortal");
  const highest = Math.max(0, ...days.map((day) => day.count));
  const axisMax = Math.max(4, Math.ceil(highest / 4) * 4);
  const ticks = [axisMax, axisMax * 0.75, axisMax * 0.5, axisMax * 0.25, 0];
  const plotTop = 24;
  const plotBottom = 184;
  const plotHeight = plotBottom - plotTop;
  const firstCenter = 88;
  const step = 68;
  const barWidth = 30;

  return (
    <svg
      className={styles.trendSvg}
      viewBox="0 0 560 238"
      role="img"
      aria-label={`${title}: ${days.map((day) => `${formatWeekdayShort(`${day.date}T05:00:00Z`, locale)} ${day.count}`).join(", ")}`}
    >
      {ticks.map((tick) => {
        const y = plotBottom - (tick / axisMax) * plotHeight;
        return (
          <g key={tick}>
            <line className={styles.trendGridLine} x1="50" x2="548" y1={y} y2={y} />
            <text className={styles.trendAxisText} x="39" y={y + 4} textAnchor="end">{countLabel(tick, locale)}</text>
          </g>
        );
      })}
      {days.map((day, index) => {
        const center = firstCenter + index * step;
        const height = highest ? (day.count / axisMax) * plotHeight : 0;
        const y = plotBottom - height;
        const isPeak = highest > 0 && day.count === highest;
        return (
          <g key={day.date}>
            {height > 0 && <rect className={styles.trendBar} data-peak={isPeak || undefined} x={center - barWidth / 2} y={y} width={barWidth} height={height} rx="7" />}
            {day.count > 0 && <text className={styles.trendValue} x={center} y={Math.max(15, y - 8)} textAnchor="middle">{countLabel(day.count, locale)}</text>}
            <text className={styles.trendDay} x={center} y="218" textAnchor="middle">{formatWeekdayShort(`${day.date}T05:00:00Z`, locale)}</text>
          </g>
        );
      })}
    </svg>
  );
}

function OutcomeChart({ totals, confirmed, total, locale }: { totals: Totals; confirmed: number; total: number; locale: string }) {
  const t = useTranslations("adminPortal");
  const items = [
    { key: "attended", label: t("chartStatus.attended"), value: totals.Attended, className: styles.outcomeAttended },
    { key: "noShows", label: t("chartStatus.noShows"), value: totals.NoShows, className: styles.outcomeNoShow },
    { key: "cancelled", label: t("chartStatus.cancelled"), value: totals.Cancellations, className: styles.outcomeCancelled },
    { key: "confirmed", label: t("chartStatus.confirmed"), value: confirmed, className: styles.outcomeConfirmed },
  ];
  let offset = 0;
  const segments = items.map((item) => {
    const length = total > 0 ? (item.value / total) * circumference : 0;
    const segment = { ...item, length, offset };
    offset += length;
    return segment;
  });

  return (
    <div className={styles.outcomeContent}>
      <svg className={styles.donut} viewBox="0 0 200 200" role="img" aria-label={`${t("chartOutcomes")}: ${items.map((item) => `${item.label} ${item.value} (${shareLabel(item.value, total, locale)})`).join(", ")}`}>
        <circle className={styles.donutTrack} cx="100" cy="100" r={radius} fill="none" strokeWidth="24" />
        {total > 0 && segments.filter((segment) => segment.value > 0).map((segment) => (
          <circle
            key={segment.key}
            className={segment.className}
            cx="100" cy="100" r={radius} fill="none" strokeWidth="24"
            strokeDasharray={`${segment.length} ${circumference - segment.length}`}
            strokeDashoffset={-segment.offset}
            transform="rotate(-90 100 100)"
          />
        ))}
        <text className={styles.donutValue} x="100" y="97" textAnchor="middle">{countLabel(total, locale)}</text>
        <text className={styles.donutLabel} x="100" y="119" textAnchor="middle">{t("chartTotalBookings")}</text>
      </svg>
      <ul className={styles.chartLegend}>
        {items.map((item) => (
          <li key={item.key} data-empty={item.value === 0 ? "true" : undefined}>
            <span className={item.className} aria-hidden="true" />
            <span>{item.label}</span>
            <strong>{countLabel(item.value, locale)}</strong>
            <small>{shareLabel(item.value, total, locale)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HorizontalChart({ title, description, rows, total, loading, locale }: { title: string; description: string; rows: { label: string; value: number }[]; total: number | null; loading: boolean; locale: string }) {
  const t = useTranslations("adminPortal");
  const maximum = Math.max(1, ...rows.map((row) => row.value));

  return (
    <section className={styles.chartPanel}>
      <header><div><h3>{title}</h3><p>{description}</p></div></header>
      {loading ? <p className={styles.chartLoading}>{t("chartLoading")}</p> : rows.length ? (
        <div className={styles.horizontalChart} role="img" aria-label={`${title}: ${rows.map((row) => `${row.label} ${row.value} (${shareLabel(row.value, total ?? 0, locale)})`).join(", ")}`}>
          {[...rows].sort((a, b) => b.value - a.value).map((row) => (
            <div className={styles.horizontalRow} key={row.label}>
              <span title={row.label}>{row.label}</span>
              <div className={styles.horizontalTrack}><i style={{ width: `${(row.value / maximum) * 100}%` }} /></div>
              <strong>{countLabel(row.value, locale)}</strong>
              <small>{shareLabel(row.value, total ?? 0, locale)}</small>
            </div>
          ))}
        </div>
      ) : <p className={styles.chartLoading}>{t("chartNoData")}</p>}
    </section>
  );
}
