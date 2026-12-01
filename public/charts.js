import { date, h, number, options } from "./views.js";

export const ranges = [["30", "30 days"], ["90", "90 days"], ["6m", "6 months"], ["1y", "1 year"], ["all", "All time"]];
const axisNumber = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const labels = {
  estimated: "Estimated 1RM", tested: "Tested 1RM", weight: "Maximum weight",
  reps: "Repetitions", volume: "Training volume", fixed: "Reps at weight",
  duration: "Longest set", distance: "Longest distance"
};

export function startDate(range) {
  if (range === "all") return -Infinity;
  const start = new Date();
  if (range === "30" || range === "90") start.setDate(start.getDate() - Number(range));
  else {
    const day = start.getDate();
    start.setDate(1);
    start.setMonth(start.getMonth() - (range === "6m" ? 6 : 12));
    const last = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    start.setDate(Math.min(day, last));
  }
  start.setHours(0, 0, 0, 0);
  return +start;
}

function variantLabel(key, showSetup) {
  const [tracking, measurement, count, side] = key.split(":");
  const sideLabel = { left: "Left", right: "Right", both: "Both sides" }[side];
  if (!showSetup) return sideLabel;
  const setup = measurement === "per_dumbbell" ? `${count} dumbbell${count === "1" ? "" : "s"}` :
    measurement === "total" ? "Total load" : "Bodyweight";
  return `${sideLabel} · ${setup} · ${{ reps: "Reps", time: "Time", distance: "Distance" }[tracking]}`;
}

function unitFor(metric, measurement) {
  if (metric === "reps" || metric === "fixed") return "reps";
  if (metric === "duration") return "sec";
  if (metric === "distance") return "m";
  if (metric === "volume") return "lb × reps";
  return measurement === "per_dumbbell" ? "lb per dumbbell" : "lb";
}

export function chartView(series, selection) {
  const variants = Object.keys(series).sort((a, b) => b.localeCompare(a));
  if (!variants.length) return '<p class="empty">Log a working set in a finished workout to see your progress here.</p>';
  const variant = variants.includes(selection.variant) ? selection.variant : variants.find(key => key.endsWith(":left")) || variants[0];
  const points = series[variant];
  const setups = new Set(variants.map(key => key.split(":").slice(0, 3).join(":")));
  const [, measurement] = variant.split(":");
  const metrics = Object.keys(labels).filter(metric => metric === "fixed"
    ? measurement !== "bodyweight" && points.some(point => Object.keys(point.weights).length)
    : metric === "volume" ? points.some(point => point.volume > 0) : points.some(point => Object.hasOwn(point, metric)));
  const metric = metrics.includes(selection.metric) ? selection.metric : metrics[0];
  const cutoff = startDate(selection.range);
  const filtered = points.filter(point => point.at >= cutoff).sort((a, b) => a.at - b.at);
  const weights = [...new Set(points.flatMap(point => Object.keys(point.weights)))].sort((a, b) => Number(a) - Number(b));
  const weight = weights.includes(selection.weight) ? selection.weight : weights.at(-1);
  const unit = unitFor(metric, measurement);
  const data = filtered.flatMap(point => {
    const value = metric === "fixed" ? point.weights[weight] : point[metric];
    return value === undefined ? [] : [{ ...point, value, confidence: metric === "estimated" && point.lowConfidence }];
  });
  return `<div class="filters chart-filters">
      <label class="field"><span>Measure</span><select data-chart="metric">${options(metrics.map(key => [key, labels[key]]), metric)}</select></label>
      <label class="field"><span>Date range</span><select data-chart="range">${options(ranges, selection.range)}</select></label>
      ${variants.length > 1 ? `<label class="field"><span>Series</span><select data-chart="variant">${options(variants.map(key => [key, variantLabel(key, setups.size > 1)]), variant)}</select></label>` : ""}
      ${metric === "fixed" ? `<label class="field"><span>Logged weight</span><select data-chart="weight">${options(weights.map(value =>
        [value, number(value) + " " + unitFor("weight", measurement)]), weight)}</select></label>` : ""}
    </div>${data.length ? plot(data, metric, unit) : '<p class="empty">No matching sessions in this date range.</p>'}`;
}

function plot(points, metric, unit) {
  const max = points.reduce((value, point) => Math.max(value, Number(point.value)), 1);
  const power = 10 ** Math.floor(Math.log10(max));
  const step = Math.ceil(max / power * 2) * power / 2;
  return trendPlot(points, labels[metric], unit, [0, step / 2, step], "by completed workout") +
    `<details class="chart-table"><summary>View session values</summary><table>
      <thead><tr><th scope="col">Workout date</th><th scope="col">${h(labels[metric])} (${h(unit)})</th></tr></thead>
      <tbody>${points.toReversed().map(point => `<tr><td><a href="#history/${h(point.workoutId)}">${h(date(point.at))}</a></td>
        <td>${number(point.value)}${point.confidence ? " · lower confidence" : ""}</td></tr>`).join("")}</tbody></table></details>`;
}

export function trendPlot(points, label, unit, ticks, description) {
  const width = 720;
  const height = 230;
  const left = 58;
  const right = 24;
  const top = 17;
  const bottom = 37;
  const first = points[0].at;
  const last = points.at(-1).at;
  const low = ticks[0];
  const high = ticks.at(-1);
  const x = point => first === last ? (width + left - right) / 2 : left + (point.at - first) * (width - left - right) / (last - first);
  const y = value => height - bottom - (Number(value) - low) / (high - low) * (height - top - bottom);
  const coordinates = points.map(point => `${x(point)},${y(point.value)}`).join(" ");
  const text = point => `${date(point.at)} · ${number(point.value)} ${unit}${point.confidence ? " · lower confidence" : ""}`;
  const dates = first === last || date(first) === date(last) ? [[(width+left-right)/2, first, "middle"]] :
    [[left, first, "start"], [width-right, last, "end"]];
  return `<div class="chart-readout" data-chart-readout><strong>${h(text(points.at(-1)))}</strong></div>
    <svg class="progress-plot" viewBox="0 0 ${width} ${height}" role="group" aria-label="${h(label)} ${h(description)}">
      ${ticks.map(value => `<line x1="${left}" y1="${y(value)}" x2="${width-right}" y2="${y(value)}"></line>
        <text x="${left-9}" y="${y(value)+4}" text-anchor="end">${axisNumber.format(value)}</text>`).join("")}
      ${dates.map(([position, value, anchor]) => `<text x="${position}" y="${height-9}" text-anchor="${anchor}">${h(date(value))}</text>`).join("")}
      <polyline points="${coordinates}"></polyline>
      ${points.map(point => `<g tabindex="0" data-chart-point="${h(text(point))}" aria-label="${h(text(point))}">
        <title>${h(text(point))}</title>
        <circle class="chart-hit" cx="${x(point)}" cy="${y(point.value)}" r="25"></circle>
        <circle class="chart-mark ${point.confidence ? "low-confidence" : ""}" cx="${x(point)}" cy="${y(point.value)}" r="6"></circle>
      </g>`).join("")}
    </svg>`;
}
