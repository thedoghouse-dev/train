import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { makeBackup, toCsv } from "../public/backup.js";

const base = process.env.TRAINING_TEST_URL || "http://127.0.0.1:8080";
const baseApi = new URL("/api/v1/index.cfm", base);
const suffix = randomUUID().slice(0, 12);
const password = "test-only-" + randomUUID();

function client() {
  let cookie = "";
  return async (route, method = "GET", payload, expected = 200, accountId, headers = {}) => {
    const options = { method, headers: { "X-Training-Client": "1", ...headers }, signal: AbortSignal.timeout(20000) };
    if (cookie) options.headers.Cookie = cookie;
    if (accountId !== undefined) options.headers["X-Training-Account"] = String(accountId);
    if (payload !== undefined) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(payload);
    }
    const response = await fetch(baseApi + "?r=" + route, options);
    const raw = await response.text();
    assert.equal(response.status, expected, method + " " + route + " " + raw.slice(0, 240));
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Lax/i);
      cookie = setCookie.split(";")[0];
    }
    return JSON.parse(raw);
  };
}

function user(prefix) {
  const email = "lift-log-test-" + prefix + "-" + suffix + "@example.test";
  return { email, password };
}

function set(weight, reps, side = "both", extra = {}) {
  return { weight, reps, side, kind: "working", ...extra };
}

function entry(exercise, sets) {
  return { id: randomUUID(), exerciseId: exercise.id, notes: "Equipment snapshot", sets };
}

function workout(title, exercises, status = "completed") {
  return { id: randomUUID(), version: 0, title, exercises, status, startedAt: Date.now() - 90000,
    finishedAt: status === "completed" ? Date.now() : 0, notes: "Test workout" };
}

async function fixture() {
  const a = client();
  const b = client();
  const credentials = user("alpha");
  await a("register", "POST", credentials);
  await b("register", "POST", user("beta"));
  const state = await a("state");
  return {
    a, b, state, credentials, bench: state.exercises.find(item => item.name === "Dumbbell bench press"),
    row: state.exercises.find(item => item.name === "One-arm dumbbell row"),
    lunge: state.exercises.find(item => item.name === "Dumbbell reverse lunge"),
    plank: state.exercises.find(item => item.name === "Plank")
  };
}

test("Train API", async t => {
  const { a, b, state, credentials, bench, row, lunge, plank } = await fixture();

  await t.test("muscle recovery uses working sets and keeps daily flags and age account-specific", async () => {
    const own = client();
    await own("register","POST",user("muscle-recovery"));
    const trained = workout("Chest", [entry(bench,[set(25,8),set(25,6),set(10,8,"both",{kind:"warmup"})])]);
    await own("workout","PUT",trained);
    const warmup = workout("Warm-up only",[entry(bench,[set(10,8,"both",{kind:"warmup"})])]);
    warmup.finishedAt = trained.finishedAt + 1;
    await own("workout","PUT",warmup);
    const flag = {muscle:"chest",loggedOn:"2026-12-01"};
    await own("muscle-soreness","PUT",flag);
    await own("muscle-soreness","PUT",flag);
    await own("settings","PUT",{formula:"epley",theme:"system",age:67});
    const saved = await own("state");
    assert.deepEqual(saved.lastMuscleSessions.chest,{at:trained.finishedAt,sets:2});
    assert.deepEqual(saved.muscleSoreness,[flag]);
    assert.equal(Number(saved.settings.age),67);
    assert.equal(saved.recoveryRotation.hours,72);
    assert.equal(saved.recoveryRotation.preferOtherUntil.chest,trained.finishedAt + 72 * 3600000);
    await own("settings","PUT",{formula:"epley",theme:"system",age:40});
    assert.equal((await own("state")).recoveryRotation.preferOtherUntil.chest,trained.finishedAt + 48 * 3600000);
    const preferences = {formula:"epley",theme:"system"};
    const birthdayAt65 = days => {
      const day = new Date();
      day.setUTCDate(day.getUTCDate() + days);
      day.setUTCFullYear(day.getUTCFullYear() - 65);
      return day.toISOString().slice(0,10);
    };
    const birthday = birthdayAt65(0);
    await own("settings","PUT",{...preferences,birthday});
    await own("settings","PUT",{...preferences,age:32});
    const onBirthday = await own("state");
    assert.equal(onBirthday.settings.birthday,birthday);
    assert.equal(onBirthday.settings.age,65);
    assert.equal(onBirthday.recoveryRotation.hours,72);
    await own("settings","PUT",{...preferences,birthday:birthdayAt65(1)});
    const beforeBirthday = await own("state");
    assert.equal(beforeBirthday.settings.age,64);
    assert.equal(beforeBirthday.recoveryRotation.hours,48);
    for (const invalid of ["2999-01-01","1981-02-29"]) await own("settings","PUT",{...preferences,birthday:invalid},400);
    await own("settings","PUT",{...preferences,birthday:"2000-02-29"});
    assert.equal((await own("state")).settings.birthday,"2000-02-29");
    assert.equal((await b("state")).settings.birthday,undefined);
    await own("settings","PUT",{...preferences,birthday:""});
    const cleared = await own("state");
    assert.equal(cleared.settings.birthday,undefined);
    assert.equal(cleared.settings.age,"");
    assert.deepEqual(saved.recovery,[]);
    assert.deepEqual((await b("state")).muscleSoreness,[]);
    await own("muscle-soreness&" + new URLSearchParams(flag),"DELETE");
    assert.deepEqual((await own("state")).muscleSoreness,[]);
  });

  await t.test("authentication, persistence and account boundaries", async () => {
    await client()("state", "GET", undefined, 401);
    assert.equal(state.account.email, credentials.email);
    assert.equal(state.exercises.length, 40);
    const decline = state.exercises.find(item => item.name === "Dumbbell Decline Bench Press");
    assert.equal(decline.mediaUrl,"https://exrx.net/WeightExercises/PectoralSternal/DBDeclineBenchPress");
    assert.equal(decline.available,false);
    assert.deepEqual(decline.equipment.map(item => [item.type,item.quantity]).sort(),[["decline-bench",1],["dumbbell",2]]);
    assert.deepEqual([...decline.secondary].sort(),["shoulders","triceps"]);
    assert.equal(state.equipment.length, 2);
    await a("logout", "POST", {});
    await a("state", "GET", undefined, 401);
    await a("login", "POST", { ...credentials, password: "no" }, 401);
    await a("login", "POST", credentials);
    assert.equal((await a("state")).account.id, state.account.id);
    const other = await b("state");
    await b("state", "GET", undefined, 403, state.account.id);
    const privateWorkout = workout("Queued by the original account", [entry(bench, [set(25, 8)])]);
    await b("workout", "PUT", privateWorkout, 403, state.account.id);
    assert.ok(!(await b("state")).workouts.some(item => item.id === privateWorkout.id));
    assert.equal((await b("state", "GET", undefined, 200, other.account.id)).account.id, other.account.id);
  });

  await t.test("nutrition scales ingredient servings, snapshots meals and isolates accounts", async () => {
    const loggedOn = "2026-06-03";
    const food = await a("nutrition-items","POST",{kind:"food",name:"Yogurt",serving:"100 g",protein:8,carbs:4,fat:0});
    const other = await a("nutrition-items","POST",{kind:"food",name:"Oats",serving:"40 g",protein:4,carbs:24,fat:2});
    const recipe = {kind:"recipe",name:"Breakfast bowl",yieldServings:2,
      ingredients:[{itemId:food.id,servings:1.5},{itemId:other.id,servings:2}]};
    await b("nutrition-items","POST",recipe,404);
    await a("nutrition-items","POST",{...recipe,ingredients:[]},400);
    const bowl = await a("nutrition-items","POST",recipe);
    await b("nutrition-entries","POST",{loggedOn,itemId:bowl.id,servings:1},404);
    const meal = await a("nutrition-entries","POST",{loggedOn,itemId:bowl.id,servings:0.5,protein:999});
    const manual = {loggedOn,name:"Snack",protein:0,carbs:10,fat:2};
    await a("nutrition-entries","POST",{...manual,fat:-1},400);
    await a("nutrition-entries","POST",{...manual,loggedOn:"2026-02-30"},400);
    await a("nutrition-entries","POST",manual);
    const diary = (await a("state")).nutrition;
    assert.deepEqual(diary.days[loggedOn],{protein:5,carbs:23.5,fat:3});
    assert.deepEqual(diary.items.find(i=>i.id===bowl.id).ingredients,recipe.ingredients);
    assert.deepEqual((await b("state")).nutrition.entries,[]);
    await b("nutrition-entries&id="+meal.id,"DELETE",undefined,404);
    await a("nutrition-entries&id="+meal.id,"DELETE");
    assert.deepEqual((await a("state")).nutrition.days[loggedOn],{protein:0,carbs:10,fat:2});
  });

  await t.test("OpenRouter key settings are write-only and account-specific", async () => {
    const key = "sk-or-test-" + randomUUID();
    await client()("openrouter-key","PUT",{key},401);
    await a("openrouter-key","PUT",{key:"invalid"},400);
    const saved = await a("openrouter-key","PUT",{key});
    assert.deepEqual(saved,{personal:true,available:true});
    const mine = await a("state");
    assert.equal(mine.nutrition.personalKeySaved,true);
    assert.equal(JSON.stringify(mine).includes(key),false);
    assert.equal((await b("state")).nutrition.personalKeySaved,false);
    await b("openrouter-key","DELETE",undefined,403,mine.account.id);
    await a("openrouter-key","PUT",{key:key+"new"});
    await b("openrouter-key","DELETE");
    assert.equal((await a("state")).nutrition.personalKeySaved,true);
    assert.equal((await a("openrouter-key","DELETE")).personal,false);
    assert.equal((await a("state")).nutrition.personalKeySaved,false);
  });

  await t.test("measured meals use confirmed weights, roll back incomplete matches and tolerate retries", async () => {
    const food = await a("nutrition-items","POST",{kind:"food",name:"Plain yogurt",serving:"1 pot",servingGrams:170,protein:17,carbs:8,fat:2});
    const day = "2026-03-19";
    const meal = {requestId:randomUUID(),loggedOn:day,foods:[{itemId:food.id,grams:73.4}]};
    await b("confirmed-meal","POST",meal,404);
    await a("confirmed-meal","POST",{...meal,foods:[...meal.foods,{itemId:0,grams:5}]},400);
    assert.equal((await a("state")).nutrition.days[day],undefined);
    await a("confirmed-meal","POST",meal);
    await a("confirmed-meal","POST",meal);
    await a("confirmed-meal","POST",{...meal,foods:[{itemId:food.id,grams:5}]},409);
    const diary = (await a("state")).nutrition;
    assert.deepEqual(diary.days[day],{protein:7.34,carbs:3.45,fat:0.86});
    assert.equal(diary.entries.find(e=>e.loggedOn===day).grams,73.4);
    await client()("meal-photo","POST",{image:"invalid"},401);
    await a("meal-photo","POST",{image:"https://example.com/test.jpg"},400);
  });

  await t.test("manual basal rate overrides body composition and activity scales the total",async()=>{
    await a("energy-settings","PUT",{baselineActivity:"active"});
    assert.deepEqual((await a("state")).energy.referenceRange,[2000,2700]);
    await a("energy-settings","PUT",{basalKcal:1600});
    assert.equal((await a("state")).energy.total,2480);
    await a("energy-settings","PUT",{baselineActivity:"easy"});
    assert.equal((await a("state")).energy.total,2200);
    await a("energy-settings","PUT",{basalKcal:1600,baselineActivity:"active"});
    assert.equal((await a("state")).energy.total,2480);
    await a("energy-settings","PUT",{basalKcal:"",baselineActivity:"easy"});
    const reading=await a("measurements","POST",{measuredOn:"2026-12-01",weightLb:180,bodyFatPct:20});
    const energy=(await a("state")).energy;
    assert.equal(energy.total,Math.round((500+22*180*0.45359237*0.8)*1.375));
    await a("measurements&id="+reading.id,"DELETE");
  });

  await t.test("daily burn counts only elapsed logged training above the non-workout baseline", async () => {
    const own = client();
    await own("register","POST",user("energy"));
    await own("energy-settings","PUT",{activityLevel:"vigorous",basalKcal:1600});
    assert.equal((await own("state")).energy.baseline,2200);
    const end = Date.now() - 1000;
    const start = end - 1800000;
    const localOffset = (12-new Date(end).getUTCHours())*60;
    const readEnergy = async () => (await own("state","GET",undefined,200,undefined,
      {"X-Training-UTC-Offset":String(localOffset)})).energy;
    const logged = {...workout("Strength",[entry(bench,[set(25,8)])]),startedAt:start,finishedAt:end};
    await own("workout","PUT",logged);
    assert.equal((await readEnergy()).needsWorkoutWeight,true);
    await own("measurements","POST",{measuredOn:"2026-01-01",weightLb:160});
    const expected = Math.round((3/60)*(3.5*160*0.45359237));
    const verify = async () => {
      const energy = await readEnergy();
      assert.equal(energy.workoutKcal,expected);
      assert.equal(energy.normalDay,Math.round(2200*(1-3/1440)));
      assert.equal(energy.total,energy.normalDay+expected);
      assert.equal(energy.workoutBreakdown.reduce((sum,w)=>sum+w.countedMs,0),180000);
      assert.equal(energy.workoutBreakdown.reduce((sum,w)=>sum+w.kcal,0),expected);
      assert.ok(energy.workoutBreakdown.some(w=>w.id===logged.id && w.title==="Strength"));
    };
    await verify();
    await own("workout","PUT",{...workout("Overlap",[entry(bench,[set(25,8)])]),startedAt:start+60000,finishedAt:end});
    await own("workout","PUT",{...workout("Yesterday",[entry(bench,[set(25,8)])]),startedAt:start-86400000,finishedAt:end-86400000});
    await verify();
    const at = start-3600000;
    const longOpen = {...workout("Timer left open",[entry(bench,[set(25,8,"both",{performedAt:at})])]),
      startedAt:at-3600000,finishedAt:end};
    await own("workout","PUT",longOpen);
    assert.equal((await readEnergy()).workoutKcal,Math.round((6/60)*(3.5*160*0.45359237)));
    await own("settings","PUT",{formula:"epley",theme:"system",age:61});
    await own("measurements","POST",{measuredOn:"2025-12-01",heightIn:66});
    await own("energy-settings","PUT",{bmrSex:"male",baselineActivity:"active"});
    const resting = 10*160*0.45359237 + 6.25*66*2.54 - 5*61 + 5;
    const personalized = await readEnergy();
    assert.equal(personalized.bmr,Math.round(resting));
    assert.equal(personalized.restingKcal,personalized.bmr);
    assert.equal(personalized.dailyActivity,personalized.normalDay-personalized.bmr);
    assert.equal(personalized.total,personalized.bmr+personalized.dailyActivity+personalized.workoutKcal);
    assert.equal(personalized.baseline,Math.round(resting*1.55));
    assert.equal(personalized.workoutKcal,Math.round((6/60)*(3.5*160*0.45359237)));
    await own("energy-settings","PUT",{bmrSex:"female",baselineActivity:"vigorous"});
    const female = await readEnergy();
    assert.equal(female.bmr,Math.round(resting-166));
    assert.equal(female.baseline,Math.round((resting-166)*1.725));
    await own("energy-settings","PUT",{bmrSex:"",basalKcal:""});
    const reference = await readEnergy();
    assert.deepEqual(reference.referenceRange,reference.restingRange.map((rest,i)=>rest+reference.dailyActivityRange[i]+reference.workoutKcal));
    assert.deepEqual(reference.referenceRange,reference.normalDayRange.map(kcal=>kcal+reference.workoutKcal));
  });

  await t.test("spoken breakfast saves sources, requests drink details and logs exactly once",async()=>{
    const id=randomUUID(), loggedOn="2025-07-11", eatenAt="08:15";
    const transcript="I had a caramel macchiato and a bacon gouda sandwich at Starbucks.";
    const fields={id,loggedOn,eatenAt,transcript};
    const draft=await a("meal-draft","POST",fields);
    await b("spoken-lookup","POST",{...fields,revision:1},404);
    const first=await a("spoken-lookup","POST",{...fields,revision:draft.revision});
    assert.equal(first.details.matches.length,1);
    assert.equal(first.details.matches[0].calories,360);
    assert.match(first.details.question,/size/);
    await a("spoken-log","POST",{id,revision:first.revision},400);
    const partial={...fields,id:randomUUID(),loggedOn:"2025-07-10"};
    const partialDraft=await a("meal-draft","POST",partial);
    const shown=await a("spoken-lookup","POST",{...partial,revision:partialDraft.revision});
    const confirm={id:partial.id,revision:shown.revision,acceptShownItems:true};
    await a("spoken-log","POST",confirm);
    await a("spoken-log","POST",confirm);
    const saved=(await a("state")).nutrition;
    assert.equal(saved.days[partial.loggedOn].calories,360);
    assert.ok(!saved.drafts.some(d=>d.id===partial.id));
    const ready=await a("spoken-lookup","POST",{...fields,transcript:"A hot grande caramel macchiato and a bacon gouda sandwich at Starbucks",revision:first.revision});
    assert.equal(ready.details.matches.length,2);
    const photos=["Package cover","Nutrition label and ingredients"].map(label=>({label,image:"data:image/jpeg;base64,/9j/2Q=="}));
    await b("spoken-photos","PUT",{id,revision:ready.revision,photos},409);
    const attached=await a("spoken-photos","PUT",{id,revision:ready.revision,photos});
    assert.deepEqual((await a("meal-draft&id="+id)).photos,photos);
    await a("spoken-capture&id="+id,"GET",undefined,404);
    await a("spoken-log","POST",{id,revision:attached.revision},400);
    const cleared=await a("spoken-photos","PUT",{id,revision:attached.revision,photos:[]});
    const reviewed=await a("spoken-lookup","POST",{...fields,transcript:ready.details.transcript,revision:cleared.revision});
    await a("spoken-log","POST",{id,revision:reviewed.revision});
    await a("spoken-log","POST",{id,revision:reviewed.revision});
    const note=await a("spoken-capture&id="+id);
    assert.deepEqual(note.photos,[]);
    assert.equal(note.transcript,ready.details.transcript);
    await b("spoken-capture&id="+id,"GET",undefined,404);
    const diary=(await a("state")).nutrition;
    assert.equal(diary.days[loggedOn].calories,610);
    assert.equal(diary.days[loggedOn].protein,28);
    assert.equal(diary.entries.filter(e=>e.loggedOn===loggedOn && e.eatenAt===eatenAt && e.menuLookup.source.startsWith("https://www.starbucks.com/")).length,2);
    assert.ok(!diary.drafts.some(d=>d.id===id));
    const original=diary.entries.find(e=>e.loggedOn===loggedOn && e.menuLookup?.calories===250);
    const repeat={entryId:original.id,loggedOn:"2025-07-12"};
    await b("repeat-spoken-item","POST",repeat,404);
    await Promise.all([a("repeat-spoken-item","POST",repeat),a("repeat-spoken-item","POST",repeat)]);
    const copies=(await a("state")).nutrition.entries.filter(e=>e.loggedOn===repeat.loggedOn);
    assert.equal(copies.length,1);
    assert.deepEqual({...copies[0],id:original.id,loggedOn},original);
  });

  if (process.env.TRAIN_PHOTO_FIXTURE==="1") await t.test("spoken photos scale printed nutrition and ask for missing portions",async()=>{
    const fields={id:randomUUID(),loggedOn:"2025-08-22",eatenAt:"12:05",transcript:"I had rice and a bacon gouda sandwich at Starbucks"};
    const draft=await a("meal-draft","POST",fields);
    const photos=["Package cover","Nutrition label and ingredients"].map(label=>({label,image:"data:image/jpeg;base64,/9j/2Q=="}));
    const attached=await a("spoken-photos","PUT",{id:fields.id,revision:draft.revision,photos});
    const unclear=await a("spoken-lookup","POST",{...fields,revision:attached.revision});
    assert.match(unclear.details.question,/How much/);
    await a("spoken-log","POST",{id:fields.id,revision:unclear.revision},400);
    const transcript=fields.transcript+"; I ate 150 g of rice.";
    const ready=await a("spoken-lookup","POST",{...fields,transcript,revision:unclear.revision});
    assert.equal(ready.details.matches.length,2);
    await a("spoken-log","POST",{id:fields.id,revision:ready.revision});
    const diary=(await a("state")).nutrition;
    const rice=diary.entries.find(e=>e.menuLookup?.captureId===fields.id && e.name==="Rice");
    assert.deepEqual([rice.calories,rice.protein,rice.carbs,rice.fat],[180,4.5,39,0.75]);
    assert.equal(rice.menuLookup.labelBasis.photoNumber,2);
    assert.equal(rice.menuLookup.labelBasis.calories,120);
    assert.equal(rice.micronutrients[0].amount,300);
    assert.equal(diary.days[fields.loggedOn].calories,540);
    assert.deepEqual(await a("spoken-capture&id="+fields.id),{transcript,photos});
  });

  await t.test("drinks retain USDA energy and alcohol in the library, diary and recipes",async()=>{
    const fdcId = "174818", loggedOn = "2026-04-11";
    const ref = (await a("beverage-reference"))[fdcId];
    assert.equal(ref.calories,231);
    const payload = {requestId:randomUUID(),loggedOn,eatenAt:"19:30",foods:[{fdcId,grams:42,beverageName:"My vodka"}]};
    await a("confirmed-meal","POST",payload);
    await a("confirmed-meal","POST",payload);
    let diary = (await a("state")).nutrition;
    const drink = diary.items.find(i=>i.name==="My vodka");
    assert.equal(String(drink.beverageId),fdcId);
    assert.equal(diary.days[loggedOn].calories,97.02);
    assert.equal(diary.entries.filter(e=>e.loggedOn===loggedOn).length,1);
    assert.equal(diary.entries.find(e=>e.loggedOn===loggedOn).eatenAt,"19:30");
    assert.ok(Math.abs(diary.days[loggedOn].alcoholGrams-14.028)<1e-6);
    const recipe = await a("nutrition-items","POST",{kind:"recipe",name:"Mixed drink",yieldServings:2,ingredients:[{itemId:drink.id,servings:1}]});
    await a("nutrition-entries","POST",{itemId:recipe.id,servings:1,loggedOn});
    await a("nutrition-entries","POST",{name:"Snack",protein:1,carbs:0,fat:0,loggedOn});
    diary = (await a("state")).nutrition;
    assert.equal(diary.days[loggedOn].calories,216.52);
  });

  await t.test("packaged foods keep a combined label, isolate photos and save once", async () => {
    const image = "data:image/jpeg;base64,/9j/2Q==";
    const data = {requestId:randomUUID(),name:"Frozen curry",serving:"1 tray",servingGrams:250,protein:18,carbs:40,fat:12,calories:350,
      servingsPerPackage:"1",ingredientText:"Rice, vegetables.",photos:{cover:image,label:image}};
    await a("packaged-food","POST",{...data,photos:{cover:image}},400);
    const item = await a("packaged-food","POST",data);
    assert.equal((await a("packaged-food","POST",data)).id,item.id);
    await a("packaged-food","POST",{...data,calories:345},409);
    const path="packaged-food&id="+item.id;
    await b(path,"GET",undefined,404);
    const label=await a(path);
    assert.deepEqual(label.photos,data.photos);
    assert.equal(label.ingredientText,data.ingredientText);
    assert.equal(Number(label.calories),350);
    const library=(await a("state")).nutrition.items;
    assert.equal(library.find(i=>i.id===item.id).packaged,true);
    assert.equal(library.filter(i=>i.name===data.name).length,1);
    assert.ok(!JSON.stringify(library).includes("base64"));
    const separate=await a("packaged-food","POST",{...data,requestId:randomUUID(),photos:{...data.photos,ingredients:image}});
    assert.equal((await a("packaged-food&id="+separate.id)).photos.ingredients,image);
  });

  await t.test("micronutrients scale with weighed food and recipe portions, preserving zero and daily value",async()=>{
    const data={kind:"food",name:"Label soup",serving:"1 cup",servingGrams:200,protein:5,carbs:8,fat:2};
    const micronutrients=[{name:"Sodium",amount:0.4,unit:"g"},{name:"Iron",amount:0,unit:"mg"},{name:"Calcium",amount:15,unit:"% DV"}];
    await a("nutrition-items","POST",{...data,micronutrients:[micronutrients[0],micronutrients[0]]},400);
    const food=await a("nutrition-items","POST",{...data,micronutrients});
    const recipe=await a("nutrition-items","POST",{name:"Soup portions",kind:"recipe",yieldServings:2,ingredients:[{itemId:food.id,servings:3}]});
    const day="2025-02-17";
    await a("nutrition-entries","POST",{itemId:recipe.id,loggedOn:day,servings:1});
    await a("nutrition-entries","POST",{itemId:food.id,loggedOn:day,grams:100});
    const diary=(await a("state")).nutrition;
    assert.deepEqual(diary.items.find(i=>i.id===food.id).micronutrients,micronutrients);
    assert.deepEqual(diary.days[day].micronutrients,[{name:"Sodium",amount:800,unit:"mg"},{name:"Iron",amount:0,unit:"mg"},{name:"Calcium",amount:30,unit:"% DV"}]);
  });

  await t.test("meal drafts isolate photos, reject stale edits and confirm once", async () => {
    const id = randomUUID(), loggedOn = "2026-03-20";
    const draft = await a("meal-draft","POST",{id,loggedOn,eatenAt:"07:05",image:"data:image/jpeg;base64,/9j/2Q=="});
    const lookup = "meal-draft&id="+id;
    await b(lookup,"GET",undefined,404);
    assert.equal(draft.eatenAt,"07:05");
    const changes = {id,loggedOn,eatenAt:"00:00",revision:draft.revision,details:{labels:["Steak"],estimate:{protein:32,carbs:0,fat:12},rows:[]}};
    const {revision} = await a("meal-draft","PUT",changes);
    await a("meal-draft","PUT",changes,409);
    assert.equal((await a("state")).nutrition.days[loggedOn],undefined);
    const catalog = await a("food-reference");
    const meal = {requestId:id,draftRevision:revision,loggedOn,foods:[{fdcId:Object.keys(catalog)[0],grams:100}]};
    await a("confirmed-meal","POST",{...meal,foods:[...meal.foods,{itemId:0}]},400);
    assert.equal((await a(lookup)).revision,revision);
    assert.equal((await a(lookup)).eatenAt,"00:00");
    await a("confirmed-meal","POST",meal);
    await a("confirmed-meal","POST",meal);
    await a(lookup,"GET",undefined,404);
    assert.deepEqual((await a("state")).nutrition.entries.filter(e=>e.loggedOn===loggedOn).map(e=>e.eatenAt),["00:00"]);
  });

  await t.test("diary orders by local time eaten, with legacy date-only entries last",async()=>{
    const entry={loggedOn:"2024-11-02",name:"Snack",protein:1,carbs:1,fat:1};
    for (const time of ["18:15",null,"08:20"]) await a("nutrition-entries","POST",time ? {...entry,eatenAt:time} : entry);
    await a("nutrition-entries","POST",{...entry,eatenAt:"24:00"},400);
    const rows=(await a("state")).nutrition.entries.filter(e=>e.loggedOn===entry.loggedOn);
    assert.deepEqual(rows.map(e=>e.eatenAt),["18:15","08:20",""]);
  });

  await t.test("all e1RM formulas, single rep, confidence and boundaries", async () => {
    const cases = [
      ["epley", 25 * (1 + 8 / 30)], ["brzycki", 25 * 36 / (37 - 8)],
      ["lombardi", 25 * 8 ** .1], ["oconner", 25 * (1 + .025 * 8)]
    ];
    for (const [formula, estimate] of cases) {
      await a("settings", "PUT", { formula, theme: "dark" });
      const value = await a("estimate", "POST", { exerciseId: bench.id, set: set(25, 8) });
      assert.ok(Math.abs(value.estimated.value - estimate) < .0001, formula);
      const single = await a("estimate", "POST", { exerciseId: bench.id, set: set(25, 1) });
      assert.equal(single.estimated.value, 25);
    }
    await a("settings", "PUT", { formula: "brzycki", theme: "dark" });
    assert.equal((await a("estimate", "POST", { exerciseId: bench.id, set: set(25, 12) })).estimated.lowConfidence, true);
    assert.equal((await a("estimate", "POST", { exerciseId: bench.id, set: set(25, 36) })).estimated.value, 900);
    assert.deepEqual((await a("estimate", "POST", { exerciseId: bench.id, set: set(25, 37) })).estimated, {});
    assert.deepEqual((await a("estimate", "POST", { exerciseId: plank.id, set: set(0, 0, "both", { seconds: 30 }) })).estimated, {});
    await a("settings", "PUT", { formula: "epley", theme: "dark" });
  });

  let session;
  await t.test("dumbbell, unilateral and training volume math", async () => {
    const benchSet = await a("estimate", "POST", { exerciseId: bench.id, set: set(25, 12) });
    assert.equal(benchSet.load, 50);
    assert.equal(benchSet.volume, 600);
    assert.equal(benchSet.estimated.value, 35);
    const oneArm = await a("estimate", "POST", { exerciseId: row.id, set: set(25, 8, "left") });
    assert.equal(oneArm.load, 25);
    assert.equal(oneArm.volume, 200);
    const lungeSet = await a("estimate", "POST", { exerciseId: lunge.id, set: set(25, 8, "right") });
    assert.equal(lungeSet.volume, 400);
    await a("estimate", "POST", { exerciseId: lunge.id, set: set(25, 8) }, 400);
    session = workout("Main session", [
      entry(bench, [set(25, 12), set(25, 1, "both", { tested: true })]),
      entry(row, [set(25, 8, "left"), set(25, 7, "right")]),
      entry(lunge, [set(25, 8, "left"), set(25, 8, "right")]),
      entry(plank, [set(0, 0, "both", { seconds: 45 })])
    ]);
    const result = await a("workout", "PUT", session);
    assert.equal(result.version, 1);
    const stored = (await a("state")).workouts.find(item => item.id === session.id);
    assert.equal(stored.finishedAt, session.finishedAt);
    assert.equal(stored.volume, 1825);
    assert.equal(stored.exercises[0].sets[0].weight, 25);
    assert.equal(stored.exercises[1].sets[0].side, "left");
    assert.equal(stored.exercises[1].sets[1].side, "right");
  });

  await t.test("personal records, actual singles and historical edits", async () => {
    const first = (await a("state")).records;
    assert.equal(first.find(item => item.exerciseId === bench.id && item.category === "estimated_1rm").value, 35);
    assert.equal(first.find(item => item.exerciseId === bench.id && item.category === "actual_1rm").value, 25);
    assert.equal(first.find(item => item.exerciseId === plank.id && item.category === "duration").value, 45);
    assert.equal(first.find(item => item.exerciseId === row.id && item.category === "session_volume").value, 375);
    assert.equal(first.filter(item => item.exerciseId === row.id && item.category === "reps").length, 2);
    assert.equal(first.find(item => item.exerciseId === bench.id && item.category === "set_volume").value, 600);
    const edit = structuredClone(session);
    edit.version = 1;
    edit.exercises[0].sets[0].reps = 14;
    const update = await a("workout", "PUT", edit);
    assert.equal(update.version, 2);
    assert.ok(update.newRecords.some(item => item.category === "reps" && item.value === 14));
    const same = await a("workout", "PUT", edit);
    assert.equal(same.version, 2);
    assert.equal(same.newRecords.length, 0);
    edit.title = "A different edit";
    await a("workout", "PUT", edit, 409);
  });

  await t.test("equipment compatibility and exercise isolation", async () => {
    assert.ok(bench.available);
    const pair = state.equipment.find(item => item.type === "dumbbell");
    await a("equipment", "POST", { ...pair, quantity: 1 });
    let current = await a("state");
    assert.equal(current.exercises.find(item => item.id === bench.id).available, false);
    assert.equal(current.exercises.find(item => item.id === row.id).available, true);
    await a("equipment", "POST", { ...pair, quantity: 1, enabled: false });
    current = await a("state");
    assert.equal(current.exercises.find(item => item.id === row.id).available, false);
    assert.equal(current.exercises.find(item => item.id === plank.id).available, true);
    await b("equipment", "POST", { ...pair, quantity: 3 }, 404);
    const adjustable = { type: "adjustable-dumbbell", label: "Adjustable pair", quantity: 2, weight: 0, enabled: true };
    await a("equipment", "POST", adjustable);
    assert.equal((await a("state")).exercises.find(item => item.id === bench.id).available, true);
    await a("visibility", "POST", { id: bench.id, hidden: true });
    assert.equal((await a("state")).exercises.find(item => item.id === bench.id).available, false);
    assert.equal((await b("state")).exercises.find(item => item.id === bench.id).available, true);

    const created = await a("exercises", "POST", { name: "Custom carry", muscle: "core", description: "Weighted walk",
      tracking: "distance", measurement: "total", equipment: [{ type: "kettlebell", quantity: 1 }], secondary: ["back"] });
    const custom = (await a("state")).exercises.find(item => item.id === created.id);
    assert.equal(custom.owned, true);
    assert.equal(custom.available, false);
    assert.deepEqual(custom.secondary, ["back"]);
    assert.ok(!(await b("state")).exercises.some(item => item.id === custom.id));
    await b("estimate", "POST", { exerciseId: custom.id, set: set(20, 1) }, 404);
    assert.ok(!(await b("state")).workouts.some(item => item.id === session.id));
    await b("workout", "PUT", { ...session, version: 2 }, 409);
    await b("exercises", "POST", { ...custom, name: "Other account edit" }, 404);
    await a("exercises", "POST", { ...custom, name: "Custom carry updated", active: false });
    assert.equal((await a("state")).exercises.find(item => item.id === custom.id).active, false);
    await a("equipment&id=" + pair.id, "DELETE");
    assert.ok(!(await a("state")).equipment.some(item => item.id === pair.id));
  });

  await t.test("active workout persists across login, full saves roll back, and duplicate starts conflict", async () => {
    const active = workout("In progress", [entry(plank, [set(0, 0, "both", { seconds: 31 })])], "active");
    await a("workout", "PUT", active);
    await a("workout", "PUT", workout("Second session", [], "active"), 409);
    const fresh = client();
    await fresh("login", "POST", credentials);
    const stored = (await fresh("state")).workouts.find(item => item.id === active.id);
    assert.equal(stored.status, "active");
    assert.equal(stored.exercises[0].sets[0].seconds, 31);
    active.version = 1;
    active.status = "paused";
    await a("workout", "PUT", active);
    const rejected = structuredClone(active);
    rejected.version = 2;
    rejected.title = "Invalid edit";
    rejected.exercises[0].sets[0].seconds = -1;
    await a("workout", "PUT", rejected, 400);
    const after = (await fresh("state")).workouts.find(item => item.id === active.id);
    assert.equal(after.version, 2);
    assert.equal(after.status, "paused");
    assert.equal(after.title, "In progress");
    active.version = 2;
    active.status = "completed";
    active.finishedAt = Date.now();
    await a("workout", "PUT", active);
  });

  await t.test("incline equipment, private routines, and workout target snapshots", async () => {
    const before = await a("state");
    const incline = before.exercises.find(item => item.name === "Incline dumbbell press");
    assert.equal(incline.available, false);
    assert.deepEqual(incline.equipment.map(item => item.type).sort(), ["adjustable-bench", "dumbbell"]);
    const bench = (await b("state")).equipment.find(item => item.type === "bench");
    const presses = ["Dumbbell bench press","Incline dumbbell press","Dumbbell Decline Bench Press"];
    async function availability() {
      const {exercises} = await b("state");
      return presses.map(name => exercises.find(item => item.name === name).available);
    }
    await b("equipment","POST",{...bench,type:"decline-bench"});
    assert.deepEqual(await availability(),[true,true,true]);
    await b("equipment","POST",{...bench,type:"decline-bench",enabled:false});
    assert.deepEqual(await availability(),[false,false,false]);
    await b("equipment","POST",bench);
    assert.deepEqual(await availability(),[true,false,false]);
    await a("equipment", "POST", { type: "adjustable-bench", label: "Adjustable bench", quantity: 1 });
    await b("equipment","POST",{...bench,type:"adjustable-bench"});
    assert.deepEqual(await availability(),[true,true,false]);
    assert.equal((await a("state")).exercises.find(item => item.id === incline.id).available, true);

    const step = { exerciseId: incline.id, sets: 4, repsMin: 6, repsMax: 10, weight: 25,
      restSeconds: 0, rir: 0, notes: "Low incline" };
    const plankStep = { exerciseId: plank.id, sets: 2, restSeconds: 45 };
    const routine = { name: "Incline and core", category: "upper", exercises: [step, plankStep] };
    const { id } = await a("routines", "POST", { ...routine, weekdays: [0, 4] });
    await b("routines", "POST", { ...routine, id }, 404);
    await b("routines&id=" + id, "DELETE");
    assert.equal((await b("state")).routines.length, 0);
    await a("routines", "POST", { ...routine, id, exercises: [plankStep, step] });
    const saved = (await a("state")).routines.find(item => item.id === id);
    assert.deepEqual(saved.exercises.map(item => item.exerciseId), [plank.id, incline.id]);
    assert.deepEqual(saved.exercises[1], step);
    assert.equal(saved.weekday, 0);
    const other = await a("routines", "POST", { ...routine, name: "Alternate", weekday: 0 });
    const assigned = (await a("state")).routines;
    assert.deepEqual(assigned.find(item => item.id === id).weekdays, [4]);
    assert.equal(assigned.find(item => item.id === other.id).weekday, 0);
    await a("routines", "POST", { ...routine, id: other.id, weekday: -1 });
    assert.equal((await a("state")).routines.find(item => item.id === other.id).weekday, -1);
    await a("routines&id=" + other.id, "DELETE");
    await a("routines", "POST", { ...routine, id, exercises: [{ ...step, repsMin: 12 }] }, 400);
    assert.equal((await a("state")).routines.find(item => item.id === id).exercises.length, 2);

    const training = workout("Incline with targets", [{ ...entry(incline, [set(25, 8)]), plan: step }], "active");
    await a("workout", "PUT", training);
    const stored = (await a("state")).workouts.find(item => item.id === training.id);
    const { notes, exerciseId, ...plan } = step;
    assert.deepEqual(stored.exercises[0].plan, plan);
    await a("routines&id=" + id, "DELETE");
    training.status = "completed";
    training.version = 1;
    training.finishedAt = Date.now();
    delete training.exercises[0].plan;
    await a("workout", "PUT", training);
    const after = await a("state");
    assert.equal(after.routines.length, 0);
    assert.deepEqual(after.workouts.find(item => item.id === training.id).exercises[0].plan, plan);
    await a("settings", "PUT", { formula: "epley", theme: "dark", restSeconds: 0 });
    await a("settings", "PUT", { formula: "lombardi", theme: "light" });
    assert.equal((await a("state")).settings.restSeconds, 0);
  });

  await t.test("chart data separates sides, uses working sets, and groups sessions", async () => {
    const saved = await a("state");
    const benchPoint = saved.progress[bench.id]["reps:per_dumbbell:2:both"].find(item => item.workoutId === session.id);
    assert.equal(benchPoint.reps, 14);
    assert.equal(benchPoint.weights["25.00"], 14);
    assert.equal(benchPoint.weight, 25);
    assert.equal(benchPoint.volume, 750);
    assert.equal(benchPoint.tested, 25);
    assert.equal(benchPoint.lowConfidence, true);
    const rowSeries = saved.progress[row.id];
    assert.equal(rowSeries["reps:per_dumbbell:1:left"][0].volume, 200);
    assert.equal(rowSeries["reps:per_dumbbell:1:right"][0].volume, 175);
    const extra = workout("Two exercise entries", [
      entry(plank, [set(0, 0, "both", { seconds: 30 }), set(0, 0, "both", { seconds: 80, kind: "warmup" })]),
      entry(plank, [set(0, 0, "both", { seconds: 40 })])
    ]);
    await a("workout", "PUT", extra);
    const chart = (await a("state")).progress[plank.id]["time:bodyweight:0:both"];
    const points = chart.filter(item => item.workoutId === extra.id);
    assert.equal(points.length, 1);
    assert.equal(points[0].duration, 40);
    assert.equal((await b("state")).progress[bench.id], undefined);
  });

  await t.test("optional set effort validates, round-trips and can be cleared", async () => {
    const trained = workout("Set effort", [
      entry(bench, [set(25, 8), set(25, 10, "both", { rir: 0, rpe: 8.5, tempo: "3-1-x-0" })]),
      entry(plank, [set(0, 0, "both", { seconds: 30, rpe: 7 })])
    ]);
    await a("workout", "PUT", trained);
    const load = async () => (await a("state")).workouts.find(item => item.id === trained.id);
    const saved = await load();
    const [plain, effort] = saved.exercises[0].sets;
    for (const field of ["rir", "rpe", "tempo"]) assert.equal(Object.hasOwn(plain, field), false);
    assert.equal(effort.rir, 0);
    assert.equal(effort.rpe, 8.5);
    assert.equal(effort.tempo, "3-1-X-0");
    assert.equal(effort.volume, 500);
    assert.equal(saved.exercises[1].sets[0].rpe, 7);

    for (const invalid of [{ rir: -1 }, { rir: 1.5 }, { rir: 11 }, { rpe: 0 },
      { rpe: 10.1 }, { rpe: 7.25 }, { tempo: "31X0" }, { tempo: "X-1-1-0" }]) {
      await a("estimate", "POST", { exerciseId: bench.id, set: set(25, 10, "both", invalid) }, 400);
    }
    trained.version = 1;
    trained.exercises[0].sets[1].rpe = 11;
    await a("workout", "PUT", trained, 400);
    assert.equal((await load()).exercises[0].sets[1].rpe, 8.5);
    trained.exercises[0].sets[1] = set(25, 10, "both", { rir: null, rpe: 9, tempo: "" });
    await a("workout", "PUT", trained);
    const edited = (await load()).exercises[0].sets[1];
    assert.equal(edited.rir, undefined);
    assert.equal(edited.rpe, 9);
    assert.equal(edited.tempo, undefined);
  });

  await t.test("muscle summaries retain primary muscle snapshots and total all logged sets", async () => {
    const custom = { name: "Test core hold", muscle: "core", tracking: "time", measurement: "bodyweight" };
    const { id } = await a("exercises", "POST", custom);
    const trained = workout("Muscle group totals", [
      entry(bench, [set(25, 5, "both", { kind: "warmup" }), set(25, 10)]),
      entry(bench, [set(25, 8)]),
      entry(row, [set(25, 8, "left"), set(25, 6, "right")]),
      entry({ id }, [set(0, 0, "both", { seconds: 30 })]),
      entry(lunge, [])
    ]);
    trained.startedAt = Date.UTC(2025, 0, 12, 23);
    trained.finishedAt = Date.UTC(2025, 0, 13);
    await a("workout", "PUT", trained);
    await a("exercises", "POST", { ...custom, id, muscle: "shoulders" });
    const expected = {
      chest: { sets: 3, volume: 1150, exercises: { [bench.id]: {name:bench.name, sets:3} } },
      back: { sets: 2, volume: 350, exercises: { [row.id]: {name:row.name, sets:2} } },
      core: { sets: 1, volume: 0, exercises: { [id]: {name:custom.name, sets:1} } }
    };
    const load = async () => (await a("state")).muscleProgress.find(item => item.at === trained.finishedAt);
    assert.deepEqual((await load()).groups, expected);
    assert.equal((await b("state")).muscleProgress.length, 0);

    const active = workout("Unfinished muscle totals", [entry(bench, [set(25, 8)])], "active");
    await a("workout", "PUT", active);
    const summaries = (await a("state")).muscleProgress;
    assert.equal(summaries.some(item => item.at === 0), false);
    assert.deepEqual((await load()).groups, expected);
  });

  await t.test("dated measurements validate, support partial entries, and stay with their owner", async () => {
    const earlier = { measuredOn: "2024-02-29", chestIn: 39.75, leftArmIn: 12.5, rightThighIn: 21.25 };
    const later = { measuredOn: "2024-03-09", weightLb: 181.25, waistIn: 33.5 };

    await a("measurements", "POST", { ...later, measuredOn: "2023-02-29" }, 400);
    await a("measurements", "POST", { ...later, measuredOn: "03/09/2024" }, 400);
    await a("measurements", "POST", { measuredOn: later.measuredOn, weightLb: null }, 400);
    await a("measurements", "POST", { ...later, weightLb: 0 }, 400);
    await a("measurements", "POST", { ...later, waistIn: 10.123 }, 400);
    const saved = await a("measurements", "POST", later);
    const old = await a("measurements", "POST", earlier);
    assert.deepEqual(saved, { ...later, id: saved.id });
    assert.deepEqual((await a("state")).measurements, [saved, old]);
    assert.deepEqual((await b("state")).measurements, []);
    await a("measurements", "POST", { ...later, weightLb: 200 }, 409);
    await b("measurements", "POST", { ...saved, weightLb: 200 }, 404);
    await b("measurements&id=" + saved.id, "DELETE", undefined, 404);
    await a("measurements", "POST", { ...saved, measuredOn: earlier.measuredOn }, 409);
    assert.deepEqual((await a("state")).measurements, [saved, old]);

    const change = { id: old.id, measuredOn: "2024-02-28", leftThighIn: 21.2, rightArmIn: 13 };
    assert.deepEqual(await a("measurements", "POST", change), change);
    await a("measurements&id=" + saved.id, "DELETE");
    assert.deepEqual((await a("state")).measurements, [change]);
  });

  await t.test("recovery preserves zero, partial logs, calendar dates and account boundaries", async () => {
    const day = {loggedOn:"2024-02-29"};
    const full = {...day, sleepMinutes:455, energy:4, soreness:0, notes:"After leg day"};
    for (const bad of [{}, {sleepMinutes:1441}, {soreness:-1}, {energy:0}, {energy:2.5}, {loggedOn:"2023-02-29",energy:1}])
      await a("recovery","POST",{...day,...bad},400);
    assert.deepEqual(await a("recovery","POST",full),full);
    await a("recovery","POST",full,409);
    await b("recovery","PUT",full,404);
    await b("recovery&loggedOn="+day.loggedOn,"DELETE",undefined,404);
    assert.deepEqual((await a("state")).recovery,[full]);
    assert.deepEqual((await b("state")).recovery,[]);
    const partial = {...day,sleepMinutes:0,notes:""};
    await a("recovery","PUT",partial);
    assert.deepEqual((await a("state")).recovery,[partial]);
    await a("recovery&loggedOn="+day.loggedOn,"DELETE");
    assert.deepEqual((await a("state")).recovery,[]);
    await a("recovery","POST",full);
  });

  await t.test("backup merges favorites, nutrition snapshots, drafts and photos across accounts exactly once", async () => {
    const dest=client();
    await dest("register","POST",user("restore"));
    const custom=(await a("state")).exercises.find(e=>e.owned);
    await a("favorites","PUT",{id:custom.id,starred:true});
    await a("favorites","PUT",{id:bench.id,starred:true});
    await dest("favorites","PUT",{id:plank.id,starred:true});
    const loggedOn="2026-01-16", image="data:image/jpeg;base64,/9j/2Q==";
    const food=(await a("state")).nutrition.items.find(i=>i.packaged);
    const draft=await a("meal-draft","POST",{id:randomUUID(),loggedOn,image});
    await a("meal-draft","PUT",{...draft,details:{rows:[{match:String(food.id),unit:"grams",amount:"100"}]}});
    for (let i=0;i<2;i++) await a("nutrition-entries","POST",{loggedOn,itemId:food.id,grams:72.25,eatenAt:"00:00"});
    const source=await a("state");
    await dest("backup","GET",undefined,403,source.account.id);
    const backup=makeBackup(await a("backup","GET",undefined,200,source.account.id));
    assert.equal(backup.nutrition.personalKeySaved,undefined);
    const csv=toCsv(backup);
    assert.match(csv,/"favorite"/);
    assert.match(csv,/"nutrition entry"/);
    assert.ok(!csv.includes(image));
    const before=await dest("state");
    const invalid=structuredClone(backup);
    invalid.nutrition.entries.at(-1).itemId=9007199254740991;
    await dest("restore","POST",invalid,400);
    assert.deepEqual(await dest("state"),before);
    const invalidStar=structuredClone(backup);
    invalidStar.favoriteIds.push(9007199254740991);
    await dest("restore","POST",invalidStar,400);
    const counts=await dest("restore","POST",backup);
    assert.equal(counts.favorites,2);
    assert.equal(counts.nutritionEntries,source.nutrition.entries.length);
    const copy=await dest("state");
    const mapped=copy.exercises.find(e=>e.name===custom.name);
    assert.notEqual(mapped.id,custom.id);
    assert.deepEqual(new Set(copy.favoriteIds),new Set([mapped.id,bench.id,plank.id]));
    assert.deepEqual(copy.nutrition.days,source.nutrition.days);
    const newFood=copy.nutrition.items.find(i=>i.name===food.name);
    assert.deepEqual(await dest("packaged-food&id="+newFood.id),await a("packaged-food&id="+food.id));
    const restored=await dest("meal-draft&id="+draft.id);
    assert.equal(restored.image,image);
    assert.equal(restored.details.rows[0].match,String(newFood.id));
    const note=copy.nutrition.entries.find(e=>e.menuLookup).menuLookup.captureId;
    assert.deepEqual(await dest("spoken-capture&id="+note),await a("spoken-capture&id="+note));
    const retry=await dest("restore","POST",backup);
    assert.deepEqual(retry,{...retry,favorites:0,nutritionEntries:0,nutritionItems:0,mealDrafts:0});
    assert.deepEqual(await dest("state"),copy);
  });

  await t.test("backup restore remaps account data, rolls back invalid imports and tolerates retries", async () => {
    const source = await a("state");
    const backup = { format: "lift-log-backup", version: 1 };
    for (const key of ["workouts","exercises","routines","settings","measurements","equipment","recovery"]) backup[key] = source[key];
    const before = await b("state");
    const invalid = structuredClone(backup);
    invalid.measurements.push({ measuredOn: "2024-02-25", weightLb: -5 });
    await b("restore", "POST", invalid, 400);
    assert.deepEqual(await b("state"), before);
    await b("restore", "POST", backup, 403, source.account.id);
    const added = await b("restore", "POST", backup);
    assert.ok(added.workouts > 0);
    const imported = await b("state");
    assert.equal(imported.account.id, before.account.id);
    assert.deepEqual(imported.settings, source.settings);
    for (const workout of source.workouts) {
      const copy = imported.workouts.find(item => item.id === workout.id);
      assert.deepEqual(copy.exercises.map(({ exerciseId, ...entry }) => entry),
        workout.exercises.map(({ exerciseId, ...entry }) => entry));
    }
    assert.deepEqual(imported.recovery,source.recovery);
    assert.deepEqual(Object.values(await b("restore", "POST", backup)), [0,0,0,0,0,0]);
    delete backup.recovery;
    await b("restore","POST",backup);
    assert.deepEqual(await b("state"), imported);
  });

  await t.test("progression pairs performance with load, separates sides and orders sessions by finish time", async () => {
    const start = Date.now() + 86400000;
    for (const i of [2,0,1]) {
      const session = workout("Progression " + i, [
        entry(row,[set(25,8+i,"left"), set(25,10,"right"), set(10,20,"left"),set(35,12,"left",{kind:"warmup"})]),
        entry(bench,[set(20+5*i,8)]), entry(plank,[set(0,0,"both",{seconds:50-5*i})])
      ]);
      session.startedAt = start + i*86400000;
      session.finishedAt = session.startedAt + 60000;
      await a("workout","PUT",session);
    }
    const trends = (await a("state")).progression;
    const trend = (exercise,side="both") => trends.find(item => item.exerciseId===exercise.id && item.variant.endsWith(":"+side));
    assert.deepEqual(trend(row,"left").sessions.map(p => p.value),[8,9,10]);
    assert.equal(trend(row,"left").status,"improving");
    assert.equal(trend(row,"right").status,"stalled");
    assert.equal(trend(bench).metric,"load");
    assert.deepEqual(trend(bench).sessions.map(p => p.value),[20,25,30]);
    assert.equal(trend(plank).status,"lower");
  });

  await t.test("read-only MCP discovers tools, reads live account data, and honors rotation and revocation", async () => {
    const endpoint = new URL("/api/v1/mcp.cfm",base);
    const seed = workout("MCP workout",[entry(plank,[set(0,0,"both",{seconds:51})])]);
    await a("workout","PUT",seed);
    await a("recovery","POST",{loggedOn:"2022-03-04",energy:4,soreness:0});
    assert.equal((await a("mcp-access")).enabled,false);
    await client()("mcp-access","POST",{},401);
    const first=(await a("mcp-access","POST",{})).token;
    const other=(await b("mcp-access","POST",{})).token;
    const rpc=async (token,method,params={},overrides={})=> {
      const res=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",
        Accept:"application/json, text/event-stream",...overrides},body:JSON.stringify({jsonrpc:"2.0",id:0,method,params})});
      const body=await res.json();
      return {status:res.status,...body};
    };
    const init=await rpc(first,"initialize",{protocolVersion:"2025-11-25",clientInfo:{name:"integration-test",version:"1"},capabilities:{}});
    assert.equal(init.result?.serverInfo.name,"train",JSON.stringify(init));
    assert.equal(init.id,0);
    const notice=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+first,"Content-Type":"application/json"},
      body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})});
    assert.equal(notice.status,202);
    const list=await rpc(first,"tools/list");
    assert.deepEqual(list.result.tools.map(t=>t.name),["list_workouts","get_workout","list_recovery","get_progress","get_recommendations"]);
    assert.ok(list.result.tools.every(t=>t.annotations.readOnlyHint));
    const call=(token,name,args={})=>rpc(token,"tools/call",{name,arguments:args});
    const read=async(name,args={})=>{
      const reply=await call(first,name,args);
      assert.ok(reply.result,JSON.stringify(reply));
      return JSON.parse(reply.result.content[0].text);
    };
    assert.equal((await read("list_workouts",{limit:1})).nextOffset,1);
    assert.equal((await read("get_workout",{id:seed.id})).exercises[0].sets[0].seconds,51);
    assert.deepEqual((await read("list_recovery",{from:"2022-03-04",to:"2022-03-04"})).items.map(r=>r.energy),[4]);
    assert.ok((await read("get_progress",{exercise:"plank"})).items.some(t=>t.exercise==="Plank"));
    const workspace=await a("state");
    const recommendations=await read("get_recommendations",{limit:50});
    assert.equal(recommendations.total,Object.keys(workspace.recommendations).length);
    for (const row of recommendations.items) assert.deepEqual(row.targets,workspace.recommendations[row.exerciseId]);
    assert.deepEqual((await read("get_recommendations",{offset:1,limit:1})).items,[recommendations.items[1]]);
    const filtered=await read("get_recommendations",{exercise:"PLANK"});
    assert.ok(filtered.items.every(row=>row.exercise.toLowerCase().includes("plank")));
    assert.equal(filtered.items.find(row=>row.exerciseId===plank.id).valueUnit,"seconds");
    const otherRows=JSON.parse((await call(other,"get_recommendations",{exercise:"Plank"})).result.content[0].text);
    assert.deepEqual(otherRows.items.find(row=>row.exerciseId===plank.id).targets,(await b("state")).recommendations[plank.id]);
    assert.equal((await call(first,"get_recommendations",{userId:123})).error.code,-32602);
    assert.equal((await call(other,"get_workout",{id:seed.id})).error.code,-32602);
    assert.equal((await call(first,"save_workout")).error.code,-32602);
    assert.equal((await call(first,"list_recovery",{userId:123})).error.code,-32602);
    assert.equal((await rpc(first,"ping",{}, {Origin:"https://example.test"})).status,403);
    assert.equal((await rpc(first,"ping",{}, {"MCP-Protocol-Version":"unknown"})).status,400);
    const apiWrite=await fetch(baseApi+"?r=recovery",{method:"POST",headers:{Authorization:"Bearer "+first,
      "X-Training-Client":"1","Content-Type":"application/json"},body:JSON.stringify({loggedOn:"2022-03-04",energy:1})});
    assert.equal(apiWrite.status,401);
    const replacement=(await a("mcp-access","POST",{})).token;
    assert.equal((await rpc(first,"ping")).status,401);
    assert.equal((await rpc(replacement,"ping")).status,200);
    await a("mcp-access","DELETE");
    assert.equal((await rpc(replacement,"ping")).status,401);
    assert.equal((await rpc(other,"ping")).status,200);
  });

  await t.test("device readings and height-based indices are dated and owner scoped",async()=>{
    const measuredOn="2024-06-08";
    const data={measuredOn,heightIn:70,weightLb:180,bodyFatPct:20,muscleMassLb:80,musclePct:44.44};
    const body=await a("measurements","POST",data);
    assert.deepEqual([body.bmi,body.fmi,body.ffmi,body.muscleMassIndex],[25.83,5.17,20.66,11.48]);
    assert.equal((await a("state")).measurements.find(r=>r.id===body.id).muscleMassLb,80);
    const cuff={id:randomUUID(),device:"cuff",measuredOn,measuredAt:"07:00",systolic:125,diastolic:75,pulse:70};
    const oxygen={id:randomUUID(),device:"oximeter",measuredOn,measuredAt:"07:01",spo2:97};
    await a("health-reading","POST",cuff);
    await a("health-reading","POST",oxygen);
    assert.deepEqual((await a("state")).healthReadings,[oxygen,cuff]);
    await b("health-reading","PUT",oxygen,404);
    await b("health-reading&id="+cuff.id,"DELETE",undefined,404);
    await a("health-reading","PUT",{...oxygen,spo2:101},400);
    await a("health-reading","PUT",{...oxygen,spo2:98});
    assert.equal((await a("state")).healthReadings[0].spo2,98);
    await a("health-reading&id="+oxygen.id,"DELETE");
    assert.equal((await a("state")).healthReadings.length,1);
  });

  await t.test("next targets use owned matching weights, recent normal working sets and separate sides", async () => {
    const c=client();
    await c("register","POST",user("targets"));
    const load=async () => (await c("state")).recommendations;
    const initial=await load();
    assert.equal(initial[bench.id][0].reason,"baseline");
    assert.equal(initial[bench.id][0].load,25);
    const base=Date.now()-300000;
    for (const i of [1,0]) {
      const day=workout("Training "+i,[
        entry(bench,[set(25,12),set(25,30,"both",{kind:"warmup"}),set(35,1,"both",{tested:true})]),
        entry(row,[set(25,8,"left",{rir:0}),set(25,10,"right")]),
        entry(plank,[set(0,0,"both",{seconds:45})])
      ]);
      day.finishedAt=base+100000+i*100000;
      day.startedAt=day.finishedAt-60000;
      await c("workout","PUT",day);
    }
    const single={type:"adjustable-dumbbell",label:"Adjustable",weight:30,quantity:1};
    await c("equipment","POST",single);
    const fixed=await load();
    assert.equal(fixed[bench.id][0].value,13);
    assert.equal(fixed[bench.id][0].load,25);
    assert.deepEqual(fixed[row.id].map(t=>[t.side,t.reason,t.value]),[["left","effort",8],["right","build",11]]);
    assert.equal(fixed[plank.id][0].value,50);
    await c("equipment","POST",{...single,type:"dumbbell",label:"Fixed"});
    const heavier=(await load())[bench.id][0];
    assert.deepEqual([heavier.reason,heavier.load,heavier.value],["increaseLoad",30,8]);
    const stock=(await c("state")).equipment;
    for (const item of stock.filter(item=>item.weight===25)) await c("equipment","POST",{...item,enabled:false});
    assert.equal((await load())[bench.id][0].reason,"changedEquipment");
    await c("equipment","POST",{...stock.find(item=>item.type==="bench"),enabled:false});
    assert.equal((await load())[bench.id],undefined);
    const carry=state.exercises.find(item=>item.name==="Dumbbell farmer's carry");
    const cable=await c("exercises","POST",{name:"Cable row",muscle:"back",tracking:"reps",measurement:"total",
      equipment:[{type:"cable",quantity:1}]});
    await c("equipment","POST",{type:"cable",quantity:1,label:"Cable station"});
    assert.equal((await load())[cable.id][0].reason,"unknownLoad");
    const bar=await c("exercises","POST",{name:"Loaded bar squat",muscle:"legs",tracking:"reps",measurement:"total",
      equipment:[{type:"barbell",quantity:1},{type:"plate",quantity:2}]});
    await c("equipment","POST",{type:"barbell",quantity:1,weight:45,label:"Bar"});
    await c("equipment","POST",{type:"plate",quantity:2,weight:10,label:"Plates"});
    assert.equal((await load())[bar.id][0].load,65);
    await c("workout","PUT",workout("Mixed equipment", [entry(cable,[set(40,10)]),
      entry(carry,[set(30,0,"both",{meters:20})])]));
    const other=await load();
    assert.equal(other[carry.id][0].value,22);
    assert.equal(other[cable.id][0].reason,"matchResistance");
    assert.equal(other[cable.id][0].load,undefined);
    assert.equal(other[cable.id][0].value,10);
  });
});
