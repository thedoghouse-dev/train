import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const base = process.env.TRAINING_TEST_URL || "http://127.0.0.1:8080";
const baseApi = new URL("/api/v1/index.cfm", base);
const suffix = randomUUID().slice(0, 12);
const password = "test-only-" + randomUUID();

function client() {
  let cookie = "";
  return async (route, method = "GET", payload, expected = 200, accountId) => {
    const options = { method, headers: { "X-Training-Client": "1" }, signal: AbortSignal.timeout(20000) };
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

  await t.test("authentication, persistence and account boundaries", async () => {
    await client()("state", "GET", undefined, 401);
    assert.equal(state.account.email, credentials.email);
    assert.equal(state.exercises.length, 39);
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
    await a("equipment", "POST", { type: "adjustable-bench", label: "Adjustable bench", quantity: 1 });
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
      chest: { sets: 3, volume: 1150 },
      back: { sets: 2, volume: 350 },
      core: { sets: 1, volume: 0 }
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
