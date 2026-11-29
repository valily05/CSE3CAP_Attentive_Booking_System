"use client";

import Link from "next/link";
import { CalendarDays, History } from "lucide-react";
import { useTranslations } from "next-intl";
import styles from "./SignInPrompt.module.css";

type Section = "bookings" | "history";

export function SignInPrompt({ section, returnTo }: { section: Section; returnTo: string }) {
  const bookings = useTranslations("bookings");
  const history = useTranslations("history");
  const nav = useTranslations("nav");
  const copy = section === "bookings" ? bookings : history;
  const Icon = section === "bookings" ? CalendarDays : History;

  return (
    <section className={styles.prompt} aria-labelledby={`${section}-sign-in-title`}>
      <span className={styles.icon}><Icon size={27} aria-hidden="true" /></span>
      <h2 id={`${section}-sign-in-title`}>{copy("guestTitle")}</h2>
      <p>{copy("guestBody")}</p>
      <Link className="button" href={`/signin?next=${returnTo}`}>{nav("signIn")}</Link>
    </section>
  );
}
