"use client";
import {useTranslations} from "next-intl";
import styles from "./AdminPortal.module.css";
export function AdminAssistant(){const t=useTranslations("adminPortal");return <div className={styles.stack}><header className={styles.pageHeading}><div><p className={styles.eyebrow}>{t("system")}</p><h1>{t("chatbot")}</h1></div></header></div>}
