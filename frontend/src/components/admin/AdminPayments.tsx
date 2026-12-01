"use client";

import { useTranslations } from "next-intl";
import styles from "./AdminPortal.module.css";

export function AdminPayments() {
  const t = useTranslations("adminPortal");

  return (
    <div className={styles.stack}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>{t("operations")}</p>
          <h1>{t("payments")}</h1>
        </div>
      </header>
    </div>
  );
}
