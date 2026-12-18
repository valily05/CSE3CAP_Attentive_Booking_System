"use client";

import Link from "next/link";
import Image from "next/image";
import { useTranslations } from "next-intl";
import styles from "./SignInPrompt.module.css";

type Section = "bookings" | "history";

export function SignInPrompt({ section, returnTo }: { section: Section; returnTo: string }) {
  const bookings = useTranslations("bookings");
  const history = useTranslations("history");
  const nav = useTranslations("nav");
  const copy = section === "bookings" ? bookings : history;

  return (
    <section className={styles.prompt} aria-labelledby={`${section}-sign-in-title`}>
      <Image className={styles.illustration} src={section === "bookings" ? "/brand/booking-calendar-selected.png" : "/brand/session-history-selected.png"} alt="" aria-hidden="true" width={1536} height={1024} unoptimized />
      <h2 id={`${section}-sign-in-title`}>{copy("guestTitle")}</h2>
      <p>{copy("guestBody")}</p>
      <Link className={styles.signIn} href={`/signin?next=${returnTo}`}><span>{nav("signIn")}</span><span aria-hidden="true">→</span></Link>
    </section>
  );
}
