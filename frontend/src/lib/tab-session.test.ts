import {afterEach, expect, it, vi} from "vitest";

afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

it("uses a new scope instead of inheriting a tab's copied sessionStorage", async () => {
  vi.resetModules();
  const old="a".repeat(32);
  sessionStorage.setItem("attentive-session-tab",old);
  const requested:string[]=[];
  const request=vi.fn(async (name:string, _options:unknown, callback:(lock:object|null)=>Promise<void>) => {
    requested.push(name);
    // The original tab owns the copied scope; a new one must be allocated.
    void callback(name.endsWith(old)?null:{});
  });
  vi.stubGlobal("navigator",{locks:{request}});
  const {sessionTab}=await import("./tab-session");
  const id=await sessionTab();
  expect(id).toMatch(/^[a-f0-9]{32}$/);
  expect(id).not.toBe(old);
  expect(await sessionTab()).toBe(id);
  expect(sessionStorage.getItem("attentive-session-tab")).toBe(id);
  expect(requested).toHaveLength(2);
  window.dispatchEvent(new Event("pagehide"));
});

it("retains the same scope after a reload when the old page released its lock", async () => {
  vi.resetModules();
  const existing="b".repeat(32);
  sessionStorage.setItem("attentive-session-tab",existing);
  vi.stubGlobal("navigator",{locks:{request:vi.fn(async (_name:string,_options:unknown,callback:(lock:object)=>Promise<void>)=>{void callback({});})}});
  const {sessionTab}=await import("./tab-session");
  expect(await sessionTab()).toBe(existing);
  window.dispatchEvent(new Event("pagehide"));
});
