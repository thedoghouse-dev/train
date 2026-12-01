import { api } from "./storage.js";

const prefKey = id => "rest-alerts:" + id;
const read = id => JSON.parse(localStorage.getItem(prefKey(id)) || "null");
let desired;
let retryAt = 0;
let revision = 0;

export function alertLabel(id) {
  return read(id) ? "Turn off phone alerts" : "Enable phone alerts";
}

export async function toggleAlerts(id) {
  const previous = read(id);
  if (previous) {
    await send(id, previous, 0);
    localStorage.removeItem(prefKey(id));
    desired = undefined;
    return "Phone alerts turned off.";
  }
  if (!("Notification" in window && "PushManager" in window && "serviceWorker" in navigator)) {
    throw new Error("Open Train from your Home Screen on iPhone, or use a browser that supports push notifications.");
  }
  if (await Notification.requestPermission() !== "granted") {
    throw new Error("Allow notifications for Train in your browser or phone settings.");
  }
  const { publicKey } = await api("rest-alerts");
  const registration = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const subscription = await registration.pushManager.getSubscription() ||
    await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const preference = { device: crypto.randomUUID(), endpoint: subscription.endpoint };
  await send(id, preference, 0);
  localStorage.setItem(prefKey(id), JSON.stringify(preference));
  desired = undefined;
  return "Phone alerts enabled on this device.";
}

async function send(id, preference, seconds) {
  revision = Math.max(Date.now() * 1000, revision + 1);
  await api("rest-alerts", "POST", { ...preference, seconds, revision }, id);
}

export async function cancelAlert(id) {
  const preference = read(id);
  if (preference) await send(id, preference, 0);
}

export function syncAlert(id, rest, notify) {
  if (!id) return;
  const tag = id + ":" + (rest?.endsAt || 0);
  if (desired === tag && Date.now() < retryAt) return;
  const preference = read(id);
  if (!preference) return;
  const retry = desired === tag;
  desired = tag;
  retryAt = Infinity;
  const seconds = Math.min(3600, Math.max(0, Math.ceil(((rest?.endsAt || 0) - Date.now()) / 1000)));
  send(id, preference, seconds).catch(() => {
    if (desired !== tag) return;
    retryAt = Date.now() + 5000;
    if (!retry) notify("Could not sync the phone alert. Check your connection.");
  });
}
