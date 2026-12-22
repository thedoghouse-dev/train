import { date, field, h, icon, options, title } from "./views.js";
import { ranges, startDate, trendPlot } from "./charts.js";
import { localToday } from "./measurements.js";

const metrics = [["sleepMinutes", "Sleep duration"], ["energy", "Energy"], ["soreness", "Muscle soreness"]];
const at = day => Date.parse(day + "T00:00:00");
const duration = minutes => Math.floor(minutes / 60) + "h " + minutes % 60 + "m";

export function recoveryTrend(entries, selection) {
  if (!entries.length) return '<p class="empty">Log your first recovery entry to start a trend.</p>';
  const metric = selection.metric || metrics.find(([key]) => entries.some(entry => entry[key] != null))?.[0] || "sleepMinutes";
  const sleep = metric === "sleepMinutes";
  const cutoff = startDate(selection.range);
  const points = entries.filter(entry => entry[metric] != null && at(entry.loggedOn) >= cutoff)
    .map(entry => ({ at: at(entry.loggedOn), value: entry[metric] / (sleep ? 60 : 1) })).sort((a,b) => a.at - b.at);
  const high = sleep ? points.reduce((max,p) => Math.max(max,Math.ceil(p.value)), 1) : 5;
  const low = metric === "energy" ? 1 : 0;
  return `<div class="filters chart-filters">
    ${field("Measure", `<select data-recovery-chart="metric">${options(metrics,metric)}</select>`)}
    ${field("Date range", `<select data-recovery-chart="range">${options(ranges,selection.range)}</select>`)}
    </div>${points.length ? trendPlot(points, metrics.find(([key]) => key === metric)[1], sleep ? "h" : "/ 5",
      [low, (high+low)/2, high], "by recovery date") : '<p class="empty">No values for this measure in the selected range.</p>'}`;
}

function muscleRows(state) {
  const latest = state.lastMuscleSessions || {};
  const today = localToday();
  const sore = new Set((state.muscleSoreness || []).filter(flag => flag.loggedOn === today).map(flag => flag.muscle));
  return (state.muscles || []).toSorted((a,b) => (latest[b.id]?.at || 0) - (latest[a.id]?.at || 0)).map(({id,name}) => {
    const session = latest[id];
    const detail = session ? `${date(session.at)} · ${session.sets} working ${session.sets === 1 ? "set" : "sets"}` : "No working sets logged";
    const flagged = sore.has(id);
    return `<div class="data-row measurement-row"><div><b>${h(name)}</b><p>${detail}</p></div>
      <button class="${flagged ? "primary" : "secondary"} compact" data-action="muscle-soreness" data-id="${h(id)}"
      aria-label="Sore today, ${h(name)}" aria-pressed="${flagged}">${flagged ? "Sore today ✓" : "Flag soreness"}</button></div>`;
  }).join("");
}

export function recoveryView(state, selection) {
  const entries = state.recovery || [];
  const age = state.settings?.age;
  const context = age || state.settings?.birthday ? `Profile age ${h(age)}. ${state.recoveryRotation ? `Home favors other muscle groups for ${state.recoveryRotation.hours} hours after a session.` : "Home uses your recent workouts to suggest exercises."}`
    : '<a href="#settings">Add your birthday in Settings</a> for recovery context.';
  return `<a class="back-link" href="#progress">${icon("back")} Progress</a>
    ${title("Recovery", "")}
    <section class="card panel"><h2>Muscle recovery</h2><p>${context}</p>
    <p class="muted">Latest completed session for each primary muscle. Warm-ups are excluded. Flag any muscle that feels sore today.</p>
    ${muscleRows(state)}</section>
    <section class="card panel"><h2>Optional recovery journal</h2><p>Record sleep, energy, overall soreness or a note whenever you want.</p>
    <button class="secondary" data-action="recovery-form">${icon("plus")} Log recovery</button></section>
    <p class="measurement-offline muted" data-measurement-offline hidden>Reconnect to save recovery entries.</p>
    <section class="card panel progress-panel"><h2>Recovery trends</h2><div id="recovery-trends">${recoveryTrend(entries,selection)}</div></section>
    <section class="card panel"><h2>Recovery history</h2>${entries.toSorted((a,b) => b.loggedOn.localeCompare(a.loggedOn)).map(entry =>
      `<div class="data-row measurement-row"><span class="row-icon">${icon("calendar")}</span><div><b>${date(at(entry.loggedOn))}</b><div class="chips">
      ${metrics.filter(([key]) => entry[key] != null).map(([key,label]) =>
        `<span class="chip">${label} · ${key === "sleepMinutes" ? duration(entry[key]) : entry[key] + "/5"}</span>`).join("")}
      </div>${entry.notes ? `<p>${h(entry.notes)}</p>` : ""}</div>
      <button class="secondary compact" data-action="recovery-form" data-id="${h(entry.loggedOn)}" aria-label="Edit recovery for ${date(at(entry.loggedOn))}">Edit</button>
      </div>`).join("") || '<p class="empty">Your dated recovery entries will appear here.</p>'}</section>`;
}

export function recoveryForm(entry) {
  const minutes = entry?.sleepMinutes;
  const scale = (key, label, min, first, last) => {
    const choices = [["", "Unlogged"]];
    for (let n=min; n<=5; n++) choices.push([String(n), n === min ? n + " · " + first : n === 5 ? n + " · " + last : String(n)]);
    return field(label,`<select name="${key}">${options(choices,String(entry?.[key] ?? ""))}</select>`);
  };
  return `<form data-form="recovery" data-edit="${Boolean(entry)}">
    ${field("Date", `<input type="date" name="loggedOn" value="${h(entry?.loggedOn || localToday())}" required ${entry ? "readonly" : ""}>`)}
    <div class="form-grid">${field("Sleep hours", `<input type="number" name="hours" min="0" max="24" step="1" value="${minutes == null ? "" : Math.floor(minutes/60)}">`)}
    ${field("Sleep minutes", `<input type="number" name="minutes" min="0" max="59" step="1" value="${minutes == null ? "" : minutes%60}">`)}
    ${scale("energy","Energy",1,"Very low","Very high")}${scale("soreness","Muscle soreness",0,"None","Very sore")}</div>
    ${field("Recovery notes", `<textarea name="notes" maxlength="4000">${h(entry?.notes)}</textarea>`)}
    <div class="form-actions"><button type="submit" class="primary">Save recovery</button>
    ${entry ? `<button type="button" class="text-button danger" data-action="delete-recovery" data-id="${h(entry.loggedOn)}">Delete entry</button>` : ""}</div></form>`;
}
