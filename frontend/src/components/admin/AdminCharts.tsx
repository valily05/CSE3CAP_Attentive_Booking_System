"use client";

import {useState,type CSSProperties} from "react";
import { CalendarDays, CheckCircle2, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatMonth, formatWeekdayShort, type Locale } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import type { Catalog } from "@/lib/types";
import styles from "./AdminCharts.module.css";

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
  const [chart,setChart]=useState("trend");
  const chartOptions=[{key:"trend",label:t("chartTrend")},{key:"outcomes",label:t("chartOutcomes")},{key:"services",label:t("chartServices")},{key:"locations",label:t("chartLocations")}];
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

      <div className={styles.chartTabs} role="tablist" aria-label={t("insightsTitle")}>
        {chartOptions.map((option,index)=><button key={option.key} type="button" role="tab" id={`insight-tab-${option.key}`} aria-selected={chart===option.key} aria-controls="insight-chart-panel" tabIndex={chart===option.key?0:-1} onClick={()=>setChart(option.key)} onKeyDown={event=>{let next=index;if(event.key==="ArrowRight")next=(index+1)%chartOptions.length;else if(event.key==="ArrowLeft")next=(index+chartOptions.length-1)%chartOptions.length;else if(event.key==="Home")next=0;else if(event.key==="End")next=chartOptions.length-1;else return;event.preventDefault();setChart(chartOptions[next].key);document.getElementById(`insight-tab-${chartOptions[next].key}`)?.focus()}}>{option.label}</button>)}
      </div>
      <div className={styles.chartGrid} role="tabpanel" id="insight-chart-panel" aria-labelledby={`insight-tab-${chart}`} tabIndex={0}>
        {chart==="trend"&&<section className={styles.chartPanel} aria-labelledby="bookings-trend-title">
          <header>
            <div><h3 id="bookings-trend-title">{t("chartTrend")}</h3><p>{t("chartTrendBody")}</p></div>
          </header>
          <div className={styles.chartBody}>
            {days ? <TrendChart days={days} locale={locale} title={t("chartTrend")} /> : <p className={styles.chartLoading}>{t("chartLoading")}</p>}
          </div>
        </section>}

        {chart==="outcomes"&&<section className={styles.chartPanel} aria-labelledby="session-outcomes-title">
          <header>
            <div><h3 id="session-outcomes-title">{t("chartOutcomes")}</h3><p>{t("chartOutcomesBody", { month: monthLabel })}</p></div>
          </header>
          <div className={styles.chartBody}>
            {report && totalBookings !== null
              ? <OutcomeChart totals={report.totals} confirmed={confirmed ?? 0} total={totalBookings} locale={locale} />
              : <p className={styles.chartLoading}>{t("chartLoading")}</p>}
          </div>
        </section>}

        {chart==="services"&&<HorizontalChart title={t("chartServices")} description={t("chartServicesBody", { month: monthLabel })} rows={serviceRows} total={report?.totals.Sessions ?? null} loading={!report} locale={locale} />}
        {chart==="locations"&&<HorizontalChart title={t("chartLocations")} description={t("chartLocationsBody", { month: monthLabel })} rows={placeRows} total={report?.totals.Sessions ?? null} loading={!report} locale={locale} />}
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
  const highest = Math.max(0, ...days.map((day) => day.count));
  const axisMax = Math.max(4, Math.ceil(highest / 4) * 4);
  const ticks = [axisMax, axisMax * 0.75, axisMax * 0.5, axisMax * 0.25, 0];

  return (
    <div
      className={styles.trendChart}
      role="img"
      aria-label={`${title}: ${days.map((day) => `${formatWeekdayShort(`${day.date}T05:00:00Z`, locale)} ${day.count}`).join(", ")}`}
    >
      <div className={styles.trendAxis} aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick}>{countLabel(tick, locale)}</span>
        ))}
      </div>
      <div className={styles.trendPlot}>
        {ticks.map((tick) => (
          <i key={tick} className={styles.trendGridLine} style={{ "--tick": tick / axisMax } as CSSProperties} />
        ))}
        {days.map((day) => {
          const height = highest ? (day.count / axisMax) * 100 : 0;
          const isPeak = highest > 0 && day.count === highest;
          return (
            <div key={day.date} className={styles.trendColumn}>
              <span className={styles.trendValue} style={{bottom:`calc(${height}% + .35rem)`}}>{day.count > 0 ? countLabel(day.count, locale) : ""}</span>
              <span className={styles.trendTrack}>
                <i
                  className={styles.trendBar}
                  title={`${day.date}: ${countLabel(day.count, locale)}`}
                  data-peak={isPeak || undefined}
                  style={{ height: `${Math.max(height, day.count > 0 ? 2 : 0)}%` }}
                />
              </span>
              <span className={styles.trendDay}>{formatWeekdayShort(`${day.date}T05:00:00Z`, locale)}<small>{Number(day.date.slice(-2))}</small></span>
            </div>
          );
        })}
      </div>
    </div>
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
      <div className={styles.chartBody}>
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
      </div>
    </section>
  );
}
