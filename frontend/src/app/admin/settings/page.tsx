import { getTranslations } from "next-intl/server";
import {AdminMessageLog} from "@/components/admin/AdminMessageLog";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { RequireRole } from "@/components/shell/RequireRole";
import styles from "@/components/admin/SettingsForm.module.css";

export default async function Page() {
  const portal=await getTranslations("adminPortal");
  const t = await getTranslations("admin");
  return (
    <div className={styles.page}>
      <header className={styles.heading}><h1>{t("settingsTitle")}</h1><p>{portal("globalSettingsNote")}</p></header>
      <RequireRole role="admin">
        <SettingsForm /><AdminMessageLog/>
      </RequireRole>
    </div>
  );
}
