export function makeBackup(state) {
  const { settings, equipment, routines, measurements, exercises, workouts } = state;
  return { format: "lift-log-backup", version: 1, exportedAt: new Date().toISOString(),
    settings, equipment, routines, measurements, exercises, workouts,
    favoriteIds: state.favoriteIds || [], nutrition: state.nutrition, healthReadings: state.healthReadings || [], muscleSoreness: state.muscleSoreness || [], recovery: state.recovery || [] };
}

export function toCsv(backup) {
  const rows = [];
  const add = (record, values) => rows.push({ record, ...values });
  add("settings", backup.settings);
  for (const exerciseId of backup.favoriteIds || []) add("favorite", { exerciseId });
  for (const { ingredients, package: label, micronutrients, ...item } of backup.nutrition?.items || []) {
    add("nutrition item", { ...item, micronutrients: JSON.stringify(micronutrients) });
    for (const ingredient of ingredients) add("recipe ingredient", { recipeId: item.id, ...ingredient });
    if (label) {
      const { photos, ...fields } = label;
      add("package label", { itemId: item.id, ...fields });
    }
  }
  for (const { menuLookup, micronutrients, ...entry } of backup.nutrition?.entries || [])
    add("nutrition entry", { ...entry, micronutrients: JSON.stringify(micronutrients), menuLookup: JSON.stringify(menuLookup) });
  for (const { id, loggedOn, eatenAt, details } of backup.nutrition?.drafts || [])
    add(details.logged ? "meal note" : "meal draft", { id, loggedOn, eatenAt, details: JSON.stringify(details) });
  for (const item of backup.equipment) add("equipment", item);
  for (const { equipment, secondary, ...exercise } of backup.exercises) {
    add("exercise", exercise);
    for (const item of equipment) add("exercise equipment", { exerciseId: exercise.id, ...item });
    for (const muscle of secondary) add("secondary muscle", { exerciseId: exercise.id, muscle });
  }
  for (const { exercises, ...routine } of backup.routines) {
    add("routine", routine);
    exercises.forEach((entry, index) => add("routine exercise", { routineId: routine.id, position: index + 1, ...entry }));
  }
  for (const { exercises, ...workout } of backup.workouts) {
    add("workout", { ...workout, startedAt: new Date(workout.startedAt).toISOString(),
      finishedAt: workout.finishedAt ? new Date(workout.finishedAt).toISOString() : "" });
    exercises.forEach(({ sets, plan, ...entry }, index) => {
      const parent = { workoutId: workout.id, entryId: entry.id, exerciseId: entry.exerciseId, name: entry.name };
      add("workout exercise", { ...parent, ...entry, position: index + 1 });
      if (Object.keys(plan).length) add("planned targets", { ...parent, ...plan });
      sets.forEach(({ estimated, ...set }, index) => add("set", { ...parent, position: index + 1, ...set, performedAt: set.performedAt ? new Date(set.performedAt).toISOString() : "",
        estimated1RM: estimated?.value, lowConfidence: estimated?.lowConfidence }));
    });
  }
  for (const measurement of backup.measurements) add("measurement", measurement);
  for (const entry of backup.healthReadings || []) add("health reading", entry);
  for (const flag of backup.muscleSoreness || []) add("muscle soreness", flag);
  for (const entry of backup.recovery || []) add("recovery", entry);
  const columns = [...new Set(rows.flatMap(Object.keys))];
  function cell(value) {
    let text = String(value ?? "");
    if (typeof value === "string" && /^(?:\s*[=+@-]|[\t\r\n])/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  return "\uFEFF" + [columns, ...rows.map(row => columns.map(key => row[key]))]
    .map(row => row.map(cell).join(",")).join("\r\n");
}

export function downloadBackup(backup, csv) {
  const blob = new Blob([csv ? toCsv(backup) : JSON.stringify(backup)], { type: csv ? "text/csv;charset=utf-8" : "application/json" });
  if (!csv && blob.size > 25000000) throw new Error("This backup exceeds the 25 MB restore limit. Export CSV for a spreadsheet copy.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "train-" + backup.exportedAt.slice(0, 10) + (csv ? ".csv" : ".json");
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
