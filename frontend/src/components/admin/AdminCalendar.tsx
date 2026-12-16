"use client";
import { UrgentBadge } from "@/components/urgent/UrgentBadge";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { errorCode } from "@/lib/api";
import {
  addDays,
  addMonths,
  dateKey,
  daysInMonth,
  formatDate,
  formatMonth,
  formatTime,
  formatWeekdayShort,
  minutesIntoDay,
  weekStart,
  wibISO,
} from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import { useApi } from "@/lib/useApi";
import type { Booking } from "@/lib/types";
import {useAdminBranch,branchLocation} from "./AdminBranch";
import { useDirectory } from "./useDirectory";
import {CalendarActions} from "./CalendarActions";
import { AdminWaitingBooking } from "./AdminWaitingBooking";
import { AdminBookingDetailPanel, bookingNeedsMarking } from "./AdminBookingDetailDialog";
import styles from "./AdminCalendar.module.css";

const noon = (k: string) => `${k}T05:00:00Z`;
const PX = 1.1; // pixels per minute
type Act = (fn: () => Promise<unknown>) => Promise<void>;
type Hours = { weekday: number; start: string; end: string; mode: "online" | "in_person"; locationId?: string };
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Fit the grid to what is on it: at least 08:00-18:00 WIB. */
function range(list: Booking[], hours: Hours[]): [number, number] {
  let start = 8 * 60;
  let end = 18 * 60;
  for (const b of list) {
    start = Math.min(start, Math.floor(minutesIntoDay(b.start) / 60) * 60);
    end = Math.max(end, Math.ceil((minutesIntoDay(b.end) || minutesIntoDay(b.start) + 60) / 60) * 60);
  }
  for (const h of hours) {
    start = Math.min(start, Math.floor(toMin(h.start) / 60) * 60);
    end = Math.max(end, Math.ceil(toMin(h.end) / 60) * 60);
  }
  return [start, Math.min(end, 24 * 60)];
}

/** The admin's main screen (G09-9): a psychologist's week with their working hours, or everyone's day. */
export function AdminCalendar({ now = new Date() }: { now?: Date }) {
  const t = useTranslations();
  const locale = useAppLocale();
  const searchParams = useSearchParams();
  const router=useRouter();
  const requestedDate = searchParams.get("date");
  const requestedBooking = searchParams.get("booking");
  const requestedPsych=searchParams.get("psychologist");
  const { catalog, psychologists } = useDirectory();
  const [view, setView] = useState<"week" | "day">(() => requestedDate ? "day" : "week");
  const [from, setFrom] = useState(() => requestedDate || weekStart(dateKey(now)));
  const [chosenPsych, setPsych] = useState(requestedPsych??"");
  const [previousPsych,setPreviousPsych]=useState(requestedPsych);
  if(previousPsych!==requestedPsych){setPreviousPsych(requestedPsych);setPsych(requestedPsych??"")}
  const branch=useAdminBranch();
  const [place, setPlace] = useState(branchLocation(branch));
  const [previousBranch,setPreviousBranch]=useState(branch);
  if(previousBranch!==branch){setPreviousBranch(branch);setPlace(branchLocation(branch));if(!requestedPsych)setPsych("")}
  const [selectedId, setSelectedId] = useState<string | null>(requestedBooking);
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [actionError, setError] = useState<string | null>(null);
  // Reset only the route-driven fields, keeping psychologist and location choices.
  const [previousDate, setPreviousDate] = useState(requestedDate);
  const [previousBooking, setPreviousBooking] = useState(requestedBooking);
  if (previousDate !== requestedDate) {
    setPreviousDate(requestedDate);
    if (requestedDate) { setView("day"); setFrom(requestedDate); setSelectedId(null); }
  }
  if (previousBooking !== requestedBooking) {
    setPreviousBooking(requestedBooking);
    if (requestedBooking) setSelectedId(requestedBooking);
  }
  const branchPsychologists=psychologists.filter(p=>branch==="all"||p.locationIds.includes(branch));
  const psych = chosenPsych || branchPsychologists[0]?.id || "";
  const span = view === "week" ? 7 : 1;

  let url: string | null = null;
  if (view === "day" || psych) {
    const q = new URLSearchParams({ from, to: addDays(from, span - 1) });
    if (chosenPsych||view === "week") q.set("psychologist", chosenPsych||psych);
    if (place) q.set("location", place);
    url = `/api/admin/bookings?${q}`;
  }
  const res = useApi<{ bookings: Booking[] }>(url);
  const hoursRes = useApi<{ hours: Hours[] }>(view === "week" && psych ? `/api/admin/psychologists/${psych}/hours` : null);
  const list = res.data?.bookings ?? null;
  const error = actionError ?? res.error ?? null;
  const selected = list?.find((b) => b.id === selectedId) ?? null;

  const act: Act = async (fn) => {
    try {
      await fn();
      setError(null);
      res.reload();
    } catch (e) {
      setError(errorCode(e));
    }
  };

  const needsMarking = (b: Booking) => bookingNeedsMarking(b, now);
  const statusText = (b: Booking) => (needsMarking(b) ? t("admin.needsMarking") : t(`bookings.status.${b.status}`));
  const label = (b: Booking) => t("admin.blockLabel", { time: formatTime(b.start, locale), client: b.clientName, status: statusText(b) });
  const psychName = psychologists.find((p) => p.id === psych)?.name ?? "";
  const title =
    view === "day"
      ? formatDate(noon(from), locale)
      : `${formatDate(noon(from), locale)} – ${formatDate(noon(addDays(from, 6)), locale)}${psychName ? `, ${psychName}` : ""}`;

  const jump = (k: string) => {
    setFrom(view === "week" ? weekStart(k) : k);
    setSelectedId(null);
  };

  return (
    <div className={styles.layout}>
      <aside className={styles.side}>
        <MiniMonth from={from} span={span} today={dateKey(now)} onPick={jump} />
        <div role="group" aria-labelledby="psych-list" className={styles.sideCard} data-list="" data-hidden={view === "day" || undefined}>
          <h2 id="psych-list" className={styles.sideTitle}>
            {t("admin.psychologist")}
          </h2>
          <div className={styles.psychList}>
          {branchPsychologists.map((p) => (
            <button
              key={p.id}
              type="button"
              className={styles.psych}
              aria-pressed={p.id === psych}
              onClick={() => {
                setPsych(p.id);
                setSelectedId(null);
              }}
            >
              {p.name}
            </button>
          ))}
          </div>
        </div>
      </aside>

      <section className={styles.main} aria-labelledby="cal-title">
        <div className={styles.toolbar}>
          {view==="day"&&chosenPsych&&<span className={styles.psychFilter}>{psychologists.find(p=>p.id===chosenPsych)?.name??list?.find(b=>b.psychologistId===chosenPsych)?.psychologistName??t("admin.psychologist")}<button type="button" aria-label={t("knowledge.clearPsychologistFilter")} onClick={()=>{setPsych("");const next=new URLSearchParams(searchParams.toString());next.delete("psychologist");router.replace("/admin/schedules?"+next.toString())}}>×</button></span>}
          <button type="button" className="button-quiet" onClick={() => jump(dateKey(now))}>
            {t("psy.today")}
          </button>
          <button type="button" className="button-quiet" aria-label={view === "week" ? t("admin.prevWeek") : t("admin.prevDay")} onClick={() => setFrom(addDays(from, -span))}>
            ‹
          </button>
          <button type="button" className="button-quiet" aria-label={view === "week" ? t("admin.nextWeek") : t("admin.nextDay")} onClick={() => setFrom(addDays(from, span))}>
            ›
          </button>
          <h2 id="cal-title" className={styles.title}>
            {title}
            {list && <span>{t("admin.sessionsCount", { count: list.filter((b) => b.status !== "cancelled").length })}</span>}
          </h2>
          <label className={styles.place}>
            <span className="visually-hidden">{t("admin.location")}</span>
            <select disabled={branch!=="all"} value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">{t("admin.allPlaces")}</option>
              <option value="online">{t("admin.online")}</option>
              {catalog.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <CalendarActions psychologistId={psych} onRefresh={()=>{res.reload();hoursRes.reload()}}/>
          <button type="button" className="button-quiet" onClick={() => setWaitingOpen(true)}>
            {t("adminPortal.bookFromWaiting")}
          </button>
          <div className={styles.segmented} role="group" aria-label={t("admin.view")}>
            {(["day", "week"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => {
                  setView(v);
                  setSelectedId(null);
                  setFrom(v === "week" ? weekStart(from) : weekStart(from) === weekStart(dateKey(now)) ? dateKey(now) : from);
                }}
              >
                {t(`psy.${v}`)}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p role="alert" className={styles.error}>
            {t(`errors.${error}`)}
          </p>
        )}

        {list === null ? (
          <div className={styles.skeleton} aria-hidden="true" />
        ) : view === "week" ? (
          <>
            <WeekGrid from={from} list={list} hours={(hoursRes.data?.hours ?? []).filter(h=>branch==="all"||h.locationId===branch)} now={now} label={label} needsMarking={needsMarking} selectedId={selectedId} onSelect={setSelectedId} />
            <div className={styles.legend} aria-label={t("admin.key")}>
              <div className={styles.legendGroup}>
                <span className={styles.legendTitle}>{t("admin.keyAvailability")}</span>
                <span className={styles.key} data-key="working">{t("admin.keyWorking")}</span>
                <span className={styles.key} data-key="off">{t("admin.keyOff")}</span>
              </div>
              <div className={styles.legendGroup}>
                <span className={styles.legendTitle}>{t("admin.keySessions")}</span>
                <span className={styles.key} data-key="confirmed">{t("bookings.status.confirmed")}</span>
                <span className={styles.key} data-key="needs">{t("admin.needsMarking")}</span>
                <span className={styles.key} data-key="attended">{t("bookings.status.attended")}</span>
                <span className={styles.key} data-key="no_show">{t("bookings.status.no_show")}</span>
                <span className={styles.key} data-key="cancelled">{t("bookings.status.cancelled")}</span>
              </div>
            </div>
          </>
        ) : list.length === 0 ? (
          <p className={styles.muted}>{t("admin.empty")}</p>
        ) : (
          <DayGrid list={list} now={now} day={from} label={label} needsMarking={needsMarking} selectedId={selectedId} onSelect={setSelectedId} />
        )}
      </section>

      {selected && <AdminBookingDetailPanel b={selected} now={now} act={act} onClose={() => setSelectedId(null)} />}
      <AdminWaitingBooking
        open={waitingOpen}
        onClose={() => setWaitingOpen(false)}
        defaultPsychId={psych}
        onBooked={() => res.reload()}
      />
    </div>
  );
}

function MiniMonth({ from, span, today, onPick }: { from: string; span: number; today: string; onPick: (k: string) => void }) {
  const t = useTranslations();
  const locale = useAppLocale();
  const [month, setMonth] = useState(from.slice(0, 7));
  const start = weekStart(`${month}-01`);
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const cells: string[] = [];
  for (let k = start; k <= last || cells.length % 7 !== 0; k = addDays(k, 1)) cells.push(k);
  const end = addDays(from, span - 1);
  return (
    <div className={styles.sideCard}>
      <div className={styles.miniHead}>
        <span className={styles.sideTitle}>{formatMonth(month, locale)}</span>
        <span>
          <button type="button" className={styles.miniNav} aria-label={t("band.prevMonth")} onClick={() => setMonth(addMonths(month, -1))}>
            ‹
          </button>
          <button type="button" className={styles.miniNav} aria-label={t("band.nextMonth")} onClick={() => setMonth(addMonths(month, 1))}>
            ›
          </button>
        </span>
      </div>
      <div className={styles.mini}>
        {cells.slice(0, 7).map((k) => (
          <span key={`h${k}`} className={styles.miniWeekday} aria-hidden="true">
            {formatWeekdayShort(noon(k), locale).slice(0, 1)}
          </span>
        ))}
        {cells.map((k) => (
          <button
            key={k}
            type="button"
            className={styles.miniDay}
            data-outside={!k.startsWith(month) || undefined}
            data-in-range={(k >= from && k <= end) || undefined}
            data-today={k === today || undefined}
            aria-label={formatDate(noon(k), locale)}
            onClick={() => onPick(k)}
          >
            {Number(k.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

type GridProps = {
  list: Booking[];
  now: Date;
  label: (b: Booking) => string;
  needsMarking: (b: Booking) => boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

function Block({ b, top, height, label, needs, selected, onSelect }: { b: Booking; top: number; height: number; label: string; needs: boolean; selected: boolean; onSelect: () => void }) {
  const locale = useAppLocale();
  return (
    <button
      type="button"
      className={styles.block}
      data-status={needs ? "needs" : b.status}
      aria-pressed={selected}
      aria-label={label}
      style={{ top, height }}
      onClick={onSelect}
    >
      <span className={styles.blockTime}>{formatTime(b.start, locale)}</span>
      <span className={styles.blockName}>{b.clientName}</span><span className={styles.blockBranch}>{b.branchName}</span>
      <UrgentBadge urgent={b.isUrgent} />
    </button>
  );
}

function WeekGrid({ from, list, hours, now, label, needsMarking, selectedId, onSelect }: GridProps & { from: string; hours: Hours[] }) {
  const t = useTranslations();
  const locale = useAppLocale();
  const [start, end] = range(list, hours);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const ticks = Array.from({ length: (end - start) / 60 + 1 }, (_, i) => start / 60 + i);
  const today = dateKey(now);
  const nowMin = minutesIntoDay(now);
  return (
    <div className={styles.week}>
      <div className={styles.corner} />
      {days.map((d) => (
        <div key={`h${d}`} className={styles.dayHead} aria-hidden="true">
          <span>{formatWeekdayShort(noon(d), locale)}</span>
          <strong data-today={d === today || undefined}>{Number(d.slice(8))}</strong>
        </div>
      ))}
      <div className={styles.axis} style={{ height: (end - start) * PX }} aria-hidden="true">
        {ticks.map((h) => (
          <span key={h} style={{ top: (h * 60 - start) * PX }}>
            {formatTime(wibISO(from, `${String(h).padStart(2, "0")}:00`), locale)}
          </span>
        ))}
      </div>
      {days.map((d) => {
        const weekday = new Date(`${d}T00:00:00Z`).getUTCDay();
        const work = hours.filter((h) => h.weekday === weekday);
        return (
          <section key={d} aria-label={formatDate(noon(d), locale)} className={styles.dayCol} style={{ height: (end - start) * PX }}>
            {work.map((w) => (
              <span key={w.start} className={styles.work} data-mode={w.mode} style={{ top: (toMin(w.start) - start) * PX, height: (toMin(w.end) - toMin(w.start)) * PX }}>
                <span className="visually-hidden">
                  {t("admin.working", { from: w.start, to: w.end, where: w.mode === "online" ? t("admin.workOnline") : t("admin.workInPerson") })}
                </span>
              </span>
            ))}
            {ticks.map((h) => (
              <i key={h} className={styles.hourLine} style={{ top: (h * 60 - start) * PX }} />
            ))}
            {d === today && nowMin >= start && nowMin <= end && <i className={styles.nowLine} style={{ top: (nowMin - start) * PX }} />}
            {list
              .filter((b) => dateKey(b.start) === d)
              .map((b) => {
                const s = Math.max(minutesIntoDay(b.start), start);
                const e = Math.min(minutesIntoDay(b.end) || s + 60, end);
                return (
                  <Block
                    key={b.id}
                    b={b}
                    top={(s - start) * PX + 2}
                    height={Math.max(30, (e - s) * PX - 4)}
                    label={label(b)}
                    needs={needsMarking(b)}
                    selected={b.id === selectedId}
                    onSelect={() => onSelect(b.id)}
                  />
                );
              })}
          </section>
        );
      })}
    </div>
  );
}

function DayGrid({ list, now, day, label, needsMarking, selectedId, onSelect }: GridProps & { day: string }) {
  const locale = useAppLocale();
  const [start, end] = range(list, []);
  const columns = new Map<string, Booking[]>();
  for (const b of [...list].sort((a, z) => a.psychologistName.localeCompare(z.psychologistName))) {
    columns.set(b.psychologistName, [...(columns.get(b.psychologistName) ?? []), b]);
  }
  const ticks = Array.from({ length: (end - start) / 60 + 1 }, (_, i) => start / 60 + i);
  const nowMin = minutesIntoDay(now);
  const showNow = dateKey(now) === day && nowMin >= start && nowMin <= end;
  return (
    <div className={styles.dayGrid} style={{ ["--cols" as string]: columns.size }}>
      <div className={styles.corner} />
      {[...columns.keys()].map((name) => (
        <div key={`h${name}`} className={styles.dayHead} aria-hidden="true">
          <strong>{name}</strong>
        </div>
      ))}
      <div className={styles.axis} style={{ height: (end - start) * PX }} aria-hidden="true">
        {ticks.map((h) => (
          <span key={h} style={{ top: (h * 60 - start) * PX }}>
            {formatTime(wibISO(day, `${String(h).padStart(2, "0")}:00`), locale)}
          </span>
        ))}
      </div>
      {[...columns].map(([name, items]) => (
        <section key={name} aria-label={name} className={styles.dayCol} style={{ height: (end - start) * PX }}>
          {ticks.map((h) => (
            <i key={h} className={styles.hourLine} style={{ top: (h * 60 - start) * PX }} />
          ))}
          {showNow && <i className={styles.nowLine} style={{ top: (nowMin - start) * PX }} />}
          {items.map((b) => {
            const s = Math.max(minutesIntoDay(b.start), start);
            const e = Math.min(minutesIntoDay(b.end) || s + 60, end);
            return (
              <Block
                key={b.id}
                b={b}
                top={(s - start) * PX + 2}
                height={Math.max(30, (e - s) * PX - 4)}
                label={label(b)}
                needs={needsMarking(b)}
                selected={b.id === selectedId}
                onSelect={() => onSelect(b.id)}
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}

