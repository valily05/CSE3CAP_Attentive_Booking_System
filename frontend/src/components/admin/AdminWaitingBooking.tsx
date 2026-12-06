"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { api, errorCode } from "@/lib/api";
import { formatDate, wibISO } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import { useApi } from "@/lib/useApi";
import type { Created, Psychologist, SessionType } from "@/lib/types";
import { branchLocation, useAdminBranch } from "./AdminBranch";
import { useDirectory } from "./useDirectory";
import styles from "./AdminCalendar.module.css";

export type WaitingEntry = {
  id: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  psychologistId: string;
  psychologistName: string;
  serviceId: string;
  serviceName: string;
  date: string;
  dateEnd: string;
  periods: string[];
  sessionType: string;
  locationId: string;
  locationName: string;
};

function defaultStart(r: WaitingEntry): string {
  const period = r.periods[0] ?? "morning";
  const hm = period === "afternoon" ? "13:00" : period === "evening" ? "17:00" : "09:00";
  return wibISO(r.date, hm).slice(0, 16);
}

function channelValue(r: WaitingEntry): string {
  return r.sessionType === "in_person" ? `in_person:${r.locationId}` : `online:${r.sessionType}`;
}

function psychologistMatches(p: Psychologist, r: WaitingEntry): boolean {
  if (!p.serviceIds.includes(r.serviceId)) return false;
  if (r.sessionType === "in_person") {
    return p.sessionTypes.includes("in_person") && p.locationIds.includes(r.locationId);
  }
  return p.sessionTypes.includes(r.sessionType as SessionType);
}

export function AdminWaitingBooking({
  open,
  onClose,
  defaultPsychId,
  onBooked,
}: {
  open: boolean;
  onClose: () => void;
  defaultPsychId?: string;
  onBooked?: () => void;
}) {
  const t = useTranslations();
  const locale = useAppLocale();
  const branch = useAdminBranch();
  const { catalog, psychologists } = useDirectory();
  const list = useApi<{ items: WaitingEntry[] }>(
    open ? `/api/admin/waiting-list?location=${encodeURIComponent(branchLocation(branch))}` : null,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const [pick, setPick] = useState<WaitingEntry | null>(null);
  const [psychId, setPsychId] = useState("");
  const [start, setStart] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    if (!open) {
      el?.close();
      setPick(null);
      setNotice(null);
      setError(null);
      return;
    }
    el?.showModal();
    return () => el?.close();
  }, [open]);

  useEffect(() => {
    if (!pick) return;
    const eligible = psychologists.filter((p) => psychologistMatches(p, pick));
    const preferred = pick.psychologistId || defaultPsychId || "";
    const next = eligible.some((p) => p.id === preferred) ? preferred : eligible[0]?.id || "";
    setPsychId(next);
    setStart(defaultStart(pick));
  }, [pick, defaultPsychId, psychologists]);

  const channel = pick ? channelValue(pick) : "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pick || !psychId) return;
    const [mode, x] = channel.split(":");
    const body =
      mode === "online"
        ? {
            clientId: pick.clientId,
            waitingListId: pick.id,
            psychologistId: psychId,
            serviceId: pick.serviceId,
            mode,
            onlineChannel: x,
            start: `${start}:00+07:00`,
          }
        : {
            clientId: pick.clientId,
            waitingListId: pick.id,
            psychologistId: psychId,
            serviceId: pick.serviceId,
            mode,
            locationId: x,
            start: `${start}:00+07:00`,
          };
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<Created>("/api/bookings", body);
      setNotice(t("admin.booked", { code: r.code }));
      list.reload();
      onBooked?.();
      window.dispatchEvent(new Event("attentive:bookings-changed"));
    } catch (err) {
      setError(errorCode(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  const eligiblePsychs = pick ? psychologists.filter((p) => psychologistMatches(p, pick)) : [];

  const channelLabel =
    pick &&
    (pick.sessionType === "in_person"
      ? catalog.locations.find((l) => l.id === pick.locationId)?.name ?? pick.locationName
      : t(`sessionType.${pick.sessionType}`));

  return (
    <dialog
      ref={dialog}
      className={styles.waitingDialog}
      aria-labelledby="waiting-book-title"
      onCancel={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className={styles.waitingDialogInner}>
        <header className={styles.waitingHead}>
          <h2 id="waiting-book-title">{t("adminPortal.bookFromWaiting")}</h2>
          <button type="button" className="button-quiet" onClick={onClose} aria-label={t("waiting.close")}>
            {t("waiting.close")}
          </button>
        </header>

        {notice ? (
          <div className={styles.waitingDone}>
            <p role="status">{notice}</p>
            <button type="button" className="button" onClick={onClose}>
              {t("waiting.close")}
            </button>
          </div>
        ) : !pick ? (
          <>
            <p className={styles.muted}>{t("adminPortal.bookFromWaitingBody")}</p>
            {list.error && (
              <p role="alert" className={styles.error}>
                {t(`errors.${list.error}`)}
              </p>
            )}
            {!list.data && !list.error && <p>{t("common.loading")}</p>}
            <ul className={styles.waitingPickList}>
              {(list.data?.items ?? []).map((r) => (
                <li key={r.id}>
                  <button type="button" className={styles.waitingPick} onClick={() => setPick(r)}>
                    <strong>{r.clientName}</strong>
                    <span>{r.serviceName}</span>
                    <small>
                      {r.psychologistName || t("waiting.anyone")} ·{" "}
                      {formatDate(r.date + "T05:00:00Z", locale)}
                      {r.dateEnd !== r.date ? ` – ${formatDate(r.dateEnd + "T05:00:00Z", locale)}` : ""}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            {list.data && !list.data.items.length && <p className={styles.muted}>{t("adminPortal.waitingEmpty")}</p>}
          </>
        ) : (
          <form onSubmit={submit} className={styles.waitingForm}>
            <p className={styles.picked}>
              {pick.clientName}
              <br />
              <small>{[pick.clientPhone, pick.clientEmail].filter(Boolean).join(" · ")}</small>
            </p>
            <p className={styles.muted}>
              {pick.serviceName} · {pick.periods.map((p) => t(`band.${p}`)).join(", ")} · {channelLabel}
            </p>
            <button type="button" className="button-quiet" onClick={() => setPick(null)}>
              {t("adminPortal.pickAnotherWaiting")}
            </button>
            <label className="field">
              <span>{t("admin.psychologist")}</span>
              <select
                value={psychId}
                onChange={(e) => setPsychId(e.target.value)}
                required
                disabled={!!pick.psychologistId}
              >
                <option value="" />
                {eligiblePsychs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t("admin.start")}</span>
              <input type="datetime-local" value={start} step={900} required onChange={(e) => setStart(e.target.value)} />
            </label>
            <button className="button" type="submit" disabled={busy || !psychId}>
              {t("admin.book")}
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className={styles.error}>
            {t(`errors.${error}`)}
          </p>
        )}
      </div>
    </dialog>
  );
}
