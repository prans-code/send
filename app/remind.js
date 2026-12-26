// The optional reminder: one notification on the days Send's plan has you climbing, at an hour you pick.
// The server (schema.sql, `nudges`) knows this phone's notification address, the hour, the time zone and the next climbing days.
// Each time the plan changes, the days are sent again; with Send unopened for a week it runs out of days and goes quiet.
export const KEY = 'send.nudge';   // { h, ep, days, at } on this phone only
export const HOURS = [7, 8, 9, 12, 15, 17, 18];
export const hourName = h => String(h).padStart(2, '0') + ':00';
const get = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, keep = v => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { } };
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// the days in the plan that are for climbing, today included until you have climbed
export const climbDays = plan => (plan?.days || []).filter(d => ['hard', 'volume', 'technique', 'gentle'].includes(d.type)).map(d => d.day);
export const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const onIphoneTab = () => /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
export const isOn = () => !!get()?.ep && can() && Notification.permission === 'granted';
export const hour = () => get()?.h ?? 9;

// Must start from a tap: iPhones only show the question then. api: { key, set, off } from sync.js
export async function switchOn(api, days, h) {
  const asked = Notification.requestPermission(), reg = await navigator.serviceWorker.ready;
  if (await asked !== 'granted') throw new Error('Notifications are not allowed for Send. You can allow them in your phone’s settings.');
  let sub = await reg.pushManager.getSubscription();
  const same = sub?.options?.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))) === btoa(String.fromCharCode(...bytes(api.key)));
  if (sub && !same) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(api.key) });
  await api.set(sub.endpoint, h, days); keep({ h, ep: sub.endpoint, days, at: Date.now() });
}
export async function switchOff(api) {
  const s = get(); if (!s) return; keep(null);
  try { if (api) await api.off(s.ep); } finally { const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription(); await sub?.unsubscribe(); }
}
// after the plan is redrawn: only talks to the server when the days changed, or every third day
let busy = false;
export async function keepUp(api, days) {
  const s = get(); if (busy || !api || !isOn() || (String(s.days) === String(days) && Date.now() - s.at < 3 * 864e5)) return;
  busy = true;
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) { keep(null); return; }   // switched off in the phone's settings
    if (sub.endpoint !== s.ep) await api.off(s.ep);
    await api.set(sub.endpoint, s.h, days); keep({ ...s, ep: sub.endpoint, days, at: Date.now() });
  } catch { /* tried again at the next change */ } finally { busy = false; }
}
