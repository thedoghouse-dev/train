import { field, h, icon, number, options, scheduledDays } from "./views.js";

const categories = [["full", "Full body"], ["upper", "Upper body"], ["lower", "Lower body"],
  ["push", "Push"], ["pull", "Pull"], ["custom", "Custom"]];

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function split(exercise) {
  switch (exercise.muscle) {
    case "legs": return "lower";
    case "chest": case "triceps": return "push";
    case "back": case "biceps": return "pull";
    case "shoulders":
      return /reverse fly|rear.?delt|shrug|row|face pull/i.test(exercise.name) ? "pull" : "push";
  }
}

export function predefinedRoutines(state) {
  const groups = [
    { key: "push", name: "Push", category: "push" },
    { key: "pull", name: "Pull", category: "pull" },
    { key: "legs", name: "Legs", category: "lower" },
    ...state.muscles.filter(group => group.id !== "legs").map(group => ({
      key: "muscle-" + group.id, name: group.name, muscle: group.id,
      category: group.id === "core" ? "custom" : "upper"
    }))
  ];
  return groups.map(group => ({ ...group, weekdays: [], exercises: state.exercises
    .filter(item => group.muscle ? item.muscle === group.muscle : split(item) === group.category)
    .map(item => ({ exerciseId: item.id, sets: 3, repsMin: item.tracking === "reps" ? 8 : 0,
      repsMax: item.tracking === "reps" ? 12 : 0, weight: -1, rir: -1,
      notes: "", restSeconds: state.settings.restSeconds ?? 90 })) }));
}

export function favoriteKeys(state) {
  const ids = new Set(state.favoriteIds || []);
  for (const change of pendingFavorites(state)) {
    if (change.starred) ids.add(change.id);
    else ids.delete(change.id);
  }
  return new Set([...ids].map(id => "exercise-" + id));
}

export function pendingFavorites(state) {
  const account = state.account.id;
  const prefix = "lift-log-star-change-" + account + ":";
  const changes = new Map();
  const legacy = JSON.parse(localStorage.getItem("lift-log-favorites-" + account) || "[]");
  for (const key of legacy) {
    if (!/^exercise-\d+$/.test(key)) continue;
    const id = Number(key.slice(9));
    if (state.exercises.some(item => item.id === id)) changes.set(id, {id, starred:true, legacy:true});
  }
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(prefix)) continue;
    const change = JSON.parse(localStorage.getItem(key));
    if (change) changes.set(change.id, change);
  }
  return [...changes.values()];
}

export function queueFavorite(account, id, starred) {
  const change = {id, starred, token:crypto.randomUUID()};
  localStorage.setItem("lift-log-star-change-" + account + ":" + id, JSON.stringify(change));
}

export function acknowledgeFavorite(account, change) {
  const legacyKey = "lift-log-favorites-" + account;
  const legacy = JSON.parse(localStorage.getItem(legacyKey) || "[]");
  const remaining = legacy.filter(key => /^exercise-\d+$/.test(key) && key !== "exercise-" + change.id);
  if (remaining.length) localStorage.setItem(legacyKey, JSON.stringify(remaining));
  else localStorage.removeItem(legacyKey);
  const key = "lift-log-star-change-" + account + ":" + change.id;
  if (change.token && JSON.parse(localStorage.getItem(key))?.token === change.token) localStorage.removeItem(key);
}

export function scheduledCopy(state, template) {
  return state.routines.find(saved => saved.name === template.name && saved.category === template.category &&
    saved.exercises.length === template.exercises.length &&
    saved.exercises.every((step, i) => step.exerciseId === template.exercises[i].exerciseId));
}

const descriptions = {
  push: "Pressing movements for your chest, shoulders, and triceps.",
  pull: "Rows, curls, and rear-shoulder work for your upper body.",
  legs: "Lower-body movements for your thighs, glutes, and calves.",
  "muscle-back": "Pulling movements that train your upper and mid-back.",
  "muscle-shoulders": "Presses and raises that train your shoulders from different angles.",
  "muscle-chest": "Chest-focused movements, including presses and fly variations.",
  "muscle-biceps": "Curl variations that train the front of your upper arms.",
  "muscle-triceps": "Elbow-extension work for the back of your upper arms.",
  "muscle-core": "Exercises that challenge trunk strength and stability."
};

export function routinesView(state, key) {
  const favorites = favoriteKeys(state);
  const templates = predefinedRoutines(state);
  const exercises = new Map(state.exercises.map(item => [item.id, item]));

  function count(routine) {
    const n = routine.exercises.length;
    return `${n} ${n === 1 ? "exercise" : "exercises"}`;
  }

  function description(routine) {
    return h(descriptions[routine.key] || `Exercises focused on ${routine.name.toLowerCase()}.`);
  }

  function days(routine) {
    const saved = routine.key ? scheduledCopy(state, routine) : routine;
    return scheduledDays(saved || routine).map(day => weekdays[day]).join(", ");
  }

  function schedule(routine) {
    return `<button class="routine-schedule" data-action="assign-days" data-id="${h(routine.key || routine.id)}"
      data-source="${routine.key ? "predefined" : "saved"}" aria-label="Assign days for ${h(routine.name)}">Assign days</button>`;
  }

  function exerciseList(routine) {
    return `<ol>${routine.exercises.map(step => {
      const item = exercises.get(step.exerciseId);
      const name = h(item?.name || "Exercise");
      const id = "exercise-" + step.exerciseId;
      const active = favorites.has(id);
      return `<li><div class="routine-exercise"><div><b>${name}</b>
        <small>${h(targetText(step, item))}${item?.available ? "" : " · unavailable"}</small></div>
        <button class="secondary compact favorite" data-action="routine-favorite" data-id="${id}"
          aria-label="Favorite ${name}" aria-pressed="${active}">${active ? "★" : "☆"}</button></div></li>`;
    }).join("")}</ol>
    <button class="secondary compact" data-action="favorite-copy" data-id="${h(routine.key || routine.id)}"
      data-source="${routine.key ? "predefined" : "saved"}">Create routine from favorites</button>`;
  }

  if (key) {
    const routine = templates.find(item => item.key === key);
    const back = '<a class="text-button" href="#routines">← All routines</a>';
    if (!routine) return `${back}<p class="empty">Routine unavailable.</p>`;
    const assigned = days(routine);
    return `${back}<section class="card panel routine-card routine-detail"><header><h2>${h(routine.name)}</h2>
      <p>${description(routine)}</p><p><strong>${count(routine)}</strong> · Star exercises to prioritize them in Home recommendations.</p></header>
      ${exerciseList(routine)}<footer>${assigned ? h(assigned) + " · " : ""}${schedule(routine)}</footer></section>`;
  }

  function preview(routine) {
    const starred = routine.exercises.filter(step => favorites.has("exercise-" + step.exerciseId)).length;
    const available = routine.exercises.filter(step => exercises.get(step.exerciseId)?.available).length;
    const assigned = days(routine);
    return `<a class="card panel routine-preview" href="#routines/${h(routine.key)}" aria-label="View ${h(routine.name)} exercises">
      <div class="routine-preview-title"><h3>${h(routine.name)}</h3><span aria-hidden="true">↗</span></div>
      <p>${description(routine)}</p><strong>${count(routine)} · ${starred} ${starred === 1 ? "favorite" : "favorites"}</strong>
      <div class="equipment-meter" aria-hidden="true"><i style="width:${100 * available / (routine.exercises.length || 1)}%"></i></div>
      <small>${available} available with your equipment</small>${assigned ? `<small>${h(assigned)}</small>` : ""}</a>`;
  }

  function savedCard(routine) {
    const label = categories.find(([value]) => value === routine.category)?.[1];
    return `<section class="card panel routine-card"><div class="routine-overview">
      <details><summary><h2>${h(routine.name)}</h2><small>${h(label)} · ${days(routine) || "Unscheduled"} · ${count(routine)}</small></summary>
      ${exerciseList(routine)}</details></div><div class="routine-buttons">${schedule(routine)}
      <button class="secondary compact" data-action="routine-form" data-id="${routine.id}" aria-label="Edit ${h(routine.name)}">Edit</button>
      <button class="text-button danger" data-action="remove-routine" data-id="${routine.id}" aria-label="Remove ${h(routine.name)} from saved routines">Remove</button></div></section>`;
  }

  return `<div class="form-actions page-actions">
    <button class="primary" data-action="routine-form">${icon("plus")} New custom routine</button></div>
    <h2>Predefined routines</h2><div class="routine-gallery">${templates.map(preview).join("")}</div>
    <h2>Saved routines</h2><div class="routine-list">${state.routines.map(savedCard).join("") || '<p class="empty">Your custom and scheduled routines appear here.</p>'}</div>`;
}

export function targetText(plan, exercise) {
  if (!plan?.sets) return "";
  const items = [`${plan.sets} ${plan.sets === 1 ? "set" : "sets"}`];
  if (plan.repsMin > 0) {
    const reps = plan.repsMax > plan.repsMin ? `${plan.repsMin}–${plan.repsMax}` : plan.repsMin;
    items.push(`${reps} reps${exercise?.unilateral ? " per side" : ""}`);
  }
  if (plan.weight >= 0) items.push(`${number(plan.weight)} lb${exercise?.measurement === "per_dumbbell" ? " each" : ""}`);
  if (plan.rir >= 0) items.push(`${plan.rir} RIR`);
  if (plan.restSeconds > 0) items.push(`${plan.restSeconds} sec rest`);
  return items.join(" · ");
}

function dayFields(state, routine) {
  const days = weekdays.map((name, index) => {
    const assigned = state.routines.find(item => scheduledDays(item).includes(index) && item.id !== routine.id);
    return `<label class="check"><input type="checkbox" name="weekdays" value="${index}" ${scheduledDays(routine).includes(index) ? "checked" : ""}>
      ${name}${assigned ? " (replaces " + h(assigned.name) + ")" : ""}</label>`;
  });
  return `<fieldset><legend>Suggest on Home</legend><div class="form-grid">${days.join("")}</div></fieldset>`;
}

export function scheduleForm(state, routine, key) {
  return `<form data-form="schedule" data-id="${routine.id || 0}" data-key="${h(key || "")}">
    ${dayFields(state, routine)}
    <button class="primary" type="submit">Save days</button></form>`;
}

export function routineForm(state, routine = {}) {
  return `<form data-form="routine" data-id="${routine.id || 0}">
    <div class="form-grid">
      ${field("Routine name", `<input name="name" required maxlength="100" value="${h(routine.name)}">`)}
      ${field("Category", `<select name="category">${options(categories, routine.category || "custom")}</select>`)}
    </div>
    ${dayFields(state, routine)}
    <div class="routine-steps">${(routine.exercises || [{ restSeconds: state.settings.restSeconds ?? 90 }]).map(step => routineRow(state, step)).join("")}</div>
    <button class="secondary" type="button" data-action="add-routine-step">${icon("plus")} Add exercise</button>
    <div class="form-actions"><button class="primary" type="submit">Save routine</button>
      ${routine.id ? `<button class="text-button danger" type="button" data-action="remove-routine" data-id="${routine.id}">Delete routine</button>` : ""}
    </div>
  </form>`;
}

export function routineRow(state, step = {}) {
  const exercise = state.exercises.find(item => item.id === step.exerciseId);
  const choices = state.exercises.filter(item => item.available || item.id === step.exerciseId)
    .map(item => [item.id, item.name + (item.available ? "" : " (unavailable)")]);
  const reps = exercise?.tracking === "reps";
  const weighted = exercise && exercise.measurement !== "bodyweight";
  const weightLabel = exercise?.measurement === "per_dumbbell" ? "Target weight per dumbbell (lb)" : "Target weight (lb)";
  return `<fieldset class="routine-step"><legend>Exercise</legend>
    <div class="routine-step-actions">
      <button class="secondary compact" type="button" data-action="move-routine-up" aria-label="Move exercise up">↑</button>
      <button class="secondary compact" type="button" data-action="move-routine-down" aria-label="Move exercise down">↓</button>
      <button class="icon-button" type="button" data-action="remove-routine-step" aria-label="Remove exercise">${icon("close")}</button>
    </div>
    ${field("Exercise", `<select name="exerciseId" aria-label="Exercise" data-original="${h(step.exerciseId)}" required><option value="">Choose an exercise</option>${options(choices, step.exerciseId)}</select>`)}
    <div class="form-grid">
      ${field("Target sets", `<input type="number" name="sets" min="1" max="100" inputmode="numeric" value="${h(step.sets ?? 3)}" required>`)}
      ${field("Rest (seconds)", `<input type="number" name="restSeconds" min="0" max="3600" inputmode="numeric" value="${h(step.restSeconds ?? 90)}" required>`)}
      ${reps ? field("Minimum reps", `<input type="number" name="repsMin" min="1" max="1000" inputmode="numeric" value="${h(step.repsMin || "")}">`) : ""}
      ${reps ? field("Maximum reps", `<input type="number" name="repsMax" min="1" max="1000" inputmode="numeric" value="${h(step.repsMax || "")}">`) : ""}
      ${weighted ? field(weightLabel, `<input type="number" name="weight" min="0" max="100000" step="0.01" inputmode="decimal" value="${h(step.weight >= 0 ? step.weight : "")}">`) : ""}
      ${reps ? field("Reps in reserve", `<input type="number" name="rir" min="0" max="10" inputmode="numeric" value="${h(step.rir >= 0 ? step.rir : "")}">`) : ""}
    </div>
    ${field("Exercise notes", `<textarea name="notes" rows="2" maxlength="4000">${h(step.notes)}</textarea>`)}
  </fieldset>`;
}

export function readStep(row) {
  const get = name => row.querySelector('[name="' + name + '"]')?.value;
  const numeric = (name, fallback) => get(name) ? Number(get(name)) : fallback;
  return { exerciseId: numeric("exerciseId", 0), sets: numeric("sets", 3),
    repsMin: numeric("repsMin", 0), repsMax: numeric("repsMax", 0),
    weight: numeric("weight", -1), rir: numeric("rir", -1),
    restSeconds: numeric("restSeconds", 90), notes: get("notes") || "" };
}

export function orderSteps(container) {
  const rows = [...container.children];
  rows.forEach((row, index) => {
    row.querySelector("legend").textContent = "Exercise " + (index + 1);
    row.querySelector('[data-action="move-routine-up"]').disabled = index === 0;
    row.querySelector('[data-action="move-routine-down"]').disabled = index === rows.length - 1;
  });
  const form = container.closest("form");
  form.querySelector('[data-action="add-routine-step"]').disabled = rows.length === 60;
  form.querySelector('[type="submit"]').disabled = rows.length === 0;
}
