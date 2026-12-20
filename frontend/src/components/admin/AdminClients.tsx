"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowUpRight,
  Mail,
  Phone,
  Plus,
  Pencil,
  Trash2,
  Search,
  Users,
  X,
  Archive,
  RotateCcw,
  Eye,
} from "lucide-react";
import { api, errorCode } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { Field } from "@/components/ui/Field";
import { formatDate } from "@/lib/time";
import { useAppLocale } from "@/lib/i18n";
import { adminHref, useAdminBranch } from "./AdminBranch";
import portalStyles from "./AdminPortal.module.css";
import formStyles from "./Admin.module.css";
import {contactPhoneNumber} from "@/components/ui/PhoneNumberInput";
import styles from "./AdminClients.module.css";
import {useSession} from "@/components/shell/Session";
import {ClientAccountStatus} from "./ClientAccountStatus";

type ClientRecord = {
  id: string;
  name: string;
  phone: string;
  email: string;
  followUpOptIn: boolean;
  unsubscribed: boolean;
  hasAccount: boolean;
  accountStatus?: string;
  createdAt: string;
  lastSessionAt?: string | null;
  lastStatus: string;
  hasUpcoming: boolean;
};

type Activity = "new" | "active" | "inactive" | "at_risk";

function whatsappHref(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return digits ? `https://wa.me/${digits}` : "";
}

function clientActivity(c: ClientRecord, followUpDays: number): Activity {
  if (c.hasUpcoming) return "active";
  if (!c.lastSessionAt) return "new";
  if (c.lastStatus === "no_show") return "at_risk";
  const last = new Date(c.lastSessionAt).getTime();
  const windowMs = followUpDays * 86_400_000;
  if (Date.now() - last <= windowMs) return "active";
  return "inactive";
}

export function AdminClients() {
  const t = useTranslations("adminPortal");
  const ta = useTranslations("auth");
  const errors = useTranslations("errors");
  const locale = useAppLocale();
  const params = useSearchParams();
  const branch = useAdminBranch();
  const [query, setQuery] = useState(() => params.get("search") ?? "");
  const [debounced, setDebounced] = useState(query);
  const [editor, setEditor] = useState<ClientRecord | "create" | null>(null);
  const [archiving, setArchiving] = useState<ClientRecord | null>(null);
  const [showArchived, setShowArchived] = useState(()=>params.get("archived")==="1");
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    const next = params.get("search") ?? "";
    queueMicrotask(() => setQuery(next));
  }, [params]);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query), 200);
    return () => window.clearTimeout(id);
  }, [query]);

  const settings = useApi<{ followUpDays: number }>("/api/admin/settings");
  const followUpDays = settings.data?.followUpDays ?? 60;
  const directoryUrl = `/api/admin/client-directory${showArchived ? "/archived" : ""}?${new URLSearchParams({ q: debounced })}`;
  const result = useApi<{ clients: ClientRecord[] }>(directoryUrl);
  const clients = result.data?.clients ?? [];

  return (
    <div className={portalStyles.stack}>
      <header className={portalStyles.pageHeading}>
        <div>
          <p className={portalStyles.eyebrow}>{t("operations")}</p>
          <h1>{t("clients")}</h1>
          <p>{t("clientsBody")}</p>
        </div>
        <span className={portalStyles.total}>{clients.length}</span>
      </header>

      <div className={portalStyles.panel}>
        <div className={portalStyles.directoryToolbar}>
          <div className={styles.toolbarStart}>
            <label className={portalStyles.search}>
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={t("searchClients")}
                placeholder={t("searchClients")}
              />
            </label>
            <span className={styles.branchLabel}>{t("sharedClients")}</span>
          </div>
          <div className={styles.toolbarEnd}>
            <button
              type="button"
              className="button-quiet"
              aria-pressed={showArchived}
              onClick={() => setShowArchived((value) => !value)}
            >
              <Archive size={15} aria-hidden="true" />
              {t(showArchived ? "activeClients" : "archivedClients")}
            </button>
            {!showArchived && (
              <button type="button" className="button-quiet" onClick={() => setPreviewOpen(true)}>
                <Eye size={15} aria-hidden="true" />
                {t("previewFollowUpEmail")}
              </button>
            )}
            {!showArchived && (
              <button type="button" className="button" onClick={() => setEditor("create")}>
                <Plus size={16} aria-hidden="true" />
                {t("addClient")}
              </button>
            )}
          </div>
        </div>

        <p role="status" className={formStyles.notice}>
          {notice}
        </p>

        {result.error && (
          <p role="alert">
            {errors(result.error)}
          </p>
        )}

        <p className={portalStyles.directoryNote}>
          {showArchived ? t("archivedClientsNote") : t("sharedClientsNote")}
        </p>

        {result.data && clients.length === 0 ? (
          <div className={portalStyles.empty}>
            {showArchived ? <Archive size={28} strokeWidth={1.6} aria-hidden="true" /> : <Users size={28} strokeWidth={1.6} aria-hidden="true" />}
            <h3>{t(showArchived ? "noArchivedClients" : "noResults")}</h3>
            <p>{t(showArchived ? "archivedClientsNote" : "tryFilters")}</p>
          </div>
        ) : (
          <div className={portalStyles.tableWrap} role="region" tabIndex={0} aria-label={t("clients")}>
            <table className={`${portalStyles.table} ${styles.directoryTable}`}>
              <thead>
                <tr>
                  <th scope="col">{t("client")}</th>
                  {!showArchived && <th scope="col">{t("clientStatus")}</th>}
                  <th scope="col">{ta("email")}</th>
                  <th scope="col">{ta("phone")}</th>
                  {!showArchived && <th scope="col">{t("lastVisit")}</th>}
                  {!showArchived && <th scope="col">{t("followUpStatus")}</th>}
                  {showArchived ? (
                    <th scope="col">{t("restoreClient")}</th>
                  ) : (
                    <th scope="col" className={styles.actionsColumn}>
                      <div className={`${styles.actionsGrid} ${styles.actionsHeader}`} aria-label={t("actions")}>
                        <span>{t("newBooking")}</span>
                        <span>{t("editClient")}</span>
                        <span>{t("archiveClient")}</span>
                      </div>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => {
                  const activity = clientActivity(c, followUpDays);
                  const wa = whatsappHref(c.phone);
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className={portalStyles.person}>
                          <span aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span>
                          <strong>{c.name}</strong>
                        </div>
                        <ClientAccountStatus client={c}/>
                      </td>
                      {!showArchived && (
                        <td>
                          <span className={styles.statusBadge} data-status={activity}>
                            {t(`clientStatus_${activity}`)}
                          </span>
                        </td>
                      )}
                      <td>
                        {c.email ? (
                          <a className={styles.contactLink} href={`mailto:${c.email}`}>
                            <Mail size={13} aria-hidden="true" />
                            <span>{c.email}</span>
                          </a>
                        ) : (
                          <span className={styles.mutedSmall}>{t("noEmail")}</span>
                        )}
                      </td>
                      <td>
                        {c.phone && wa ? (
                          <a
                            className={styles.contactLink}
                            href={wa}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Phone size={13} aria-hidden="true" />
                            <span>{c.phone}</span>
                          </a>
                        ) : c.phone ? (
                          <span>{c.phone}</span>
                        ) : (
                          <span className={styles.mutedSmall}>{t("noPhone")}</span>
                        )}
                      </td>
                      {!showArchived && (
                        <>
                          <td>
                            {c.lastSessionAt ? (
                              formatDate(c.lastSessionAt, locale)
                            ) : (
                              <span className={styles.mutedSmall}>{t("neverVisited")}</span>
                            )}
                          </td>
                          <td>
                            <span
                              className={styles.statusBadge}
                              data-status={c.unsubscribed ? "inactive" : "active"}
                            >
                              {t(c.unsubscribed ? "followUpStatusInactive" : "followUpStatusActive")}
                            </span>
                          </td>
                        </>
                      )}
                      {showArchived ? (
                        <td className={styles.restoreCell}>
                          <button
                            type="button"
                            className="button-quiet"
                            disabled={restoringId === c.id}
                            onClick={async () => {
                              setRestoringId(c.id);
                              try {
                                await api.post(`/api/admin/clients/${c.id}/restore`);
                                setNotice(t("clientRestored"));
                                result.reload();
                              } catch (e) {
                                window.alert(errors(errorCode(e)));
                              } finally {
                                setRestoringId(null);
                              }
                            }}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            {t("restoreClient")}
                          </button>
                        </td>
                      ) : (
                        <td className={styles.actionsColumn}>
                          <div className={`${styles.actionsGrid} ${styles.rowActions}`}>
                            <Link
                              className={portalStyles.tableLink}
                              href={(() => {
                                const base = adminHref("/admin/new", branch);
                                const sep = base.includes("?") ? "&" : "?";
                                return `${base}${sep}clientId=${encodeURIComponent(c.id)}`;
                              })()}
                            >
                              {t("newBooking")}
                              <ArrowUpRight size={14} aria-hidden="true" />
                            </Link>
                            <button type="button" className={`button-quiet ${styles.compactAction}`} onClick={() => setEditor(c)} aria-label={t("editClient")}>
                              <Pencil size={14} aria-hidden="true" />
                              {t("editClient")}
                            </button>
                            <button
                              type="button"
                              className={`button-quiet ${styles.compactAction}`}
                              onClick={() => setArchiving(c)}
                              aria-label={t("archiveClient")}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              {t("archiveClient")}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editor && (
        <ClientFormDialog
          client={editor === "create" ? null : editor}
          onClose={() => setEditor(null)}
          onSaved={(msg) => {
            setEditor(null);
            setNotice(msg);
            result.reload();
          }}
        />
      )}
      {previewOpen && (
        <FollowUpPreviewDialog locale={locale} onClose={() => setPreviewOpen(false)} />
      )}
      {archiving && (
        <ArchiveDialog
          client={archiving}
          onClose={() => setArchiving(null)}
          onArchived={() => {
            setArchiving(null);
            setNotice(t("clientArchived"));
            result.reload();
          }}
        />
      )}
    </div>
  );
}

function ClientFormDialog({
  client,
  onClose,
  onSaved,
}: {
  client: ClientRecord | null;
  onClose: () => void;
  onSaved: (notice: string) => void;
}) {
  const t = useTranslations("adminPortal");
  const ta = useTranslations("auth");
  const tc = useTranslations("common");
  const errors = useTranslations("errors");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = "admin-client-form-title";
  const [name, setName] = useState(client?.name ?? "");
  const [phone, setPhone] = useState(client?.phone ?? "");
  const [email, setEmail] = useState(client?.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (client) {
        const res = await api.put<{ emailPending?: boolean }>(`/api/admin/clients/${client.id}`, {
          name,
          phone: contactPhoneNumber(phone),
          email,
        });
        onSaved(res.emailPending ? t("clientSavedEmailPending") : t("clientSaved"));
      } else {
        await api.post<{ id: string }>("/api/admin/clients", { name, phone: contactPhoneNumber(phone), email });
        onSaved(t("clientCreated"));
      }
    } catch (e) {
      setError(errorCode(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className={styles.modal}
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <form
        className={styles.modalForm}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className={styles.modalHead}>
          <h2 id={titleId}>{client ? t("editClientTitle") : t("addClientTitle")}</h2>
          <button type="button" className="button-quiet" onClick={onClose} aria-label={tc("close")}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <Field label={ta("name")} value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" />
        <Field label={ta("phone")} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="off" />
        <Field label={ta("email")} value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="off" />
        {client && (
          <p className={styles.mutedSmall}>{t("emailChangeHint")}</p>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {errors(error)}
          </p>
        )}
        <div className={styles.modalActions}>
          <button type="button" className="button-quiet" disabled={busy} onClick={onClose}>
            {tc("close")}
          </button>
          <button className="button" disabled={busy} aria-busy={busy}>
            {tc("save")}
          </button>
        </div>
      </form>
    </dialog>
  );
}

const FOLLOW_UP_FALLBACK = {
  en: {
    subject: "We would love to hear from you",
    body:
      "Hello {{.FirstName}},\n\nI hope you are doing well. It has been a while since your last session with Attentive.\n\nWe would like to ask whether you would like to continue receiving occasional check-in emails about our services, or unsubscribe from these messages.\n\nYou do not need to book a session to answer — please choose an option below.",
  },
  id: {
    subject: "Kami ingin mendengar kabar Anda",
    body:
      "Halo {{.FirstName}},\n\nSemoga Anda dalam keadaan baik. Sudah cukup lama sejak sesi terakhir Anda bersama Attentive.\n\nKami ingin menanyakan apakah Anda ingin tetap menerima email tindak lanjut sesekali tentang layanan kami, atau berhenti berlangganan.\n\nAnda tidak perlu membuat booking untuk menjawab — silakan pilih salah satu opsi di bawah.",
  },
} as const;

function FollowUpPreviewDialog({ locale, onClose }: { locale: string; onClose: () => void }) {
  const {me}=useSession();const canEdit=me?.superAdmin===true;
  const t = useTranslations("adminPortal");
  const tc = useTranslations("common");
  const errors = useTranslations("errors");
  const dialog = useRef<HTMLDialogElement>(null);
  const templateLoadedOnce = useRef(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [initialLoading, setInitialLoading] = useState(true);
  const [localeBusy, setLocaleBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [preview, setPreview] = useState<{ subject: string; text: string; html?: string } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [localePick, setLocalePick] = useState<"en" | "id">(locale === "en" ? "en" : "id");

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const switching = templateLoadedOnce.current;
    queueMicrotask(() => {
      if (cancelled) return;
      if (switching) {
        setLocaleBusy(true);
        setPreviewBusy(true);
      } else {
        setInitialLoading(true);
      }
      setLoadError("");
      setSaveError("");
    });
    void api
      .get<{ subject: string; body: string }>(`/api/admin/follow-up-email-template?locale=${localePick}`)
      .then((data) => {
        if (!cancelled) {
          templateLoadedOnce.current = true;
          setSubject(data.subject);
          setBody(data.body);
          setInitialLoading(false);
          setLocaleBusy(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          templateLoadedOnce.current = true;
          const fallback = FOLLOW_UP_FALLBACK[localePick];
          setSubject(fallback.subject);
          setBody(fallback.body);
          setLoadError("");
          setInitialLoading(false);
          setLocaleBusy(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [localePick]);

  useEffect(() => {
    if (initialLoading || localeBusy || loadError || !subject.trim() || !body.trim()) {
      queueMicrotask(() => {
        if (initialLoading) setPreview(null);
      });
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setPreviewBusy(true);
    });
    const handle = window.setTimeout(() => {
      void api
        .post<{ subject: string; text: string; html?: string }>("/api/admin/follow-up-email-preview", {
          locale: localePick,
          subject,
          body,
        })
        .then((data) => {
          if (!cancelled) setPreview(data);
        })
        .catch(() => {
          if (!cancelled) setPreview(null);
        })
        .finally(() => {
          if (!cancelled) setPreviewBusy(false);
        });
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [body, initialLoading, loadError, localeBusy, localePick, subject]);

  const pickLocale = (next: "en" | "id") => {
    if (next === localePick || busy || initialLoading || localeBusy) return;
    setLocalePick(next);
  };

  const editorLocked = busy || localeBusy || !canEdit;
  const previewDimmed = previewBusy || localeBusy;

  const save = async () => {
    if (busy || initialLoading || localeBusy || !canEdit) return;
    setBusy(true);
    setSaveError("");
    try {
      await api.put("/api/admin/follow-up-email-template", {
        locale: localePick,
        subject,
        body,
      });
      onClose();
    } catch (e) {
      setSaveError(errorCode(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} className={`${styles.modal} ${styles.modalWide}`} aria-labelledby="follow-up-preview-title" onCancel={onClose}>
      <form
        className={styles.modalForm}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className={styles.modalHead}>
          <h2 id="follow-up-preview-title">{t("previewFollowUpTitle")}</h2>
          <button type="button" className="button-quiet" onClick={onClose} aria-label={tc("close")}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <p className={styles.mutedSmall}>{t("previewFollowUpNote")}</p>
        <div
          className={`${styles.previewLocale} ${localeBusy ? styles.previewLocaleBusy : ""}`}
          role="group"
          aria-label={t("previewFollowUpLocaleGroup")}
        >
          <button
            type="button"
            className={styles.localeOption}
            disabled={busy || localeBusy || initialLoading}
            aria-pressed={localePick === "id"}
            onClick={() => pickLocale("id")}
          >
            {t("previewFollowUpLocaleId")}
          </button>
          <button
            type="button"
            className={styles.localeOption}
            disabled={busy || localeBusy || initialLoading}
            aria-pressed={localePick === "en"}
            onClick={() => pickLocale("en")}
          >
            {t("previewFollowUpLocaleEn")}
          </button>
        </div>
        {loadError && (
          <p role="alert" className={styles.error}>
            {errors(loadError)}
          </p>
        )}
        {initialLoading && !loadError && <p className={styles.mutedSmall}>{t("previewFollowUpLoading")}</p>}
        {!initialLoading && !loadError && (
          <div
            className={`${styles.templateLayout} ${localeBusy ? styles.templateLayoutBusy : ""}`}
            aria-busy={localeBusy}
          >
            <div className={styles.templateSubject}>
              <Field
                label={t("previewFollowUpSubject")}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                autoComplete="off"
                disabled={editorLocked}
              />
            </div>
            <aside className={styles.templatePreview} aria-labelledby="follow-up-live-preview-title" aria-busy={previewDimmed}>
              <div className={styles.templatePreviewHead}>
                <h3 id="follow-up-live-preview-title" className={styles.previewSectionTitle}>
                  {t("previewFollowUpLiveTitle")}
                </h3>
                <p className={styles.previewSampleNote}>{t("previewFollowUpSampleNote")}</p>
              </div>
              <div className={styles.templatePreviewBody}>
                {previewBusy && !preview && (
                  <p className={styles.mutedSmall}>{t("previewFollowUpPreviewLoading")}</p>
                )}
                {preview && (
                  <div className={`${styles.previewContent} ${previewDimmed ? styles.previewContentDimmed : ""}`}>
                    <p className={styles.previewSubjectLine}>
                      <strong>{t("previewFollowUpSubject")}:</strong> {preview.subject}
                    </p>
                    {preview.html ? (
                      <iframe
                        title={t("previewFollowUpLiveTitle")}
                        className={styles.previewEmailFrame}
                        sandbox=""
                        srcDoc={preview.html}
                      />
                    ) : (
                      <pre className={styles.previewBody}>{preview.text}</pre>
                    )}
                  </div>
                )}
                {previewDimmed && preview && (
                  <p className={styles.previewBusyBadge} aria-live="polite">
                    {t("previewFollowUpPreviewLoading")}
                  </p>
                )}
              </div>
            </aside>
            <div className={styles.templateEditorBody}>
              <label className="field">
                <span>{t("previewFollowUpBody")}</span>
                <textarea
                  className={styles.templateBody}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={14}
                  required
                  spellCheck={false}
                  disabled={editorLocked}
                />
              </label>
              <p className={styles.mutedSmall}>{t("previewFollowUpPlaceholders")}</p>
            </div>
          </div>
        )}
        {saveError && (
          <p role="alert" className={styles.error}>
            {errors(saveError)}
          </p>
        )}
        <div className={styles.modalActions}>
          <button type="button" className="button-quiet" disabled={busy} onClick={onClose}>
            {tc("close")}
          </button>
          {canEdit&&<button type="submit" className="button" disabled={busy || initialLoading || localeBusy || !!loadError} aria-busy={busy}>
            {tc("save")}
          </button>}
        </div>
      </form>
    </dialog>
  );
}

function ArchiveDialog({
  client,
  onClose,
  onArchived,
}: {
  client: ClientRecord;
  onClose: () => void;
  onArchived: () => void;
}) {
  const t = useTranslations("adminPortal");
  const tc = useTranslations("common");
  const errors = useTranslations("errors");
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    cancel.current?.focus();
    return () => el?.close();
  }, []);

  return (
    <dialog ref={dialog} className={styles.confirmDialog} aria-labelledby="archive-client-title" onCancel={onClose}>
      <h3 id="archive-client-title">{t("archiveClientTitle")}</h3>
      <p>{t("archiveClientBody")}</p>
      <strong>{client.name}</strong>
      {error && (
        <p role="alert" className={styles.error}>
          {errors(error)}
        </p>
      )}
      <div className={styles.modalActions}>
        <button ref={cancel} type="button" className="button-quiet" disabled={busy} onClick={onClose}>
          {tc("close")}
        </button>
        <button
          type="button"
          className="button-danger"
          disabled={busy}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              await api.post(`/api/admin/clients/${client.id}/archive`);
              onArchived();
            } catch (e) {
              setError(errorCode(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("archiveClientConfirm")}
        </button>
      </div>
    </dialog>
  );
}
