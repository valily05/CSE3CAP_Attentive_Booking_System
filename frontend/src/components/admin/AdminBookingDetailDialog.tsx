"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { UrgentBadge } from "@/components/urgent/UrgentBadge";
import { api, errorCode } from "@/lib/api";
import { formatDate, formatTime } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import type { Booking } from "@/lib/types";
import panelStyles from "./AdminCalendar.module.css";
import styles from "./AdminBookingDetailDialog.module.css";

export type BookingDetailAct = (fn: () => Promise<unknown>) => Promise<void>;

export function bookingNeedsMarking(b: Booking, now: Date) {
  return b.status === "confirmed" && new Date(b.start) <= now;
}

export function AdminBookingDetailContent({
  b,
  now = new Date(),
  act,
  onClose,
  showCloseLink = true,
  headClassName,
}: {
  b: Booking;
  now?: Date;
  act: BookingDetailAct;
  onClose: () => void;
  showCloseLink?: boolean;
  headClassName?: string;
}) {
  const t = useTranslations();
  const locale = useAppLocale();
  const [moveTo, setMoveTo] = useState("");
  const needsMarking = bookingNeedsMarking(b, now);
  const statusText = needsMarking ? t("admin.needsMarking") : t(`bookings.status.${b.status}`);
  const place = b.mode === "online" ? [t(`sessionType.${b.onlineChannel ?? "video"}`),b.branchName].filter(Boolean).join(" · ") : b.locationName;
  const started = new Date(b.start) <= now;

  return (
    <>
      <div className={[panelStyles.panelHead, headClassName].filter(Boolean).join(" ")}>
        <span className={panelStyles.code}>{b.code}</span>
        <span className={panelStyles.status} data-status={needsMarking ? "needs" : b.status}>
          {statusText}
        </span>
        <UrgentBadge urgent={b.isUrgent} />
      </div>
      <dl className={panelStyles.facts}>
        <dt>{t("admin.client")}</dt>
        <dd>{b.clientName}</dd>
        <dt>{t("admin.psychologist")}</dt>
        <dd>{b.psychologistName}</dd>
        <dt>{t("admin.service")}</dt>
        <dd>{b.serviceName}</dd>
        <dt>{t("admin.when")}</dt>
        <dd>
          {formatDate(b.start, locale)}, {formatTime(b.start, locale)}
        </dd>
        <dt>{t("admin.where")}</dt>
        <dd>{place}</dd>
      </dl>
      {b.status === "confirmed" && started && (
        <div className={panelStyles.actions}>
          <p className={panelStyles.muted}>{t("admin.didTheyCome")}</p>
          <button type="button" className="button" onClick={() => act(() => api.post(`/api/bookings/${b.id}/attendance`, { status: "attended" }))}>
            {t("psy.markAttended")}
          </button>
          <button type="button" className="button-quiet" onClick={() => act(() => api.post(`/api/bookings/${b.id}/attendance`, { status: "no_show" }))}>
            {t("psy.markNoShow")}
          </button>
        </div>
      )}
      {b.status === "confirmed" && (
        <div className={panelStyles.actions}>
          {!started && (
            <form
              className={panelStyles.move}
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                void act(() => api.post(`/api/bookings/${b.id}/reschedule`, { start: `${moveTo}:00+07:00` }));
              }}
            >
              <label className="field">
                <span>{t("admin.moveTo")}</span>
                <input type="datetime-local" value={moveTo} step={900} required onChange={(e) => setMoveTo(e.target.value)} />
              </label>
              <button className="button-quiet">{t("admin.move")}</button>
            </form>
          )}
          <button
            type="button"
            className={`button-quiet ${panelStyles.cancelSession}`}
            onClick={() => act(() => api.post(`/api/bookings/${b.id}/cancel`, {}))}
          >
            {t("bookings.cancel")}
          </button>
          <p className={panelStyles.muted}>{t("admin.ruleBreakNote")}</p>
        </div>
      )}
      {showCloseLink && (
        <button type="button" className={panelStyles.close} onClick={onClose}>
          {t("common.close")}
        </button>
      )}
    </>
  );
}

export function AdminBookingDetailPanel({
  b,
  now = new Date(),
  act,
  onClose,
}: {
  b: Booking;
  now?: Date;
  act: BookingDetailAct;
  onClose: () => void;
}) {
  return (
    <section aria-label={b.code} className={panelStyles.panel}>
      <AdminBookingDetailContent b={b} now={now} act={act} onClose={onClose} />
    </section>
  );
}

export function AdminBookingDetailDialog({
  open,
  booking,
  onClose,
  onUpdated,
  now = new Date(),
}: {
  open: boolean;
  booking: Booking | null;
  onClose: () => void;
  onUpdated?: () => void;
  now?: Date;
}) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  const [actionError, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!open || !booking) {
      el?.close();
      // Deferred so closing the dialog does not trigger a cascading render
      // inside the effect that React warns about.
      queueMicrotask(() => setError(null));
      return;
    }
    el?.showModal();
    return () => el?.close();
  }, [open, booking]);

  const act: BookingDetailAct = async (fn) => {
    try {
      await fn();
      setError(null);
      onUpdated?.();
      window.dispatchEvent(new Event("attentive:bookings-changed"));
    } catch (e) {
      setError(errorCode(e));
    }
  };

  if (!open || !booking) return null;

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label={booking.code}
      onCancel={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className={styles.inner}>
        <button type="button" className={styles.dismiss} onClick={onClose} aria-label={t("common.close")}>
          <X size={18} aria-hidden />
        </button>
        {actionError && (
          <p role="alert" className={panelStyles.error}>
            {t(`errors.${actionError}`)}
          </p>
        )}
        <AdminBookingDetailContent
          b={booking}
          now={now}
          act={act}
          onClose={onClose}
          showCloseLink={false}
          headClassName={styles.dialogPanelHead}
        />
      </div>
    </dialog>
  );
}

