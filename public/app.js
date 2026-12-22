import { api, saved, save, remove, pendingWorkouts, enqueueWorkout, saveJob, removeJob } from "./storage.js";
import { drainOutbox, isRetryable, sendWorkout, withWorkoutSync, workoutPayload, workoutSyncTag } from "./offline.js";
import { alertLabel, toggleAlerts, cancelAlert, syncAlert } from "./rest-alerts.js";
import * as views from "./views.js";
import { makeBackup, downloadBackup } from "./backup.js";
import { chartView } from "./charts.js";
import * as routines from "./routines.js";
import { diaryCalendar, spokenGallery, setupSpokenPhotos, spokenMealForm, setupSpeech, beverageForm, setupBeverage, setBeverageReference, mealTimeField, microRow, readMicroRows, microDetails, guidePackageCapture, packageReview, packagePictures, exerciseBurn, energyCards, setReference, reviewRow, reviewForm, updateReview, mealImage, ingredientRow, nutritionForm, nutritionView } from "./nutrition.js";
import { localToday, healthForm, measurementForm, measurementTrend, measurementView, weightHistoryView } from "./measurements.js";
import { recoveryForm, recoveryTrend, recoveryView } from "./recovery.js";

const root = document.querySelector("#app");
const notice = document.querySelector("#notice");
const color = matchMedia("(prefers-color-scheme: dark)");
let state;
let draft;
let outbox = [];
let finalizing = false;
let syncIssue;
let rest;
let restAudio;
let scheduledRest;
let beep;

function enableRestAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    restAudio ??= new Audio();
    if (restAudio.state !== "running") restAudio.resume().then(scheduleRestBeep).catch(() => {});
  } catch {
    // The visual timer also works on devices that block audio.
  }
}

function scheduleRestBeep() {
  if (scheduledRest === rest) return;
  if (beep) {
    beep.disconnect();
    beep.stop();
    beep = undefined;
  }
  scheduledRest = undefined;
  if (!rest || restAudio?.state !== "running") return;
  const delay = (rest.endsAt - Date.now()) / 1000;
  if (delay <= 0) return;
  const start = restAudio.currentTime + delay;
  const tone = restAudio.createOscillator();
  const gain = restAudio.createGain();
  tone.frequency.value = 880;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, start + 0.48);
  tone.connect(gain);
  gain.connect(restAudio.destination);
  tone.onended = () => {
    tone.disconnect();
    gain.disconnect();
    if (beep === tone) beep = undefined;
  };
  scheduledRest = rest;
  beep = tone;
  tone.start(start);
  tone.stop(start + 0.5);
}

let transport;
let dirty = false;
let editOnly = false;
let syncing = false;
let syncAgain = false;
let offline = !navigator.onLine;
let blocked;
let editors = {};
let register = false;
const privateRegistration = document.documentElement.dataset.registration === "private";
let setupToken = privateRegistration ? /^#setup\/([a-f0-9]{64})$/.exec(location.hash)?.[1] : undefined;
if (setupToken) history.replaceState(null, "", location.pathname + location.search);
let authError = "";
let installPrompt;
let saveTimer;
let retryTimer;
let noticeTimer;
let logoutPending = false;
const filters = { query: "", muscle: "", group: "", availability: "all" };
const chartSelections = new Map();
let muscleDays = 7;
let measurementSelection = { range: "90" };
const recoverySelection = { range: "90" };
const logRevisions = { favoriteIds: 0, measurements: 0, recovery: 0 };

const draftKey = () => "draft:" + state.account.id;
const stateKey = id => "workspace:" + id;
function route() {
  const [name, id] = location.hash.slice(1).split("/");
  if (name === "home" && id === "exercise-burn") return ["nutrition", id];
  const valid = ["home", "workout", "routines", "exercises", "exercise", "progress", "measurements", "nutrition", "recovery", "history", "sync", "settings"];
  return [valid.includes(name) ? name : "home", id];
}

function goto(path) {
  if (location.hash === "#" + path) render();
  else location.hash = path;
}

function toast(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.add("visible");
  noticeTimer = setTimeout(() => notice.classList.remove("visible"), 4300);
}

function applyTheme() {
  const theme = state?.settings.theme ?? "dark";
  const resolved = theme === "system" ? (color.matches ? "dark" : "light") : theme;
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]').content = resolved === "light" ? "#f1f2eb" : "#141613";
}

function status() {
  const queued = outbox.filter(job => !job.acknowledged);
  const attention = blocked || syncIssue || queued.some(job => job.issue);
  const label = root.querySelector("[data-sync]");
  if (label) {
    label.innerHTML = views.icon("wifi") + " " + (attention ? "Sync needs attention" : offline ? "Offline" : dirty || transport || syncing ? "Saving…" : "Synced");
    label.classList.toggle("warn", Boolean(offline || attention));
  }
  const link = root.querySelector("[data-queue-link]");
  if (link) {
    link.hidden = !queued.length;
    link.textContent = queued.length + " pending";
  }
  const measurementNotice = root.querySelector("[data-measurement-offline]");
  if (measurementNotice) measurementNotice.hidden = !offline;
}

function localHistory() {
  const pending = outbox.map(job => ({ ...job.workout, syncPending: !job.acknowledged, localCopy: true }));
  const ids = new Set(pending.map(workout => workout.id));
  return [...pending, ...state.workouts.filter(workout => !ids.has(workout.id))];
}

let dayRollover;
let swapPreferences;
function todaysSwaps() {
  const key = "lift-log-swaps:" + state.account.id;
  const day = new Date().toDateString();
  if (swapPreferences?.key !== key || swapPreferences.day !== day) {
    let choices = {};
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved?.day === day && saved.choices) choices = saved.choices;
    } catch {}
    swapPreferences = {key, day, choices};
  }
  return swapPreferences;
}

function render() {
  clearTimeout(dayRollover);
  scheduleRestBeep();
  applyTheme();
  if (!state) {
    root.innerHTML = views.authView(register, authError, offline, !privateRegistration || Boolean(setupToken));
    return;
  }
  if (route()[0] === "workout" && !draft) history.replaceState(null, "", "#routines");
  const [name, id] = route();
  const saved = history.state?.setHistory;
  const origin = saved?.accountId === state.account.id ? saved : null;
  if (name === "progress" && origin) muscleDays = origin.days;
  if (name === "home" || isEnergyPage()) {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    dayRollover = setTimeout(render, Math.max(0, midnight.getTime() - Date.now()));
  }
  const pages = {
    home: () => views.home(state, draft, localHistory(), todaysSwaps().choices, routines.favoriteKeys(state)),
    workout: () => views.workoutView({ ...state, workouts: localHistory() }, draft, editors, blocked, editOnly, routines.targetText, rest),
    exercises: () => views.exercisesView(state, filters),
    exercise: () => views.exerciseView(state, id, exerciseChart(id)),
    routines: () => routines.routinesView(state, id),
    progress: () => views.progress({ ...state, workouts: localHistory() }, muscleDays, origin ? new Date(origin.end) : undefined),
    nutrition: () => id === "energy" ? energyCards(state.nutrition, state.energy)
      : id === "exercise-burn" ? exerciseBurn(state.energy) : nutritionView(state.nutrition, id),
    measurements: () => id === "weight" ? weightHistoryView(state.measurements || []) : measurementView(state.measurements || [], measurementSelection, state.healthReadings || []),
    recovery: () => recoveryView(state, recoverySelection),
    history: () => views.history({ ...state, workouts: localHistory() }, id, draft, origin?.workout === id),
    sync: () => views.syncQueue(outbox, syncIssue, offline, syncing),
    settings: () => views.settings(state, Boolean(installPrompt), alertLabel(state.account.id))
  };
  const pendingUndos = root.querySelector("[data-home-removals]");
  const openBlocks = new Set([...root.querySelectorAll("[data-block-key][open]")].map(el => el.dataset.blockKey));
  root.innerHTML = views.layout({ state, route: name, draft, syncing: syncing || dirty || Boolean(transport), offline,
    blocked, page: pages[name](), canInstall: Boolean(installPrompt) });
  if (pendingUndos?.dataset.homeRemovals === String(state.account.id)) {
    const notices = root.querySelector("[data-home-removals]");
    if (notices && pendingUndos.childElementCount) {
      const favorites = routines.favoriteKeys(state);
      for (const notice of Array.from(pendingUndos.children)) {
        if (!favorites.has(notice.querySelector("button").dataset.id)) notices.append(notice);
      }
    }
  }
  if (name === "progress" && origin?.muscle) {
    const details = document.getElementById("muscle-details-" + origin.muscle);
    if (details) {
      const exercise = origin.exercise && details.content.querySelector(`[data-id="${CSS.escape(origin.exercise)}"]`);
      if (exercise) showSetHistory(exercise, details);
      else openDialog(views.h(details.dataset.title), details.innerHTML);
      const dialog = root.querySelector("dialog");
      if (origin.workout) {
        const dateLink = dialog.querySelector(`[data-workout="${CSS.escape(origin.workout)}"]`);
        if (dateLink && Number.isFinite(origin.dateOffset)) {
          dateLink.focus({preventScroll:true});
          const navHeight = dialog.querySelector(".muscle-dialog-nav").offsetHeight;
          const offset = Math.max(navHeight, Math.min(origin.dateOffset, dialog.clientHeight - dateLink.offsetHeight));
          dialog.scrollTop += dateLink.getBoundingClientRect().top - dialog.getBoundingClientRect().top - offset;
        } else dateLink?.focus();
      } else if (origin.focusExercise) dialog.querySelector(`[data-id="${CSS.escape(origin.focusExercise)}"]`)?.focus();
      if (origin.depth) {
        dialog.dataset.muscleDepth = origin.depth;
        dialog.addEventListener("cancel", event => { event.preventDefault(); history.back(); });
      } else dialog.addEventListener("close", clearSetHistoryOrigin, {once:true});
    }
  }
  for (const el of root.querySelectorAll("[data-block-key]")) el.open = openBlocks.has(el.dataset.blockKey);
  status();
  updateRest();
}

function exerciseChart(id) {
  if (!chartSelections.has(id)) chartSelections.set(id, { range: "90" });
  return chartView(state.progress?.[id] || {}, chartSelections.get(id));
}

function updateRest() {
  syncAlert(state?.account.id, rest, toast);
  scheduleRestBeep();
  const bar = root.querySelector("[data-rest-bar]");
  if (!bar) return;
  bar.hidden = !rest;
  if (!rest) return;
  const remaining = Math.max(0, Math.ceil((rest.endsAt - Date.now()) / 1000));
  const clock = bar.querySelector("[data-rest-clock]");
  const display = Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
  if (clock.textContent === display) return;
  clock.textContent = display;
  bar.querySelector("[data-rest-exercise]").textContent = rest.exercise;
  const label = bar.querySelector("[data-rest-label]");
  const labelText = remaining ? "Rest timer" : "Rest complete";
  if (label.textContent !== labelText) label.textContent = labelText;
  bar.querySelector("button").textContent = remaining ? "Skip" : "Dismiss";
  bar.classList.toggle("rest-complete", remaining === 0);
}

async function cacheState() {
  if (!state) return false;
  try {
    await save(stateKey(state.account.id), state);
    await save("account", state.account.id);
    return true;
  } catch {
    toast("Device storage is unavailable.");
    return false;
  }
}

let favoriteSync = Promise.resolve();

function paintFavorites() {
  const keys = routines.favoriteKeys(state);
  for (const button of root.querySelectorAll('[data-action="routine-favorite"]')) {
    const active = keys.has(button.dataset.id);
    button.setAttribute("aria-pressed", String(active));
    button.textContent = active ? "★" : "☆";
  }
}

function syncFavorites() {
  const account = state?.account.id;
  async function sync() {
    if (!account || state?.account.id !== account || !navigator.onLine) return;
    const before = routines.favoriteKeys(state);
    const changes = routines.pendingFavorites(state);
    for (const change of changes) {
      await api("favorites", "PUT", {id:change.id, starred:change.starred, legacy:!!change.legacy}, account);
    }
    const {favoriteIds} = await api("favorites", "GET", undefined, account);
    if (state?.account.id !== account) return;
    state.favoriteIds = favoriteIds;
    for (const change of changes) routines.acknowledgeFavorite(account, change);
    logRevisions.favoriteIds++;
    await cacheState();
    if (state?.account.id !== account) return;
    const after = routines.favoriteKeys(state);
    const [page, detail] = route();
    const changed = before.size !== after.size || [...before].some(key => !after.has(key));
    if (page === "routines" && detail) paintFavorites();
    else if (changed && (page === "routines" || page === "home") && !root.querySelector("dialog")) render();
  }
  favoriteSync = favoriteSync.catch(() => {}).then(() => navigator.locks
    ? navigator.locks.request("lift-log-favorites:" + account, sync) : sync());
  return favoriteSync;
}

async function init() {
  let cachedAccount;
  try {
    cachedAccount = await saved("account");
  } catch {
    // Online workout logging can still use the server.
  }
  try {
    state = await api("state");
    offline = false;
  } catch (error) {
    offline = isRetryable(error);
    if (offline && cachedAccount) {
      state = await saved(stateKey(cachedAccount));
    } else if (error.status !== 401) {
      authError = error.message;
    } else {
      await remove("account").catch(() => {});
      if (cachedAccount) await remove(stateKey(cachedAccount)).catch(() => {});
    }
  }
  if (state) {
    outbox = await pendingWorkouts(state.account.id);
    const local = await saved(draftKey()).catch(() => undefined);
    const serverDraft = unusedServerDraft();
    draft = local?.dirty || local?.transport || local?.editOnly || offline ? local?.draft || serverDraft : serverDraft;
    rest = draft && draft.status !== "completed" && local?.rest?.workoutId === draft.id ? local.rest : undefined;
    if (rest && !rest.entryId) {
      const entry = draft.exercises.findLast(item => item.name === rest.exercise && item.sets.length);
      rest = entry ? { ...rest, entryId: entry.id, setIndex: entry.sets.length - 1 } : undefined;
    }
    transport = local?.transport;
    dirty = Boolean(local?.dirty);
    editOnly = Boolean(local?.editOnly);
    if (draft && outbox.some(job => job.workout.id === draft.id)) {
      draft = unusedServerDraft();
      rest = transport = undefined;
      dirty = editOnly = false;
    }
    if (draft?.status === "completed" && !editOnly) await queueFinished(draft);
    if (outbox.some(job => !job.acknowledged && !job.issue)) requestBackgroundSync();
    if (offline && draft) toast("Opened your saved workout on this device.");
    if (!offline) {
      const cached = await cacheState();
      if (cached) await reconcileQueue();
    }
  } else {
    register = privateRegistration ? Boolean(setupToken) : !localStorage.getItem("lift-log-used");
  }
  render();
  if (!offline) {
    void flush();
    if (state && routines.pendingFavorites(state).length) void syncFavorites().catch(() => toast("Exercise favorites are waiting to sync."));
  }
}

function unusedServerDraft() {
  return structuredClone(state.workouts.find(workout => workout.status !== "completed" &&
    !outbox.some(job => job.workout.id === workout.id)));
}

async function refresh() {
  const revisions = { ...logRevisions };
  const next = await api("state", "GET", undefined, state.account.id);
  if (state?.account.id !== next.account.id) return;
  for (const log of Object.keys(revisions)) {
    if (revisions[log] !== logRevisions[log]) next[log] = state[log];
  }
  state = next;
  offline = false;
  const cached = await cacheState();
  if (cached) await reconcileQueue();
}

async function applyLogChange(log, key, id, entry) {
  const entries = (state[log] || []).filter(item => item[key] !== id);
  if (entry) entries.push(entry);
  state[log] = entries;
  logRevisions[log]++;
  await cacheState();
  if (log === "measurements") await refresh();
  if (route()[0] === log) render();
}

async function reconcileQueue() {
  const accountId = state.account.id;
  const jobs = await pendingWorkouts(accountId);
  for (const job of jobs) {
    if (job.acknowledged && state.workouts.some(workout => workout.id === job.workout.id && workout.version >= job.acknowledged)) {
      await removeJob(accountId, job.workout.id);
    }
  }
  outbox = await pendingWorkouts(accountId);
}

function persist() {
  if (!state) return Promise.resolve();
  return save(draftKey(), structuredClone({ draft, dirty, transport, editOnly, rest })).catch(() => {
    toast("Device storage is unavailable. Keep this app open until synced.");
  });
}

function changed() {
  if (!editOnly) dirty = true;
  const persisted = persist();
  status();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 400);
  return persisted;
}

function requestBackgroundSync() {
  if (navigator.serviceWorker) {
    void navigator.serviceWorker.ready.then(registration => registration.sync?.register(workoutSyncTag)).catch(() => {});
  }
}

async function queueFinished(workout) {
  const accountId = state.account.id;
  const exactFinal = transport?.status === "completed" && !dirty;
  const job = structuredClone({
    workout: { ...workout, title: workout.title.trim() || "Strength workout" },
    before: exactFinal ? undefined : transport,
    request: exactFinal ? transport : undefined
  });
  await enqueueWorkout(accountId, job);
  outbox = [...outbox.filter(item => item.workout.id !== workout.id), job];
  draft = rest = transport = blocked = undefined;
  dirty = editOnly = false;
  editors = {};
  requestBackgroundSync();
}

async function syncDraft(accountId) {
  const workout = draft;
  if (!workout || editOnly || blocked || finalizing || (!dirty && !transport)) return;
  await withWorkoutSync(accountId, async () => {
    while (draft === workout && !finalizing && (dirty || transport)) {
      try {
        if (!transport) {
          transport = workoutPayload(workout);
          dirty = false;
          await persist();
        }
        if (draft !== workout || finalizing) return;
        const response = await sendWorkout(accountId, transport);
        if (draft !== workout || finalizing) return;
        if (!Number.isInteger(response.version)) throw new Error("The server did not acknowledge the workout.");
        workout.version = response.version;
        transport = undefined;
      } catch (error) {
        if (draft !== workout || finalizing) return;
        if (isRetryable(error)) throw error;
        blocked = error;
        if (error.status >= 400 && error.status < 500 && error.status !== 409) {
          transport = undefined;
          dirty = true;
        }
      }
      await persist();
      if (blocked) break;
    }
  });
}

async function flush() {
  if (syncing) {
    syncAgain = true;
    return;
  }
  if (!state || finalizing || logoutPending || !navigator.onLine) return;
  if (!outbox.length && (!draft || blocked || editOnly || (!dirty && !transport))) return;
  const accountId = state.account.id;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  syncing = true;
  status();
  let repaint = Boolean(outbox.length);
  try {
    const result = await drainOutbox(accountId);
    outbox = await pendingWorkouts(accountId);
    repaint ||= Boolean(outbox.length);
    if (outbox.some(job => job.acknowledged)) await refresh();
    if (result.saved) toast(result.records ? "New personal records · " + result.records :
      result.saved + (result.saved === 1 ? " workout synced" : " workouts synced"));
    if (result.issue) throw result.issue;
    await syncDraft(accountId);
    offline = false;
    syncIssue = undefined;
  } catch (error) {
    offline = error.status === 0;
    syncIssue = offline ? undefined : error;
    if (isRetryable(error) && navigator.onLine) retryTimer = setTimeout(flush, 15000);
  } finally {
    syncing = false;
    const [page] = route();
    if (page === "sync" || (blocked && page === "workout") ||
        (repaint && ["history", "progress", "exercise", "home"].includes(page) && !root.querySelector('dialog [data-form="timeline-time"]'))) render();
    else status();
    if (syncAgain) {
      syncAgain = false;
      if (!retryTimer && !syncIssue && !offline) void flush();
    }
  }
}

function clearSetHistoryOrigin() {
  if (route()[0] === "progress" && history.state?.setHistory) history.replaceState(null, "");
}

function showSetHistory(exercise, details) {
  openDialog(views.h(exercise.textContent), views.muscleExerciseSets(state, exercise.dataset.id, exercise.dataset.group, details.dataset));
}

function openDialog(title, body) {
  root.querySelector("dialog")?.remove();
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2>
    <button class="icon-button" data-action="dismiss" aria-label="Close dialog">${views.icon("close")}</button></div>
    ${body}<p class="error" data-dialog-error role="alert"></p>`;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  root.append(dialog);
  dialog.showModal();
  const steps = dialog.querySelector(".routine-steps");
  if (steps) routines.orderSteps(steps);
}

function newEntry(exercise) {
  return { ...exercise, id: crypto.randomUUID(), exerciseId: exercise.id, sets: [], notes: "" };
}

function start(source, openFirst = false) {
  if (draft) return goto("workout");
  rest = undefined;
  draft = {
    id: crypto.randomUUID(), version: 0, status: "active", title: source?.title || "Strength workout",
    startedAt: Date.now(), finishedAt: 0, notes: "",
    exercises: (source?.exercises || []).flatMap(entry => {
      const exercise = state.exercises.find(item => item.id === entry.exerciseId);
      if (!exercise?.available) return [];
      const item = newEntry(exercise);
      if (entry.plan?.sets) {
        item.plan = entry.plan;
        item.notes = entry.notes;
      }
      return [item];
    })
  };
  if (openFirst && draft.exercises.length) editors[draft.exercises[0].id] = defaults(draft.exercises[0], true);
  if (source && draft.exercises.length < source.exercises.length) toast("Unavailable exercises were skipped.");
  changed();
  goto("workout");
}

function defaults(entry, useTargets = Object.values(todaysSwaps().choices).includes(entry.exerciseId), selectedSide) {
  const lastSet = entry.sets.at(-1);
  const side = selectedSide ?? (entry.unilateral ? (lastSet?.side === "left" ? "right" : "left") : "both");
  const matching = entry.sets.findLast(set => set.side === side) ||
    state.workouts.filter(workout => workout.status === "completed" && workout.id !== draft.id)
      .toSorted((a, b) => b.finishedAt - a.finishedAt).flatMap(workout => workout.exercises)
      .filter(item => item.exerciseId === entry.exerciseId && item.tracking === entry.tracking &&
        item.measurement === entry.measurement && item.dumbbellCount === entry.dumbbellCount)
      .map(item => item.sets.findLast(set => set.side === side)).find(Boolean);
  const fallback = matching || lastSet;
  const exercise = state.exercises.find(item => item.id === entry.exerciseId);
  const plan = entry.plan;
  const targetWeight = plan?.weight >= 0 ? plan.weight : undefined;
  const fields = {
    weight: lastSet ? fallback.weight : targetWeight ?? fallback?.weight ?? exercise?.suggestedWeight ?? 0,
    reps: lastSet ? fallback.reps || 8 : plan?.repsMin || fallback?.reps || 8,
    seconds: fallback?.seconds || 30, meters: fallback?.meters || 10,
    side, kind: "working", tested: false
  };
  if (!lastSet && !editOnly && useTargets) {
    fields.useTargets = true;
    const target = state.recommendations?.[entry.exerciseId]?.find(item => item.side === side);
    if (target?.load != null) fields.weight = target.load;
    if (target?.value != null) {
      const metric = {reps:"reps", time:"seconds", distance:"meters"}[entry.tracking];
      fields[metric] = target.value;
    }
  }
  return fields;
}

async function logout() {
  if (dirty || transport || editOnly || syncing || outbox.some(job => !job.acknowledged)) {
    toast("Save or finish syncing the workout before signing out.");
    return;
  }
  logoutPending = true;
  try {
    await cancelAlert(state.account.id);
    await api("logout", "POST", {});
    await remove("account").catch(() => {});
    await remove(stateKey(state.account.id)).catch(() => {});
    await remove(draftKey()).catch(() => {});
    state = draft = rest = undefined;
    outbox = [];
    blocked = syncIssue = undefined;
    chartSelections.clear();
    muscleDays = 7;
    measurementSelection = { range: "90" };
    editors = {};
    register = false;
    authError = "";
    goto("home");
  } finally {
    logoutPending = false;
  }
}

async function cancelSession() {
  const workout = draft;
  if (!workout || editOnly || workout.status === "completed") return;
  const count = workout.exercises.reduce((sum, entry) => sum + entry.sets.length, 0);
  const hasNotes = workout.notes?.trim() || workout.exercises.some(entry => entry.notes?.trim());
  const content = [count && `${count} logged ${count === 1 ? "set" : "sets"}`, hasNotes && "session notes"].filter(Boolean).join(" and ");
  if (content && !confirm(`Cancel “${workout.title}”? This will permanently delete ${content} from this session.`)) return;
  const accountId = state.account.id;
  finalizing = true;
  root.inert = true;
  try {
    await withWorkoutSync(accountId, async () => {
      if (workout.version || transport) {
        if (!navigator.onLine) throw new Error("Reconnect to cancel this synced session.");
        // A save may have reached the server before its acknowledgement reached this device.
        if (transport) {
          workout.version = (await sendWorkout(accountId, transport)).version;
          transport = undefined;
          await persist();
        }
        await api("cancel-session", "POST", {id: workout.id, version: workout.version}, accountId);
      }
      state.workouts = state.workouts.filter(item => item.id !== workout.id);
      draft = rest = transport = blocked = undefined;
      dirty = editOnly = false;
      editors = {};
      await persist();
      await cacheState();
    });
    goto("home");
    toast("Session canceled.");
  } finally {
    root.inert = false;
    finalizing = false;
    void flush();
  }
}

async function finishWorkout(button) {
  if (!draft?.exercises.some(entry => entry.sets.length)) return;
  if (Object.keys(editors).length) {
    toast("Log or cancel open set editors before finishing.");
    return;
  }
  finalizing = true;
  button.disabled = true;
  const workout = { ...draft, status: "completed", finishedAt: draft.finishedAt || Date.now() };
  try {
    await queueFinished(workout);
    goto("history/" + workout.id);
    toast(navigator.onLine && !offline ? "Workout queued for sync." : "Workout saved on this device.");
  } catch {
    toast("Could not add the workout to the local queue. Your workout is still open.");
  } finally {
    finalizing = false;
    button.disabled = false;
    void flush();
  }
}

async function updateQueue(action, id) {
  if (!state || !navigator.onLine) {
    toast("Reconnect to sync your workouts.");
    return;
  }
  const accountId = state.account.id;
  if (id) {
    await withWorkoutSync(accountId, async () => {
      const job = (await pendingWorkouts(accountId)).find(item => item.workout.id === id);
      if (!job || job.acknowledged) return;
      if (action === "keep-local" || action === "use-server") {
        const latest = await api("state", "GET", undefined, accountId);
        const server = latest.workouts.find(item => item.id === id);
        if (action === "use-server") {
          if (!server) throw new Error("There is no server version of this workout.");
          if (confirm("Keep the server version and remove this device’s queued changes?")) {
            await removeJob(accountId, id);
            state = latest;
            await cacheState();
          }
          return;
        }
        if (!confirm("Save this device’s completed workout over the server version?")) return;
        job.workout.version = server?.version ?? 0;
        delete job.before;
        delete job.request;
      }
      delete job.issue;
      await saveJob(accountId, job);
    });
  }
  outbox = await pendingWorkouts(accountId);
  syncIssue = undefined;
  render();
  requestBackgroundSync();
  await flush();
}

async function signInForSync() {
  if (syncing) return;
  await persist();
  await remove("account").catch(() => {});
  state = draft = rest = transport = blocked = syncIssue = undefined;
  outbox = [];
  editors = {};
  dirty = editOnly = register = false;
  chartSelections.clear();
  muscleDays = 7;
  measurementSelection = { range: "90" };
  authError = "Sign in to the original account to sync your saved workouts.";
  render();
}

function workoutAction(action, target, confirmed = false) {
  const entry = draft?.exercises.find(item => item.id === target.dataset.id);
  const index = Number(target.dataset.index);
  if (action === "pause" && draft) draft.status = draft.status === "paused" ? "active" : "paused";
  if (action === "remove-exercise" && entry) {
    if (!confirmed && entry.sets.length && !confirm("Remove this exercise and its logged sets?")) return;
    if (rest?.entryId === entry.id) rest = undefined;
    draft.exercises = draft.exercises.filter(item => item !== entry);
    delete editors[entry.id];
  }
  if (action === "remove-set" && entry) {
    if (rest?.entryId === entry.id) {
      if (rest.setIndex === index) rest = undefined;
      else if (rest.setIndex > index) rest.setIndex--;
    }
    entry.sets.splice(index, 1);
    delete editors[entry.id];
  }
  changed();
  render();
}

async function checkBackupReady() {
  if (!navigator.onLine) throw new Error("Reconnect to export or restore your synced data.");
  await syncFavorites();
  if (routines.pendingFavorites(state).length) throw new Error("Finish syncing exercise favorites first.");
  if (dirty || transport || syncing || blocked || editOnly || (await pendingWorkouts(state.account.id)).some(job => !job.acknowledged))
    throw new Error("Finish syncing your workout changes before exporting or restoring.");
}

let beverageRequest;
function beverageCatalog(account) {
  beverageRequest ||= api("beverage-reference","GET",undefined,account).then(setBeverageReference).catch(error=>{
    beverageRequest = undefined;
    throw error;
  });
  return beverageRequest;
}

let referenceRequest;
function showSpokenMeal(draft,day,startNow=false) {
  openDialog("Speak a meal",spokenMealForm(draft,day));
  const form=root.querySelector('[data-form="spoken-meal"]');
  form.spokenDraft=draft;
  setupSpokenPhotos(form,draft?.photos);
  form.addEventListener("input",event=>{
    if (event.target.matches("[data-photo-kind]")) return;
    const log=form.querySelector('[value="log"]');
    if (log) log.disabled=true;
  });
  setupSpeech(form,startNow);
}

async function showMealReview(account, draft, day) {
  if (draft?.details.transcript) { showSpokenMeal(draft,draft.loggedOn); return; }
  referenceRequest ||= api("food-reference","GET",undefined,account).then(setReference).catch(error=>{
    referenceRequest = undefined;
    throw error;
  });
  await Promise.all([referenceRequest,beverageCatalog(account)]);
  if (state?.account.id!==account) return;
  openDialog(draft ? "Review meal draft" : "Review measured meal",reviewForm(state.nutrition.items,draft?.details.labels || [],draft?.loggedOn || day,draft,state.nutrition.photoEnabled));
  const form = root.querySelector('[data-form="confirmed-meal"]');
  form.mealDraft = draft;
  updateReview(form,form,state.nutrition.items);
}

function draftChanges(form) {
  const draft = form.mealDraft;
  const rows = [...form.querySelectorAll("[data-meal-row]")].map(row=>({
    label:row.querySelector("legend").textContent, query:row.querySelector('[name="query"]').value,
    match:row.querySelector('[name="itemId"]').value, unit:row.querySelector('[name="unit"]').value,
    amount:row.querySelector('[name="amount"]').value
  }));
  return {id:draft.id,revision:draft.revision,loggedOn:form.elements.loggedOn.value,eatenAt:form.elements.eatenAt.value,details:{...draft.details,rows}};
}

async function estimateDraft(account,draft) {
  const result = await api("meal-photo","POST",{image:draft.image},account);
  const details = {...draft.details, labels:result.foods,estimate:result.estimate || {}};
  const saved = await api("meal-draft","PUT",{id:draft.id,revision:draft.revision,loggedOn:draft.loggedOn,details},account);
  return {...draft,details,revision:saved.revision};
}

async function action(target) {
  if (finalizing) return;
  const name = target.dataset.action;
  const id = target.dataset.id;
  const [page] = route();
  switch (name) {
    case "recent-workouts": {
      const earlier = document.getElementById(target.getAttribute("aria-controls"));
      earlier.hidden = !earlier.hidden;
      target.setAttribute("aria-expanded", String(!earlier.hidden));
      target.textContent = earlier.hidden ? "See more" : "See less";
      break;
    }
    case "phone-alerts":
      target.disabled = true;
      try { toast(await toggleAlerts(state.account.id)); }
      finally { render(); }
      break;
    case "remove-openrouter-key": {
      if (!confirm("Remove your saved OpenRouter key from Train?")) break;
      const accountId = state.account.id;
      await api("openrouter-key","DELETE",undefined,accountId);
      if (state?.account.id === accountId) { await refresh(); render(); toast("OpenRouter key removed."); }
      break;
    }
    case "mcp-access": {
      const accountId = state.account.id;
      const access = await api("mcp-access", "GET", undefined, accountId);
      if (state?.account.id !== accountId) break;
      const endpoint = new URL("./api/v1/mcp.cfm", document.baseURI).href;
      openDialog("Read-only MCP connection", `<p>Use Streamable HTTP with a bearer token in your AI client.</p>
        <label>Server URL<input readonly value="${views.h(endpoint)}"></label>
        <p>${access.enabled ? "A token is active. Replacing it disconnects clients using the old token." : "Create a token for this account."}</p>
        <div class="form-actions"><button class="primary" data-action="issue-mcp">${access.enabled ? "Replace token" : "Create token"}</button>
        ${access.enabled ? '<button class="secondary" data-action="revoke-mcp">Revoke access</button>' : ""}</div>`);
      break;
    }
    case "issue-mcp":
    case "revoke-mcp": {
      const accountId = state.account.id;
      target.disabled = true;
      try {
        if (name === "issue-mcp") {
          const result = await api("mcp-access","POST",{},accountId);
          if (state?.account.id !== accountId) break;
          openDialog("Your read-only token", `<p>Copy this token into your MCP client’s bearer token setting. It is shown once.</p>
            <label>Read-only token<input type="text" readonly autocomplete="off" spellcheck="false" value="${views.h(result.token)}"></label>`);
          root.querySelector("dialog input")?.select();
        } else {
          await api("mcp-access","DELETE",undefined,accountId);
          if (state?.account.id !== accountId) break;
          target.closest("dialog")?.close();
          toast("AI access revoked.");
        }
      } finally { target.disabled = false; }
      break;
    }
    case "export-json":
    case "export-csv": {
      await checkBackupReady();
      const current = await api("backup", "GET", undefined, state.account.id);
      downloadBackup(makeBackup(current), name === "export-csv");
      break;
    }
    case "restore-file":
      await checkBackupReady();
      openDialog("Restore from JSON", `<form data-form="restore"><label>Train JSON backup
        <input name="backup" type="file" accept=".json,application/json" required></label>
        <p>Missing records will be added to ${views.h(state.account.email)}. Existing workouts, measurement dates and recovery dates are kept.
        Nutrition records and favorites will be merged. Saved preferences and hidden exercises will also be applied.</p>
        <button class="primary" type="submit">Restore backup</button></form>`);
      break;
    case "muscle-exercises": {
      if (target.dataset.returnExercise && history.state?.setHistory?.depth === 2) {
        history.back();
        break;
      }
      const details = document.getElementById("muscle-details-" + id);
      if (details) {
        const diagram = {accountId:state.account.id, days:muscleDays, end:Number(details.dataset.end), scrollY:window.scrollY};
        history.replaceState({setHistory:diagram}, "", "#progress");
        history.pushState({setHistory:{...diagram, muscle:id, depth:1}}, "", "#progress/muscle/" + encodeURIComponent(id));
        render();
      }
      break;
    }
    case "muscle-exercise-sets": {
      const group = target.dataset.group;
      const details = document.getElementById("muscle-details-" + group);
      if (details) {
        const list = {...history.state.setHistory, focusExercise:id};
        history.replaceState({setHistory:list}, "");
        history.pushState({setHistory:{...list, exercise:id, depth:2}}, "", location.hash + "/" + encodeURIComponent(id));
        render();
      }
      break;
    }
    case "muscle-range": {
      clearSetHistoryOrigin();
      muscleDays = Number(target.dataset.days);
      const summary = root.querySelector("#muscle-summary");
      summary.innerHTML = views.muscleGroups(state, muscleDays);
      summary.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      break;
    }
    case "auth-mode": register = !register; authError = ""; render(); break;
    case "retry-auth": await init(); break;
    case "start": start(); break;
    case "repeat": start(localHistory().find(item => item.id === id)); break;
    case "edit-workout": {
      if (draft) break;
      const workout = state.workouts.find(item => item.id === id && item.status === "completed");
      if (!workout || outbox.some(job => job.workout.id === id)) break;
      draft = structuredClone(workout);
      editOnly = true;
      await persist();
      goto("workout");
      break;
    }
    case "cancel-edit":
      if (!editOnly) break;
      draft = unusedServerDraft();
      editOnly = false;
      editors = {};
      await persist();
      goto("progress");
      break;
    case "cancel-session": await cancelSession(); break;
    case "finish": await finishWorkout(target); break;
    case "pause":
    case "remove-exercise":
    case "remove-set":
      workoutAction(name, target);
      break;
    case "back-to-exercises":
      root.querySelector("#workout-picker")?.focus();
      break;
    case "delete-logged": {
      const session = draft?.id === id ? draft : localHistory().find(item => item.id === id);
      const entry = session?.exercises.find(item => item.id === target.dataset.entry);
      if (!entry) break;
      const position = Number(target.dataset.position || 0);
      if (session.version !== Number(target.dataset.version)) {
        render();
        toast("This session changed. Review the entry again.");
        break;
      }
      const active = session === draft && draft.status !== "completed";
      if (!active && (session.localCopy || draft?.id === id || !navigator.onLine)) {
        toast("Finish syncing or editing this session before deleting from history.");
        break;
      }
      const count = position ? 1 : entry.sets.length;
      const last = !active && count === session.exercises.reduce((n,e) => n + e.sets.length,0);
      const label = position ? `set ${position} of ${entry.name}` : `${entry.name} and its ${count} logged sets`;
      if (!confirm(`Delete ${label} from this session?${last ? " This also removes the empty session from history." : ""}`)) break;
      if (active) {
        workoutAction(position ? "remove-set" : "remove-exercise", {dataset:{id:entry.id,index:position-1}}, true);
        await persist();
      } else {
        await api("remove-logged","POST",{id,entryId:entry.id,version:session.version,position},state.account.id);
        await refresh();
        if (last && route()[0] === "history") goto("progress");
        else render();
      }
      toast(position ? "Set deleted." : "Logged exercise deleted.");
      break;
    }
    case "timeline-time": {
      const session = draft?.id === id ? draft : localHistory().find(item => item.id === id);
      const entry = session?.exercises.find(item => item.id === target.dataset.entry);
      const index = Number(target.dataset.index);
      const set = entry?.sets[index];
      if (!set) break;
      const day = new Date(set.performedAt || session.startedAt);
      const pad = value => String(value).padStart(2,"0");
      const date = day.getFullYear() + "-" + pad(day.getMonth()+1) + "-" + pad(day.getDate());
      const time = set.performedAt ? pad(day.getHours()) + ":" + pad(day.getMinutes()) : "";
      openDialog("Edit set time", `<form data-form="timeline-time" data-id="${views.h(id)}" data-entry="${views.h(entry.id)}" data-index="${index}" data-day="${date}" data-version="${session.version}" data-original="${set.performedAt || 0}">
        <p>${views.h(entry.name)} · Set ${index+1} · ${views.h(day.toLocaleDateString())}</p>
        <label>Time performed<input type="time" name="time" value="${time}" required></label>
        <button class="primary" type="submit">Save time</button></form>`);
      break;
    }
    case "all-home-favorites":
      openDialog("All favorites", `<div data-favorite-removals></div>
        <div data-favorites-list>${views.homeFavorites(state, routines.favoriteKeys(state))}</div>`);
      break;
    case "swap-choice": {
      const card = target.closest(".suggestion-card");
      openDialog("Swap " + views.h(card.querySelector("b").textContent), card.querySelector("template").innerHTML);
      break;
    }
    case "select-swap": {
      const prefs = todaysSwaps();
      prefs.choices[id] = Number(target.dataset.option);
      try { localStorage.setItem(prefs.key, JSON.stringify({day:prefs.day, choices:prefs.choices})); } catch {}
      render();
      const replacement = root.querySelector(`[data-action="swap-choice"][data-id="${CSS.escape(id)}"]`);
      replacement?.focus();
      if (replacement) toast("Suggested exercise: " + replacement.closest(".suggestion-card").querySelector("b").textContent);
      break;
    }
    case "home-exercise":
    case "pick-exercise": {
      let entry;
      if (name === "home-exercise") {
        const exercise = state.exercises.find(item => item.id === Number(id) && item.available);
        if (!exercise || draft?.status === "completed") break;
        const routine = state.routines.find(item => item.id === Number(target.dataset.routine));
        const original = routine?.exercises[Number(target.dataset.step)];
        const step = original?.exerciseId === exercise.id ? original : undefined;
        const plan = { ...(step || {}), sets: 3 };
        if (!draft) {
          start({title: exercise.name, exercises: [{exerciseId: exercise.id, plan, notes: step?.notes || ""}]}, true);
          break;
        }
        entry = draft.exercises.find(item => item.exerciseId === exercise.id);
        if (!entry) {
          entry = newEntry(exercise);
          entry.plan = plan;
          entry.notes = step?.notes || "";
          draft.exercises.push(entry);
          changed();
        }
      } else {
        entry = draft?.exercises.find(item => item.id === id);
      }
      if (!entry || draft.status === "completed") break;
      if (draft.status === "paused") {
        draft.status = "active";
        changed();
      }
      editors[entry.id] ??= defaults(entry, page === "home" ? true : undefined);
      if (route()[0] !== "workout") history.pushState(null, "", "#workout");
      render();
      const form = root.querySelector('form[data-form="set"][data-id="' + CSS.escape(entry.id) + '"]');
      form.tabIndex = -1;
      form.setAttribute("aria-label", entry.name);
      form.focus({ preventScroll: true });
      form.scrollIntoView({ block: "center" });
      break;
    }
    case "new-set":
    case "edit-set":
    case "cancel-set": {
      const entry = draft?.exercises.find(item => item.id === id);
      if (!entry) break;
      if (name === "cancel-set") delete editors[id];
      else if (name === "new-set") editors[id] = defaults(entry);
      else editors[id] = { ...entry.sets[Number(target.dataset.index)], index: Number(target.dataset.index) };
      render();
      if (name !== "cancel-set") root.querySelector('form[data-id="' + id + '"]')?.scrollIntoView({ block: "nearest" });
      break;
    }
    case "step": {
      const field = target.form.elements[target.dataset.key];
      const direction = Number(target.dataset.direction);
      const increment = target.dataset.key === "weight" ? 2.5 : target.dataset.key === "meters" ? 1 : 1;
      const next = Number(field.value) + direction * increment;
      field.value = Math.min(Number(field.max), Math.max(Number(field.min), Math.round(next * 100) / 100));
      field.dispatchEvent(new Event("input", { bubbles: true }));
      break;
    }
    case "equipment-form":
      openDialog(id ? "Edit equipment" : "Add equipment", views.equipmentForm(state, state.equipment.find(item => item.id === Number(id))));
      break;
    case "undo-unstar":
    case "routine-favorite": {
      const restoring = name === "undo-unstar";
      const starred = restoring || target.getAttribute("aria-pressed") !== "true";
      routines.queueFavorite(state.account.id, Number(id.slice(9)), starred);
      paintFavorites();
      const dialog = target.closest("dialog");
      const list = dialog?.querySelector("[data-favorites-list]");
      const homeNotices = root.querySelector("[data-home-removals]");
      const notices = list ? dialog.querySelector("[data-favorite-removals]") : homeNotices;
      const selector = `[data-id="${CSS.escape(id)}"]`;
      if (starred) {
        for (const button of root.querySelectorAll(`[data-action="undo-unstar"]${selector}`)) {
          button.closest(".favorite-removal").remove();
        }
      } else if (notices) {
        const label = target.closest(".home-favorite-row, .suggestion-card").querySelector("b").textContent;
        notices.insertAdjacentHTML("afterbegin", `<div class="favorite-removal">
          <span>${views.h(label)} removed from favorites.</span>
          <button type="button" class="text-button" data-action="undo-unstar" data-id="${views.h(id)}"
            aria-label="Undo removal of ${views.h(label)}">Undo</button></div>`);
        notices.querySelector("button").focus();
      }
      if (list) list.innerHTML = views.homeFavorites(state, routines.favoriteKeys(state));
      if (restoring) {
        const focusTarget = (list || root).querySelector(`[data-action="routine-favorite"]${selector}`)
          || root.querySelector('[data-action="all-home-favorites"]');
        focusTarget?.focus();
      }
      if (!navigator.onLine) toast("Favorite saved on this device. It will sync when online.");
      else await syncFavorites().catch(() => toast("Favorite saved on this device. Waiting to sync."));
      break;
    }
    case "favorite-copy": {
      const source = target.dataset.source === "predefined"
        ? routines.predefinedRoutines(state).find(item => item.key === id)
        : state.routines.find(item => item.id === Number(id));
      const favorites = routines.favoriteKeys(state);
      const exercises = source.exercises.filter(step => favorites.has("exercise-" + step.exerciseId));
      if (!exercises.length) { toast("Star an exercise in this routine first."); break; }
      openDialog("Create routine from favorites", routines.routineForm(state, {
        name: source.name + " favorites", category: source.category, weekdays: [], exercises
      }));
      break;
    }
    case "assign-days": {
      const template = target.dataset.source === "predefined" && routines.predefinedRoutines(state).find(item => item.key === id);
      const routine = template ? routines.scheduledCopy(state, template) || template : state.routines.find(item => item.id === Number(id));
      if (routine) openDialog("Assign days for " + views.h(routine.name), routines.scheduleForm(state, routine, template?.key));
      break;
    }
    case "routine-form":
      openDialog(id ? "Edit routine" : "New routine", routines.routineForm(state,
        state.routines?.find(item => item.id === Number(id))));
      break;
    case "muscle-soreness": {
      if (!navigator.onLine) { toast("Reconnect to update soreness."); break; }
      const accountId = state.account.id;
      const loggedOn = localToday();
      const clearing = target.getAttribute("aria-pressed") === "true";
      target.disabled = true;
      try {
        if (clearing) await api("muscle-soreness&" + new URLSearchParams({ muscle:id, loggedOn }), "DELETE", undefined, accountId);
        else await api("muscle-soreness", "PUT", { muscle:id, loggedOn }, accountId);
        if (state?.account.id === accountId) {
          await refresh();
          render();
        }
      } finally { target.disabled = false; }
      break;
    }
    case "recovery-form": {
      const entry = state.recovery?.find(item => item.loggedOn === id);
      if (!id || entry) openDialog(entry ? "Edit recovery" : "Log recovery", recoveryForm(entry));
      break;
    }
    case "add-micro":
      target.form.querySelector("[data-micro-rows]").insertAdjacentHTML("beforeend",microRow(state.nutrition.micronutrientCatalog));
      break;
    case "remove-micro":
      target.closest("[data-micro-row]").remove();
      break;
    case "package-capture":
      openDialog("Scan packaged food", '<form data-form="package-capture"></form>');
      guidePackageCapture(root.querySelector('[data-form="package-capture"]'),state.nutrition.photoEnabled);
      break;
    case "package-details": {
      const account = state.account.id;
      const item = state.nutrition.items.find(item=>item.id===Number(id));
      const pkg = await api("packaged-food&id="+encodeURIComponent(id),"GET",undefined,account);
      if (state?.account.id===account && item) openDialog(views.h(item.name),
        `<p>Per ${views.h(item.serving)} · ${views.number(item.protein)} g protein · ${views.number(item.carbs)} g carbs · ${views.number(item.fat)} g fat</p>
        ${pkg.calories!=="" ? `<p>${views.h(pkg.calories)} kcal per serving</p>` : ""}
        ${pkg.servingsPerPackage ? `<p>${views.h(pkg.servingsPerPackage)} servings per package</p>` : ""}
        ${microDetails(item.micronutrients)}${pkg.ingredientText ? `<h3>Ingredients</h3><p>${views.h(pkg.ingredientText)}</p>` : ""}${packagePictures(pkg.photos)}`);
      break;
    }
    case "beverage": {
      const account = state.account.id;
      const day = root.querySelector("[data-nutrition-day]").value;
      const saved = state.nutrition.items.find(i=>i.id===Number(id) && i.beverageId);
      const catalog = await beverageCatalog(account);
      if (state?.account.id!==account || route()[0]!=="nutrition") break;
      openDialog("Log beverage",beverageForm(day,state.nutrition.photoEnabled,saved));
      setupBeverage(root.querySelector('[data-form="beverage"]'),catalog,saved);
      break;
    }
    case "diary-calendar": {
      const day=target.value;
      openDialog("Nutrition calendar",`<div data-calendar-month>${diaryCalendar(day.slice(0,7),day,state.nutrition?.days || {})}</div>
        <label class="field">Jump to date<input type="date" data-diary-jump value="${day}"></label>`);
      root.querySelector('.diary-cell[aria-current="date"]')?.focus();
      break;
    }
    case "diary-month": {
      const holder=target.closest("[data-calendar-month]");
      const day=root.querySelector("[data-nutrition-day]").value;
      const direction=target.getAttribute("aria-label");
      holder.innerHTML=diaryCalendar(id,day,state.nutrition?.days || {});
      holder.querySelector(`[aria-label="${direction}"]`)?.focus();
      break;
    }
    case "select-diary-day":
      target.closest("dialog").close();
      goto("nutrition/"+id);
      break;
    case "repeat-spoken-item": {
      const account=state.account.id;
      const loggedOn=root.querySelector("[data-nutrition-day]").value;
      target.disabled=true;
      try {
        await api("repeat-spoken-item","POST",{entryId:Number(id),loggedOn},account);
        if (state?.account.id===account) { await refresh(); render(); toast("Logged for "+loggedOn+"."); }
      } finally { target.disabled=false; }
      break;
    }
    case "spoken-capture": {
      const account=state.account.id;
      const note=await api("spoken-capture&id="+encodeURIComponent(id),"GET",undefined,account);
      if (state?.account.id===account) openDialog("Meal note",`<p>${views.h(note.transcript)}</p><div data-spoken-gallery>${spokenGallery(note.photos)}</div>`);
      break;
    }
    case "spoken-meal":
      showSpokenMeal(null,root.querySelector("[data-nutrition-day]")?.value || localToday(),true);
      break;
    case "meal-photo":
      openDialog("Scan meal photo", `<form data-form="meal-photo" data-id="${crypto.randomUUID()}"><label class="field">Meal photo<input type="file" name="photo" required accept="image/*"></label>${mealTimeField()}<p>Save the photo now and review portions when you have time.</p><button class="primary" type="submit">Save photo for later</button>${state.nutrition.photoEnabled ? '<button class="secondary" type="submit" value="estimate">Identify foods</button><small>Identify foods sends the photo to OpenRouter for an estimate.</small>' : '<small>For a photo estimate, add an OpenRouter key in Settings.</small>'}</form>`);
      break;
    case "open-draft": {
      const account = state.account.id;
      const draft = await api("meal-draft&id="+encodeURIComponent(id),"GET",undefined,account);
      await showMealReview(account,draft);
      break;
    }
    case "review-meal":
      await showMealReview(state.account.id,null,root.querySelector("[data-nutrition-day]").value);
      break;
    case "estimate-draft":
    case "discard-draft":
    case "save-draft": {
      const form = target.form;
      const account = state.account.id;
      const changes = draftChanges(form);
      if (name==="discard-draft" && !confirm("Discard this meal draft and its photo?")) break;
      target.disabled=true;
      try {
        if (name==="discard-draft") await api("discard-meal-draft","POST",{id:changes.id,revision:changes.revision},account);
        else {
          const saved = await api("meal-draft","PUT",changes,account);
          form.mealDraft = {...form.mealDraft,...changes,revision:saved.revision};
          if (name==="estimate-draft") {
            if (changes.details.rows.every(row=>!row.match && !row.query && !row.amount)) form.mealDraft.details.rows=[];
            const draft = await estimateDraft(account,form.mealDraft);
            if (state?.account.id===account) {await refresh();render();await showMealReview(account,draft);}
            break;
          }
        }
        if (state?.account.id===account) {form.closest("dialog")?.close(); await refresh(); render();}
      } finally {target.disabled=false;}
      break;
    }
    case "add-meal-row":
      target.form.querySelector("[data-meal-rows]").insertAdjacentHTML("beforeend",reviewRow(state.nutrition.items));
      updateReview(target.form,target,state.nutrition.items);
      break;
    case "remove-meal-row": {
      const form = target.form;
      target.closest("[data-meal-row]").remove();
      updateReview(form,form,state.nutrition.items);
      break;
    }
    case "manual-macros":
    case "new-food":
    case "new-recipe":
    case "log-item": {
      const [kind, heading] = { "manual-macros": ["manual","Log macros"], "new-food": ["food","Add food"],
        "new-recipe": ["recipe","Create recipe"], "log-item": ["log","Log servings"] }[name];
      openDialog(heading, nutritionForm(kind,state.nutrition?.items || [],id,root.querySelector("[data-nutrition-day]").value,state.nutrition.micronutrientCatalog));
      break;
    }
    case "add-ingredient":
      root.querySelector("[data-ingredients]").insertAdjacentHTML("beforeend",ingredientRow(state.nutrition.items));
      break;
    case "remove-ingredient":
      target.closest("[data-ingredient]").remove();
      break;
    case "delete-nutrition": {
      if (!confirm("Delete this nutrition entry?")) break;
      const accountId = state.account.id;
      await api("nutrition-entries&id=" + encodeURIComponent(id),"DELETE",undefined,accountId);
      if (state?.account.id === accountId) { await refresh(); render(); }
      break;
    }
    case "health-form": {
      const entry = state.healthReadings?.find(r=>r.id===id);
      const device = entry?.device || target.dataset.device;
      if (device) openDialog(device==="cuff" ? "Blood pressure reading" : "Pulse oximeter reading",healthForm(device,entry));
      break;
    }
    case "delete-reading": {
      if (!confirm("Delete this device reading?")) break;
      const account=state.account.id;
      await api("health-reading&id="+encodeURIComponent(id),"DELETE",undefined,account);
      if (state?.account.id===account) { await refresh(); render(); }
      break;
    }
    case "measurement-form": {
      const entry = state.measurements?.find(item => item.id === Number(id));
      if (!id || entry) openDialog(entry ? "Edit measurement" : "Log measurement", measurementForm(entry,state.measurements?.filter(m=>m.heightIn).sort((a,b)=>b.measuredOn.localeCompare(a.measuredOn))[0]?.heightIn));
      break;
    }
    case "delete-recovery":
    case "delete-measurement": {
      const recovery = name === "delete-recovery";
      if (!navigator.onLine) throw new Error("Reconnect to delete this entry.");
      if (!confirm(recovery ? "Delete this recovery entry?" : "Delete this measurement entry?")) break;
      const accountId = state.account.id;
      target.disabled = true;
      try {
        await api((recovery ? "recovery&loggedOn=" : "measurements&id=") + encodeURIComponent(id), "DELETE", undefined, accountId);
        if (state?.account.id === accountId) {
          if (recovery) await applyLogChange("recovery","loggedOn",id);
          else await applyLogChange("measurements","id",Number(id));
          toast(recovery ? "Recovery entry deleted." : "Measurement deleted.");
        }
      } finally {
        target.disabled = false;
      }
      break;
    }
    case "add-routine-step":
    case "remove-routine-step":
    case "move-routine-up":
    case "move-routine-down":
      editRoutineSteps(name, target);
      break;
    case "remove-routine":
      if (!confirm("Delete this saved routine?")) break;
      await api("routines&id=" + encodeURIComponent(id), "DELETE");
      await refresh();
      render();
      toast("Routine deleted.");
      break;
    case "skip-rest":
      rest = undefined;
      updateRest();
      await persist();
      break;
    case "exercise-form":
      openDialog(id ? "Edit exercise" : "Custom exercise", views.exerciseForm(state, state.exercises.find(item => item.id === Number(id))));
      break;
    case "dismiss": {
      const dialog = target.closest("dialog");
      if (dialog.dataset.muscleDepth) history.go(-Number(dialog.dataset.muscleDepth));
      else dialog.close();
      break;
    }
    case "remove-equipment":
      if (!confirm("Remove this item from your equipment inventory?")) break;
      await api("equipment&id=" + encodeURIComponent(id), "DELETE");
      await refresh();
      render();
      toast("Equipment removed.");
      break;
    case "visibility": {
      const item = state.exercises.find(exercise => exercise.id === Number(id));
      await api("visibility", "POST", { id: item.id, hidden: !item.hidden });
      await refresh();
      render();
      break;
    }
    case "retry-sync":
      blocked = undefined;
      render();
      await flush();
      break;
    case "retry-queue":
    case "keep-local":
    case "use-server":
      await updateQueue(name, id);
      break;
    case "sync-sign-in":
      await signInForSync();
      break;
    case "resolve-conflict": {
      const workoutId = draft.id;
      await refresh();
      const server = state.workouts.find(item => item.id === draft.id);
      if (!server) {
        toast("Finish the active workout on the other device, then retry.");
        break;
      }
      if (confirm("Keep this device's version and replace the version saved on the server?")) {
        draft.version = server.version;
        if (server.status === "completed") {
          draft.status = "completed";
          draft.finishedAt = server.finishedAt;
          rest = undefined;
        }
        transport = undefined;
        blocked = undefined;
        if (draft.status === "completed") {
          await queueFinished(draft);
          goto("history/" + workoutId);
          await flush();
          break;
        }
        changed();
        render();
        await flush();
      }
      break;
    }
    case "logout": if (!logoutPending) await logout(); break;
    case "install":
      if (installPrompt) {
        await installPrompt.prompt();
        installPrompt = undefined;
        if (route()[0] === page) render();
      }
      break;
  }
}

function editRoutineSteps(action, button) {
  const form = button.form;
  const container = form.querySelector(".routine-steps");
  const row = button.closest(".routine-step");
  if (action === "add-routine-step") {
    container.insertAdjacentHTML("beforeend", routines.routineRow(state, { restSeconds: state.settings.restSeconds ?? 90 }));
    container.lastElementChild.querySelector("select").focus();
  } else if (action === "remove-routine-step") {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    (next?.querySelector("select") || form.querySelector('[data-action="add-routine-step"]')).focus();
  } else {
    if (action === "move-routine-up" && row.previousElementSibling) container.insertBefore(row, row.previousElementSibling);
    if (action === "move-routine-down" && row.nextElementSibling) container.insertBefore(row.nextElementSibling, row);
    row.querySelector("select").focus();
  }
  routines.orderSteps(container);
}

root.addEventListener("click", event => {
  const link = event.target.closest("a[data-session-link], a[data-set-history-back]");
  if (link && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    if (link.hasAttribute("data-set-history-back")) {
      event.preventDefault();
      history.back();
      return;
    }
    const {muscle, exercise, workout} = link.dataset;
    const details = document.getElementById("muscle-details-" + muscle);
    if (details) {
      event.preventDefault();
      const dateOffset = link.getBoundingClientRect().top - link.closest("dialog").getBoundingClientRect().top;
      const entry = {setHistory:{...history.state?.setHistory, accountId:state.account.id, muscle, exercise, workout, dateOffset, days:muscleDays, end:Number(details.dataset.end)}};
      history.replaceState(entry, "");
      history.pushState(entry, "", link.hash);
      render();
      window.scrollTo(0, 0);
      return;
    }
  }
  updateChartPoint(event.target);
  const button = event.target.closest("[data-action]");
  if (!button) return;
  void action(button).catch(error => {
    const dialogError = button.closest("dialog")?.querySelector("[data-dialog-error]");
    if (dialogError) dialogError.textContent = error.message;
    else toast(error.message);
  });
});

function updateChartPoint(target) {
  const point = target.closest("[data-chart-point]");
  if (point) root.querySelector("[data-chart-readout] strong").textContent = point.dataset.chartPoint;
}

root.addEventListener("keydown", event => {
  if (event.target.matches(".body-muscle") && ["Enter"," "].includes(event.key)) {
    event.preventDefault();
    if (!event.repeat) void action(event.target);
  }
});

root.addEventListener("focusin", event => updateChartPoint(event.target));
root.addEventListener("pointerover", event => updateChartPoint(event.target));
root.addEventListener("change", event => {
  const control = event.target;
  if (control.hasAttribute("data-save-activity")) control.form.requestSubmit();
  if (control.dataset.chart) {
    const [, id] = route();
    const key = control.dataset.chart;
    chartSelections.get(id)[key] = control.value;
    const chart = root.querySelector("#progress-chart");
    chart.innerHTML = exerciseChart(id);
    chart.querySelector('[data-chart="' + key + '"]')?.focus();
  }
  if (control.matches("[data-diary-jump]") && control.validity.valid && control.value) {
    control.closest("dialog").close();
    goto("nutrition/"+control.value);
  }
  if (control.dataset.measurementChart) {
    const key = control.dataset.measurementChart;
    measurementSelection[key] = control.value;
    const chart = root.querySelector("#measurement-trends");
    chart.innerHTML = measurementTrend(state.measurements || [], measurementSelection);
    chart.querySelector('[data-measurement-chart="' + key + '"]')?.focus();
  }
  if (control.dataset.recoveryChart) {
    const key = control.dataset.recoveryChart;
    recoverySelection[key] = control.value;
    const chart = root.querySelector("#recovery-trends");
    chart.innerHTML = recoveryTrend(state.recovery || [], recoverySelection);
    chart.querySelector('[data-recovery-chart="' + key + '"]')?.focus();
  }
  const row = control.closest(".routine-step");
  if (row && control.name === "exerciseId") {
    const container = row.parentElement;
    const step = routines.readStep(row);
    const prior = state.exercises.find(item => item.id === Number(control.dataset.original));
    const current = state.exercises.find(item => item.id === step.exerciseId);
    if (prior?.measurement !== current?.measurement || prior?.dumbbellCount !== current?.dumbbellCount) step.weight = -1;
    row.insertAdjacentHTML("beforebegin", routines.routineRow(state, step));
    row.previousElementSibling.querySelector("select").focus();
    row.remove();
    routines.orderSteps(container);
  }
});

root.addEventListener("input", event => {
  const field = event.target;
  if (field.hasAttribute("data-home-search")) {
    const region = field.closest(".other-exercises") || field.closest(".daily-menu");
    const cards = [...region.querySelectorAll("[data-search-name]")];
    for (const card of cards) card.hidden = !card.dataset.searchName.includes(field.value.trim().toLowerCase());
    region.querySelector("[data-home-empty]").hidden = cards.some(card => !card.hidden);
  }
  if (field.dataset.filter && state) {
    filters[field.dataset.filter] = field.value;
    root.querySelector("#exercise-results").innerHTML = views.exerciseResults(state, filters);
  }
  if (draft && !finalizing && field.dataset.workoutField) {
    draft[field.dataset.workoutField] = field.value;
    changed();
  }
  if (draft && !finalizing && field.dataset.entryNote) {
    const entry = draft.exercises.find(item => item.id === field.dataset.entryNote);
    if (entry) entry.notes = field.value;
    changed();
  }
  const form = field.closest('form[data-form="set"]');
  if (form && editors[form.dataset.id]) {
    const editor = editors[form.dataset.id];
    editor[field.name] = field.type === "checkbox" ? field.checked : field.value;
    if (field.name === "side" && editor.useTargets && editor.index === undefined) {
      const entry = draft.exercises.find(item => item.id === form.dataset.id);
      if (entry && !entry.sets.length) {
        const values = defaults(entry,true,field.value);
        for (const name of ["weight","reps","seconds","meters"]) {
          const input = form.elements.namedItem(name);
          if (input) input.value = editor[name] = values[name];
        }
      }
    }
  }
});

async function logSet(form, data) {
  const workout = draft;
  const entry = workout.exercises.find(item => item.id === form.dataset.id);
  const editor = editors[entry.id];
  const set = {
    weight: Number(data.get("weight") || 0), reps: Number(data.get("reps") || 0),
    seconds: Number(data.get("seconds") || 0), meters: Number(data.get("meters") || 0),
    side: data.get("side") || "both", kind: data.get("kind"), tested: data.has("tested"),
    rir: data.get("rir") ? Number(data.get("rir")) : null,
    rpe: data.get("rpe") ? Number(data.get("rpe")) : null,
    tempo: data.get("tempo")?.toUpperCase() || null
  };
  const enteredTime = data.get("setTime");
  const previousTime = editor.index === undefined ? undefined : entry.sets[editor.index]?.performedAt;
  const performedAt = enteredTime ? new Date(enteredTime).getTime() :
    previousTime ?? (editor.index === undefined && workout.status !== "completed" ? Date.now() : undefined);
  if (performedAt) set.performedAt = performedAt;
  if (set.tested && (set.reps !== 1 || set.weight <= 0 || set.kind !== "working")) {
    throw new Error("A tested max must be a weighted working single.");
  }
  if (!offline) {
    try {
      Object.assign(set, await api("estimate", "POST", { exerciseId: entry.exerciseId, workoutId: workout.id, entryId: entry.id, set }));
    } catch (error) {
      if (error.status !== 0) throw error;
      offline = true;
    }
  }
  if (draft !== workout || !draft.exercises.includes(entry)) return;
  if (editor.index === undefined) {
    entry.sets.push(set);
    if (draft.status === "active") {
      const seconds = state.settings.restSeconds === 0 ? 0 : entry.plan?.restSeconds ?? state.settings.restSeconds ?? 90;
      rest = seconds > 0 ? { workoutId: draft.id, entryId: entry.id, setIndex: entry.sets.length - 1, exercise: entry.name, endsAt: Date.now() + seconds * 1000 } : undefined;
    }
  } else {
    entry.sets[editor.index] = set;
  }
  delete editors[entry.id];
  await changed();
  render();
  if (editor.index === undefined) root.querySelector("[data-rest-bar]")?.scrollIntoView({ block: "nearest" });
}

root.addEventListener("input", event => {
  const form = event.target.closest('form[data-form="confirmed-meal"]');
  if (form) updateReview(form,event.target,state.nutrition.items);
});

root.addEventListener("submit", async event => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  const submit = event.submitter || form.querySelector('[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    switch (form.dataset.form) {
      case "auth":
        await api(register ? "register" : "login", "POST", {
          ...Object.fromEntries(data), ...(register && setupToken ? { setupToken } : {})
        });
        setupToken = undefined;
        localStorage.setItem("lift-log-used", "1");
        authError = "";
        await init();
        break;
      case "add-exercise": {
        if (!draft || draft.status === "paused") break;
        const exercise = state.exercises.find(item => item.id === Number(data.get("exercise")) && item.available);
        if (!exercise) break;
        const entry = newEntry(exercise);
        draft.exercises.push(entry);
        editors[entry.id] = defaults(entry);
        changed();
        render();
        break;
      }
      case "timeline-time": {
        const {id, entry, index, day, version, original} = form.dataset;
        const accountId = state.account.id;
        const time = new Date(day + "T" + data.get("time")).getTime();
        if (!Number.isFinite(time)) throw new Error("Enter a valid local time.");
        const change = session => {
          const set = session?.exercises.find(item => item.id === entry)?.sets[Number(index)];
          if (!set || (set.performedAt || 0) !== Number(original)) throw new Error("This set changed. Reopen it from Home.");
          set.performedAt = time;
        };
        if (draft?.id === id) {
          change(draft);
          changed();
          await persist();
        } else {
          await withWorkoutSync(accountId, async () => {
            const jobs = await pendingWorkouts(accountId);
            const job = jobs.find(item => item.workout.id === id);
            const source = job?.workout || state.workouts.find(item => item.id === id);
            if (!source || source.status !== "completed" || source.version !== Number(version) || job?.issue) {
              throw new Error("This session changed. Refresh Home and reopen the set.");
            }
            const workout = structuredClone(source);
            change(workout);
            if (job?.acknowledged) workout.version = job.acknowledged;
            const updated = {workout, before: job?.acknowledged ? undefined : job?.request || job?.before};
            if (job) await saveJob(accountId,updated);
            else await enqueueWorkout(accountId,updated);
            outbox = await pendingWorkouts(accountId);
          });
          requestBackgroundSync();
        }
        render();
        toast("Set time saved.");
        void flush();
        break;
      }
      case "set":
        enableRestAudio();
        await logSet(form, data);
        break;
      case "beverage": {
        if (form.dataset.busy) break;
        form.dataset.busy = "1";
        const account = state.account.id;
        try {
          const catalog = await beverageCatalog(account);
          if (submit.value==="identify") {
            const status = form.querySelector("[data-photo-status]");
            const queryBefore = form.elements.drinkQuery.value;
            submit.hidden=true;
            form.elements.photo.disabled=true;
            status.textContent="Identifying your drink...";
            try {
              const image = await mealImage(data.get("photo"));
              const result = await api("meal-photo","POST",{image,mode:"beverage"},account);
              if (!form.isConnected || state?.account.id!==account) break;
              const term = result.query || result.name;
              if (!term) throw new Error("Could not identify the drink. Try a clearer photo of the label or search by drink type.");
              status.textContent="Photo suggests "+(result.name || term)+". Choose a matching reference.";
              if (form.elements.drinkQuery.value===queryBefore) {
                form.elements.drinkQuery.value=term;
                form.elements.drinkQuery.dispatchEvent(new Event("input"));
                form.elements.beverageName.value=result.name || "";
              }
            } catch (error) {
              status.textContent=error.message;
              submit.hidden=false;
            } finally { form.elements.photo.disabled=false; }
            break;
          }
          const ref = catalog[data.get("fdcId")];
          const grams = Math.round(ref.portions[data.get("portion")][1]*Number(data.get("amount"))*100)/100;
          const food = {fdcId:data.get("fdcId"),grams,beverageName:data.get("beverageName").trim() || ref.name.slice(0,120)};
          await api("confirmed-meal","POST",{requestId:form.dataset.id,loggedOn:data.get("loggedOn"),eatenAt:data.get("eatenAt"),foods:[food]},account);
          if (state?.account.id===account) {
            form.closest("dialog")?.close(); await refresh(); goto("nutrition/"+data.get("loggedOn"));
            toast("Beverage saved and logged.");
          }
        } finally {delete form.dataset.busy;}
        break;
      }
      case "package-capture": {
        if (form.dataset.ready!=="true" || form.dataset.busy) break;
        form.dataset.busy="1";
        const account=state.account.id;
        try {
          const photos=form.packagePhotos;
          let values={}, message="";
          if (submit?.value==="scan") {
            try { values=await api("package-scan","POST",{photos},account); }
            catch (error) { message=error.message+" You can enter the label below."; }
          }
          if (form.isConnected && state?.account.id===account) {
            openDialog("Review packaged food",packageReview(photos,values,state.nutrition.micronutrientCatalog));
            root.querySelector('[data-form="package-save"]').packagePhotos=photos;
            if (message) root.querySelector("[data-dialog-error]").textContent=message;
          }
        } finally {delete form.dataset.busy;}
        break;
      }
      case "package-save": {
        const account=state.account.id;
        await api("packaged-food","POST",{...Object.fromEntries(data),requestId:form.dataset.id,photos:form.packagePhotos,micronutrients:readMicroRows(form)},account);
        if (state?.account.id===account) {
          form.closest("dialog")?.close(); await refresh(); render(); toast("Saved to My foods.");
        }
        break;
      }
      case "spoken-meal": {
        if (form.dataset.busy) break;
        form.dataset.busy="1";
        const account=state.account.id;
        const status=form.querySelector("[data-voice-status]");
        const id=form.dataset.id;
        const active=()=>state?.account.id===account && form.isConnected;
        const controls=[...form.elements].filter(el=>!el.disabled);
        controls.forEach(el=>el.disabled=true);
        try {
          await form.photoReady;
          const fields={id,transcript:data.get("transcript"),loggedOn:data.get("loggedOn"),eatenAt:data.get("eatenAt")};
          let draft=form.spokenDraft;
          if (!draft) {
            status.textContent="Saving your description...";
            draft=await api("meal-draft","POST",fields,account);
            form.spokenDraft=draft;
            form.dataset.revision=draft.revision;
          }
          if (form.photosChanged) {
            status.textContent="Saving photos...";
            const result=await api("spoken-photos","PUT",{id,revision:form.dataset.revision,photos:form.spokenPhotos},account);
            draft.revision=result.revision;
            form.dataset.revision=result.revision;
            form.photosChanged=false;
          }
          if (submit.value==="log") {
            await api("spoken-log","POST",{id,revision:form.dataset.revision,acceptShownItems:Boolean(draft.details.question)},account);
            if (active()) form.closest("dialog").close();
            if (state?.account.id===account) { await refresh(); goto("nutrition/"+draft.loggedOn); render(); toast("Meal logged for "+draft.loggedOn+"."); }
            break;
          }
          status.textContent="Draft saved. Looking up nutrition...";
          let found, message="";
          try {
            found=await api("spoken-lookup","POST",{...fields,revision:draft.revision},account);
          } catch (error) {
            message="Draft saved. "+error.message;
            found=await api("meal-draft&id="+encodeURIComponent(id),"GET",undefined,account);
          }
          if (state?.account.id!==account) break;
          await refresh();
          if (active()) {
            render();
            showSpokenMeal(found,found.loggedOn);
            if (message) root.querySelector("[data-voice-status]").textContent=message;
          } else if (state?.account.id===account && route()[0]==="nutrition" && !root.querySelector("dialog")) render();
        } finally { delete form.dataset.busy; controls.forEach(el=>el.disabled=false); }
        break;
      }
      case "meal-photo": {
        const account = state.account.id;
        const image = await mealImage(data.get("photo"));
        const loggedOn = root.querySelector("[data-nutrition-day]").value;
        let draft = await api("meal-draft","POST",{id:form.dataset.id,image,loggedOn,eatenAt:data.get("eatenAt")},account);
        const estimate = submit?.value==="estimate";
        let message = "Meal photo saved to drafts.";
        if (estimate) {
          try { draft = await estimateDraft(account,draft); }
          catch (error) { message += " " + error.message; }
        }
        if (state?.account.id===account) {
          form.closest("dialog")?.close();
          await refresh(); render();
          if (estimate) await showMealReview(account,draft);
          toast(message);
        }
        break;
      }
      case "confirmed-meal":
      case "nutrition-items":
      case "nutrition-entries": {
        const accountId = state.account.id;
        const payload = Object.fromEntries(data);
        if (form.querySelector("[data-micro-editor]")) payload.micronutrients=readMicroRows(form);
        if (form.dataset.form==="confirmed-meal") {
          if (form.mealDraft) payload.draftRevision = form.mealDraft.revision;
          delete payload.query;
          payload.foods = [...form.querySelectorAll("[data-meal-row]")].map(row=>({
            ...(row.querySelector('[name="itemId"]').value.startsWith("fdc-") ? {fdcId:row.querySelector('[name="itemId"]').value.slice(4)} : {itemId:row.querySelector('[name="itemId"]').value}),
            [row.querySelector('[name="unit"]').value]: row.querySelector('[name="amount"]').value
          }));
          delete payload.itemId;
          delete payload.unit;
          delete payload.amount;
        }
        if (payload.kind === "recipe") {
          payload.ingredients = [...form.querySelectorAll("[data-ingredient]")].map(row => ({
            itemId: row.querySelector("select").value, servings: row.querySelector("input").value
          }));
          delete payload.itemId;
          delete payload.servings;
        }
        await api(form.dataset.form,"POST",payload,accountId);
        form.closest("dialog")?.close();
        if (state?.account.id === accountId) {
          await refresh();
          if (route()[0] === "nutrition" && payload.loggedOn) goto("nutrition/" + payload.loggedOn);
          else render();
        }
        break;
      }
      case "health-reading": {
        const account=state.account.id;
        await api("health-reading",form.dataset.edit==="true" ? "PUT" : "POST",{...Object.fromEntries(data),id:form.dataset.id},account);
        if (state?.account.id===account) { await refresh(); render(); toast("Device reading saved."); }
        break;
      }
      case "measurement": {
        if (!navigator.onLine) throw new Error("Reconnect to save this measurement.");
        const accountId = state.account.id;
        const entry = await api("measurements", "POST",
          { ...Object.fromEntries(data), id: Number(form.dataset.id) }, accountId);
        if (state?.account.id === accountId) {
          await applyLogChange("measurements","id",entry.id,entry);
          toast("Measurement saved.");
        }
        break;
      }
      case "recovery": {
        if (!navigator.onLine) throw new Error("Reconnect to save this recovery entry.");
        const { hours, minutes, ...payload } = Object.fromEntries(data);
        if (hours !== "" || minutes !== "") payload.sleepMinutes = Number(hours)*60 + Number(minutes);
        const accountId = state.account.id;
        const entry = await api("recovery", form.dataset.edit === "true" ? "PUT" : "POST", payload, accountId);
        if (state?.account.id === accountId) {
          await applyLogChange("recovery","loggedOn",entry.loggedOn,entry);
          toast("Recovery saved.");
        }
        break;
      }
      case "restore": {
        const file = data.get("backup");
        if (!file?.size || file.size > 25000000) throw new Error("Choose a JSON backup up to 25 MB.");
        let backup;
        try { backup = JSON.parse(await file.text()); } catch { throw new Error("This file contains invalid JSON."); }
        await checkBackupReady();
        const counts = await api("restore", "POST", backup, state.account.id);
        await refresh();
        if (!draft) draft = unusedServerDraft();
        render();
        const added = Object.values(counts).reduce((sum, n) => sum + n, 0);
        toast("Backup restored. " + added + (added === 1 ? " record added." : " records added."));
        break;
      }
      case "openrouter-key": {
        const accountId = state.account.id;
        await api("openrouter-key","PUT",{key:data.get("key")},accountId);
        form.reset();
        if (state?.account.id === accountId) { await refresh(); render(); toast("OpenRouter key saved."); }
        break;
      }
      case "energy-settings": {
        const account = state.account.id;
        const select = form.querySelector("select");
        if (select) select.disabled=true;
        try {
          await api("energy-settings","PUT",Object.fromEntries(data),account);
          if (state?.account.id===account) { await refresh(); render(); toast("Calorie estimate updated."); }
        } catch (error) {
          if (select) select.value=state.settings[select.name] || "";
          throw error;
        } finally { if (select) select.disabled=false; }
        break;
      }
      case "settings":
        await api("settings", "PUT", Object.fromEntries(data));
        await refresh();
        if (!state.settings.restSeconds && rest) {
          rest = undefined;
          await persist();
        }
        render();
        toast("Settings saved.");
        break;
      case "schedule": {
        const routine = Number(form.dataset.id) ? state.routines.find(item => item.id === Number(form.dataset.id))
          : routines.predefinedRoutines(state).find(item => item.key === form.dataset.key);
        const weekdays = data.getAll("weekdays").map(Number);
        if (routine.id || weekdays.length) {
          await api("routines", "POST", { id: routine.id || 0, name: routine.name, category: routine.category,
            weekdays, exercises: routine.exercises }, state.account.id);
          await refresh();
        }
        render();
        toast("Schedule saved.");
        break;
      }
      case "routine":
        await api("routines", "POST", { id: Number(form.dataset.id), name: data.get("name"),
          category: data.get("category"), weekdays: data.getAll("weekdays").map(Number), exercises: [...form.querySelectorAll(".routine-step")].map(routines.readStep) });
        await refresh();
        render();
        toast("Routine saved.");
        break;
      case "equipment": {
        const equipment = { ...Object.fromEntries(data), id: Number(form.dataset.id), enabled: data.has("enabled"),
          weight: Number(data.get("weight")), quantity: Number(data.get("quantity")) };
        await api("equipment", "POST", equipment);
        await refresh();
        render();
        toast("Equipment saved.");
        break;
      }
      case "exercise": {
        const entry = { ...Object.fromEntries(data), id: Number(form.dataset.id), unilateral: data.has("unilateral"),
          estimate: data.has("estimate"), active: data.has("active"), dumbbellCount: Number(data.get("dumbbellCount")),
          secondary: data.getAll("secondary"),
          equipment: state.types.filter(type => Number(data.get("gear-" + type.type)) > 0)
            .map(type => ({ type: type.type, quantity: Number(data.get("gear-" + type.type)) })) };
        const result = await api("exercises", "POST", entry);
        await refresh();
        goto("exercise/" + result.id);
        toast("Exercise saved.");
        break;
      }
    }
  } catch (error) {
    if (form.dataset.form === "auth") {
      const password = form.elements.password.value;
      authError = error.message;
      render();
      root.querySelector('[name="email"]').value = data.get("email");
      root.querySelector('[name="password"]').value = password;
    } else {
      const dialogError = form.closest("dialog")?.querySelector("[data-dialog-error]");
      if (dialogError) dialogError.textContent = error.message;
      else toast(error.message);
    }
  } finally {
    if (submit) submit.disabled = false;
  }
});

window.addEventListener("hashchange", () => {
  render();
  const entry = history.state?.setHistory;
  window.scrollTo(0, route()[0] === "progress" && entry?.accountId === state?.account?.id ? entry?.scrollY || 0 : 0);
});
document.querySelector(".skip-link").addEventListener("click", event => {
  event.preventDefault();
  document.querySelector("#main")?.focus();
});
window.addEventListener("offline", () => { offline = true; status(); });
window.addEventListener("online", () => {
  offline = false;
  status();
  if (state) { void flush(); void syncFavorites().catch(() => {}); }
  else void init();
});
// A restored countdown may need a fresh user gesture after the page reloads.
for (const event of ["click", "keydown"]) {
  document.addEventListener(event, () => {
    if (rest && rest.endsAt > Date.now() && restAudio?.state !== "running") enableRestAudio();
  }, { capture: true });
}
function isEnergyPage() {
  const [name, id] = route();
  return name === "nutrition" && ["energy", "exercise-burn"].includes(id);
}
let refreshingEnergyDay = false;
async function checkEnergyDay() {
  if (refreshingEnergyDay || document.hidden || !isEnergyPage() || root.querySelector("dialog") ||
      !state?.energy?.day || state.energy.day === localToday()) return;
  render();
  if (!navigator.onLine) return;
  refreshingEnergyDay = true;
  try {
    await refresh();
    if (isEnergyPage() && !root.querySelector("dialog")) render();
  } catch { /* Keep the offline baseline until the next refresh. */ }
  finally { refreshingEnergyDay = false; }
}
setInterval(checkEnergyDay, 60000);
document.addEventListener("visibilitychange", () => {
  void checkEnergyDay();
  updateRest();
  if (document.visibilityState === "visible" && navigator.onLine) {
    void flush();
    void syncFavorites().catch(() => {});
  }
});
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  if (!root.contains(document.activeElement) || document.activeElement === document.body) render();
});
color.addEventListener("change", applyTheme);
setInterval(updateRest, 250);
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js", { type: "module", updateViaCache: "none" }).catch(console.error);
  navigator.serviceWorker.addEventListener("message", event => {
    if (event.data?.type === workoutSyncTag && state?.account.id === event.data.accountId) void flush();
  });
}
void init().catch(error => {
  state = undefined;
  authError = error.message;
  render();
});
