// Only local, read-only dashboard destinations are permitted. No model-supplied URL is used.
export type KnowledgeDestination={page:string;href:string};
const destinations:[string,string,RegExp][]=[
 ["newBooking","/admin/new",/\b(new booking|booking form|pemesanan baru)\b/i],
 ["chatbot","/admin/chatbot",/\b(ai chatbot|chatbot page)\b/i],
 ["overview","/admin",/\b(dashboard|overview|beranda)\b/i],
 ["waiting_list","/admin/schedules#dashboard-waiting-title",/\b(waiting list|waitlist|daftar tunggu)\b/i],
 ["hours","/admin/hours",/\b(working hours|opening hours|jam kerja)\b/i],
 ["logs","/admin/logs",/\b(logs|activity log|audit)\b/i],
 ["clients","/admin/clients",/\b(clients?|customers?|klien|pelanggan)\b/i],
 ["schedules","/admin/schedules",/\b(schedules?|calendar|jadwal|kalender)\b/i],
 ["priority","/admin/urgent-requests",/\b(priority|urgent|prioritas)\b/i],
 ["psychologists","/admin/psychologists",/\b(psychologists?|psikolog)\b/i],
 ["reports","/admin/reports",/\b(reports?|analytics|laporan|analitik)\b/i],
 ["payments","/admin/payments",/\b(payments?|invoices?|pembayaran|tagihan)\b/i],
 ["history","/admin/history",/\b(history|riwayat)\b/i],
 ["settings","/admin/settings",/\b(settings|pengaturan)\b/i],
];
export function knowledgeDestination(question:string):KnowledgeDestination|null{
 const q=question.trim();
 const asksWhere=/^(?:please\s+)?(?:open|go to|take me to|navigate to|buka|arahkan|lihat halaman)\b/i.test(q)||/\b(?:how|where|bagaimana|di mana|dimana)\b.*\b(?:view|see|find|access|open|look|list|manage|edit|change|information|details|lihat|melihat|menemukan|daftar|akses)\b/i.test(q)||/\b(?:show|view|see|find)\b.*\b(?:all clients|client list|clients list|list of clients|clients page|reports page|calendar page)\b/i.test(q);
 const asksDirectory=/\b(?:give(?:\s+me)?|show|view|see|find|list|tampilkan|lihat)\b.*\b(?:psychologists?|psikolog)\b/i.test(q)||/^(?:please\s+)?(?:open|view|go to|take me to|navigate to|buka|arahkan)\b/i.test(q);
 if(!asksWhere&&!asksDirectory)return null;
 let matches=destinations.filter(([, ,pattern])=>pattern.test(q));if(matches.some(m=>m[0]==="hours"))matches=matches.filter(m=>m[0]!=="psychologists");if(matches.some(m=>m[0]==="waiting_list"))matches=matches.filter(m=>m[0]!=="schedules");if(matches.some(m=>m[0]==="schedules"))matches=matches.filter(m=>m[0]!=="psychologists");if(matches.length!==1)return null;
 const [page,href]=matches[0];
 const branches=[...new Set((q.match(/\b(?:jakarta|malang|bsd)\b/gi)??[]).map(v=>v.toLowerCase()))];
 if(branches.length>1)return null;
 const params=new URLSearchParams();if(page!=="clients"&&branches.length===1)params.set("branch",branches[0]);
 if(page==="psychologists"){const match=q.match(/\bpsychologists?\s+(.+)$/i);if(match){const name=match[1].replace(/\s+\b(?:at|in|from|di)\b.*$/i,"").trim();if(name&&!/^(at|in|from|all|list|branch|di)\b/i.test(name)&&!branches.includes(name.toLowerCase()))params.set("search",name)}}
 return {page,href:href.split("#")[0]+(params.size?"?"+params.toString():"")+(href.includes("#")?"#"+href.split("#")[1]:"")};
}
