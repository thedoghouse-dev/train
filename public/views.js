const strokes = {
  nutrition: '<path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18M19 21V3c-4 2-5 8-4 10h4"/>',
  lift: '<path d="M6 6v12m12-12v12M3 9v6m18-6v6M6 12h12"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6"/>',
  exercises: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  progress: '<path d="M3 3v18h18M7 15l4-4 4 2 5-6"/>',
  settings: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="17" r="2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  stack: '<path d="m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v6m-4 0h8"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  wifi: '<path d="M3 9a14 14 0 0 1 18 0M6 12a9 9 0 0 1 12 0m-9 3a4 4 0 0 1 6 0m-3 4h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>'
};
export const icon = name => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${strokes[name] || strokes.lift}</svg>`;
export const h = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
export const number = value => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
export const date = value => new Date(Number(value)).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
export const options = (items, selected) => items.map(([value, label]) =>
  `<option value="${h(value)}" ${String(value) === String(selected) ? "selected" : ""}>${h(label)}</option>`).join("");
export const field = (label, markup) => `<label class="field"><span>${label}</span>${markup}</label>`;
const brand = `<a class="brand" href="#home"> <img class="mark" src="./train-192.png" alt=""><span>Train</span></a>`;
const tabs = [["home", "Exercise", "lift"], ["nutrition", "Nutrition", "nutrition"], ["progress", "Progress", "progress"], ["settings", "Settings", "settings"]];
const categories = {
  weight: "Heaviest weight", estimated_1rm: "Estimated 1RM", actual_1rm: "Tested 1RM",
  reps: "Rep record", set_volume: "Set volume", session_volume: "Session volume", duration: "Longest hold"
};

export function authView(register, error, unavailable, canRegister = true) {
  return `<main class="auth-layout" id="main" tabindex="-1">
    <div class="auth-photo">
      ${brand}
      <div><h1>Build strength.<br>Track every set.</h1><p>Your personal workout log.</p></div>
    </div>
    <div class="auth-main"><div class="auth-card">
      <h2>${register ? "Create your account" : "Welcome back"}</h2>
      <p>${register ? "Start logging workouts, meals, and measurements." : "Sign in to see your workouts, nutrition, and progress."}</p>
      <form data-form="auth">
        ${field("Email", '<input type="email" name="email" autocomplete="email" required maxlength="254">')}
        ${field("Password", `<input type="password" name="password" autocomplete="${register ? "new-password" : "current-password"}" required minlength="${register ? 12 : 1}" maxlength="256">`)}
        ${register ? '<small class="muted">Use at least 12 characters.</small>' : ""}
        ${error ? `<p class="error" role="alert">${h(error)}</p>` : ""}
        <button class="primary wide" type="submit">${register ? "Create account" : "Sign in"} ${icon("arrow")}</button>
      </form>
      ${canRegister ? `<button class="text-button" data-action="auth-mode">${register ? "Already have an account? Sign in" : "New here? Create an account"}</button>` : ""}
      ${unavailable ? '<button class="secondary" data-action="retry-auth">Retry connection</button>' : ""}
    </div></div>
  </main>`;
}

export function layout({ state, route, draft, syncing, offline, blocked, page, canInstall }) {
  const library = ["home", "routines", "exercises", "exercise"].includes(route);
  const selected = library || route === "workout" ? "home" : ["history", "sync", "measurements", "recovery"].includes(route) ? "progress" : route;
  const status = blocked ? "Sync needs attention" : offline ? "Offline" : syncing ? "Saving…" : "Synced";
  const section = tabs.find(([path]) => path === route);
  const heading = route === "home"
    ? `<h1 class="visually-hidden">Exercise</h1><span class="home-date">${new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>`
    : section ? `<h1 class="section-title">${section[1]}</h1>`
      : `<span class="mobile-brand">${brand}</span><span class="top-title">${tabs.find(([path]) => path === selected)?.[1] || "Train"}</span>`;
  const navigation = tabs.map(([path, label, glyph]) => `<a href="#${path}" class="nav-link ${path === selected ? "selected" : ""}" ${path === selected ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></a>`).join("");
  const trainingLinks = library ? `<nav class="training-links" aria-label="Exercise sections">
    ${[["home", "Today"], ["routines", "Routines"], ["exercises", "Exercise library"]].map(([path, label]) =>
      `<a href="#${path}" ${path === (route === "exercise" ? "exercises" : route) ? 'aria-current="location"' : ""}>${label}</a>`).join("")}
  </nav>` : "";
  return `<div class="shell"><aside class="sidebar">${brand}<nav aria-label="Main navigation">${navigation}</nav>
    <div class="sidebar-foot">${canInstall ? `<button class="text-button" data-action="install">Install Train</button>` : ""}
      <div class="account"><span class="avatar">${h(state.account.email[0].toUpperCase())}</span><span><b>My account</b><small title="${h(state.account.email)}">${h(state.account.email)}</small></span></div>
    </div>
  </aside>
  <main class="main" id="main" tabindex="-1"><header class="topbar">${heading}
    <div class="top-actions"><span class="sync ${blocked || offline ? "warn" : ""}" data-sync>${icon("wifi")} ${status}</span>
    <a class="chip queue-link" href="#sync" data-queue-link hidden></a>
    ${draft && draft.status !== "completed" && route !== "workout" ? '<a class="secondary compact" href="#workout">Resume session</a>' : ""}</div>
  </header><div class="content">${trainingLinks}${page}</div></main></div>`;
}

export function title(name, description = "", action = "") {
  return `<div class="page-heading"><div><h1>${name}</h1>${description ? `<p>${description}</p>` : ""}</div>${action}</div>`;
}
const empty = message => `<p class="empty">${message}</p>`;
const completed = state => state.workouts.filter(workout => workout.status === "completed").toSorted((a, b) => b.finishedAt - a.finishedAt);

function workoutWeekChart(workouts, now) {
  const counts = Array(7).fill(0);
  for (const workout of workouts) {
    const weekday = new Date(Number(workout.finishedAt)).getDay();
    counts[(weekday - now.getDay() + 6 + 7) % 7]++;
  }
  const peak = Math.max(1, ...counts);
  const days = counts.map((count, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
    const label = day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    const caption = label + " · " + count + (count === 1 ? " workout" : " workouts");
    return `<li title="${h(caption)}" aria-label="${h(caption)}"><span class="week-track" aria-hidden="true"><i style="height:${100 * count / peak}%"></i></span>
      <span aria-hidden="true">${day.toLocaleDateString(undefined, {weekday:"short"})} <b>${count}</b></span></li>`;
  });
  return `<ol class="workout-week" aria-label="Completed workouts per day, past seven days">${days.join("")}</ol>`;
}

function calendar(workouts, now) {
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const marked = new Set(workouts.filter(workout => workout.finishedAt >= +first && workout.finishedAt < +next)
    .map(workout => new Date(Number(workout.finishedAt)).getDate()));
  const slots = Array.from({ length: offset + count }, (_, index) => {
    const day = index - offset + 1;
    if (day < 1) return "<span></span>";
    return `<span class="day ${marked.has(day) ? "trained" : ""} ${day === now.getDate() ? "today" : ""}" aria-label="${day}${marked.has(day) ? ", workout completed" : ""}">${day}</span>`;
  });
  return `<div class="calendar-grid">${["M", "T", "W", "T", "F", "S", "S"].map(day => `<span class="weekday">${day}</span>`).join("")}${slots.join("")}</div>`;
}

function weekStart(date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - (date.getDay() + 6) % 7 + offset * 7);
}

function recordValue(record) {
  const unit = record.category === "duration" ? "sec" : record.category === "reps" ? "reps" :
    record.scope.startsWith("per_dumbbell") && /^(weight|estimated_1rm|actual_1rm)$/.test(record.category) ? "lb each" : "lb";
  return `${number(record.value)} ${unit}`;
}

function recordRow(record, state) {
  const exercise = state.exercises.find(item => item.id === record.exerciseId);
  const historyExercise = state.workouts.find(item => item.id === record.workoutId)?.exercises.find(item => item.exerciseId === record.exerciseId);
  const scope = record.scope.split(":");
  const side = scope.find(part => part === "left" || part === "right");
  const atWeight = record.category === "reps" && Number(scope[3]) > 0
    ? ` · ${number(scope[3])} lb${scope[0] === "per_dumbbell" ? " each" : ""}` : "";
  return `<div class="data-row"><span class="row-icon">${icon("trophy")}</span><div><b>${h(historyExercise?.name || exercise?.name || "Exercise")}</b><small>${categories[record.category]}${atWeight}${side ? " · " + side : ""}</small></div><strong>${recordValue(record)}</strong></div>`;
}

function setTimeRange(workout) {
  const times = workout.exercises.flatMap(entry => entry.sets.map(set => set.performedAt).filter(Boolean));
  if (!times.length) return "";
  const first = new Date(Math.min(...times));
  const last = new Date(Math.max(...times));
  const format = {hour: "numeric", minute: "2-digit"};
  if ([first, last].some(time => time.toDateString() !== new Date(workout.finishedAt).toDateString())) {
    Object.assign(format, {month: "short", day: "numeric"});
  }
  const start = first.toLocaleString(undefined, format);
  const end = last.toLocaleString(undefined, format);
  return start === end ? start : start + " – " + end;
}

function historyRow(workout) {
  const count = workout.exercises.length;
  const times = setTimeRange(workout);
  return `<a class="data-row linked" href="#history/${h(workout.id)}"><span class="row-icon">${icon("lift")}</span>
    <div><b>${h(workout.title)}</b><small>${date(workout.finishedAt)}${times ? " · " + times : ""} · ${count} ${count === 1 ? "exercise" : "exercises"}${workout.syncPending ? " · Pending sync" : ""}</small></div>
    <span>${icon("arrow")}</span></a>`;
}

export function scheduledDays(routine) {
  return routine.weekdays ?? (routine.weekday >= 0 ? [routine.weekday] : []);
}

function todaysBlocks(history, draft, now) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const workouts = draft ? [draft, ...history.filter(item => item.id !== draft.id)] : history;
  const blocks = [];
  const inDay = time => time >= +start && time < +end;
  const order = set => set.performedAt || Infinity;
  for (const workout of workouts) {
    const sameDay = inDay(workout.startedAt) && (!workout.finishedAt || inDay(workout.finishedAt));
    for (const entry of workout.exercises) {
      const sets = entry.sets.filter(set => set.performedAt ? inDay(set.performedAt) : sameDay)
        .sort((a, b) => order(a) - order(b));
      if (sets.length) blocks.push({workoutId: workout.id, version: workout.version, entry, sets});
    }
  }
  return blocks.sort((a, b) => order(a.sets[0]) - order(b.sets[0]));
}

function deleteLoggedButton(id, version, entry, index) {
  const isSet = index !== undefined;
  return `<button type="button" class="text-button" data-action="delete-logged" data-id="${h(id)}" data-version="${version}" data-entry="${h(entry.id)}" ${isSet ? `data-position="${index+1}"` : ""}>${isSet ? "Delete set" : "Delete logged exercise"}</button>`;
}

function blockTimeline(blocks, routine) {
  const clock = new Intl.DateTimeFormat(undefined, {hour: "numeric", minute: "2-digit"});
  const rows = blocks.map(({workoutId, version, entry, sets}) => {
    const timed = sets.filter(set => set.performedAt);
    const first = timed.length ? clock.format(timed[0].performedAt) : "Time not recorded";
    const last = timed.length ? clock.format(timed.at(-1).performedAt) : first;
    const outside = routine && !routine.exercises.some(step => step.exerciseId === entry.exerciseId);
    return `<li><details data-block-key="${h(workoutId)}-${h(entry.id)}"><summary><span class="block-time">${first}${first === last ? "" : " – " + last}</span>
      <b>${h(entry.name)}</b> · ${sets.length} ${sets.length === 1 ? "set" : "sets"}${outside ? ` <span class="chip">Outside ${h(routine.name)}</span>` : ""}</summary>
      <ol class="block-sets">${sets.map(set => `<li value="${entry.sets.indexOf(set)+1}"><button type="button" class="text-button" data-action="timeline-time" data-id="${h(workoutId)}" data-entry="${h(entry.id)}" data-index="${entry.sets.indexOf(set)}">${set.performedAt ? clock.format(set.performedAt) : "Time not recorded"}</button> · ${h(setLabel(set, entry))}${set.kind === "warmup" ? " · Warm-up" : ""} · ${deleteLoggedButton(workoutId,version,entry,entry.sets.indexOf(set))}</li>`).join("")}</ol>
      ${deleteLoggedButton(workoutId,version,entry)}
    </details></li>`;
  });
  return `<section class="card panel daily-blocks" aria-labelledby="daily-blocks-heading">
    <h2 id="daily-blocks-heading">Today’s exercise timeline</h2>
    ${rows.length ? `<ol class="block-list">${rows.join("")}</ol>` : '<p class="muted">Your first set today will appear here.</p>'}</section>`;
}

const photoNames = ["Incline dumbbell press","One-arm dumbbell row","Dumbbell lateral raise","Hammer curl","Seated dumbbell shoulder press","Dumbbell reverse fly","Push-ups","Overhead dumbbell triceps extension","Goblet squat","Dumbbell Romanian deadlift","Dumbbell reverse lunge","Standing calf raise","Glute bridge","Dead bug","Plank","Dumbbell bench press","Bodyweight squat","Dumbbell chest fly","Dumbbell shrug","Dumbbell pullover"];

const morePhotoNames = ["Dumbbell floor press","Standing dumbbell curl","Seated dumbbell curl","Concentration curl","Alternating dumbbell curl","Lying dumbbell triceps extension","Dumbbell triceps kickback","Close-grip push-up","Standing dumbbell shoulder press","Dumbbell front raise","Bent-over dumbbell row","Dumbbell squat","Dumbbell split squat","Side plank","Crunch","Dumbbell farmer's carry","Dumbbell squeeze press","Bird dog","Dumbbell suitcase hold"];

function exerciseThumb(item) {
  const first = item.owned ? -1 : photoNames.indexOf(item.name);
  const index = first >= 0 || item.owned ? first : morePhotoNames.indexOf(item.name);
  if (index < 0) return `<span aria-hidden="true" class="exercise-thumb">${icon("lift")}</span>`;
  return `<span aria-hidden="true" class="exercise-thumb has-photo${first < 0 ? " more-photos" : ""}"
    style="background-position:${index%5*25}% ${Math.floor(index/5)*100/3}%"></span>`;
}

function calendarDay(time) {
  const local = new Date(time);
  return Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()) / 86400000;
}

function openDayPicks(available, routines, todaySets, muscleLast, previous, now, swaps, eligible, favorites) {
  const byId = new Map(available.map(item => [item.id, item]));
  const routineIds = new Set();
  const upcoming = new Map();
  let nextRoutine;
  for (const plan of routines) {
    const days = scheduledDays(plan).map(day => (day - now.getDay() + 7) % 7);
    const soonest = Math.min(...days.filter(day => day > 0));
    const muscles = new Set();
    if (Number.isFinite(soonest) && (!nextRoutine || soonest < nextRoutine.days)) {
      nextRoutine = {name: plan.name, days: soonest, muscles};
    }
    for (const step of plan.exercises) {
      routineIds.add(step.exerciseId);
      const muscle = byId.get(step.exerciseId)?.muscle;
      if (muscle) muscles.add(muscle);
      if (muscle && soonest <= 2) upcoming.set(muscle, Math.min(soonest, upcoming.get(muscle) ?? Infinity));
    }
  }
  const today = calendarDay(now);
  const ranked = available.filter(item => eligible(item) && !todaySets.has(item.id)).map(item => {
    const last = muscleLast.get(item.muscle);
    const daysSince = last ? today - calendarDay(last) : null;
    const daysRested = Math.min(7, daysSince ?? 4);
    const next = upcoming.get(item.muscle);
    const priority = daysRested - (next === 1 ? 6 : next === 2 ? 3 : 0);
    return {item, daysSince, nextRoutine, nextGroupDay: next, priority, familiar: previous.get(item.id)?.time || 0, inRoutine: routineIds.has(item.id)};
  }).sort((a,b) => Number(a.daysSince === 0) - Number(b.daysSince === 0) ||
    b.priority - a.priority || b.familiar - a.familiar || b.inRoutine - a.inRoutine);
  const picks = ranked.filter(({item}) => favorites.has("exercise-" + item.id)).slice(0,3);
  const groups = new Set(picks.map(({item}) => item.muscle));
  for (const candidate of ranked) {
    if (picks.length === 3) break;
    const group = candidate.item.muscle;
    if (!group || groups.has(group)) continue;
    picks.push(candidate);
    groups.add(group);
  }
  const defaults = picks.concat(ranked.filter(candidate => !picks.includes(candidate))).slice(0,3);
  const selected = [];
  const used = new Set();
  for (const [index, base] of defaults.entries()) {
    const preferred = ranked.find(candidate => candidate.item.id === swaps[base.item.id] &&
      candidate.item.muscle && candidate.item.muscle === base.item.muscle);
    if (preferred && !used.has(preferred)) {
      selected[index] = preferred;
      used.add(preferred);
    }
  }
  for (const [index, base] of defaults.entries()) {
    if (!selected[index] && !used.has(base)) {
      selected[index] = base;
      used.add(base);
    }
  }
  for (const [index, base] of defaults.entries()) {
    if (selected[index]) continue;
    selected[index] = ranked.find(candidate => candidate.item.muscle === base.item.muscle && !used.has(candidate));
    used.add(selected[index]);
  }
  return selected.map((pick,index) => {
    const options = ranked.filter(candidate => candidate.item.muscle && candidate.item.muscle === pick.item.muscle &&
      (candidate === pick || !selected.includes(candidate)));
    return {...pick, baseId:defaults[index].item.id, options:options.map(option => option.item)};
  });
}

function swapCard(content, item, key, options, lastLogged, recommendations, original) {
  const alternatives = options.filter(other => other.id !== item.id).sort((a,b) =>
    Number(b.id === original?.id) - Number(a.id === original?.id) || a.name.localeCompare(b.name));
  const enabled = alternatives.length > 0;
  return `<div class="suggestion-card">${content}
    <button type="button" class="secondary compact swap-choice" data-action="swap-choice" data-id="${h(key)}" aria-haspopup="dialog"
      aria-label="Swap ${h(item.name)}" ${enabled ? "" : "disabled"}>Swap</button>
    <template><div class="exercise-choices">${alternatives.map(other => {
      const restore = other.id === original?.id;
      const last = lastLogged.get(other.id);
      const label = (restore ? "Restore original · " : "") + other.name;
      const detailsId = "swap-last-" + other.id;
      return `<button type="button" class="daily-choice" data-action="select-swap" data-id="${h(key)}" data-option="${other.id}"
        aria-label="${h(label)}" aria-describedby="${detailsId}" ${restore ? "data-restore" : ""}>
        ${exerciseThumb(other)}<span><b>${h(label)}</b><span id="${detailsId}">${last ?
          `<small>Last logged · ${date(last.time)}</small><small>${h(setLabel(last.set,last.entry))}${last.set.kind === "warmup" ? " · Warm-up" : ""}</small>` :
          "<small>Never logged</small>"}${nextSetLines(other,recommendations?.[other.id])}</span></span></button>`;
    }).join("")}</div></template></div>`;
}

function routineForToday(plan, exercises, swaps) {
  if (!plan) return;
  const reserved = new Set(plan.exercises.map(step => step.exerciseId));
  const steps = plan.exercises.map((step, index) => {
    const key = `routine-${plan.id}-${index}-${step.exerciseId}`;
    const original = exercises.find(item => item.id === step.exerciseId);
    const preferred = exercises.find(item => item.id === swaps[key] && item.available);
    const replace = preferred && original?.available && original.muscle && original.muscle === preferred.muscle && !reserved.has(preferred.id);
    if (replace) reserved.add(preferred.id);
    return {...step, exerciseId: replace ? preferred.id : step.exerciseId, original, key};
  });
  return {...plan, exercises:steps};
}

export function homeFavorites(state, favorites) {
  const items = state.exercises.filter(item => favorites.has("exercise-" + item.id))
    .sort((a,b) => a.name.localeCompare(b.name));
  if (!items.length) return '<p class="empty">Star an exercise on the Today tab or in a routine to see it here.</p>';
  return `<div class="exercise-choices">${items.map(item => `<div class="home-favorite-row"><button type="button" class="daily-choice"
    data-action="home-exercise" data-id="${h(item.id)}" ${item.available ? "" : "disabled"}>
    ${exerciseThumb(item)}<span><b>${h(item.name)}</b><small>${item.available
      ? h(state.muscles.find(group => group.id === item.muscle)?.name || item.muscle)
      : "Unavailable with your current equipment"}</small></span></button>
    <button type="button" class="icon-button favorite suggestion-star" data-action="routine-favorite"
      data-id="exercise-${h(item.id)}" aria-label="Unstar ${h(item.name)}" aria-pressed="true">★</button></div>`).join("")}</div>`;
}

function dailyChoices(state, routine, history, blocks, now, swaps, favorites) {
  const available = state.exercises.filter(item => item.available);
  const steps = (routine?.exercises || []).map((step, index) => ({index, item: available.find(item => item.id === step.exerciseId)})).filter(step => step.item);
  const previous = new Map();
  const lastLogged = new Map();
  const muscleLast = new Map();
  const todaySets = new Map();
  for (const {entry, sets} of blocks) {
    if (!todaySets.has(entry.exerciseId)) todaySets.set(entry.exerciseId, []);
    todaySets.get(entry.exerciseId).push(...sets);
  }
  for (const session of history) {
    for (const entry of session.exercises) {
      for (const set of entry.sets) {
        const time = set.performedAt || session.finishedAt || session.startedAt;
        if (!time || time > now.getTime()) continue;
        if (time >= (lastLogged.get(entry.exerciseId)?.time || 0)) lastLogged.set(entry.exerciseId, {time,entry,set});
        if (entry.muscle && set.kind === "working") {
          muscleLast.set(entry.muscle, Math.max(time, muscleLast.get(entry.muscle) || 0));
        }
        if (set.kind === "working" && (!previous.has(entry.exerciseId) || time >= previous.get(entry.exerciseId).time)) {
          previous.set(entry.exerciseId, {entry, set, time});
        }
      }
    }
  }
  const localDay = new Date(calendarDay(now) * 86400000).toISOString().slice(0,10);
  const sore = new Set((state.muscleSoreness || []).filter(flag => flag.loggedOn === localDay).map(flag => flag.muscle));
  const muscleName = id => state.muscles.find(group => group.id === id)?.name || id;
  const rotation = state.recoveryRotation;
  function recoveryReason(item) {
    const flagged = [item.muscle, ...(item.secondary || [])].find(id => sore.has(id));
    if (flagged) return muscleName(flagged) + " flagged sore today";
    if (rotation?.preferOtherUntil[item.muscle] > +now)
      return muscleName(item.muscle) + " trained within the past " + rotation.hours + " hours";
    return "";
  }
  const eligible = item => !recoveryReason(item);
  const recoveryNote = sore.size || available.some(item => !eligible(item)) ?
    `<p class="muted">${sore.size ? "Flagged sore today: " + h([...sore].map(muscleName).join(", ")) + ". " : ""}${rotation ? "Suggestions favor groups with " + rotation.hours + " hours between sessions" + (state.settings.age ? " for your profile age of " + h(state.settings.age) : "") + ". " : ""}<a href="#recovery">View recovery</a></p>` : "";
  let suggested = false;
  function pickReason(pick) {
    const {item, daysSince, nextRoutine, nextGroupDay} = pick;
    const group = state.muscles.find(group => group.id === item.muscle)?.name || item.muscle || "Muscle group unknown";
    const history = daysSince === null ? "No working sets logged" : daysSince === 0 ? "Trained today" :
      `Last trained ${daysSince} ${daysSince === 1 ? "day" : "days"} ago`;
    let schedule = "No upcoming routine scheduled.";
    if (nextRoutine) {
      const nextDate = new Date(now);
      nextDate.setDate(nextDate.getDate() + nextRoutine.days);
      const when = nextRoutine.days === 1 ? "Tomorrow" : nextDate.toLocaleDateString(undefined, {weekday:"long"});
      const overlaps = nextRoutine.muscles.has(item.muscle);
      schedule = `${when} · ${nextRoutine.name} ${overlaps ? "also trains this group" : "works other groups"}.`;
      if (!overlaps && nextGroupDay === 2) schedule += " This group is scheduled the following day.";
    }
    return `<small>${h(group)} · ${history}</small><small>${h(schedule)}</small>`;
  }
  function card(item, index, pick, replaced) {
    const sets = (todaySets.get(item.id) || []).filter(set => set.kind === "working");
    const done = item.unilateral ? ["left","right"].every(side => sets.filter(set => set.side === side).length >= 3) : sets.length >= 3;
    const next = index != null && eligible(item) && !done && !suggested;
    if (next) suggested = true;
    const last = previous.get(item.id);
    const details = `${pick ? pickReason(pick) : ""}<small>${lastLogged.has(item.id) ? "Last logged · " + date(lastLogged.get(item.id).time) : "Never logged"}</small>
      ${last ? `<small>Last set · ${h(setLabel(last.set,last.entry))}</small>` : ""}`;
    const starred = favorites.has("exercise-" + item.id);
    const favoriteButton = pick ? `<button type="button" class="icon-button favorite suggestion-star"
      data-action="routine-favorite" data-id="exercise-${h(item.id)}" aria-label="Favorite ${h(item.name)}"
      aria-pressed="${starred}">${starred ? "★" : "☆"}</button>` : "";
    const suggestedCard = pick || index != null;
    return `<button type="button" class="daily-choice" data-action="home-exercise" data-id="${h(item.id)}" data-search-name="${h(item.name.toLowerCase())}"
      ${index == null ? "" : `data-routine="${h(routine.id)}" data-step="${index}"`}>
      ${exerciseThumb(item)}
      <span><b>${h(item.name)}</b>${index != null && !eligible(item) ? `<small>${h(recoveryReason(item))}</small>` : ""}${replaced ? `<small>Today in place of ${h(replaced.name)}</small>` : ""}<small>${next ? "Up next · " : ""}${done ? icon("check")+" Block complete" : sets.length ? sets.length+" working sets today" : "3 sets"+(item.unilateral ? " per side" : "")}</small>
      ${nextSetLines(item,state.recommendations?.[item.id])}
      ${suggestedCard ? "" : details}${done ? "<small>Log more sets →</small>" : ""}</span></button>${favoriteButton}${suggestedCard ? suggestionGuide(item) : ""}${suggestedCard ? `<details class="exercise-context"><summary>Details</summary><div>${details}</div></details>` : ""}`;
  }
  const others = available.filter(item => !steps.some(step => step.item.id === item.id));
  const extra = routine ? others.filter(item => todaySets.has(item.id)) : [];
  const libraryItems = routine ? others.filter(item => !todaySets.has(item.id)) : others;
  const extraSection = extra.length ? `<section aria-label="Outside today’s routine"><h3>Outside today’s routine</h3>
    <div class="daily-grid">${extra.map(item => card(item)).join("")}</div></section>` : "";
  const library = `<label class="field">Find an exercise<input type="search" data-home-search placeholder="Search by name"></label><div class="daily-grid">${libraryItems.map(item => card(item)).join("")}</div><p data-home-empty ${libraryItems.length ? "hidden" : ""}>No matching exercises.</p>`;
  const browse = libraryItems.length ? `<details class="other-exercises"><summary>Choose another exercise</summary>${library}</details>` : "";
  function suggestions() {
    const picks = openDayPicks(available, state.routines || [], todaySets, muscleLast, previous, now, swaps, eligible, favorites);
    if (picks.length) return `<div class="daily-grid">${picks.map(pick => swapCard(card(pick.item, null, pick), pick.item, pick.baseId, pick.options, lastLogged, state.recommendations)).join("")}</div>`;
    const reason = available.some(item => !eligible(item)) ? "Consider a rest day. No other suitable exercise is available to suggest today." :
      available.length ? "You’ve logged every available exercise today." : "No exercises available.";
    return `<p class="muted">${reason}</p>`;
  }
  const allFavorites = `<div data-home-removals="${h(state.account.id)}"></div><button type="button" class="text-button" data-action="all-home-favorites" aria-haspopup="dialog">See all favorites</button>`;
  if (!routine) return `<section class="card panel daily-menu"><h2>Suggested exercises</h2>${recoveryNote}${suggestions()}${allFavorites}${browse}</section>`;
  const reserved = new Set(routine.exercises.flatMap(step => [step.exerciseId, step.original?.id]));
  function scheduledCard({item,index}) {
    const {original,key} = routine.exercises[index];
    const options = available.filter(other => original.muscle && other.muscle === original.muscle &&
      (other.id === item.id || (eligible(other) && (other.id === original.id || (!reserved.has(other.id) && !todaySets.has(other.id))))));
    return swapCard(card(item,index,null,item !== original && original),item,key,options,lastLogged,state.recommendations,original);
  }
  const ready = steps.filter(({item}) => eligible(item));
  const deferred = steps.filter(({item}) => !eligible(item));
  const starred = ready.filter(({item}) => favorites.has("exercise-" + item.id));
  const remaining = ready.filter(({item}) => !favorites.has("exercise-" + item.id));
  const grid = entries => `<div class="daily-grid">${entries.map(scheduledCard).join("")}</div>`;
  const main = grid(starred.length ? starred : ready);
  // Anchor the rotation to local calendar weeks so refreshes keep the same suggestion.
  const week = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000 + 3) / 7);
  const variety = starred.length && remaining.length && week % 2 === 0
    ? remaining[Math.floor(week / 2) % remaining.length] : null;
  return `<section class="card panel daily-menu"><h2>${h(routine.name)}</h2>${recoveryNote}
    ${!ready.length && deferred.length ? `<h3>Suggested instead</h3>${suggestions()}` : `<h3>${starred.length ? "Your favorite exercises" : "Today’s scheduled exercises"}</h3>${main}`}
    ${deferred.length ? `<details><summary>Set aside for recovery (${deferred.length})</summary>${grid(deferred)}</details>` : ""}
    ${variety ? `<section><h3>Try something different</h3>${grid([variety])}</section>` : ""}
    ${starred.length && remaining.some(step => step !== variety) ? `<details><summary>Other exercises in this routine</summary>
      ${grid(remaining.filter(step => step !== variety))}</details>` : ""}
    ${extraSection}${allFavorites}${browse}</section>`;
}

function weightSummary(measurements) {
  const weights = measurements.filter(entry => entry.weightLb != null)
    .sort((a,b) => b.measuredOn.localeCompare(a.measuredOn) || b.id - a.id)
    .slice(0,12).reverse();
  const latest = weights.at(-1);
  if (!latest) return empty("Log a weigh-in to start tracking your weight.");
  const metric = `<div><dl class="summary-metrics weight-metric"><div><dt>Latest weight</dt>
    <dd>${number(latest.weightLb)} <small>lb</small></dd></div></dl><small>${h(latest.measuredOn)}</small></div>`;
  const historyLink = '<a href="#measurements/weight" class="weight-history-link" aria-label="View full weigh-in history">';
  if (weights.length === 1) return `${metric}${historyLink}View history ${icon("arrow")}</a>`;

  const first = weights[0];
  const start = Date.parse(first.measuredOn);
  const elapsed = Date.parse(latest.measuredOn) - start;
  if (!elapsed) return metric;
  const values = weights.map(entry => Number(entry.weightLb));
  const high = Math.max(...values);
  const low = Math.min(...values);
  const points = weights.map((entry,i) => {
    const x = 4 + 152 * (Date.parse(entry.measuredOn) - start) / elapsed;
    const y = high === low ? 22 : 36 - 28 * (values[i] - low) / (high - low);
    return [x.toFixed(2), y.toFixed(2)];
  });
  const delta = Math.round((latest.weightLb - first.weightLb) * 100) / 100;
  const change = delta === 0 ? "No change" : (delta > 0 ? "+" : "") + number(delta) + " lb";
  const [lastX,lastY] = points.at(-1);
  return `<div class="weight-summary">${metric}<figure class="weight-trend">${historyLink}
    <svg viewBox="0 0 160 44" role="img" aria-label="Weight trend across ${weights.length} weigh-ins, from ${number(first.weightLb)} to ${number(latest.weightLb)} pounds">
      <polygon points="4,42 ${points.join(" ")} 156,42" fill="currentColor" opacity=".09"/>
      <polyline points="${points.join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="${lastX}" cy="${lastY}" r="3" fill="currentColor"/>
    </svg><span class="weight-history-caption">${change} since <time>${h(first.measuredOn)}</time> ${icon("arrow")}</span></a>
    </figure></div>`;
}

export function home(state, draft, blockHistory = state.workouts, swaps = {}, favorites = new Set()) {
  const workouts = completed(state);
  const now = new Date();
  const blocks = todaysBlocks(blockHistory, draft, now);
  const monday = weekStart(now);
  const startOfWindow = days => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1).getTime();
  const weekWorkouts = workouts.filter(workout => workout.finishedAt >= +monday);
  const start30 = startOfWindow(30);
  const start7 = startOfWindow(7);
  const past30 = workouts.filter(workout => workout.finishedAt >= start30 && workout.finishedAt <= +now);
  const past7 = past30.filter(workout => workout.finishedAt >= start7);
  const muscleIds = new Set(weekWorkouts.flatMap(workout => workout.exercises.filter(exercise => exercise.sets.length).map(exercise => exercise.muscle)));
  const active = draft && draft.status !== "completed";
  const scheduled = state.routines?.find(item => scheduledDays(item).includes(now.getDay()));
  const routine = routineForToday(scheduled, state.exercises, swaps);
  const last = workouts[0];
  const recentByExercise = new Map();
  for (const entry of workouts.flatMap(workout => workout.exercises)) {
    if (entry.sets.length && !recentByExercise.has(entry.exerciseId)) recentByExercise.set(entry.exerciseId, entry);
    if (recentByExercise.size === 4) break;
  }
  const recentExercises = [...recentByExercise.values()];
  return `${draft?.status === "paused" && draft.exercises.length ? workoutOverview(draft, state) : draft ? `<section class="card panel daily-menu"><h2>${h(draft.title)}</h2><div class="form-actions"><a class="primary" href="#workout">${active ? "Resume session" : "Continue editing"}</a>${active ? cancelSessionButton : ""}</div></section>` : ""}
    ${!draft || active ? dailyChoices(state,routine,draft ? [draft,...blockHistory.filter(item => item.id !== draft.id)] : blockHistory,blocks,now,swaps,favorites) : ""}
    ${blockTimeline(blocks,routine)}
    <div class="dashboard-grid home-summary">
      <section class="card panel" aria-labelledby="home-training"><div class="section-head"><h2 id="home-training">Training summary</h2><a href="#routines">View routines ${icon("arrow")}</a></div>
        <dl class="summary-metrics">
          <div><dt>Workouts past 7 days</dt><dd>${number(past7.length)}</dd></div>
          <div><dt>Workouts past 30 days</dt><dd>${number(past30.length)}</dd></div>
          <div><dt>Volume past 7 days</dt><dd>${number(past7.reduce((sum, workout) => sum + workout.volume, 0))} <small>lb</small></dd></div>
        </dl>
        ${workoutWeekChart(past7, now)}
      </section>
      <section class="card panel" aria-labelledby="home-progress"><div class="section-head"><h2 id="home-progress">Progress</h2><a href="#progress">View trends ${icon("arrow")}</a></div>
        ${weightSummary(state.measurements || [])}
        <div class="form-actions"><a class="text-button" href="#measurements">Body measurements &amp; vitals</a><a class="text-button" href="#recovery">Recovery</a></div>
      </section>
    </div>
    <section class="card panel recent-activity"><div class="section-head"><h2>Recent activity</h2>
      ${workouts.length > 1 ? '<button type="button" class="text-button" data-action="recent-workouts" aria-expanded="false" aria-controls="earlier-workouts">See more</button>' : ""}</div>
      ${last ? historyRow(last) : empty("Your finished workouts will appear here.")}
      ${workouts.length > 1 ? `<div id="earlier-workouts" hidden>${workouts.slice(1, 3).map(historyRow).join("")}
        <a class="text-button" href="#progress">View full history ${icon("arrow")}</a></div>` : ""}</section>
    <div class="dashboard-grid">
      <section class="card panel"><div class="section-head"><h2>Recent records</h2><a href="#progress">View progress ${icon("arrow")}</a></div>
        ${state.records.length ? state.records.slice(0, 3).map(record => recordRow(record, state)).join("") : empty("Personal records appear after you finish a workout.")}</section>
      <div class="stack">
        <section class="card panel"><div class="section-head"><h2>Consistency</h2><span class="muted">${now.toLocaleDateString(undefined, { month: "short", year: "numeric" })}</span></div>${calendar(workouts, now)}</section>
        <section class="card panel"><div class="section-head"><h2>My equipment</h2><a href="#settings">Manage ${icon("arrow")}</a></div>
          <div class="chips">${state.equipment.filter(item => item.enabled).map(item => `<span class="chip">${item.quantity} × ${h(equipmentDisplayName(item.type, item.label))}</span>`).join("") || empty("No enabled equipment.")}</div></section>
      </div>
    </div>
    <section class="card panel lower-panel"><div class="section-head"><h2>Muscles trained this week</h2></div><div class="chips">${state.muscles.filter(muscle => muscleIds.has(muscle.id)).map(muscle => `<span class="chip">${h(muscle.name)}</span>`).join("") || empty("Muscle groups appear as you log workouts.")}</div></section>
    ${recentExercises.length ? `<section class="card panel lower-panel"><div class="section-head"><h2>Recent exercise performance</h2></div>
      ${recentExercises.map(entry => `<a href="#exercise/${entry.exerciseId}" class="data-row linked">
        <div><b>${h(entry.name)}</b><small>${h(setLabel(entry.sets.at(-1), entry))}</small></div>${icon("arrow")}</a>`).join("")}</section>` : ""}`;
}

function stepper(key, label, value, min, step, max) {
  return `<div class="field step-field"><span>${label}</span><div class="stepper">
    <button type="button" data-action="step" data-key="${key}" data-direction="-1" aria-label="Decrease ${label}">−</button>
    <input type="number" name="${key}" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${h(value)}" inputmode="${step < 1 ? "decimal" : "numeric"}" required>
    <button type="button" data-action="step" data-key="${key}" data-direction="1" aria-label="Increase ${label}">+</button></div></div>`;
}

function setLabel(set, entry) {
  const metric = entry.tracking === "time" ? number(set.seconds) + " sec" : entry.tracking === "distance" ? number(set.meters) + " m" : number(set.reps) + " reps";
  const weight = entry.measurement === "bodyweight" ? "" : `${number(set.weight)} lb${entry.measurement === "per_dumbbell" ? " each" : ""} × `;
  return weight + metric + (set.side === "both" ? "" : " · " + set.side);
}

function setDetails(set, entry) {
  const info = [];
  if (set.performedAt) info.push(new Date(set.performedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }));
  if (set.load > 0) info.push(`${number(set.load)} lb combined`);
  if (set.volume > 0) info.push(`${number(set.volume)} lb volume`);
  if (set.estimated?.value) info.push(`${number(set.estimated.value)} lb e1RM${entry.measurement === "per_dumbbell" ? " per dumbbell" : ""}${set.estimated.lowConfidence ? " (lower confidence)" : ""}`);
  if (set.tested) info.push("Tested 1RM");
  return info.join(" · ");
}

function setEffort(set) {
  const info = [];
  if (set.rir != null) info.push(`RIR ${number(set.rir)}`);
  if (set.rpe != null) info.push(`RPE ${number(set.rpe)}`);
  if (set.tempo) info.push(`<span>Tempo ${h(set.tempo)}</span>`);
  return info.length ? `<small class="set-effort-values">${info.join(" · ")}</small>` : "";
}

const cancelSessionButton = '<button type="button" class="secondary" data-action="cancel-session">Cancel session</button>';

function workoutOverview(draft, homeState) {
  const rows = [];
  let planned = 0;
  let finished = 0;
  let remaining = 0;
  for (const entry of draft.exercises) {
    const target = entry.plan?.sets || 0;
    const working = entry.sets.filter(set => set.kind !== "warmup");
    let done = false;
    let detail = working.length + (working.length === 1 ? " working set logged" : " working sets logged");
    if (target) {
      planned++;
      let left;
      if (entry.unilateral) {
        const leftSide = Math.max(0, target - working.filter(set => set.side === "left").length);
        const rightSide = Math.max(0, target - working.filter(set => set.side === "right").length);
        left = leftSide + rightSide;
        detail = `Remaining: left ${leftSide} · right ${rightSide}`;
      } else {
        left = Math.max(0, target - working.length);
        detail = `${left} of ${target} working sets left`;
      }
      remaining += left;
      done = left === 0;
      if (done) {
        finished++;
        detail = "Complete";
      }
    }
    rows.push(`<button type="button" class="exercise-choice" data-action="pick-exercise" data-id="${h(entry.id)}">
      <span><b>${h(entry.name)}</b><small>${detail}</small>${homeState ? nextSetLines(homeState.exercises.find(item => item.id === entry.exerciseId) || entry,homeState.recommendations?.[entry.exerciseId]) : ""}</span>${icon(done ? "check" : "arrow")}</button>`);
  }
  return `<section class="card panel workout-overview" aria-labelledby="workout-picker">
    ${homeState ? `<p class="muted">Workout paused</p><h2>${h(draft.title)}</h2>` : ""}
    <h${homeState ? 3 : 2} id="workout-picker" tabindex="-1">${draft.status === "paused" ? "Resume with an exercise" : "Choose an exercise"}</h${homeState ? 3 : 2}>
    ${planned ? `<p>${finished} of ${planned} planned exercises complete · ${remaining} working ${remaining === 1 ? "set" : "sets"} left</p>` : ""}
    <div class="exercise-choices">${rows.join("")}</div>${homeState ? cancelSessionButton : ""}</section>`;
}

export function workoutView(state, draft, editors, blocked, editOnly, targetText, rest) {
  const routinesLink = '<a class="secondary" href="#routines">Routines</a>';
  if (!draft) return `${title("Workout", "Log your exercises and sets.", routinesLink)}<section class="card panel centered">
      <span class="row-icon">${icon("lift")}</span><h2>Start a workout</h2><button class="primary" data-action="start">Start workout ${icon("arrow")}</button></section>`;
  const editing = draft.status === "completed";
  const syncProblem = blocked ? `<div class="card panel error" role="alert">${h(blocked.message)} <button class="secondary compact" data-action="retry-sync">Retry sync</button>
      ${[401, 403].includes(blocked.status) ? '<button class="secondary compact" data-action="sync-sign-in">Sign in to sync</button>' : ""}
      ${blocked.status === 409 ? '<button class="secondary compact" data-action="resolve-conflict">Resolve version conflict</button>' : ""}</div>` : "";
  const paused = draft.status === "paused";
  const label = editing ? "Edit workout" : paused ? "Workout paused" : "Log sets";
  const searchable = state.exercises.filter(exercise => exercise.available);
  const ready = draft.exercises.some(entry => entry.sets.length);
  const exerciseCards = draft.exercises.map(entry => {
    const editor = editors[entry.id];
    const last = completed(state).filter(workout => workout.id !== draft.id).flatMap(workout => workout.exercises).find(item =>
      item.exerciseId === entry.exerciseId && item.tracking === entry.tracking && item.measurement === entry.measurement && item.dumbbellCount === entry.dumbbellCount && item.sets.length);
    return `<section class="card panel workout-card">
      <div class="section-head"><div><h2><a href="#exercise/${h(entry.exerciseId)}">${h(entry.name)}</a></h2>${entry.plan?.sets ? `<p class="muted">Target · ${h(targetText(entry.plan, entry))}</p>` : ""}
        ${last ? `<p class="muted">Last time · ${h(setLabel(last.sets.at(-1), last))}</p>` : ""}</div>
      <button class="icon-button" data-action="remove-exercise" data-id="${entry.id}" title="Remove exercise" aria-label="Remove ${h(entry.name)}">${icon("close")}</button></div>
      ${entry.sets.map((set, index) => `<div class="data-row set-row"><span class="set-index">${index+1}</span>
        <div><b>${h(setLabel(set, entry))}</b><small>${set.kind === "warmup" ? "Warm-up" : "Working set"}${setDetails(set, entry) ? " · " + setDetails(set, entry) : ""}</small>${setEffort(set)}</div>
        ${!paused ? `<button class="secondary compact" data-action="edit-set" data-id="${entry.id}" data-index="${index}">Edit</button>` : ""}
        <button class="icon-button" data-action="remove-set" data-id="${entry.id}" data-index="${index}" aria-label="Remove set ${index+1}">${icon("close")}</button></div>
        ${!editing && rest?.entryId === entry.id && rest.setIndex === index ? `<section class="card rest-bar" data-rest-bar hidden aria-label="Rest timer">
      <span class="stat-icon">${icon("clock")}</span><div><strong data-rest-label aria-live="polite">Rest timer</strong><small data-rest-exercise></small></div>
      <output role="timer" aria-label="Rest remaining" data-rest-clock></output>
      <button class="secondary compact" data-action="skip-rest">Skip</button></section>` : ""}`).join("")}
      ${editor && !paused ? setForm(entry, editor) : ""}
      ${!paused && !editor ? `<button class="secondary" data-action="new-set" data-id="${entry.id}">${icon("plus")} Add set</button>` : ""}
      ${!editing && draft.exercises.length > 1 ? '<button class="text-button" data-action="back-to-exercises">Choose another exercise</button>' : ""}
      <details ${entry.notes ? "open" : ""}><summary>Exercise notes</summary><textarea data-entry-note="${entry.id}" rows="2" maxlength="4000" aria-label="Exercise notes">${h(entry.notes)}</textarea></details>
    </section>`;
  }).join("");
  return `${title(label, date(draft.startedAt), !editing ? `<div class="form-actions">${routinesLink}<button class="secondary" data-action="pause">${paused ? "Resume" : "Pause"}</button>${cancelSessionButton}</div>` : "")}
    ${syncProblem}
    ${!editing && draft.exercises.length ? workoutOverview(draft) : ""}
    <section class="card panel workout-meta">
      ${field("Workout name", `<input data-workout-field="title" value="${h(draft.title)}" required maxlength="100">`)}
      <details ${draft.notes ? "open" : ""}><summary>Workout notes</summary><textarea rows="2" data-workout-field="notes" maxlength="4000" aria-label="Workout notes">${h(draft.notes)}</textarea></details>
    </section>
    ${exerciseCards}
    ${!paused ? `<form data-form="add-exercise" class="card panel inline-form">
      ${field("Add exercise", `<select name="exercise" required><option value="">Choose an exercise</option>${options(searchable.map(item => [item.id, item.name]))}</select>`)}
      <button class="secondary" type="submit">${icon("plus")} Add exercise</button></form>` : ""}
    <div class="workout-footer"><button class="primary" data-action="finish" ${ready ? "" : "disabled"}>${icon("check")} ${editing ? "Save workout" : "Finish session"}</button>
      ${editing ? '<button class="secondary" data-action="cancel-edit">Cancel edit</button>' : ""}</div>`;
}

function setForm(entry, set) {
  const weightLabel = entry.measurement === "per_dumbbell" ? "Weight per dumbbell (lb)" : "Total weight (lb)";
  const tracksReps = entry.tracking === "reps";
  const effortOpen = set.rir != null || set.rpe != null || Boolean(set.tempo);
  const tracked = entry.tracking === "time" ? stepper("seconds", "Duration (sec)", set.seconds, 1, 1, 86400) :
    entry.tracking === "distance" ? stepper("meters", "Distance (m)", set.meters, 0.01, 0.01, 1000000) :
      stepper("reps", "Repetitions", set.reps, 1, 1, 1000);
  return `<form class="set-editor" data-form="set" data-id="${entry.id}">
    <div class="form-grid">${entry.measurement !== "bodyweight" ? stepper("weight", weightLabel, set.weight, 0, 0.01, 100000) : ""}${tracked}
      ${entry.unilateral ? field("Side", `<select name="side">${options([["left", "Left"], ["right", "Right"]], set.side)}</select>`) : ""}
      ${field("Set type", `<select name="kind">${options([["working", "Working set"], ["warmup", "Warm-up"]], set.kind)}</select>`)}</div>
    ${entry.estimate ? `<label class="check"><input type="checkbox" name="tested" ${set.tested ? "checked" : ""}> Tested 1RM (working single)</label>` : ""}
    <details class="set-effort" ${effortOpen ? "open" : ""}>
      <summary>${tracksReps ? "Effort &amp; tempo" : "Effort"} (optional)</summary>
      <div class="form-grid">
        ${tracksReps ? field("RIR (reps in reserve)", `<input type="number" name="rir" min="0" max="10" step="1" inputmode="numeric" value="${h(set.rir)}">`) : ""}
        ${field("RPE (perceived effort)", `<input type="number" name="rpe" min="1" max="10" step="0.1" inputmode="decimal" value="${h(set.rpe)}">`)}
        ${tracksReps ? field("Tempo", `<input type="text" name="tempo" placeholder="3-1-1-0" maxlength="7"
          pattern="[0-9]-[0-9]-[0-9Xx]-[0-9]" title="Four counts separated by hyphens, for example 3-1-1-0" spellcheck="false" value="${h(set.tempo)}">
          <small>Lower · pause · lift · pause</small>`) : ""}
      </div>
    </details>
    <details><summary>Set time</summary>
      ${field("Time performed", `<input type="datetime-local" name="setTime" value="${h(set.setTime || "")}">`)}
      <small>${set.performedAt ? "Recorded " + h(new Date(set.performedAt).toLocaleString()) : "Enter the time here if you are logging a set later."}</small></details>
    <div class="form-actions"><button class="primary" type="submit">${set.index === undefined ? "Log set" : "Save set"}</button>
    <button class="text-button" type="button" data-action="cancel-set" data-id="${entry.id}">Cancel</button></div>
  </form>`;
}

const trainingGroups = [["", "All training groups"], ["push", "Push"], ["pull", "Pull"],
  ["upper", "Upper body"], ["legs", "Legs"], ["core", "Core"]];

function matchesTrainingGroup(item, group) {
  if (!group) return true;
  if (group === "legs" || group === "core") return item.muscle === group;
  if (group === "upper") return ["chest", "back", "biceps", "triceps", "shoulders"].includes(item.muscle);
  if (item.muscle === "shoulders") {
    // The shared catalog includes both pressing accessories and rear-delt/trap work.
    if (item.owned) return false;
    return group === "pull"
      ? ["Dumbbell reverse fly", "Dumbbell shrug"].includes(item.name)
      : ["Seated dumbbell shoulder press", "Standing dumbbell shoulder press",
        "Dumbbell lateral raise", "Dumbbell front raise"].includes(item.name);
  }
  return (group === "push" ? ["chest", "triceps"] : ["back", "biceps"]).includes(item.muscle);
}

export function exercisesView(state, filters) {
  return `${title("Exercise library", "Browse your library and see what your equipment supports.",
    `<button class="primary" data-action="exercise-form">${icon("plus")} Custom exercise</button>`)}
    <section class="card panel"><div class="filters">
      <label class="search-input">${icon("search")}<input type="search" data-filter="query" placeholder="Search exercises" aria-label="Search exercises" value="${h(filters.query)}"></label>
      <select data-filter="group" aria-label="Training group">${options(trainingGroups, filters.group)}</select>
      <select data-filter="muscle" aria-label="Muscle group"><option value="">All muscle groups</option>${options(state.muscles.map(item => [item.id, item.name]), filters.muscle)}</select>
      <select data-filter="availability" aria-label="Equipment availability">${options([["all", "All exercises"], ["available", "Available to me"], ["hidden", "Hidden / inactive"]], filters.availability)}</select>
    </div><div id="exercise-results">${exerciseResults(state, filters)}</div></section>`;
}

function requirementName(state, type) {
  if (type === "dumbbell") return "Dumbbell";
  const name = state.types?.find(item => item.type === type)?.name || type;
  return equipmentDisplayName(type, name);
}

export function exerciseResults(state, filters) {
  const query = filters.query.trim().toLowerCase();
  const items = state.exercises.filter(item => matchesTrainingGroup(item, filters.group) &&
    (!filters.muscle || filters.muscle === item.muscle) &&
    (filters.availability !== "available" || item.available) &&
    (filters.availability !== "hidden" || item.hidden || !item.active) &&
    (!query || item.name.toLowerCase().includes(query)));
  return items.map(item => `<a href="#exercise/${item.id}" class="data-row linked">
    <span class="row-icon">${icon("lift")}</span><div><b>${h(item.name)}</b>
    <small>${h(state.muscles.find(muscle => muscle.id === item.muscle)?.name)} · ${item.measurement === "bodyweight" ? "Bodyweight" : item.measurement === "per_dumbbell" ? "Dumbbell" : "External load"}${(item.equipment || [])
      .filter(req => ["bench","adjustable-bench","decline-bench"].includes(req.type))
      .map(req => " · " + h(requirementName(state, req.type))).join("")}</small></div>
    <span class="chip ${item.available ? "available" : ""}">${item.hidden || !item.active ? "Hidden" : item.available ? "Available" : "Equipment needed"}</span>${icon("arrow")}</a>`).join("") || empty("No exercises match those filters.");
}

function targetWeight(item, load) {
  return number(load) + (item.measurement === "per_dumbbell" ? " lb each" : " lb total");
}

function targetValue(item, value, load) {
  const unit = {reps:"reps", time:"sec", distance:"m"}[item.tracking];
  return number(value) + " " + unit + (load == null || item.measurement === "bodyweight" ? "" : " at " + targetWeight(item,load));
}

function targetAim(item, target) {
  const side = target.side === "left" ? "Left · " : target.side === "right" ? "Right · " : "";
  if (target.reason === "matchResistance") return side + targetValue(item,target.value) + " at the same resistance";
  if (target.value != null) return side + targetValue(item,target.value,target.load);
  if (target.load > 0) return side + "Establish a baseline at " + targetWeight(item,target.load);
  return side + "Establish a baseline";
}

function nextSetLines(item, targets) {
  if (!targets?.length) return "<small>Next set · Connect to load your target</small>";
  return targets.map(target => `<small>Next set · ${h(targetAim(item,target))}</small>`).join("");
}

function targetPanel(item, targets) {
  const heading = "<h2>Next working set</h2>";
  let message;
  if (!item.active || item.hidden) message = "Targets are available for active, visible exercises.";
  else if (!item.available) message = 'The required equipment is missing or disabled. <a href="#settings">View equipment</a>';
  else if (!targets) message = "Connect to load targets for this exercise.";
  if (message) return `<section class="card panel progress-panel">${heading}<p class="muted">${message}</p></section>`;
  const reasons = {
    baseline: "Log one comfortable working set to establish a baseline.",
    changedEquipment: "Your last working load could not be matched to the inventory. Establish a baseline with the equipment you plan to use.",
    unknownLoad: 'Choose a comfortable resistance and log a baseline. <a href="#settings">Review equipment weights</a>.',
    matchResistance: 'If you can reproduce the same resistance, repeat your last result. <a href="#settings">Review equipment weights</a>.',
    effort: "Repeat the target after a high-effort set.",
    lower: "Match your last result before adding more.",
    increaseLoad: "You reached 12 or more reps at this load in two sessions. Try the next available weight for 8 reps.",
    build: "Build on your last working set at the same resistance.",
    repeat: "Repeat your last working set."
  };
  return `<section class="card panel progress-panel">${heading}${targets.map(target => {
    const last = target.last;
    return `<div class="data-row"><div><b>${targetAim(item,target)}</b><small>${reasons[target.reason]}</small>
      ${last ? `<small>Last session · ${targetValue(item,last.value,last.load)} · <a href="#history/${h(last.workoutId)}">${date(last.at)}</a></small>` : ""}</div></div>`;
  }).join("")}</section>`;
}

const exrxGuides = new Map([
  ["Hammer curl", "Brachioradialis/DBHammerCurl"],
  ["Dumbbell bench press", "PectoralSternal/DBBenchPress"],
  ["Dumbbell chest fly", "PectoralSternal/DBFly"],
  ["Push-ups", "PectoralSternal/BWPushup"],
  ["Concentration curl", "Brachialis/DBConcentrationCurl"],
  ["Alternating dumbbell curl", "Biceps/DBCurl"],
  ["Overhead dumbbell triceps extension", "Triceps/DBTriExt"],
  ["Lying dumbbell triceps extension", "Triceps/DBLyingTriExt"],
  ["Seated dumbbell shoulder press", "DeltoidAnterior/DBShoulderPress"],
  ["Dumbbell lateral raise", "DeltoidLateral/DBLateralRaise"],
  ["Dumbbell front raise", "DeltoidAnterior/DBFrontRaise"],
  ["Dumbbell reverse fly", "DeltoidPosterior/DBRearLateralRaise"],
  ["Dumbbell shrug", "TrapeziusUpper/DBShrug"],
  ["One-arm dumbbell row", "BackGeneral/DBBentOverRow"],
  ["Dumbbell pullover", "PectoralSternal/DBPullover"],
  ["Dumbbell squat", "Quadriceps/DBSquat"],
  ["Dumbbell split squat", "GluteusMaximus/DBSplitSquat"],
  ["Bodyweight squat", "Quadriceps/BWSquat"],
  ["Plank", "RectusAbdominis/BWFrontPlank"],
  ["Bird dog", "ErectorSpinae/BWBirdDog"],
  ["Close-grip push-up", "Triceps/BWCloseGripPushup"],
  ["Dumbbell reverse lunge", "Quadriceps/DBRearLunge"],
  ["Side plank", "Obliques/BWSidePlank"],
  ["Incline dumbbell press", "PectoralClavicular/DBInclineBenchPress"]
]);

const additionalGuides = new Map([
  ["Standing dumbbell curl", "https://www.muscleandfitness.com/exercise/workouts/standing-dumbbell-curl/"],
  ["Hammer curl", "https://www.strengthlog.com/hammer-curl/"],
  ["Dumbbell floor press", "https://www.muscleandfitness.com/exercise/workouts/chest-exercises/dumbbell-floor-press/"],
  ["Dumbbell squeeze press", "https://www.muscleandfitness.com/workouts/chest-exercises/the-dumbbell-squeeze-press-how-to-tips/"],
  ["Seated dumbbell curl", "https://www.muscleandfitness.com/exercise/workouts/arm-exercises/seated-dumbbell-biceps-curl/"],
  ["Standing dumbbell shoulder press", "https://www.muscleandfitness.com/exercise/workouts/shoulder-exercises/overhead-dumbbell-press/"],
  ["Bent-over dumbbell row", "https://www.verywellfit.com/how-to-properly-perform-the-dumbbell-bent-over-row-3498295"],
  ["Goblet squat", "https://www.nasm.org/resource-center/exercise-library/goblet-squat"],
  ["Dumbbell Romanian deadlift", "https://www.strengthlog.com/dumbbell-romanian-deadlift/"],
  ["Glute bridge", "https://www.nasm.org/resource-center/exercise-library/floor-bridge"],
  ["Dead bug", "https://www.acefitness.org/resources/everyone/exercise-library/147/supine-dead-bug/"],
  ["Dumbbell suitcase hold", "https://mirafit.co.uk/dumbbell-core-exercises/#:~:text=Suitcase%20Hold"],
  ["Dumbbell farmer's carry", "https://www.healthline.com/nutrition/farmers-walk-benefits"],
  ["Dumbbell triceps kickback", "https://www.webmd.com/fitness-exercise/how-to-do-triceps-kickbacks"],
  ["Standing calf raise", "https://www.nhs.uk/live-well/exercise/strength-exercises/#:~:text=Calf%20raises"],
  ["Crunch", "https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/abdominal-crunch/vid-20084664"]
]);

const guideSites = new Map([
  ["muscleandstrength.com", "Muscle & Strength"],
  ["muscleandfitness.com", "Muscle & Fitness"],
  ["acefitness.org", "ACE"],
  ["nasm.org", "NASM"],
  ["totality360.com.au", "Totality"],
  ["exrx.net", "ExRx.net"],
  ["verywellfit.com", "Verywell Fit"],
  ["strengthlog.com", "StrengthLog"],
  ["mirafit.co.uk", "Mirafit"],
  ["healthline.com", "Healthline"],
  ["webmd.com", "WebMD"],
  ["nhs.uk", "NHS"],
  ["mayoclinic.org", "Mayo Clinic"]
]);

function exerciseGuideLinks(item) {
  const links = [];
  const path = !item.owned && exrxGuides.get(item.name);
  if (path) links.push(["https://exrx.net/WeightExercises/" + path, "ExRx.net form guide"]);
  const extra = !item.owned && additionalGuides.get(item.name);
  for (const source of new Set([item.mediaUrl, extra])) {
    if (!source || !URL.canParse(source)) continue;
    const url = new URL(source);
    if (url.protocol === "https:") {
      const host = url.hostname.replace(/^www\./, "");
      links.push([url.href, (guideSites.get(host) || host) + " form guide"]);
    }
  }
  return links;
}

const relatedExrxGuides = new Map([
  ["Goblet squat", ["Kettlebell/KBGobletSquat", "ExRx: kettlebell goblet squat"]],
  ["Bent-over dumbbell row", ["BackGeneral/DBBentOverRow", "ExRx: bench-supported one-arm row"]]
]);

function suggestionGuide(item) {
  const links = exerciseGuideLinks(item);
  const exrx = links.find(([url]) => ["exrx.net","www.exrx.net"].includes(new URL(url).hostname));
  const [url,label] = exrx || links[0] || [];
  const guide = url ? `<a href="${h(url)}" target="_blank" rel="noopener noreferrer">${h(label)} ↗</a>` : "";
  const related = !item.owned && relatedExrxGuides.get(item.name);
  if (related && !exrx) {
    const [path, title] = related;
    return `<div class="suggestion-guides"><a href="https://exrx.net/WeightExercises/${h(path)}" target="_blank" rel="noopener noreferrer">${h(title)} ↗</a>${guide}</div>`;
  }
  const search = exrx || item.owned ? "" : `<a href="https://www.google.com/search?q=${encodeURIComponent("site:exrx.net/WeightExercises/ " + item.name)}" target="_blank" rel="noopener noreferrer">Search ExRx ↗</a>`;
  return guide || search ? `<div class="suggestion-guides">${guide}${search}</div>` : "";
}

const exerciseDemos = new Map([
  [1, { name: "Dumbbell bench press", file: "dumbbell-bench-press-v1", caption: "Watch both weights lower beside the chest and rise together. The view from the head of the bench starts at 4 seconds." }],
  [6, { name: "Standing dumbbell curl", file: "standing-dumbbell-curl-v1", caption: "Both palms turn toward the shoulders as the weights rise. Watch the turn up close at 4 seconds." }],
  [8, { name: "Hammer curl", file: "hammer-curl-v4", caption: "Both arms curl together. The grip close-up starts at 4 seconds, followed by a side view." }]
]);

function exerciseDemo(item) {
  const demo = exerciseDemos.get(item.id);
  if (item.owned || !demo || demo.name !== item.name) return "";
  const path = "./videos/" + demo.file;
  return `<figure class="form-demo">
    <video controls playsinline preload="none" poster="${path}.jpg"
      src="${path}.mp4" aria-label="${h(demo.name)} demonstration">
      <a href="${path}.mp4">Watch the ${h(demo.name.toLowerCase())} demonstration</a>
    </video>
    <figcaption>${h(demo.caption)}</figcaption>
  </figure>`;
}

function exerciseGuides(item) {
  return exerciseGuideLinks(item).map(([url, label]) => `<p><a href="${h(url)}" target="_blank" rel="noopener noreferrer">${h(label)} ${icon("arrow")}</a></p>`).join("");
}

export function exerciseView(state, id, chart = "") {
  const item = state.exercises.find(exercise => exercise.id === Number(id));
  if (!item) return title("Exercise unavailable");
  const entries = completed(state).flatMap(workout => workout.exercises.filter(entry => entry.exerciseId === item.id && entry.sets.length)
    .map(entry => ({ entry, workout })));
  const records = state.records.filter(record => record.exerciseId === item.id);
  const totalVolume = entries.reduce((total, { entry }) => total + entry.sets.reduce((sum, set) => sum + Number(set.volume), 0), 0);
  const sessions = new Set(entries.map(item => item.workout.id)).size;
  return `<a class="back-link" href="#exercises">${icon("back")} Exercise library</a>
    ${title(h(item.name), h(item.description), item.owned ? `<button class="secondary" data-action="exercise-form" data-id="${item.id}">Edit exercise</button>` : "")}
    ${targetPanel(item,state.recommendations?.[item.id])}
    <section class="card panel progress-panel"><div class="section-head"><h2>Progress chart</h2></div>
      <div id="progress-chart">${chart}</div></section>
    <div class="dashboard-grid">
      <section class="card panel"><div class="section-head"><h2>Exercise details</h2>
        <button class="secondary compact" data-action="visibility" data-id="${item.id}">${item.hidden ? "Show exercise" : "Hide exercise"}</button></div>
      <p>${h(item.instructions || "No instructions provided.")}</p>
      <div class="chips"><span class="chip">${item.unilateral ? "Log left and right separately" : "Track both sides together"}</span>
      ${item.equipment.map(req => `<span class="chip">${req.quantity} × ${h(requirementName(state, req.type))}</span>`).join("")}</div>
      ${item.notes ? `<p class="muted">${h(item.notes)}</p>` : ""}
      ${exerciseDemo(item)}
      ${exerciseGuides(item)}</section>
      <section class="card panel"><div class="section-head"><h2>Personal records</h2></div>${records.map(record => recordRow(record, state)).join("") || empty("No records yet.")}</section>
    </div>
    <section class="card panel lower-panel"><div class="section-head"><h2>Performance history</h2>
        <span class="muted">${sessions} ${sessions === 1 ? "session" : "sessions"} · ${number(totalVolume)} lb volume</span></div>
      ${entries.map(({ entry, workout }) => `<div class="history-entry"><a href="#history/${workout.id}"><b>${date(workout.finishedAt)}</b></a> <span class="muted">${h(workout.title)}</span>
      ${entry.sets.map(set => `<p>${h(setLabel(set, entry))} <small class="muted">${setDetails(set, entry)}</small>${setEffort(set)}</p>`).join("")}</div>`).join("") || empty("Log this exercise to see your performance here.")}</section>`;
}

// Each path traces one side of the figure in a 100 x 216 viewBox.
const bodyOutline = "M50 5 C41 5 38 11 40 22 Q40 28 44 31 L43 36 Q40 39 30 41 Q23 42 21 50 L17 68 Q14 75 14 83 L8 101 L5 111 Q4 116 7 117 L10 113 Q9 120 12 117 L16 107 L17 101 Q24 91 26 79 L31 66 Q32 77 34 85 L32 99 Q27 111 30 130 L33 151 Q30 163 34 178 L37 195 L36 202 L31 209 Q30 212 34 212 L44 211 Q47 211 46 206 L45 196 L46 180 Q50 167 46 153 L49 132 L50 119 Z";
const shoulderShape = "M30 42 Q22 43 21 55 L20 60 Q26 59 31 52 L35 44 Z";
const frontMuscles = {
  shoulders: shoulderShape,
  chest: "M35 44 Q41 42 49 46 L49 59 Q46 66 36 62 L31 58 Q33 48 35 44 Z",
  biceps: "M29 56 Q22 59 20 64 L17 78 Q23 78 26 71 Q29 65 29 56 Z",
  core: "M35 64 L42 66 L38 78 L36 87 L32 96 L35 82 Z M43 66 L49 65 L49 74 L41 74 Z M41 76 L49 76 L49 84 L40 84 Z M40 86 L49 86 L49 99 L41 95 Z",
  legs: "M33 102 Q39 99 48 108 L48 120 Q46 134 40 147 Q35 140 32 124 Q30 111 33 102 Z M35 155 Q39 151 43 156 L44 166 L40 191 Q37 182 35 170 Z"
};
const backMuscles = {
  shoulders: shoulderShape,
  back: "M43 37 L49 41 L49 61 Q41 56 34 49 L33 44 Z M32 55 Q42 58 48 65 L47 78 L38 89 Q35 83 34 74 Z M43 84 L49 79 L49 99 L36 101 Z",
  triceps: "M29 56 Q23 58 20 65 L17 78 Q22 78 25 72 Q29 65 29 56 Z",
  legs: "M34 102 Q40 98 49 103 L49 115 Q44 121 33 116 Q30 112 34 102 Z M32 119 Q41 123 48 117 Q46 136 41 148 Q35 143 33 132 Z M35 155 Q39 151 44 157 Q47 168 40 184 Q35 179 34 169 Z"
};

function muscleMap(totals) {
  const groups = [...totals.values()];
  const maxSets = Math.max(0, ...groups.map(group => group.sets));
  const leaders = groups.filter(group => group.sets > 0 && group.sets === maxSets);
  const summary = groups.map(group => `${group.name}: ${group.sets} sets`).join(", ");
  function paired(path) {
    return `<path d="${path}"/><path d="${path}" transform="translate(100 0) scale(-1 1)"/>`;
  }
  function figure(label, paths) {
    const shapes = Object.entries(paths).map(([id,path]) => {
      const group = totals.get(id);
      const sets = group?.sets || 0;
      const heat = sets ? 30 + 70 * sets / maxSets : 0;
      return `<g class="body-muscle" data-muscle="${id}" data-action="muscle-exercises" data-id="${id}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${h(group?.name || id)}, ${number(sets)} sets, view exercises" style="--heat:${heat}%"><title>${h(group?.name || id)} · ${number(sets)} sets</title>${paired(path)}</g>`;
    }).join("");
    return `<div><svg viewBox="0 0 100 216" role="group" aria-label="${label} muscle groups"><g class="body-outline">${paired(bodyOutline)}</g>${shapes}</svg><small>${label}</small></div>`;
  }
  return `<figure class="muscle-map">
    <div class="body-views" role="group" aria-label="Front and back muscle workload by logged sets. ${h(summary)}">${figure("Front",frontMuscles)}${figure("Back",backMuscles)}</div>
    <figcaption><h3>Muscle workload</h3><p>Tap a muscle to see its exercises and logged sets.</p>
      <div class="map-scale"><span>0 sets</span><i aria-hidden="true"></i><span>${maxSets ? number(maxSets) + (maxSets === 1 ? " set" : " sets") : "More sets"}</span></div>
      ${leaders.length ? `<p class="map-leaders"><b>Most trained</b>${leaders.map(group => h(group.name)).join(", ")} · ${number(maxSets)} ${maxSets === 1 ? "set" : "sets"}${leaders.length > 1 ? " each" : ""}</p>` : ""}
    </figcaption></figure>`;
}

function muscleExerciseDetails(group, range) {
  const exercises = [...group.exercises.values()].sort((a,b) => b.sets - a.sets || a.name.localeCompare(b.name));
  const rows = exercises.map(item => `<tr><td><button type="button" class="muscle-group-link" data-action="muscle-exercise-sets" data-id="${h(item.id)}" data-group="${h(group.id)}">${h(item.name)}</button></td><td>${number(item.sets)}</td></tr>`).join("");
  return `<div class="muscle-dialog-nav"><button type="button" class="text-button" data-action="dismiss">${icon("back")} Back to diagram</button></div>
    <p class="muted">${h(range)} · ${number(group.sets)} logged ${group.sets === 1 ? "set" : "sets"}</p>
    ${group.missingDetails ? empty("Reconnect to load exercise details for this period.") :
      rows ? `<div class="chart-table muscle-exercises"><table aria-label="Exercises and logged sets"><thead><tr><th scope="col">Exercise</th><th scope="col">Sets</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : empty("No sets logged for this muscle group in this period.")}`;
}

export function muscleExerciseSets(state, exerciseId, muscleId, range) {
  const sections = [];
  for (const workout of completed(state)) {
    if (workout.finishedAt < Number(range.start) || workout.finishedAt > Number(range.end)) continue;
    const rows = workout.exercises.filter(entry => String(entry.exerciseId) === exerciseId && entry.muscle === muscleId)
      .flatMap(entry => entry.sets.map(set => {
        const recorded = set.performedAt ? new Date(Number(set.performedAt)).toLocaleString(undefined,
          {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}) : "Time not recorded";
        return `<li><b>${h(setLabel(set, entry))}</b><small>${set.kind === "warmup" ? "Warm-up" : "Working set"} · ${h(recorded)}</small></li>`;
      }));
    if (rows.length) sections.push(`<section class="exercise-session"><h3><a href="#history/${h(workout.id)}" data-session-link data-workout="${h(workout.id)}" data-muscle="${h(muscleId)}" data-exercise="${h(exerciseId)}"><span>${date(workout.finishedAt)} · ${h(workout.title)}</span>${icon("arrow")}</a></h3>
      <ol>${rows.join("")}</ol></section>`);
  }
  return `<div class="muscle-dialog-nav"><button type="button" class="text-button" data-action="muscle-exercises" data-id="${h(muscleId)}" data-return-exercise="${h(exerciseId)}">${icon("back")} Back to exercise list</button></div>
    <p class="muted">${h(range.range)}</p>${sections.join("") || empty("No set history available for this exercise in this period.")}`;
}

export function muscleGroups(state, days, now = new Date()) {
  if (!state.muscleProgress) return empty("Connect to load muscle group analytics.");
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1);
  const workouts = state.muscleProgress.filter(workout => workout.at >= +start && workout.at <= +now);
  const totals = new Map(state.muscles.map(muscle => [muscle.id, { id: muscle.id, name: muscle.name, sessions: 0, sets: 0, volume: 0, exercises: new Map() }]));
  let sets = 0;
  let volume = 0;
  for (const workout of workouts) {
    for (const [id, summary] of Object.entries(workout.groups)) {
      const group = totals.get(id);
      if (!summary.exercises) group.missingDetails = true;
      for (const [exerciseId, item] of Object.entries(summary.exercises || {})) {
        const prior = group.exercises.get(exerciseId);
        const newer = !prior || workout.at >= prior.at;
        group.exercises.set(exerciseId, { id: exerciseId, name: newer ? item.name : prior.name,
          at: newer ? workout.at : prior.at, sets: (prior?.sets || 0) + item.sets });
      }
      group.sessions++;
      group.sets += summary.sets;
      group.volume += summary.volume;
      sets += summary.sets;
      volume += summary.volume;
    }
  }
  const peak = Math.max(1, ...[...totals.values()].map(group => group.volume));
  const range = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).formatRange(start, now);
  return `<div class="muscle-summary">
    <div class="muscle-range-picker" role="group" aria-label="Muscle group date range">
      ${[[7,"Last 7 days"],[28,"Last 28 days"],[90,"Last quarter"],[365,"Last year"]].map(([value,label]) =>
        `<button type="button" class="secondary" data-action="muscle-range" data-days="${value}" aria-pressed="${value === days}">${label}</button>`).join("")}
    </div>
    <small class="muscle-range-dates">${h(range)}</small>
    <dl class="muscle-week-totals">
      <div><dt>Sessions</dt><dd>${number(workouts.length)}</dd></div>
      <div><dt>Logged sets</dt><dd>${number(sets)}</dd></div>
      <div><dt>Volume <span>(lb × reps)</span></dt><dd>${number(volume)}</dd></div>
    </dl>
    ${muscleMap(totals)}
    ${workouts.length ? "" : empty("No sets logged in finished workouts during this period.")}
    <table class="muscle-table" aria-label="Training by muscle group">
      <thead><tr><th scope="col">Muscle group</th><th scope="col">Sessions</th><th scope="col">Sets</th><th scope="col">Volume<br><small>lb × reps</small></th></tr></thead>
      <tbody>${[...totals.values()].map(group => `<tr><th scope="row"><button type="button" class="muscle-group-link" data-action="muscle-exercises" data-id="${h(group.id)}" aria-haspopup="dialog">${h(group.name)}</button>
          <template id="muscle-details-${h(group.id)}" data-title="${h(group.name)}" data-start="${+start}" data-end="${+now}" data-range="${h(range)}">${muscleExerciseDetails(group,range)}</template></th><td>${number(group.sessions)}</td><td>${number(group.sets)}</td>
        <td class="muscle-volume">${number(group.volume)}<span aria-hidden="true" style="--fill:${100 * group.volume / peak}%"></span></td></tr>`).join("")}</tbody>
    </table>
    <p class="muted muscle-method">Each session counts once per primary muscle group. Volume is external weight × reps, including warm-ups. Bodyweight and timed sets count toward frequency.</p>
  </div>`;
}

function progressionPanel(state) {
  const names = new Map(state.exercises.map(exercise => [Number(exercise.id), exercise.name]));
  const groups = [["improving","Improving"],["stalled","Possibly stalled"],["lower","Lower latest result"],
    ["mixed","Mixed results"],["insufficient","More data needed"]];
  const units = { reps: "reps", time: "sec", distance: "m" };
  function row(item) {
    const [tracking, measurement, count, side] = item.variant.split(":");
    const loadUnit = measurement === "per_dumbbell" ? "lb each" : "lb";
    const setup = measurement === "per_dumbbell" ? count + " dumbbell" + (count === "1" ? "" : "s") :
      measurement === "bodyweight" ? "Bodyweight" : "External load";
    const first = item.sessions[0];
    const atLoad = measurement === "bodyweight" ? "" : " at " + number(first.load) + " " + loadUnit;
    const label = item.metric === "load" ? "Load at " + number(first.result) + " " + units[tracking] :
      item.metric === "estimated" ? "Estimated 1RM" : item.metric === "unmatched" ? "Loads and results changed" :
      { reps: "Best reps", time: "Longest set", distance: "Longest distance" }[tracking] + atLoad;
    const unit = units[item.metric] || loadUnit;
    const display = session => item.metric === "unmatched" ?
      number(session.load) + " " + loadUnit + " × " + number(session.result) + " " + units[tracking] :
      number(session.value) + " " + unit;
    return `<div class="trend-result">
      <a href="#exercise/${h(item.exerciseId)}"><b>${h(names.get(item.exerciseId) || "Exercise")}</b></a>
      <small>${setup}${side === "both" ? "" : " · " + h(side)} · ${label}</small>
      <div class="trend-sessions">${item.sessions.map(session =>
        `<a href="#history/${h(session.workoutId)}"><b>${display(session)}</b><small>${date(session.at)}</small></a>`).join('<span aria-hidden="true">→</span>')}</div>
    </div>`;
  }
  const trends = state.progression || [];
  return `<section class="card panel progression-panel"><h2>Exercise progression</h2>
    ${trends.length ? `<p class="muted">Latest working-set results across up to three synced sessions for each exercise, setup and side.</p>
    ${groups.map(([status,label]) => {
      const matches = trends.filter(item => item.status === status).sort((a,b) =>
        (names.get(a.exerciseId) || "").localeCompare(names.get(b.exerciseId) || "") || a.variant.localeCompare(b.variant));
      return matches.length ? `<details class="trend-group" ${status === "improving" || status === "stalled" || trends.length === 1 ? "open" : ""}>
        <summary>${label} (${matches.length})</summary>${matches.map(row).join("")}</details>` : "";
    }).join("")}
    <details class="trend-group"><summary>How trends are calculated</summary>
      <p>At the same top working load, we compare the best reps, duration or distance at that load. When loads change, we compare weight for the same result, or use your estimated 1RM if every session has a higher-confidence estimate.</p>
      <p>Improving means the latest result beats each earlier result shown. Three equal results flag a possible stall. Lower and mixed results are listed separately. Tap a dated result to review the workout.</p></details>` :
    '<p class="empty">Finish and sync a workout with a working set to start tracking progression.</p>'}</section>`;
}

export function progress(state, muscleDays = 7, asOf) {
  const workouts = completed(state);
  return `<div class="form-actions page-actions"><a class="secondary" href="#measurements">Body measurements ${icon("arrow")}</a>
    <a class="secondary" href="#recovery">Recovery ${icon("arrow")}</a></div>
    ${progressionPanel(state)}
    <section class="card panel muscle-panel" aria-labelledby="muscle-heading">
      <div class="section-head"><h2 id="muscle-heading">Muscle groups</h2></div><div id="muscle-summary">${muscleGroups(state, muscleDays, asOf)}</div>
    </section>
    <div class="dashboard-grid"><section class="card panel"><div class="section-head"><h2>Workout history</h2></div>
    ${workouts.map(historyRow).join("") || empty("Finished workouts will appear here.")}</section>
    <section class="card panel"><div class="section-head"><h2>Personal records</h2></div>
    ${state.records.map(item => recordRow(item, state)).join("") || empty("Finish a workout to record your first personal best.")}</section></div>`;
}

export function history(state, id, draft, fromSetHistory = false) {
  const workout = completed(state).find(item => item.id === id);
  if (!workout) return title("Workout unavailable");
  return `<a class="back-link" href="#progress" ${fromSetHistory ? "data-set-history-back" : ""}>${icon("back")} ${fromSetHistory ? "Back to set history" : "Workout history"}</a>
    ${title(h(workout.title), workout.localCopy ? date(workout.finishedAt) : `${date(workout.finishedAt)} · ${number(workout.volume)} lb total volume`,
      `<div class="form-actions"><button class="secondary" data-action="edit-workout" data-id="${id}" ${draft || workout.localCopy ? "disabled" : ""}>Edit workout</button>
      <button class="primary" data-action="repeat" data-id="${id}" ${draft ? "disabled" : ""}>Repeat workout</button></div>`)}
    ${workout.localCopy ? `<section class="card panel history-sync"><p>${workout.syncPending ? "Saved on this device · pending sync" : "Synced · refreshing workout details"}</p>
      <div class="form-actions"><a class="primary" href="#home">Log another exercise</a><a class="secondary" href="#sync">Sync queue</a></div></section>` : ""}
    ${workout.notes ? `<p class="card panel">${h(workout.notes)}</p>` : ""}
    ${workout.exercises.map(entry => `<section class="card panel workout-card">
      <div class="section-head"><h2><a href="#exercise/${entry.exerciseId}">${h(entry.name)}</a></h2></div>
      ${entry.sets.map((set,index) => `<div class="data-row"><div><b>Set ${index+1} · ${h(setLabel(set, entry))}</b><small>${set.kind === "warmup" ? "Warm-up" : "Working set"}${setDetails(set, entry) ? " · " + setDetails(set, entry) : ""}</small>${setEffort(set)}</div>${deleteLoggedButton(id,workout.version,entry,index)}</div>`).join("")}
      ${deleteLoggedButton(id,workout.version,entry)}
      ${entry.notes ? `<p class="muted">${h(entry.notes)}</p>` : ""}</section>`).join("")}`;
}

export function syncQueue(outbox, issue, offline, syncing) {
  const queued = outbox.filter(job => !job.acknowledged).toSorted((a, b) => a.workout.finishedAt - b.workout.finishedAt);
  const needsAuth = issue && [401, 403].includes(issue.status);
  return `<a class="back-link" href="#progress">${icon("back")} Progress</a>
    ${title("Workout sync", offline ? "Queued workouts will sync when you reconnect." : "",
      queued.length || outbox.length ? `<button class="secondary" data-action="retry-queue" ${syncing || offline ? "disabled" : ""}>Sync now</button>` : "")}
    ${issue ? `<section class="card panel history-sync"><p class="error" role="alert">${h(issue.message)}</p>
      ${needsAuth ? '<button class="primary" data-action="sync-sign-in">Sign in to sync</button>' : ""}</section>` : ""}
    <section class="card panel">
      ${queued.length ? queued.map(job => `<div class="queue-item"><a href="#history/${h(job.workout.id)}"><b>${h(job.workout.title)}</b></a>
        <p class="muted">${date(job.workout.finishedAt)} · ${job.issue ? "Needs attention" : "Pending sync"}</p>
        ${job.issue ? `<p class="error">${h(job.issue.message)}</p><div class="form-actions">
          ${job.issue.status === 409 ? `<button class="secondary" data-action="keep-local" data-id="${h(job.workout.id)}" ${offline || syncing ? "disabled" : ""}>Keep local version</button>
            <button class="secondary" data-action="use-server" data-id="${h(job.workout.id)}" ${offline || syncing ? "disabled" : ""}>Use server version</button>` :
            `<button class="secondary" data-action="retry-queue" data-id="${h(job.workout.id)}" ${offline || syncing ? "disabled" : ""}>Retry workout</button>`}</div>` : ""}</div>`).join("") :
        empty(outbox.length ? "Workouts synced. The app will refresh their history details." : "All finished workouts are synced.")}
    </section>`;
}

export function settings(state, canInstall, phoneAlertLabel) {
  return `<section class="card panel"><h2>Daily calorie burn</h2>
    <form data-form="energy-settings">
    ${field("Non-workout activity level",`<select name="baselineActivity" data-save-activity>${options([["easy","Lightly active · 1.375×"],["active","Moderately active · 1.55×"],["vigorous","Very active · 1.725×"]],state.settings.baselineActivity || "easy")}</select>`)}
    <small>Choose the activity you would do on a day without training. Completed workouts are added separately.</small></form>
    <form data-form="energy-settings">${field("Sex used for BMR",`<select name="bmrSex" data-save-activity>${options([["","Select"],["male","Male"],["female","Female"]],state.settings.bmrSex || "")}</select>`)}</form>
    <small>Mifflin–St Jeor uses your profile age and latest <a href="#measurements">height and weight</a>.</small>
    ${state.energy?.total ? `<p>Daily baseline: ${number(state.energy.baseline)} kcal, based on your ${state.energy.bmr ? "calculated BMR" : state.energy.source==="manual" ? "saved basal rate" : "body composition"}.</p>` :
      state.energy?.referenceRange ? `<p>Baseline reference: ${(state.energy.baselineRange || state.energy.referenceRange).map(number).join("–")} kcal/day. <a href="#measurements">Log weight and body fat</a> for a personal estimate.</p>` : ""}
    <details><summary>Optional basal rate${state.settings.basalKcal && !state.energy?.bmr ? " (in use)" : ""}</summary>
    <form data-form="energy-settings">${field("Basal burn (kcal/day)",`<input name="basalKcal" type="number" min="1" max="20000" step="1" inputmode="numeric" value="${h(state.settings.basalKcal || "")}">`)}
    <small>Used for your normal-day estimate when your BMR profile is incomplete.</small>
    <button type="submit" class="secondary">Save basal rate</button></form></details></section>
    <section class="card panel lower-panel"><div class="section-head"><h2>Equipment inventory</h2>
      <button class="primary" data-action="equipment-form">${icon("plus")} Add equipment</button></div>
      ${state.equipment.map(item => `<div class="data-row"><span class="row-icon">${icon("lift")}</span><div><b>${h(equipmentDisplayName(item.type, item.label))}</b>
      <small>Quantity ${item.quantity}${item.weight ? ` · ${number(item.weight)} lb each` : ""} · ${item.enabled ? "Enabled" : "Disabled"}</small></div>
      <button class="secondary compact" data-action="equipment-form" data-id="${item.id}">Edit</button></div>`).join("") || empty("Add equipment to see compatible exercises.")}</section>
    <section class="card panel lower-panel"><div class="section-head"><h2>Preferences</h2></div><form data-form="settings">
    <div class="form-grid">${field("Strength estimate formula", `<select name="formula">${options([["epley", "Epley"], ["brzycki", "Brzycki"], ["lombardi", "Lombardi"], ["oconner", "O'Conner"]], state.settings.formula)}</select>`)}
    ${field("Appearance", `<select name="theme">${options([["system", "Match system"], ["dark", "Dark"], ["light", "Light"]], state.settings.theme)}</select>`)}
    ${field("Birthday", `<input name="birthday" type="date" autocomplete="bday" max="${new Date(calendarDay(Date.now()) * 86400000).toISOString().slice(0,10)}" value="${h(state.settings.birthday || "")}">`)}
    ${field("Default rest timer (seconds)", `<input name="restSeconds" type="number" min="0" max="3600" inputmode="numeric" value="${h(state.settings.restSeconds ?? 90)}" required>`)}</div>
    <small class="muted">Starts after each logged set. Set to 0 to turn off automatic rest timers.</small>
    <button class="secondary" type="submit">Save settings</button></form>
    <h3>Rest notifications</h3><p>Get a phone alert when rest ends, even while the screen is locked. On iPhone, open Train from the Home Screen first.</p>
    <button class="secondary" data-action="phone-alerts">${h(phoneAlertLabel)}</button></section>
    <section class="card panel lower-panel"><h2>Meal photo scanning</h2>
      <p>${state.nutrition?.personalKeySaved ? "Your OpenRouter key is saved." : state.nutrition?.photoEnabled ? "Photo scanning uses the server’s OpenRouter key." : "Add your OpenRouter key to identify foods from meal photos."}</p>
      <form data-form="openrouter-key" autocomplete="off">
        ${field("OpenRouter API key", '<input type="password" name="key" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="sk-or-…" maxlength="512" required>')}
        <div class="form-actions"><button class="secondary" type="submit">${state.nutrition?.personalKeySaved ? "Replace key" : "Save key"}</button>
        ${state.nutrition?.personalKeySaved ? '<button class="text-button" type="button" data-action="remove-openrouter-key">Remove saved key</button>' : ""}</div>
      </form></section>
    <section class="card panel lower-panel"><h2>AI access</h2>
      <p>Connect an MCP client to read your synced workouts, recovery entries, exercise progress and equipment-aware targets, including workout and recovery notes.</p>
      <button class="secondary" data-action="mcp-access">Manage read-only connection</button></section>
    <section class="card panel lower-panel"><h2>Export and restore</h2>
    <p>JSON includes synced workouts, favorites, nutrition, meal notes and photos. Keep it private. CSV is for spreadsheets and excludes images.</p>
    <div class="form-actions"><button class="secondary" data-action="export-json">Export JSON</button>
    <button class="secondary" data-action="export-csv">Export CSV</button>
    <button class="secondary" data-action="restore-file">Restore from JSON</button></div></section>
    <section class="card panel lower-panel"><div class="section-head"><div><h2>Account</h2><p class="muted">${h(state.account.email)}</p></div>
    <div class="form-actions">${canInstall ? '<button class="secondary" data-action="install">Install Train</button>' : ""}
    <button class="secondary" data-action="logout">Sign out</button></div></div></section>`;
}

function equipmentDisplayName(type, name) {
  if (type === "adjustable-bench" && name === "Adjustable bench") return "Adjustable bench (flat and incline)";
  return type === "decline-bench" && name === "Decline-capable bench"
    ? "Adjustable bench (flat, incline, and decline)" : name;
}

export function equipmentForm(state, item = {}) {
  return `<form data-form="equipment" data-id="${item.id || 0}">
    ${field("Equipment type", `<select name="type" required><option value="">Choose equipment</option>${options(state.types.map(type => [type.type, equipmentDisplayName(type.type, type.name)]), item.type)}</select>`)}
    ${field("Name", `<input name="label" required maxlength="80" value="${h(equipmentDisplayName(item.type, item.label))}">`)}
    <div class="form-grid">
    ${field("Quantity", `<input type="number" name="quantity" min="1" max="1000" value="${item.quantity || 1}" required>`)}
    ${field("Weight each (lb)", `<input type="number" name="weight" min="0" max="100000" step="0.01" value="${item.weight || ""}">`)}</div>
    <label class="check"><input type="checkbox" name="enabled" ${item.enabled === false ? "" : "checked"}> Enabled</label>
    <div class="form-actions"><button class="primary" type="submit">Save equipment</button>
    ${item.id ? `<button type="button" class="danger text-button" data-action="remove-equipment" data-id="${item.id}">Remove equipment</button>` : ""}</div></form>`;
}

export function exerciseForm(state, item = {}) {
  return `<form data-form="exercise" data-id="${item.id || 0}">
    ${field("Name", `<input name="name" required maxlength="100" value="${h(item.name)}">`)}
    <div class="form-grid">
    ${field("Primary muscle", `<select name="muscle">${options(state.muscles.map(muscle => [muscle.id, muscle.name]), item.muscle)}</select>`)}
    ${field("Tracking", `<select name="tracking">${options([["reps", "Repetitions"], ["time", "Duration"], ["distance", "Distance"]], item.tracking)}</select>`)}
    ${field("Weight measurement", `<select name="measurement">${options([["bodyweight", "Bodyweight"], ["total", "Total weight"], ["per_dumbbell", "Per dumbbell"]], item.measurement)}</select>`)}
    ${field("Dumbbells lifted together", `<select name="dumbbellCount">${options([[1, "One"], [2, "Two"]], item.dumbbellCount)}</select>`)}</div>
    <label class="check"><input type="checkbox" name="unilateral" ${item.unilateral ? "checked" : ""}> Track left and right separately</label>
    <label class="check"><input type="checkbox" name="estimate" ${item.estimate ? "checked" : ""}> Allow 1RM estimates for weighted rep sets</label>
    <label class="check"><input type="checkbox" name="active" ${item.active === false ? "" : "checked"}> Active</label>
    <fieldset><legend>Secondary muscles</legend><div class="chips">${state.muscles.map(muscle =>
      `<label class="check"><input type="checkbox" name="secondary" value="${h(muscle.id)}" ${item.secondary?.includes(muscle.id) ? "checked" : ""}> ${h(muscle.name)}</label>`).join("")}</div></fieldset>
    <details ${item.equipment?.length ? "open" : ""}><summary>Equipment requirements</summary>
      <div class="form-grid">${state.types.map(type => field(h(equipmentDisplayName(type.type, type.name)), `<input type="number" name="gear-${h(type.type)}" min="0" max="1000" value="${item.equipment?.find(req => req.type === type.type)?.quantity || ""}" placeholder="0">`)).join("")}</div>
    </details>
    ${field("Description", `<input name="description" maxlength="2000" value="${h(item.description)}">`)}
    ${field("Instructions", `<textarea rows="2" name="instructions" maxlength="4000">${h(item.instructions)}</textarea>`)}
    ${field("Notes", `<textarea rows="2" name="notes" maxlength="4000">${h(item.notes)}</textarea>`)}
    ${field("Exercise form guide URL", `<input type="url" name="mediaUrl" maxlength="500" value="${h(item.mediaUrl)}">`)}
    <button class="primary" type="submit">Save exercise</button></form>`;
}
