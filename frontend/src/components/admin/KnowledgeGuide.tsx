"use client";
import {useTranslations} from "next-intl";
import {ArrowUpRight} from "lucide-react";
import type {KnowledgeDestination} from "./knowledgeNavigation";
import {useDirectory} from "./useDirectory";
import styles from "./AdminAssistant.module.css";
export function KnowledgeGuide({destination}:{destination:KnowledgeDestination}){
 const {catalog}=useDirectory();
 const t=useTranslations("knowledge"),page=t("navigationPages."+destination.page);
 const branch=new URL(destination.href,"http://local").searchParams.get("branch");
 return <div className={styles.navigationGuide}><p>{t("guideIntro",{page})}</p><ol><li>{t("guideOpen",{page})}</li>{branch&&<li>{t("guideBranch",{branch:catalog.locations.find(item=>item.id===branch)?.name??branch[0].toUpperCase()+branch.slice(1)})}</li>}<li>{t("guideSteps."+destination.page)}</li></ol><a className={styles.recordLink} href={destination.href}>{t("navigationOpen")}<ArrowUpRight size={13}/></a></div>
}
