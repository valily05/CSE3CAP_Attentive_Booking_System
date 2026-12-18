"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, CalendarDays, CheckCircle2, Siren, UserRound } from "lucide-react";
import { useApi } from "@/lib/useApi";
import { addDays, todayKey, dateKey, formatDateWithYear, formatTime } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import type { Booking } from "@/lib/types";
import { useDirectory } from "./useDirectory";
import { useAdminBranch, branchLocation, adminHref } from "./AdminBranch";
import { AdminCharts } from "./AdminCharts";
import { AdminBookingDetailDialog } from "./AdminBookingDetailDialog";
import { AdminPriorityQueue } from "./AdminPriorityQueue";
import styles from "./AdminPortal.module.css";

type Request = { bookingCode: string; customerName: string; sessionType: string; status: string; workflow?: { submittedAt?: string }; submittedAt?: string; createdAt?: string };
type Totals = { Sessions: number; Attended: number; NoShows: number; Cancellations: number; NoShowRate: number };
type Report = { totals: Totals; byService: Record<string, Totals>; byPlace: Record<string, Totals> };

export function AdminOverview() {
  const t = useTranslations("adminPortal");
  const all = useTranslations();
  const locale = useAppLocale();
  const branch = useAdminBranch();
  const location = branchLocation(branch);
  const today = todayKey();
  const trendStart = addDays(today, -29);
  const monthStart = `${today.slice(0, 7)}-01`;
  const { psychologists, catalog } = useDirectory();
  const sessions = useApi<{ bookings: Booking[] }>(`/api/admin/bookings?${new URLSearchParams({ from: today, to: today, location })}`);
  const trend = useApi<{ bookings: Booking[] }>(`/api/admin/bookings?${new URLSearchParams({ from: trendStart, to: today, location })}`);
  const monthly = useApi<Report>(`/api/admin/reports?${new URLSearchParams({ period: "month", start: monthStart, location })}`);
  const urgent = useApi<{ requests: Request[]; counts?: Record<string, number> }>(`/api/admin/urgent-requests?${new URLSearchParams({ location, status: "PENDING" })}`);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useMemo(() => sessions.data?.bookings ?? [], [sessions.data]);
  const selectedBooking = useMemo(() => list.find((b) => b.id === selectedId) ?? null, [list, selectedId]);
  const pending = urgent.data?.requests ?? [];
  const trendBookings = trend.data?.bookings;
  const days = trendBookings
    ? Array.from({ length: 30 }, (_, index) => {
        const date = addDays(trendStart, index);
        const rows=trendBookings.filter(booking=>dateKey(booking.start)===date);
        const count=(status:string)=>rows.filter(b=>b.status===status).length;
        return { date,count:rows.length,confirmed:count("confirmed"),attended:count("attended"),noShows:count("no_show"),cancelled:count("cancelled"),other:rows.filter(b=>!["confirmed","attended","no_show","cancelled"].includes(b.status)).length };
      })
    : null;
  const stats = [
    { key: "todaySessions", value: sessions.data ? list.filter((booking) => ["confirmed", "attended", "no_show"].includes(booking.status)).length : null, Icon: CalendarDays },
    { key: "pendingUrgent", value: urgent.data ? urgent.data.counts?.PENDING ?? pending.length : null, Icon: Siren },
    { key: "availablePsychologists", value: psychologists.length, Icon: UserRound },
    { key: "completedToday", value: sessions.data ? list.filter((booking) => booking.status === "attended").length : null, Icon: CheckCircle2 },
  ];
  const error = sessions.error || urgent.error || trend.error || monthly.error;

  // Keep the board fresh while it sits open: refresh on focus and every 30s.
  const reloadSessions = sessions.reload, reloadUrgent = urgent.reload;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) { reloadSessions(); reloadUrgent(); } };
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [reloadSessions, reloadUrgent]);

  return (
    <div className={styles.stack}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>{t("dailyOverview")}</p>
          <h1>{t("welcome")}</h1>
          <p>{t("dashboardBody")}</p>
        </div>
        <span className={styles.date}><CalendarDays size={15} />{formatDateWithYear(`${today}T05:00:00Z`, locale)}</span>
      </header>

      <div className={styles.dashboardColumns}>
        <section className={styles.panel}>
          <header>
            <div><h2>{t("todaySchedule")}</h2><p>{t("todayScheduleBody")}</p></div>
            <Link href={adminHref("/admin/schedules", branch)}>{t("viewAll")}<ArrowUpRight size={15} /></Link>
          </header>
          {list.length ? (
            <ul className={styles.agenda}>
              {list.slice(0, 8).map((booking) => (
                <li key={booking.id}>
                  <button
                    type="button"
                    className={styles.agendaRow}
                    onClick={() => setSelectedId(booking.id)}
                    aria-label={t("openBooking", { code: booking.code })}
                  >
                    <time dateTime={booking.start}>{formatTime(booking.start, locale)}</time>
                    <div className={styles.agendaInfo}><strong>{booking.clientName}</strong><span>{booking.psychologistName}</span><small>{booking.serviceName} · {booking.mode==="online"?t("onlineSession"):t("onsiteSession")}{booking.branchName&&<> · {booking.branchName}</>}</small></div>
                    <div className={styles.agendaMeta}><span className={styles.status} data-status={booking.status}>{all(`bookings.status.${booking.status}`)}</span></div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className={styles.empty}>
              <CalendarDays size={28} /><h3>{t("noSessions")}</h3><p>{t("noSessionsBody")}</p>
              <Link className="button-quiet" href={adminHref("/admin/new", branch)}>{t("newBooking")}<ArrowUpRight size={15} /></Link>
            </div>
          )}
        </section>
        <AdminPriorityQueue />
      </div>

      <div className={styles.stats}>
        {stats.map(({ key, value, Icon }) => (
          <article key={key}>
            <div><span>{t(key)}</span><Icon size={19} /></div>
            <strong>{value === null ? t("loadingValue") : value}</strong>
          </article>
        ))}
      </div>

      {error && <p role="alert">{all(`errors.${error}`)}</p>}

      <AdminCharts days={days} report={monthly.data ?? null} catalog={catalog} month={monthStart.slice(0, 7)} />


      <Link className={styles.reportsShortcut} href={adminHref("/admin/reports", branch)}>
        <div><strong>{t("reportsShortcutTitle")}</strong><span>{t("reportsShortcutBody")}</span></div>
        <span>{t("openReports")}<ArrowUpRight size={16} /></span>
      </Link>

      <AdminBookingDetailDialog
        open={!!selectedBooking}
        booking={selectedBooking}
        onClose={() => setSelectedId(null)}
        onUpdated={() => {
          sessions.reload();
          trend.reload();
          monthly.reload();
        }}
      />
    </div>
  );
}
