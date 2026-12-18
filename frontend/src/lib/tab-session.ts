// Only a cookie selector lives in sessionStorage. Session tokens remain HttpOnly.
const storageKey = "attentive-session-tab";
let current: Promise<string> | undefined;

function newId() {
  return crypto.randomUUID().replaceAll("-", "");
}

function remember(id: string) {
  try { sessionStorage.setItem(storageKey, id); } catch { /* In-memory isolation still works. */ }
  return id;
}

async function claimTab(): Promise<string> {
  // Fail closed on older browsers: a reload requires signing in again rather
  // than risking inheritance of a duplicated tab's sessionStorage.
  if (!navigator.locks) return remember(newId());
  let candidate = "";
  try { candidate = sessionStorage.getItem(storageKey) ?? ""; } catch { /* Use a fresh ID. */ }
  if (!/^[a-f0-9]{32}$/.test(candidate)) candidate = newId();
  const claim = (id: string): Promise<string> => new Promise((resolve, reject) => {
    void navigator.locks.request(`attentive-tab-${id}`, {ifAvailable: true}, async lock => {
      if (!lock) { resolve(claim(newId())); return; }
      resolve(remember(id));
      await new Promise<void>(release => window.addEventListener("pagehide", () => release(), {once: true}));
    }).catch(reject);
  });
  return claim(candidate);
}

export function sessionTab(): Promise<string> {
  return current ??= claimTab();
}

if (typeof window !== "undefined") {
  window.addEventListener("pageshow", event => {
    if (event.persisted) current = undefined;
  });
}
