import {getTranslations} from "next-intl/server";
import {MyHistory} from "@/components/bookings/MyHistory";
import bookingStyles from "@/components/bookings/MyBookings.module.css";
import styles from "../page.module.css";
export default async function Page(){const t=await getTranslations();return <div className={styles.wide}><header className={bookingStyles.pageHeading}><div className={bookingStyles.pageHeadingCopy}><p>{t("bookingDetails.eyebrow")}</p><h1>{t("nav.myHistory")}</h1><span>{t("history.pageIntro")}</span></div></header><MyHistory/></div>;}
