import { field, h, icon, number, options } from "./views.js";
import { localToday } from "./measurements.js";

const nutrients = [["protein","Protein"],["carbs","Carbs"],["fat","Fat"]];
const macroText = item => nutrients.map(([key,label]) => `${number(item?.[key])} g ${label.toLowerCase()}`).join(" · ");
const macroFields = () => nutrients.map(([key,label]) => field(`${label} (g)`, `<input type="number" name="${key}" required min="0" max="10000" step="0.01">`)).join("");
const nameField = label => field(label, `<input name="name" maxlength="120" required>`);
const portions = (label, name="servings") => field(label, `<input name="${name}" type="number" min="0.01" max="1000" step="0.01" value="1" required>`);
const choose = items => field("Food", `<select name="itemId" required>${options(items.map(i => [i.id, `${i.name} (${i.serving})`]))}</select>`);
const button = (action,label,id="") => `<button type="button" class="secondary compact" data-action="${action}" data-id="${id}">${label}</button>`;
const save = label => `<button class="primary" type="submit">${label}</button>`;

const servingWeight = () => field("Grams per serving (optional)", '<input name="servingGrams" type="number" min="0.01" max="100000" step="0.01" placeholder="From the label or a scale">');
const portionLabel = item => `${item.name} · ${item.serving}${item.servingGrams ? ` (${number(item.servingGrams)} g per serving)` : ""}`;
let beverages = {};
export function setBeverageReference(data) { beverages = data; return data; }
let reference = {};
export function setReference(data) { reference = data; }
function lookup(items, match) {
  const entry = reference[String(match).replace(/^fdc-/, "")];
  if (String(match).startsWith("fdc-") && entry) return {...beverages[String(match).slice(4)],servingGrams:100,protein:entry[1],carbs:entry[2],fat:entry[3]};
  return items.find(item=>item.id===Number(match));
}
function choices(items, query, match) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = tokens.length ? Object.entries(reference).filter(([,r])=>tokens.every(t=>r[0].toLowerCase().includes(t))).sort((a,b)=>a[1][0].length-b[1][0].length).slice(0,18) : [];
  const refId = String(match).replace(/^fdc-/,"");
  if (reference[refId] && !results.some(([id])=>id===refId)) results.push([refId,reference[refId]]);
  return '<option value="">Choose a match</option><optgroup label="My foods and recipes">'+options(items.map(i=>[i.id,portionLabel(i)]),match)+'</optgroup><optgroup label="USDA foods">'+options(results.map(([id,r])=>["fdc-"+id,r[0]]),match)+'</optgroup>';
}
function reviewRow(items, label = "", saved = {}) {
  const query = saved.query ?? label;
  const match = saved.match || "";
  const grams = lookup(items,match)?.servingGrams;
  return `<fieldset data-meal-row><legend>${h(label || "Food or recipe")}</legend>
    ${field("Search USDA foods", `<input name="query" type="search" maxlength="120" placeholder="e.g. sirloin cooked" value="${h(query)}">`)}
    ${field("Confirm food or recipe", `<select name="itemId" required>${choices(items,query,match)}</select>`)}
    <div class="form-grid">${field("Measure in", `<select name="unit"><option value="servings">Servings</option><option value="grams" ${grams ? "" : "disabled"} ${saved.unit==="grams" && grams ? "selected" : ""}>Grams</option></select>`)}
    ${field("Amount eaten", `<input name="amount" type="number" value="${h(saved.amount)}" min="0.01" max="${saved.unit==="grams"?100000:1000}" step="0.01" required>`)}</div>
    ${button("remove-meal-row","Remove item")}</fieldset>`;
}
export function mealTimeField(value, label="Time eaten") {
  const now = new Date();
  const localTime = [now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,"0")).join(":");
  return field(label,`<input name="eatenAt" type="time" value="${h(value ?? localTime)}" required>`);
}

function diaryTime(value) {
  if (!value) return "";
  const [hours,minutes] = value.split(":").map(Number);
  const display = new Date(2000,0,1,hours,minutes).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"});
  return `<time datetime="${h(value)}">${h(display)}</time>`;
}

function reviewForm(items, labels, day, draft, photoEnabled) {
  return `<form data-form="confirmed-meal"><input type="hidden" name="requestId" value="${draft?.id || crypto.randomUUID()}">${field("Date",`<input name="loggedOn" type="date" value="${h(day)}" required>`)}${mealTimeField(draft ? draft.eatenAt || "" : undefined)}
    ${draft ? `<details><summary>Meal photo</summary><img src="${h(draft.image)}" style="max-width:100%" alt="Your saved meal"></details>${Object.keys(draft.details.estimate).length ? `<p>Photo estimate · ${macroText(draft.details.estimate)} · ${estimatedCalories(draft.details.estimate)} kcal</p>` : ""}<p>This draft stays out of daily totals until you log the confirmed meal.</p>${photoEnabled && !labels.length ? button("estimate-draft","Estimate from photo") : ""}` : ""}
    <p>Match each item to its label or recipe, including the cut and raw or cooked preparation. Include oils, sauces and sides.</p>
    <div data-meal-rows>${(draft?.details.rows.length ? draft.details.rows : (labels.length ? labels : [""]).map(label=>({label}))).map(row=>reviewRow(items,row.label,row)).join("")}</div>
    ${button("add-meal-row","Add another item")}<p data-meal-total aria-live="polite"></p>${draft ? button("save-draft","Save draft")+button("discard-draft","Discard draft") : ""}${save("Log confirmed meal")}</form>`;
}
function updateReview(form, control, items) {
  const row = control.closest("[data-meal-row]");
  if (row && control.name === "query") {
    const select = row.querySelector('[name="itemId"]');
    select.innerHTML = choices(items,control.value,"");
    control = select;
  }
  if (row && control.name === "itemId") {
    const item = lookup(items,control.value);
    row.querySelector('[value="grams"]').disabled = !item?.servingGrams;
    row.querySelector('[name="unit"]').value = item?.servingGrams ? "grams" : "servings";
  }
  if (row && ["itemId","unit"].includes(control.name)) {
    const amount = row.querySelector('[name="amount"]');
    amount.value = "";
    amount.max = row.querySelector('[name="unit"]').value === "grams" ? "100000" : "1000";
  }
  const total = {protein:0,carbs:0,fat:0};
  let kcal = 0, includesDrink = false;
  const rows = [...form.querySelectorAll("[data-meal-row]")];
  const ready = rows.length && rows.every(row=>{
    const item = lookup(items,row.querySelector("select").value);
    const amount = row.querySelector('[name="amount"]');
    if (!item || !amount.value || !amount.validity.valid) return false;
    const servings = Number(amount.value) / (row.querySelector('[name="unit"]').value==="grams" ? item.servingGrams : 1);
    includesDrink ||= item.calories != null;
    kcal += servings * (item.calories ?? (item.protein*4+item.carbs*4+item.fat*9));
    for (const [key] of nutrients) total[key] += Math.round(item[key]*servings*100)/100;
    return true;
  });
  form.querySelector("[data-meal-total]").textContent = ready ? `${macroText(total)} · ${includesDrink ? `${Math.round(kcal)} kcal from logged items` : `${estimatedCalories(total)} kcal estimated from macros`}` : "";
  form.querySelector('[type="submit"]').disabled = !ready;
}
function estimatedCalories(item) {
  return Math.round((item?.protein || 0)*4 + (item?.carbs || 0)*4 + (item?.fat || 0)*9);
}
async function mealImage(file, maxSide=1024, limit=700000) {
  if (!file?.size || file.size>20*1024*1024) throw new Error("Choose a meal photo under 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1,maxSide/Math.max(img.width,img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1,Math.round(img.width*scale));
    canvas.height = Math.max(1,Math.round(img.height*scale));
    canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
    for (const quality of [0.82,0.68,0.52]) {
      const jpeg = canvas.toDataURL("image/jpeg",quality);
      if (jpeg.length<=limit) return jpeg;
    }
    if (maxSide>900) return mealImage(file,Math.floor(maxSide*0.75),limit);
    throw new Error("Choose a smaller photo.");

  } finally { URL.revokeObjectURL(url); }
}

const packageShots = [["cover","Package cover"],["label","Nutrition label"],["ingredients","Separate ingredients photo"]];

export function guidePackageCapture(form, enabled) {
  const photos = {};
  form.packagePhotos = photos;
  const hints = [
    "Frame the front of the package so the brand and meal name are readable.",
    "Fill the frame with the serving size and per-serving values. Include the ingredients below if they fit.",
    "Photograph the ingredient list, or use your nutrition label photo if it shows the list."
  ];
  let step = 0;
  function show(next, focus = true) {
    step = next;
    const ready = step === packageShots.length;
    form.dataset.ready = String(ready);
    const error = form.closest("dialog").querySelector("[data-dialog-error]");
    error.textContent = "";
    if (ready) {
      form.innerHTML = `<h3 tabindex="-1">Review your photos</h3><div class="package-strip">${packageShots.map(([key,label],i)=>photos[key] ?
        `<button type="button" class="secondary" data-step="${i}" aria-label="Retake ${label}"><img src="${photos[key]}" alt="">${label}</button>` : "").join("")}</div>
        <div class="form-actions"><button type="button" class="secondary" data-step="2">Back</button>${enabled ? '<button class="primary" type="submit" value="scan">Read package label</button>' : ""}<button type="submit" class="secondary">Enter label manually</button></div>
        ${enabled ? "<small>Read package label sends these photos to OpenRouter.</small>" : ""}`;
    } else {
      const [key,label] = packageShots[step];
      const heading = ["Scan the package cover","Scan the nutrition label","Scan the ingredients"][step];
      form.innerHTML = `<small class="muted">Step ${step+1} of 3</small><h3 tabindex="-1">${heading}</h3><p>${hints[step]}</p>
        ${photos[key] ? `<img class="package-preview" src="${photos[key]}" alt="${label}">` : ""}
        <div class="form-actions"><label class="primary package-picker">${photos[key] ? "Retake photo" : "Take photo"}<input aria-label="${label}" type="file" accept="image/*" capture="environment"></label>
        ${key==="ingredients" ? '<button type="button" class="secondary" data-skip>Use nutrition label photo</button>' : `<label class="secondary package-picker">Choose existing photo<input aria-label="Choose existing ${label.toLowerCase()}" type="file" accept="image/*"></label>`}</div>
        <div class="form-actions">${step ? `<button type="button" class="secondary" data-step="${step-1}">Back</button>` : ""}
        ${photos[key] ? `<button type="button" class="secondary" data-step="${step+1}">Keep this photo</button>` : ""}
        ${key==="cover" ? '<button type="button" class="text-button" data-skip>Skip cover</button>' : ""}</div>`;
    }
    if (focus) form.querySelector("h3").focus();
  }
  form.addEventListener("click", event=>{
    if (form.dataset.busy) return;
    const button = event.target.closest("button");
    if (button?.hasAttribute("data-skip")) {
      delete photos[packageShots[step][0]];
      show(step+1);
    } else if (button?.hasAttribute("data-step")) show(Number(button.dataset.step));
  });
  form.addEventListener("change", async event=>{
    const input = event.target;
    const file = input.files?.[0];
    if (!file || form.dataset.busy) return;
    form.dataset.busy = "1";
    const controls = form.querySelectorAll("input,button");
    controls.forEach(control=>control.disabled=true);
    try {
      const image = await mealImage(file,1600,310000);
      if (form.isConnected) {
        photos[packageShots[step][0]]=image;
        show(step+1);
      }
    } catch (error) {
      if (form.isConnected) form.closest("dialog").querySelector("[data-dialog-error]").textContent=error.message;
      input.value="";
    } finally {
      delete form.dataset.busy;
      controls.forEach(control=>control.disabled=false);
    }
  });
  show(0,false);
}

export function packagePictures(photos) {
  return packageShots.filter(([key])=>photos[key]).map(([key,label])=>`<details><summary>${label}</summary><img src="${h(photos[key])}" alt="${label}" style="max-width:100%;height:auto"></details>`).join("");
}

export function microRow(catalog, value={}) {
  return `<div class="form-grid" data-micro-row>
    ${field("Vitamin or mineral",`<select data-micro-name required><option value="">Choose nutrient</option>${options(catalog.names.map(n=>[n,n]),value.name)}</select>`)}
    ${field("Amount",`<input data-micro-amount type="number" min="0" max="10000000" step="0.000001" required value="${h(value.amount)}">`)}
    ${field("Unit",`<select data-micro-unit>${options(catalog.units.map(u=>[u,u]),value.unit || "mg")}</select>`)}
    ${button("remove-micro","Remove nutrient")}</div>`;
}

function microEditor(catalog, values=[]) {
  if (!catalog) return "";
  return `<details data-micro-editor ${values.length ? "open" : ""}><summary>Vitamins and minerals</summary>
    <div data-micro-rows>${values.map(v=>microRow(catalog,v)).join("")}</div>${button("add-micro","Add nutrient")}</details>`;
}

export function readMicroRows(form) {
  return [...form.querySelectorAll("[data-micro-row]")].map(row=>({
    name:row.querySelector("[data-micro-name]").value,amount:row.querySelector("[data-micro-amount]").value,unit:row.querySelector("[data-micro-unit]").value
  }));
}

export function microDetails(values, heading="Vitamins and minerals") {
  if (!values?.length) return "";
  return `<details><summary>${heading}</summary><ul>${values.map(v=>`<li>${h(v.name)} · ${Number(v.amount).toLocaleString(undefined,{maximumSignificantDigits:7})} ${h(v.unit)}</li>`).join("")}</ul></details>`;
}

export function packageReview(photos, values, catalog) {
  const input = (key,label,max,required=false) => field(label,`<input name="${key}" maxlength="${max}" value="${h(values[key])}" ${required ? "required" : ""}>`);
  const numeric = (key,label,max,step,required=false,min=0) => field(label,`<input name="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${h(values[key])}" ${required ? "required" : ""}>`);
  return `<form data-form="package-save" data-id="${crypto.randomUUID()}">${packagePictures(photos)}
    <p>Check the values for one serving against the printed label.</p>${input("name","Product name",120,true)}
    ${input("serving","Serving size",100,true)}<div class="form-grid">${numeric("servingGrams","Grams per serving",100000,0.01,false,0.01)}${input("servingsPerPackage","Servings per package",60)}</div>
    <h3>Per serving</h3><div class="form-grid">${numeric("calories","Label calories (kcal)",10000,1)}${nutrients.map(([k,label])=>numeric(k,label+" (g)",10000,0.01,true)).join("")}</div>
    ${microEditor(catalog,values.micronutrients)}${field("Ingredients",`<textarea aria-label="Ingredients" name="ingredientText" maxlength="8000" rows="4">${h(values.ingredientText)}</textarea>`)}${save("Save packaged food")}</form>`;
}

function ingredientRow(items) {
  return `<div class="form-grid" data-ingredient>${choose(items.filter(i=>i.kind==="food"))}${portions("Food servings")}${button("remove-ingredient","Remove ingredient")}</div>`;
}

function nutritionForm(kind, items, id, day, catalog) {
  const dateField = field("Date", `<input type="date" name="loggedOn" value="${h(day)}" required>`) + mealTimeField();
  if (kind==="recipe") return `<form data-form="nutrition-items"><input type="hidden" name="kind" value="recipe">${nameField("Recipe name")}${portions("Portions in the whole recipe","yieldServings")}${servingWeight()}<h3>Ingredients</h3><div data-ingredients>${ingredientRow(items)}</div><div class="form-actions">${button("add-ingredient","Add ingredient")}${save("Save recipe")}</div></form>`;
  if (kind==="food") return `<form data-form="nutrition-items"><input type="hidden" name="kind" value="food">${nameField("Food name")}${field("Serving size",'<input name="serving" placeholder="e.g. 170 g or 1 cup" maxlength="100" required>')}${servingWeight()}<h3>Macros per serving</h3><div class="form-grid">${macroFields()}</div>${microEditor(catalog)}${save("Save food")}</form>`;
  const item = items.find(i=>i.id===Number(id));
  return `<form data-form="nutrition-entries">${dateField}${item ? `<input type="hidden" name="itemId" value="${item.id}"><p>${h(item.name)} · ${h(item.serving)}</p>${portions("Servings eaten")}` : `${nameField("Meal or food name")}<div class="form-grid">${macroFields()}</div>${microEditor(catalog)}`}${save("Log entry")}</form>`;
}

function energyRing(values, glyph) {
  const sum = values.reduce((a,b)=>a+b,0);
  let end = 0;
  const arcs = values.map((value,index)=>{
    const start = end;
    end += sum ? 100*value/sum : 0;
    return `var(--arc-${index+1}) ${start}% ${end}%`;
  });
  const fill = sum ? `conic-gradient(${arcs.join(",")})` : "var(--chart-track)";
  return `<div class="energy-ring" aria-hidden="true" style="--ring-fill:${fill}"><span>${icon(glyph)}</span></div>`;
}

export function energyCards(data, energy) {
  const day = localToday();
  const current = energy?.day === day && (energy.dailyActivity != null || Array.isArray(energy.dailyActivityRange));
  const formatBurn = (value, range) => range ? range.map(number).join("–") : value == null ? "—" : number(value);
  const resting = current ? formatBurn(energy.restingKcal, energy.restingRange) : formatBurn(energy?.basal || null);
  const activity = current ? formatBurn(energy.dailyActivity, energy.dailyActivityRange) : "—";
  const restingLabel = current && energy.restingRange ? "Resting burn (range)" :
    !energy?.bmr || (current && energy.restingKcal < energy.bmr) ? "Resting burn" : "BMR at rest";
  const total = current && !energy.needsWorkoutWeight ? formatBurn(energy.total, energy.referenceRange) : "—";
  const workout = current && !energy.needsWorkoutWeight ? number(energy.workoutKcal) : "—";
  const totals = data?.days?.[day];
  const intake = totals?.calories ?? estimatedCalories(totals);
  const entries = (data?.entries || []).filter(entry=>entry.loggedOn===day).length;
  const macroEnergy = nutrients.map(([key])=>(Number(totals?.[key]) || 0)*(key==="fat" ? 9 : 4));
  const macroTotal = macroEnergy.reduce((sum,kcal)=>sum+kcal,0);
  const burnParts = current && !energy.referenceRange && !energy.needsWorkoutWeight ?
    [energy.restingKcal,energy.dailyActivity,energy.workoutKcal] : [];
  return `<div class="energy-cards">
    <section class="card panel energy-intake">
      <div class="energy-hero"><div><h2>Calories in</h2>
        <p class="energy-value">${number(Math.round(intake))} <small>kcal</small></p>
        <small>${entries} diary ${entries===1 ? "entry" : "entries"} today</small></div>
        ${energyRing(macroEnergy,"nutrition")}</div>
      <h3 class="energy-legend-title">Macro energy mix</h3>
      <dl class="energy-legend intake-breakdown">${nutrients.map(([key,label],i)=>`<div><dt>${label}</dt>
        <dd>${number(totals?.[key])} <small>g</small><span class="macro-share">${macroTotal ? Math.round(100*macroEnergy[i]/macroTotal)+"%" : "—"}</span></dd></div>`).join("")}</dl>
      <div class="energy-actions">${button("spoken-meal","Speak a meal")}<a href="#nutrition/${day}">Today's diary</a></div></section>
    <section class="card panel energy-output">
      <div class="energy-hero"><div><h2>Calories out</h2>
        <p class="energy-value">${total} <small>kcal</small></p><small>Estimated full-day burn</small></div>
        ${energyRing(burnParts,"lift")}</div>
      <h3 class="energy-legend-title">Burn breakdown</h3>
      <dl class="energy-legend burn-breakdown">
        <div><dt>${restingLabel}</dt><dd>${resting} <small>kcal</small></dd></div>
        <div><dt>Daily activity${current && energy.dailyActivityRange ? " (range)" : ""}</dt><dd>${activity} <small>kcal</small></dd></div>
        <div><dt><a href="#nutrition/exercise-burn">Logged exercise today</a></dt><dd>${workout} <small>kcal</small></dd></div>
      </dl>
      ${current && energy.needsWorkoutWeight ? '<small><a href="#measurements">Log body weight</a> to include workout calories.</small>' : ""}
      ${!current && energy ? "<small>Sync to include today’s workouts.</small>" : ""}
      <div class="energy-actions"><a href="#settings/energy">${energy ? "Adjust estimate" : "Set up estimate"}</a></div></section>
  </div>`;
}

function countedTime(ms) {
  const seconds = Math.round(ms / 1000);
  return seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} sec` : `${seconds} sec`;
}

export function exerciseBurn(energy) {
  const current = energy?.day === localToday() && Array.isArray(energy.workoutBreakdown);
  const rows = current ? energy.workoutBreakdown : [];
  return `<section class="card panel"><a href="#nutrition/energy">← Back to calories</a><h2>Logged exercise today</h2>
    ${rows.length ? `<table class="exercise-burn-table"><thead><tr><th>Workout</th><th>Time counted</th><th>Calories</th></tr></thead>
      <tbody>${rows.map(row => `<tr><th scope="row"><a href="#history/${h(row.id)}">${h(row.title)}</a></th>
        <td>${countedTime(row.countedMs)}</td><td>${energy.needsWorkoutWeight && row.countedMs ? "—" : number(row.kcal) + " kcal"}</td></tr>`).join("")}</tbody></table>
      <p>Each strength set counts up to three minutes. Longer timed sets use their logged duration. Overlapping time counts once, and only minutes within today count.</p>
      ${energy.needsWorkoutWeight ? '<a href="#measurements">Log body weight to estimate calories</a>' : ""}` :
      `<p>${current ? "No completed workouts for today." : "Sync to see today’s workout breakdown."}</p>`}
    </section>`;
}

function spokenSource(item) {
  const basis=item.labelBasis;
  if (!basis) return `<a href="${h(item.source)}" target="_blank" rel="noopener">Nutrition source</a>`;
  return `<details><summary>Nutrition label · photo ${number(basis.photoNumber)}</summary>
    <p>${h(basis.printedServing)} · ${number(basis.calories)} kcal · ${macroText(basis)}</p>
    <p>Portion eaten: ${h(basis.eatenQuantity)} ${h(basis.unit)}. Label values apply to ${h(basis.labelQuantity)} ${h(basis.unit)}.</p></details>`;
}

export function spokenMealForm(draft, day) {
  const details = draft?.details || {};
  const matches = details.matches || [];
  const canLog = matches.length > 0 && (!draft.photos?.length || details.photosReviewed);
  return `<form data-form="spoken-meal" data-id="${h(draft?.id || crypto.randomUUID())}" data-revision="${draft?.revision || 0}">
    ${field("What did you have?",`<textarea aria-label="What did you have?" name="transcript" required maxlength="2000" rows="3" placeholder="Include the restaurant, foods, drinks and sizes.">${h(details.transcript)}</textarea>`)}
    <div class="form-actions"><button type="button" class="secondary" data-listen>Speak</button><span role="status" data-voice-status></span></div>
    <div class="form-grid">${field("Date",`<input type="date" name="loggedOn" value="${h(draft?.loggedOn || day)}" required>`)}${mealTimeField(draft?.eatenAt)}</div>
    <fieldset><legend>Meal or product photos (optional)</legend>
      <div data-spoken-gallery></div>
      ${field("Photo description",`<select data-photo-kind>${options(["Meal","Package cover","Nutrition label","Ingredients","Nutrition label and ingredients","Other"].map(label=>[label,label]))}</select>`)}
      ${field("Add a photo",'<input type="file" data-spoken-camera accept="image/*" capture="environment">')}
      <small data-photo-feedback role="status"></small></fieldset>
    ${matches.map(i=>`<div class="data-row"><div><b>${h(i.name)}</b><small>${h(i.serving)} · ${number(i.calories)} kcal · ${macroText(i)}</small>${spokenSource(i)}${microDetails(i.micronutrients)}</div></div>`).join("")}
    ${details.question ? `<p role="status">${h(details.question)}</p>` : ""}
    <p class="muted">${canLog ? "If the items and portions above look right, save them to your diary to finish this draft. To change them, edit the description and look up again." : "Lookup sends your description and any photos to OpenRouter. Include how much you ate."}</p>
    <div class="form-actions"><button type="submit" class="secondary" value="lookup">Save and look up</button>
    ${canLog ? `<button type="submit" value="log" class="primary">${details.question ? "Save shown items to diary" : "Log this meal"}</button>` : ""}</div></form>`;
}

export function spokenGallery(photos,editable=false) {
  return photos.map((photo,i)=>`<figure><details><summary aria-label="Enlarge ${h(photo.label)}"><img alt="${h(photo.label)}" src="${h(photo.image)}"></summary></details>
    <figcaption>${h(photo.label)}${editable ? ` <button type="button" class="text-button" data-drop-photo="${i}" aria-label="Remove photo ${i+1}">Remove</button>` : ""}</figcaption></figure>`).join("");
}

export function setupSpokenPhotos(form, saved) {
  form.spokenPhotos=[...(saved || [])];
  const gallery=form.querySelector("[data-spoken-gallery]");
  const camera=form.querySelector("[data-spoken-camera]");
  const feedback=form.querySelector("[data-photo-feedback]");
  function paint(){
    gallery.innerHTML=spokenGallery(form.spokenPhotos,true);
    camera.disabled=form.spokenPhotos.length>=6;
    feedback.textContent=camera.disabled ? "Six photos attached." : "Add another photo for a different view.";
  }
  gallery.addEventListener("click",event=>{
    const remove=event.target.closest("[data-drop-photo]");
    if (!remove) return;
    form.dispatchEvent(new Event("input",{bubbles:true}));
    form.spokenPhotos.splice(Number(remove.dataset.dropPhoto),1);
    form.photosChanged=true;
    paint();
  });
  camera.addEventListener("change",()=>{
    const file=camera.files[0];
    if (!file) return;
    form.dispatchEvent(new Event("input",{bubbles:true}));
    const label=form.querySelector("[data-photo-kind]").value;
    camera.disabled=true;
    feedback.textContent="Preparing photo...";
    form.photoReady=mealImage(file,1600,620000).then(image=>{
      form.spokenPhotos.push({label,image});
      form.photosChanged=true;
      paint();
    }).catch(error=>{paint();feedback.textContent=error.message;}).finally(()=>{camera.value="";});
  });
  paint();
}

export function setupSpeech(form, startNow) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const button = form.querySelector("[data-listen]");
  const status = form.querySelector("[data-voice-status]");
  const input = form.elements.transcript;
  if (!Recognition) {
    button.hidden=true;
    status.textContent="Use your keyboard microphone to dictate, or type your meal.";
    input.focus();
    return;
  }
  let recognition;
  const stop = ()=>recognition?.abort();
  form.closest("dialog").addEventListener("close",stop,{once:true});
  const observer = new MutationObserver(()=>{ if (!form.isConnected) { stop(); observer.disconnect(); } });
  observer.observe(form.closest("#app"),{childList:true,subtree:true});
  button.onclick=()=>{
    if (recognition) { recognition.stop(); return; }
    const session = new Recognition();
    const before = input.value.trim();
    let heard=false, failed=false;
    session.lang=document.documentElement.lang || "en-US";
    session.continuous=false;
    session.interimResults=false;
    session.onresult=event=>{
      if (!form.isConnected) return;
      const phrase=Array.from(event.results,r=>r[0].transcript).join(" ").trim();
      if (phrase) { heard=true; input.value=[before,phrase].filter(Boolean).join(" ").slice(0,2000); input.dispatchEvent(new Event("input",{bubbles:true})); }
    };
    session.onerror=()=>{failed=true; status.textContent="Dictation was unavailable. Try again, use your keyboard microphone, or type.";};
    session.onend=()=>{
      recognition=null; button.textContent="Speak";
      if (!form.isConnected) return;
      if (heard && !failed && !form.dataset.busy) form.requestSubmit(form.querySelector('[value="lookup"]'));
      else if (!failed) status.textContent="No speech captured. Try again or type your meal.";
    };
    try { recognition=session;session.start();button.textContent="Finish speaking";status.textContent="Listening. Lookup starts when you finish."; }
    catch { recognition=null;status.textContent="Use your keyboard microphone or type your meal."; }
  };
  if (startNow) button.click();
}

export function beverageForm(day, photoEnabled, saved) {
  return `<form data-form="beverage" data-id="${crypto.randomUUID()}">
    ${field("Search drinks", '<input type="search" name="drinkQuery" maxlength="120" placeholder="e.g. light beer, Merlot or orange juice">')}
    ${photoEnabled ? `<details><summary>Identify from a photo</summary><small>Choosing a photo sends it to OpenRouter to identify the drink.</small>${field("Beverage photo", '<input type="file" name="photo" accept="image/*" capture="environment">')}<button class="secondary" value="identify" type="submit" formnovalidate hidden>Retry photo</button><p role="status" data-photo-status></p></details>` : '<small>Add an OpenRouter key in Settings to identify a drink from a photo.</small>'}
    ${field("USDA reference", '<select name="fdcId" required></select>')}
    <p data-drink-hint role="status"></p><div class="form-actions" data-drink-matches></div>
    ${field("Name to save (optional)", `<input name="beverageName" maxlength="120" value="${h(saved?.name)}" placeholder="Brand or drink name">`)}
    <div class="form-grid">${field("Pour size", '<select name="portion" required></select>')}${portions("Number of pours","amount")}</div>
    <p aria-live="polite" data-drink-total></p>
    <div class="form-grid">${field("Date",`<input name="loggedOn" type="date" value="${h(day)}" required>`)}${mealTimeField(undefined,"Time consumed")}</div>
    ${save("Save and log drink")}</form>`;
}

export function setupBeverage(form, catalog, saved) {
  const {drinkQuery, fdcId, portion, amount} = form.elements;
  const hint = form.querySelector("[data-drink-hint]");
  function updateTotal() {
    const ref = catalog[fdcId.value];
    const weight = ref?.portions[portion.value]?.[1] * Number(amount.value);
    const scale = weight / 100;
    const total = form.querySelector("[data-drink-total]");
    total.textContent = weight > 0 ? `${number(ref.calories * scale)} kcal · ${macroText(Object.fromEntries(nutrients.map(([k])=>[k,ref[k]*scale])))}${ref.alcoholGrams ? ` · ${number(ref.alcoholGrams*scale)} g alcohol` : ""}` : "";
    form.querySelector('button.primary').disabled = !(weight > 0 && weight <= 100000);
  }
  function updatePortions() {
    const ref = catalog[fdcId.value];
    portion.innerHTML = options((ref?.portions || []).map(([label,grams],i)=>[i,label+" ("+number(grams)+" g)"]));
    updateTotal();
  }
  const normalize = text => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
  const aliases = {lager:"beer",ipa:"beer",ale:"beer",stout:"beer",coke:"cola",pepsi:"cola",whisky:"whiskey",bourbon:"whiskey"};
  const drinks = Object.entries(catalog).map(([id,ref])=>({id,name:ref.name,words:normalize(ref.name).split(" ")}));
  const matchList = form.querySelector("[data-drink-matches]");
  function search(selected="") {
    const words = normalize(drinkQuery.value).split(" ").filter(Boolean);
    const matches = drinks.map(drink=>{
      const score = words.reduce((sum,w)=>sum + (drink.words.includes(w) ? 4 :
        aliases[w] && drink.words.includes(aliases[w]) ? 2 : w.length>=3 && drink.words.some(t=>t.startsWith(w)) ? 1 : 0),0);
      return {...drink,score};
    }).filter(d=>d.score).sort((a,b)=>b.score-a.score || a.name.length-b.name.length || a.name.localeCompare(b.name));
    const choices = matches.length ? matches : drinks;
    fdcId.innerHTML = '<option value="">Choose a drink</option>'+options(choices.map(d=>[d.id,d.name]),selected);
    hint.textContent = selected ? "Check the reference and pour size." : matches.length ? "Tap a reference below or open the list for more. Similar drinks are estimates."
      : words.length ? "No matching name. Browse the full list above or choose a type below." : "Enter a name, browse the list, or choose a drink type.";
    matchList.innerHTML = selected ? "" : matches.length ? matches.slice(0,4).map(d=>`<button type="button" class="secondary compact" data-drink-id="${h(d.id)}">${h(d.name.replace(/^alcoholic beverages?, |^beverages?, /i,""))}</button>`).join("")
      : ["Beer","Wine","Vodka","Cola","Coffee","Juice"].map(type=>`<button type="button" class="secondary compact" data-drink-type="${type}">${type}</button>`).join("");
    updatePortions();
  }
  drinkQuery.addEventListener("input",()=>search());
  drinkQuery.addEventListener("keydown",event=>{
    if (event.key==="Enter") { event.preventDefault(); fdcId.focus(); }
  });
  matchList.addEventListener("click",event=>{
    const btn=event.target.closest("button");
    if (!btn) return;
    if (btn.dataset.drinkType) {
      drinkQuery.value=btn.dataset.drinkType;
      search();
    } else {
      fdcId.value=btn.dataset.drinkId;
      fdcId.dispatchEvent(new Event("change"));
    }
  });
  fdcId.addEventListener("change",()=>{
    if (fdcId.value) {
      matchList.replaceChildren();
      hint.textContent="Choose the pour size and amount below.";
    }
    updatePortions();
  });
  form.elements.photo?.addEventListener("change",()=>{
    if (form.elements.photo.files.length) form.requestSubmit(form.querySelector('[value="identify"]'));
  });
  portion.addEventListener("change",updateTotal);
  amount.addEventListener("input",updateTotal);
  if (saved) drinkQuery.value = catalog[saved.beverageId]?.name || "";
  search(saved ? String(saved.beverageId) : "");
}

const diaryDateLabel = day => new Date(day+"T12:00:00Z").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"});

export function diaryCalendar(month, selectedDay, days) {
  const first = new Date(month+"-01T12:00:00Z");
  const monthOffset = offset => {
    const date = new Date(first);
    date.setUTCMonth(date.getUTCMonth()+offset);
    return date.toISOString().slice(0,7);
  };
  const date = new Date(first);
  const cells = [];
  while (date.getUTCMonth()===first.getUTCMonth()) {
    const day = date.toISOString().slice(0,10);
    const logged = Object.hasOwn(days,day);
    cells.push(`<button type="button" class="diary-cell" data-action="select-diary-day" data-id="${day}"
      aria-label="${diaryDateLabel(day)}${logged ? ", has entries" : ""}" ${day===selectedDay ? 'aria-current="date"' : ""}
      ${logged ? "data-logged" : ""} ${date.getUTCDate()===1 ? `style="grid-column-start:${first.getUTCDay()+1}"` : ""}>${date.getUTCDate()}</button>`);
    date.setUTCDate(date.getUTCDate()+1);
  }
  return `<div class="diary-month"><button type="button" class="secondary compact" data-action="diary-month" data-id="${monthOffset(-1)}" aria-label="Previous month" ${month==="0001-01" ? "disabled" : ""}>‹</button>
    <strong aria-live="polite">${first.toLocaleDateString("en-US",{month:"long",year:"numeric",timeZone:"UTC"})}</strong>
    <button type="button" class="secondary compact" data-action="diary-month" data-id="${monthOffset(1)}" aria-label="Next month" ${month==="9999-12" ? "disabled" : ""}>›</button></div>
    <div class="diary-month-grid">${["Su","Mo","Tu","We","Th","Fr","Sa"].map(d=>`<span aria-hidden="true">${d}</span>`).join("")}${cells.join("")}</div>
    <p class="diary-legend">Days with diary entries</p>`;
}

function nutritionView(data, selectedDay) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(selectedDay) && Number.isFinite(Date.parse(selectedDay+"T12:00:00Z")) ? selectedDay : localToday();
  const repeatItems = new Map();
  for (const entry of data?.entries || []) {
    if (!entry.menuLookup?.captureId) continue;
    const key = JSON.stringify([entry.menuLookup,entry.name,entry.eatenAt,entry.protein,entry.carbs,entry.fat]);
    if (!repeatItems.has(key) || entry.loggedOn===day) repeatItems.set(key,entry);
  }
  const quickLog = [...repeatItems.values()].map(entry=>`<div class="data-row"><div><b>${h(entry.name)}</b>
    <small>${h(entry.menuLookup.serving)} · ${number(entry.calories)} kcal${entry.eatenAt ? " · "+diaryTime(entry.eatenAt) : ""}</small></div>
    ${entry.loggedOn===day ? "<small>Logged for this day</small>" : button("repeat-spoken-item","Log for this day",entry.id)}</div>`).join("");
  const adjacentDay = offset => {
    const date = new Date(day+"T12:00:00Z");
    date.setUTCDate(date.getUTCDate()+offset);
    return date.toISOString().slice(0,10);
  };
  const items = data?.items || [];
  const entries = (data?.entries || []).filter(e=>e.loggedOn===day);
  const library = kind => items.filter(i=>i.kind===kind && !i.beverageId).map(i=>{
    const ingredients = i.ingredients.map(g=>{
      const food = items.find(f=>f.id===g.itemId);
      return `<li>${number(g.servings)} × ${h(food?.serving)} ${h(food?.name)}</li>`;
    }).join("");
    return `<div class="data-row"><div><b>${h(i.name)}</b><small>${macroText(i)} per ${h(i.serving)}</small>${microDetails(i.micronutrients)}${ingredients ? `<details><summary>Ingredients for ${number(i.yieldServings)} portions</summary><ul>${ingredients}</ul></details>` : ""}</div><div class="form-actions">${i.packaged ? button("package-details","View label",i.id) : ""}${button("log-item","Log",i.id)}</div></div>`;
  }).join("");
  return `<div class="form-actions page-actions nutrition-actions"><a class="secondary" href="#nutrition/energy">Today’s calories</a>${button("spoken-meal","Speak a meal")}${button("beverage","Log beverage")}${button("meal-photo","Scan meal photo")}${button("package-capture","Scan packaged food")}${button("review-meal","Log measured meal")}${button("manual-macros","Log macros")}</div><section class="card panel"><nav aria-label="Diary days" class="form-actions"><a class="secondary compact" href="#nutrition/${adjacentDay(-1)}">Previous day</a><button class="secondary compact" type="button" data-action="diary-calendar" data-nutrition-day value="${day}" aria-haspopup="dialog" aria-label="Diary date, ${diaryDateLabel(day)}">${diaryDateLabel(day)} ▾</button><a class="secondary compact" href="#nutrition/${adjacentDay(1)}">Next day</a><a class="secondary compact" href="#nutrition/${localToday()}">Today</a></nav><h2>Daily totals</h2><dl class="measurement-stats">${nutrients.map(([key,label])=>`<div><dt>${label}</dt><dd>${number(data?.days?.[day]?.[key])} <span>g</span></dd></div>`).join("")}</dl><p>${data?.days?.[day]?.calories != null ? `${number(Math.round(data.days[day].calories))} kcal from logged items` : `${estimatedCalories(data?.days?.[day])} kcal estimated from macros`}</p>
    ${microDetails(data?.days?.[day]?.micronutrients,"Vitamins and minerals from recorded amounts")}
    ${entries.map(e=>`<div class="data-row"><div><b>${h(e.name)}</b>${e.eatenAt ? `<small>${diaryTime(e.eatenAt)}</small>` : ""}<small>${e.grams ? `${number(e.grams)} g${e.calories == null ? " weighed" : ""} · ` : e.itemId ? `${number(e.servings)} ${e.servings === 1 ? "serving" : "servings"} · ` : ""}${macroText(e)}${e.calories != null ? ` · ${number(e.calories)} kcal` : ""}${e.alcoholGrams ? ` · ${number(e.alcoholGrams)} g alcohol` : ""}</small>${e.menuLookup ? `<small>${h(e.menuLookup.serving)}</small>${spokenSource(e.menuLookup)}` : ""}${e.menuLookup?.captureId ? button("spoken-capture","View meal note",e.menuLookup.captureId) : ""}${microDetails(e.micronutrients)}</div>${button("delete-nutrition","Delete",e.id)}</div>`).join("") || '<p class="empty">No entries for this day.</p>'}</section>
    ${quickLog ? `<section class="card panel lower-panel"><h2>Quick log</h2>${quickLog}</section>` : ""}
    ${data?.drafts?.length ? `<section class="card panel lower-panel"><h2>Meal drafts</h2>${data.drafts.map(d=>`<div class="data-row"><div><b>${h(d.title || "Meal photo")}</b><small>${h(d.loggedOn)} ${diaryTime(d.eatenAt)}${Object.keys(d.estimate).length ? ` · ~${estimatedCalories(d.estimate)} kcal` : ""}</small></div>${button("open-draft","Review",h(d.id))}</div>`).join("")}</section>` : ""}
    ${items.some(i=>i.beverageId) ? `<section class="card panel lower-panel"><h2>My beverages</h2>${items.filter(i=>i.beverageId).map(i=>`<div class="data-row"><div><b>${h(i.name)}</b><small><a href="https://fdc.nal.usda.gov/food-details/${h(i.beverageId)}/nutrients" target="_blank" rel="noopener">USDA · ${h(i.referenceName)}</a></small><small>${number(i.calories)} kcal per 100 g</small></div>${button("beverage","Log drink",i.id)}</div>`).join("")}</section>` : ""}
    <section class="card panel lower-panel"><div class="section-head"><h2>My foods</h2>${button("new-food","Add food")}</div>${library("food") || '<p class="empty">Save a food with the macros from its label.</p>'}</section>
    <section class="card panel lower-panel"><div class="section-head"><h2>My recipes</h2>${items.some(i=>i.kind==="food") ? button("new-recipe","Create recipe") : ""}</div>${library("recipe") || '<p class="empty">Build a recipe from your saved foods.</p>'}</section>`;
}

export { reviewRow, reviewForm, updateReview, mealImage, ingredientRow, nutritionForm, nutritionView };
