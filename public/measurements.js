import { field, h, icon, number, options, date, title } from "./views.js";
import { ranges, startDate, trendPlot } from "./charts.js";

const measures = [
  ["weightLb", "Body weight", "lb", 9999.99],
  ["waistIn", "Waist", "in", 999.99],
  ["chestIn", "Chest", "in", 999.99],
  ["leftArmIn", "Left arm", "in", 999.99],
  ["rightArmIn", "Right arm", "in", 999.99],
  ["leftThighIn", "Left thigh", "in", 999.99],
  ["rightThighIn", "Right thigh", "in", 999.99]
];

const dateAt = entry => Date.parse(entry.measuredOn + "T00:00:00");

export function localToday() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(value => String(value).padStart(2, "0")).join("-");
}

function scaleFor(points) {
  const { min, max } = points.reduce(({ min, max }, point) => ({
    min: Math.min(min, point.value), max: Math.max(max, point.value)
  }), { min: Infinity, max: 0 });
  const span = Math.max(max - min, max * 0.015, 0.04);
  const step = Math.max(0.02, (10 ** Math.floor(Math.log10(span))) / 2);
  const start = Math.max(0, Math.floor((min - step) / step) * step);
  const end = Math.ceil((max + step) / step) * step;
  return [start, (start + end) / 2, end];
}

export function measurementTrend(entries, selection) {
  if (!entries.length) return '<p class="empty">Log a measurement to start seeing trends.</p>';
  const defaultMeasure = measures.find(([key]) => entries.some(entry => entry[key] != null)) || measures[0];
  const [metric, label, unit] = measures.find(([key]) => key === selection.metric) || defaultMeasure;
  const cutoff = startDate(selection.range);
  const points = entries.filter(entry => entry[metric] != null && dateAt(entry) >= cutoff)
    .map(entry => ({ at: dateAt(entry), value: Number(entry[metric]), id: entry.id }))
    .sort((a, b) => a.at - b.at || a.id - b.id);
  const earliest = points[0];
  const latest = points.at(-1);
  const change = latest ? Math.round((latest.value - earliest.value) * 100) / 100 : 0;
  const signedChange = (change > 0 ? "+" : change < 0 ? "−" : "") + number(Math.abs(change)) + " " + unit;
  return `<div class="filters chart-filters">
      ${field("Measure", `<select data-measurement-chart="metric">${options(measures,metric)}</select>`)}
      ${field("Date range", `<select data-measurement-chart="range">${options(ranges,selection.range)}</select>`)}
    </div>
    ${latest ? `<dl class="measurement-stats">
      <div><dt>Latest in range</dt><dd>${number(latest.value)} <span>${unit}</span></dd><small>${date(latest.at)}</small></div>
      <div><dt>Change in range</dt><dd>${points.length > 1 ? signedChange : "—"}</dd>
        <small>${points.length > 1 ? `Since ${date(earliest.at)}` : "Needs two entries"}</small></div>
    </dl>${trendPlot(points,label,unit,scaleFor(points),"by measurement date")}` :
    '<p class="empty">No values for this measurement in the selected range.</p>'}`;
}

export function measurementView(entries, selection) {
  const sorted = entries.toSorted((a,b) => b.measuredOn.localeCompare(a.measuredOn) || b.id - a.id);
  return `<a class="back-link" href="#progress">${icon("back")} Progress</a>
    ${title("Body measurements", "", `<button class="primary" data-action="measurement-form">${icon("plus")} Log measurement</button>`)}
    <p class="measurement-offline muted" data-measurement-offline hidden>Reconnect to save changes to your measurements.</p>
    <section class="card panel progress-panel"><div class="section-head"><h2>Measurement trends</h2></div>
      <div id="measurement-trends">${measurementTrend(entries,selection)}</div>
    </section>
    <section class="card panel"><div class="section-head"><h2>Measurement history</h2></div>
      ${sorted.map(entry => `<div class="data-row measurement-row">
        <span class="row-icon">${icon("calendar")}</span>
        <div><b>${date(dateAt(entry))}</b><div class="chips">
          ${measures.filter(([key]) => entry[key] != null).map(([key,label,unit]) =>
            `<span class="chip">${label} · ${number(entry[key])} ${unit}</span>`).join("")}
        </div></div>
        <button class="secondary compact" data-action="measurement-form" data-id="${entry.id}" aria-label="Edit measurement for ${date(dateAt(entry))}">Edit</button>
      </div>`).join("") || '<p class="empty">Your dated measurements will appear here.</p>'}</section>`;
}

export function measurementForm(entry) {
  const today = localToday();
  return `<form data-form="measurement" data-id="${entry?.id || 0}">
    ${field("Date", `<input name="measuredOn" type="date" min="1000-01-01" max="${h(entry?.measuredOn > today ? entry.measuredOn : today)}" value="${h(entry?.measuredOn || today)}" required>`)}
    <p class="muted">Fill in the measurements you took.</p>
    <div class="form-grid">
      ${measures.map(([key,label,unit,maximum]) => field(`${label} (${unit})`,
        `<input type="number" name="${key}" min="0.01" max="${maximum}" step="0.01" inputmode="decimal" value="${h(entry?.[key])}">`)).join("")}
    </div>
    <div class="form-actions"><button class="primary" type="submit">Save measurement</button>
      ${entry ? `<button class="text-button danger" type="button" data-action="delete-measurement" data-id="${entry.id}">Delete entry</button>` : ""}
    </div>
  </form>`;
}
