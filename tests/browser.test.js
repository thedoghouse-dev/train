import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";

const base = process.env.TRAINING_TEST_URL || "http://127.0.0.1:8080/";
const channel = process.env.TRAINING_TEST_BROWSER || (process.platform === "win32" ? "msedge" : undefined);
const artifacts = process.env.TRAINING_TEST_ARTIFACTS;

async function screenshot(page, name) {
  if (!artifacts) return;
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: resolve(artifacts, name + ".png"), fullPage: true });
}

async function assertLayout(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

test("mobile sessions queue offline, survive reloads, and sync without duplicates", { timeout: 90000 }, async () => {
  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    // Drive reconnects in the page so the dropped response below has a deterministic sender.
    await context.addInitScript(() => {
      if (typeof SyncManager !== "undefined") SyncManager.prototype.register = async () => {};
    });
    const errors = [];
    page.on("pageerror", failure => errors.push(failure.message));
    await page.goto(base);
    await page.getByRole("heading", { name: "Create your account" }).waitFor();
    await screenshot(page, "mobile-sign-up");
    await page.getByLabel("Email").fill("lift-log-browser-" + randomUUID() + "@example.test");
    await page.getByLabel("Password").fill("Workout-test-" + randomUUID());
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByRole("heading", { name: "Exercise", exact: true }).waitFor();
    await assertLayout(page);
    await screenshot(page, "mobile-dashboard");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.getByText("Choose another exercise",{exact:true}).click();
    await page.getByLabel("Find an exercise").fill("bench press");
    await page.locator(".other-exercises").getByRole("button", { name: /^Dumbbell bench press/ }).click();
    await page.getByRole("heading", { name: "Log sets" }).waitFor();
    await page.getByLabel("Workout name").fill("Home dumbbell workout");
    const weight = page.getByRole("spinbutton", { name: "Weight per dumbbell (lb)" });
    assert.equal(await weight.inputValue(), "25");
    await page.getByRole("spinbutton", { name: "Repetitions" }).fill("11");
    await page.getByRole("button", { name: "Increase Repetitions" }).click();
    assert.equal(await page.getByRole("spinbutton", { name: "Repetitions" }).inputValue(), "12");
    await screenshot(page, "mobile-workout");
    await page.getByRole("button", { name: "Log set" }).click();
    await page.getByText("600 lb volume", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("heading", { name: "Workout paused" }).waitFor();
    await page.getByText("Synced", { exact: true }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Workout paused" }).waitFor();
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    await page.getByRole("button", { name: "Add set" }).click();
    assert.equal(await weight.inputValue(), "25");
    assert.equal(await page.getByRole("spinbutton", { name: "Repetitions" }).inputValue(), "12");
    await context.setOffline(true);
    await page.getByRole("spinbutton", { name: "Repetitions" }).fill("13");
    await page.getByText("Effort & tempo (optional)", { exact: true }).click();
    await page.getByLabel("RIR (reps in reserve)").fill("0");
    await page.getByLabel("RPE (perceived effort)").fill("8.5");
    await page.getByPlaceholder("3-1-1-0").fill("3-1-x-0");
    await assertLayout(page);
    await screenshot(page, "mobile-set-effort");
    await page.getByRole("button", { name: "Log set" }).click();
    await page.getByText("25 lb each × 13 reps", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("25 lb each × 13 reps", { exact: true }).waitFor();
    const effort = page.getByText("RIR 0 · RPE 8.5 · Tempo 3-1-X-0", { exact: false });
    await effort.waitFor();
    assert.equal(await page.getByLabel("Workout name").inputValue(), "Home dumbbell workout");
    await page.getByRole("button", { name: "Finish session" }).click();
    await page.getByRole("heading", { name: "Home dumbbell workout" }).waitFor();
    await page.getByText("Saved on this device · pending sync", { exact: true }).waitFor();
    const firstHistory = page.url();
    for (const [title, duration] of [["Offline core session", 35], ["Offline core session again", 42]]) {
      await page.getByRole("link", { name: "Log another exercise" }).click();
      await page.getByText("Choose another exercise",{exact:true}).click();
      await page.locator(".other-exercises").getByRole("button", {name: /^Plank/}).click();
      await page.getByLabel("Workout name").fill(title);
      await page.getByRole("spinbutton", { name: /Duration/ }).fill(String(duration));
      await page.getByRole("button", { name: "Log set" }).click();
      await page.getByText(duration + " sec", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Finish session" }).click();
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
    }
    await page.reload();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", {name: "Exercise"}).click();
    const offlineTimeline = page.getByRole("region", {name:"Today’s exercise timeline"});
    await offlineTimeline.waitFor();
    assert.equal(await offlineTimeline.locator("summary").filter({hasText:"Plank"}).count(), 2);
    await page.getByRole("link", { name: "3 pending" }).click();
    await page.getByRole("heading", { name: "Workout sync" }).waitFor();
    assert.deepEqual(await page.locator(".queue-item b").allTextContents(),
      ["Home dumbbell workout", "Offline core session", "Offline core session again"]);
    await assertLayout(page);
    await screenshot(page, "mobile-offline-queue");

    let dropResponse;
    const dropped = new Promise(resolve => { dropResponse = resolve; });
    let sent = false;
    await context.route("**/api/v1/index.cfm?r=workout", async route => {
      const body = route.request().postDataJSON();
      if (!sent && body.status === "completed" && body.title === "Home dumbbell workout") {
        sent = true;
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        await route.abort();
        dropResponse();
      } else {
        await route.continue();
      }
    });
    await context.setOffline(false);
    await dropped;
    await page.getByText("Offline", { exact: true }).waitFor();
    await context.setOffline(true);
    await context.setOffline(false);
    await page.getByText("All finished workouts are synced.", { exact: true }).waitFor();
    const account = await (await page.request.get(new URL("/api/v1/index.cfm?r=state", base).href)).json();
    assert.equal(account.workouts.length, 3);
    assert.ok(account.workouts.every(item => item.exercises.every(entry => entry.sets.every(set => Number.isSafeInteger(set.performedAt)))));
    const originalTime = account.workouts.find(item => item.title === "Home dumbbell workout").exercises[0].sets.at(-1).performedAt;
    assert.equal(account.workouts.find(item => item.title === "Offline core session").exercises[0].sets[0].seconds, 35);
    assert.equal(account.workouts.find(item => item.title === "Offline core session again").exercises[0].sets[0].seconds, 42);
    await page.goto(firstHistory);
    await page.getByRole("heading", { name: "Home dumbbell workout" }).waitFor();
    await page.getByText("1,250 lb total volume", { exact: false }).waitFor();
    await effort.waitFor();
    await screenshot(page, "mobile-effort-history");
    await page.getByRole("button", { name: "Edit workout", exact: true }).click();
    await page.getByLabel("Workout name").fill("Edited workout");
    await page.getByRole("button", { name: "Edit", exact: true }).last().click();
    assert.equal(await page.getByLabel("RIR (reps in reserve)").inputValue(), "0");
    assert.equal(await page.getByLabel("RPE (perceived effort)").inputValue(), "8.5");
    await page.getByLabel("RPE (perceived effort)").fill("9");
    await page.getByPlaceholder("3-1-1-0").clear();
    await page.getByRole("button", { name: "Save set", exact: true }).click();
    await page.getByRole("button", { name: "Save workout", exact: true }).click();
    await page.getByRole("heading", { name: "Edited workout" }).waitFor();
    await page.locator('button[data-action="edit-workout"]:enabled').waitFor();
    const editedState = await (await page.request.get(new URL("/api/v1/index.cfm?r=state", base).href)).json();
    assert.equal(editedState.workouts.find(item => item.title === "Edited workout").exercises[0].sets.at(-1).performedAt, originalTime);
    await page.getByText("RIR 0 · RPE 9", { exact: false }).waitFor();
    assert.equal(await page.getByText("Tempo 3-1-X-0", { exact: false }).count(), 0);
    await page.getByRole("link", { name: "Exercise", exact: true }).click();
    await page.getByRole("heading", { name: "Exercise", exact: true }).waitFor();
    await page.locator(".recent-activity").getByRole("button", {name:"See more"}).click();
    await page.getByRole("link", { name: /Edited workout .*1 exercise/ }).waitFor();
    assert.equal(await page.getByText("Invalid Date", { exact: false }).count(), 0);
    assert.equal(await page.locator(".calendar-grid .trained").count(), 1);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await assertLayout(page);
    await screenshot(page, "desktop-dashboard");
    await page.getByRole("link", { name: "Exercise", exact: true }).click();
    await page.getByRole("navigation", { name: "Exercise sections" }).getByRole("link", { name: "Exercise library" }).click();
    await page.getByRole("searchbox", { name: "Search exercises" }).fill("bench press");
    await page.getByRole("link", { name: /Dumbbell bench press/ }).click();
    await page.getByRole("heading", { name: "Personal records" }).waitFor();
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await page.getByLabel("Appearance").selectOption("light");
    await page.getByRole("button", { name: "Save settings" }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("mobile scheduled exercise starts a workout with a persistent rest timer and produces a chart", { timeout: 90000 }, async () => {
  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      window.finishedBeeps = 0;
      const create = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const oscillator = create.call(this);
        oscillator.addEventListener("ended", () => window.finishedBeeps++);
        return oscillator;
      };
    });
    await page.goto(base);
    await page.getByLabel("Email").fill("lift-log-phase2-" + randomUUID() + "@example.test");
    await page.getByLabel("Password").fill("Workout-test-" + randomUUID());
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByRole("heading", { name: "Exercise", exact: true }).waitFor();
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    assert.deepEqual(await navigation.getByRole("link").allTextContents(), ["Exercise", "Nutrition", "Progress", "Settings"]);
    await navigation.getByRole("link", { name: "Exercise", exact: true }).click();
    await page.getByRole("navigation", { name: "Exercise sections" }).getByRole("link", { name: "Exercise library" }).click();
    await page.getByRole("searchbox", { name: "Search exercises" }).fill("Incline dumbbell press");
    await page.getByRole("link", { name: /Incline dumbbell press.*Equipment needed/ }).waitFor();

    await navigation.getByRole("link", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Add equipment" }).click();
    const equipment = page.getByRole("dialog");
    await equipment.getByLabel("Equipment type").selectOption("adjustable-bench");
    await equipment.getByLabel("Name", { exact: true }).fill("Incline bench");
    await equipment.getByRole("button", { name: "Save equipment" }).click();
    await page.getByText("Incline bench", { exact: true }).waitFor();

    await navigation.getByRole("link", { name: "Exercise", exact: true }).click();
    await page.getByRole("link", { name: "Routines", exact: true }).click();
    await page.getByRole("button", { name: "New custom routine", exact: true }).click();
    const routine = page.getByRole("dialog");
    await routine.getByLabel("Routine name").fill("Incline Day");
    await routine.getByLabel("Category").selectOption("upper");
    await routine.getByLabel("Tuesday").check();
    const steps = routine.locator(".routine-step");
    await steps.first().getByLabel("Exercise", { exact: true }).selectOption({ label: "Incline dumbbell press" });
    await steps.first().getByLabel("Minimum reps").fill("8");
    await steps.first().getByLabel("Maximum reps").fill("10");
    await steps.first().getByLabel("Target weight per dumbbell (lb)").fill("25");
    await steps.first().getByLabel("Rest (seconds)").fill("8");
    await steps.first().getByLabel("Exercise notes").fill("Use the low incline.");
    await routine.getByRole("button", { name: "Add exercise", exact: true }).click();
    await steps.last().getByLabel("Exercise", { exact: true }).selectOption({ label: "Push-ups" });
    await steps.last().getByRole("button", { name: "Move exercise up" }).click();
    await steps.first().getByLabel("Exercise", { exact: true }).selectOption({ label: "Bodyweight squat" });
    await screenshot(page, "mobile-routine-editor");
    await routine.getByRole("button", { name: "Save routine" }).click();
    await page.getByRole("heading", { name: "Incline Day" }).waitFor();
    await page.getByRole("button", { name: "Edit Incline Day" }).click();
    assert.ok(await routine.getByLabel("Tuesday").isChecked());
    await routine.getByLabel("Saturday").check();
    await routine.getByRole("button", { name: "Save routine" }).click();
    await page.getByText("Upper body · Tuesday, Saturday · 2 exercises").waitFor();
    const savedCard = page.locator(".routine-card").filter({has: page.getByRole("heading", {name:"Incline Day"})});
    await savedCard.locator("summary").click();
    assert.deepEqual(await savedCard.locator("li b").allTextContents(), ["Bodyweight squat", "Incline dumbbell press"]);

    assert.equal(await page.getByRole("button", {name: /Start (routine|available exercises)/}).count(), 0);
    await savedCard.getByRole("button", {name: "Favorite Incline dumbbell press", exact:true}).click();
    await savedCard.getByRole("button", {name: "Assign days for Incline Day"}).click();
    const today = await page.evaluate(() => new Date().toLocaleDateString("en-US", {weekday:"long"}));
    await routine.getByLabel(today, {exact:true}).check();
    await routine.getByRole("button", {name:"Save days"}).click();
    await navigation.getByRole("link", {name: "Exercise",exact:true}).click();
    await page.getByRole("heading", {name:"Your favorite exercises"}).waitFor();
    await page.locator(".daily-menu .daily-choice").filter({hasText:"Incline dumbbell press"}).first().click();
    const incline = page.locator(".workout-card").filter({ has: page.getByRole("heading", { name: "Incline dumbbell press" }) });
    await incline.getByText("Target · 3 sets · 8–10 reps · 25 lb each · 8 sec rest").waitFor();

    assert.equal(await incline.getByRole("spinbutton", { name: "Weight per dumbbell (lb)" }).inputValue(), "25");
    assert.equal(await incline.getByRole("spinbutton", { name: "Repetitions" }).inputValue(), "8");
    await incline.getByRole("button", { name: "Log set" }).click();
    const timer = incline.locator(".set-row + [data-rest-bar]").getByRole("timer", { name: "Rest remaining" });
    await timer.waitFor();
    assert.match(await timer.textContent(), /^0:0[5-8]$/);
    await page.reload();
    await timer.waitFor();
    await timer.click();
    assert.equal(await page.evaluate(() => window.finishedBeeps), 0);
    await page.getByText("Rest complete", { exact: true }).waitFor({ timeout: 12000 });
    assert.equal(await timer.textContent(), "0:00");
    await page.waitForFunction(() => window.finishedBeeps === 1);
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    assert.equal(await timer.isVisible(), false);
    await page.getByRole("button", { name: "Finish session" }).click();
    await page.getByRole("heading", { name: "Incline dumbbell press" }).first().waitFor();
    await page.getByText("400 lb total volume", { exact: false }).waitFor();
    await page.getByRole("link", { name: "Incline dumbbell press", exact: true }).click();
    await page.getByRole("heading", { name: "Progress chart" }).waitFor();
    await page.getByRole("heading", { name: "Next working set" }).waitFor();
    await page.getByText("9 reps at 25 lb each", { exact: true }).waitFor();
    const chart = page.locator("#progress-chart");
    assert.match(await chart.locator("[data-chart-readout]").textContent(), /31\.67 lb per dumbbell/);
    await chart.getByLabel("Measure").selectOption("fixed");
    await chart.getByLabel("Logged weight").selectOption("25.00");
    await chart.getByLabel("Date range").selectOption("all");
    await chart.locator("[data-chart-point]").focus();
    assert.match(await chart.locator("[data-chart-readout]").textContent(), /8 reps/);
    await chart.getByText("View session values", { exact: true }).click();
    assert.equal(await chart.getByRole("cell", { name: "8", exact: true }).count(), 1);
    await assertLayout(page);
    await screenshot(page, "mobile-exercise-chart");

    const apiUrl = new URL("/api/v1/index.cfm", base);
    const workspace = await (await page.request.get(apiUrl + "?r=state")).json();
    const old = new Date();
    old.setDate(old.getDate() - 14);
    old.setHours(12, 0, 0, 0);
    const squat = workspace.exercises.find(item => item.name === "Bodyweight squat");
    const saved = await page.request.put(apiUrl + "?r=workout", {
      headers: { "X-Training-Client": "1" },
      data: { id: randomUUID(), version: 0, status: "completed", title: "Earlier squat session",
        startedAt: +old - 60000, finishedAt: +old, notes: "",
        exercises: [{ id: randomUUID(), exerciseId: squat.id, notes: "",
          sets: [{ kind: "working", side: "both", weight: 0, reps: 10 }] }] }
    });
    assert.equal(saved.status(), 200);
    await page.reload();
    await navigation.getByRole("link", { name: "Progress", exact: true }).click();
    const table = page.getByRole("table", { name: "Training by muscle group" });
    const values = name => table.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) })
      .getByRole("cell").allTextContents();
    await table.waitFor();
    await assertLayout(page);
    await screenshot(page, "mobile-muscle-progress");
    assert.deepEqual(await values("Chest"), ["1", "1", "400"]);
    const ranges = page.getByRole("group", {name:"Muscle group date range"});
    assert.equal(await ranges.getByRole("button",{name:"Last 7 days"}).getAttribute("aria-pressed"),"true");
    assert.deepEqual(await values(/Legs/), ["0", "0", "0"]);
    for (const name of ["Last 28 days","Last quarter","Last year"]) {
      await ranges.getByRole("button",{name}).click();
      assert.deepEqual(await values(/Legs/), ["1", "1", "0"]);
      assert.deepEqual(await values("Chest"), ["1", "1", "400"]);
    }
    await ranges.getByRole("button",{name:"Last 7 days"}).click();
    assert.deepEqual(await values(/Legs/), ["0", "0", "0"]);
    const progression = page.locator(".progression-panel");
    await progression.getByText(/More data needed/).click();
    const squatResult = progression.locator(".trend-result").filter({hasText:"Bodyweight squat"});
    await squatResult.getByRole("link",{name:/10 reps/}).click();
    await page.getByRole("heading",{name:"Earlier squat session"}).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("the worker syncs closed-page workouts and isolates a conflicting edit", { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      if (typeof SyncManager !== "undefined") SyncManager.prototype.register = async () => {};
    });
    const url = route => new URL("/api/v1/index.cfm?r=" + route, base).href;
    const headers = { "X-Training-Client": "1" };
    const registered = await context.request.post(url("register"), { headers, data: {
      email: "lift-log-queue-" + randomUUID() + "@example.test", password: "Workout-test-" + randomUUID()
    } });
    assert.equal(registered.status(), 200);
    const workspace = async () => (await context.request.get(url("state"))).json();
    const exercise = (await workspace()).exercises.find(item => item.name === "Bodyweight squat");
    const seed = {
      id: randomUUID(), version: 0, title: "Original workout", status: "completed",
      startedAt: Date.now() - 120000, finishedAt: Date.now() - 60000, notes: "",
      exercises: [{ id: randomUUID(), exerciseId: exercise.id, notes: "",
        sets: [{ kind: "working", side: "both", weight: 0, reps: 10 }] }]
    };
    assert.equal((await context.request.put(url("workout"), { headers, data: seed })).status(), 200);

    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(base + "#history/" + seed.id);
    await page.getByRole("heading", { name: "Original workout" }).waitFor();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const worker = context.serviceWorkers().find(item => item.url().endsWith("/sw.js"));
    assert.ok(worker);
    await context.setOffline(true);
    await page.getByRole("button", { name: "Edit workout" }).click();
    await page.getByLabel("Workout name").fill("My offline edit");
    await page.getByRole("button", { name: "Save workout", exact: true }).click();
    await page.getByRole("heading", { name: "My offline edit" }).waitFor();
    await page.getByRole("link", { name: "Log another exercise" }).click();
      await page.getByText("Choose another exercise",{exact:true}).click();
      await page.locator(".other-exercises").getByRole("button", {name: /^Bodyweight squat/}).click();
      await page.getByLabel("Workout name").fill("Independent workout");
    await page.getByRole("button", { name: "Log set" }).click();
    await page.getByRole("button", { name: "Finish session" }).click();
    await page.getByRole("heading", { name: "Independent workout" }).waitFor();
    await page.getByRole("link", { name: "2 pending" }).waitFor();

    const remote = await context.request.put(url("workout"), { headers,
      data: { ...seed, version: 1, title: "Other device edit" } });
    assert.equal(remote.status(), 200);
    await page.close();
    await context.setOffline(false);
    assert.equal(context.pages().length, 0);
    // Deliver the event explicitly so the test does not depend on browser scheduling.
    await worker.evaluate(() => new Promise((resolve, reject) => {
      const event = new Event("sync");
      Object.defineProperties(event, {
        tag: { value: "lift-log-workouts" },
        waitUntil: { value: promise => promise.then(resolve, reject) }
      });
      self.dispatchEvent(event);
    }));
    const after = (await workspace()).workouts;
    assert.equal(after.length, 2);
    assert.ok(after.some(item => item.title === "Independent workout"));
    assert.equal(after.find(item => item.id === seed.id).title, "Other device edit");

    const reopened = await context.newPage();
    reopened.on("dialog", dialog => dialog.accept());
    await reopened.goto(base + "#sync");
    await reopened.getByRole("button", { name: "Keep local version" }).click();
    await reopened.getByText("All finished workouts are synced.", { exact: true }).waitFor();
    const resolved = (await workspace()).workouts;
    assert.equal(resolved.length, 2);
    assert.equal(resolved.find(item => item.id === seed.id).title, "My offline edit");
  } finally {
    await browser.close();
  }
});

test("mobile recovery logs show sleep and rating trends after reload", { timeout: 60000 }, async () => {
  const browser = await chromium.launch({channel});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true});
    page.setDefaultTimeout(10000);
    await page.goto(base);
    await page.getByLabel("Email").fill("lift-log-recovery-" + randomUUID() + "@example.test");
    await page.getByLabel("Password").fill("Workout-test-" + randomUUID());
    await page.getByRole("button",{name:"Create account",exact:true}).click();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link",{name:"Progress"}).click();
    await page.getByRole("link",{name:"Recovery",exact:true}).click();
    const sore = page.getByRole("button",{name:"Sore today, Chest",exact:true});
    assert.equal(await sore.getAttribute("aria-pressed"),"false");
    await sore.click();
    await page.locator('[data-action="muscle-soreness"][aria-pressed="true"]').waitFor();
    await page.reload();
    assert.equal(await sore.getAttribute("aria-pressed"),"true");
    await sore.click();
    await page.locator('[data-action="muscle-soreness"][data-id="chest"][aria-pressed="false"]').waitFor();
    for (const [day,hours,energy] of [["2024-02-28","7","3"],["2024-02-29","8","4"]]) {
      await page.getByRole("button",{name:"Log recovery"}).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Date",{exact:true}).fill(day);
      await dialog.getByLabel("Sleep hours").fill(hours);
      await dialog.getByLabel("Sleep minutes").fill("30");
      await dialog.getByLabel("Energy").selectOption(energy);
      await dialog.getByLabel("Muscle soreness").selectOption("0");
      await dialog.getByRole("button",{name:"Save recovery"}).click();
      await dialog.waitFor({state:"hidden"});
    }
    await page.reload();
    await page.getByLabel("Date range").selectOption("all");
    const points = page.locator("#recovery-trends [data-chart-point]");
    assert.equal(await points.count(),2);
    assert.match(await points.last().getAttribute("aria-label"),/8\.5 h/);
    await page.getByRole("combobox",{name:/^Measure/}).selectOption("energy");
    assert.match(await points.last().getAttribute("aria-label"),/4 \/ 5/);
    await page.getByRole("button",{name:/Edit recovery for/}).first().click();
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.getByLabel("Muscle soreness").inputValue(),"0");
    await dialog.getByLabel("Energy").selectOption("");
    await dialog.getByRole("button",{name:"Save recovery"}).click();
    await dialog.waitFor({state:"hidden"});
    assert.equal(await points.count(),1);
    await assertLayout(page);
  } finally {
    await browser.close();
  }
});

test("mobile body measurements show dated trends and support edits", { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      timezoneId: "America/Denver", locale: "en-US" });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base);
    await page.getByLabel("Email").fill("lift-log-measurements-" + randomUUID() + "@example.test");
    await page.getByLabel("Password").fill("Workout-test-" + randomUUID());
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Progress", exact: true }).click();
    await page.getByRole("link", { name: "Body measurements" }).click();
    await page.getByRole("heading", { name: "Body measurements" }).waitFor();
    const log = async (day, weight, waist) => {
      await page.getByRole("button", { name: "Log measurement" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Date", { exact: true }).fill(day);
      await dialog.getByLabel("Body weight (lb)").fill(weight);
      await dialog.getByLabel("Waist (in)").fill(waist);
      await dialog.getByRole("button", { name: "Save measurement" }).click();
      await dialog.waitFor({ state: "hidden" });
    };
    const days = await page.evaluate(() => {
      const first = new Date();
      first.setDate(first.getDate() - 35);
      const second = new Date();
      return [first, second].map(day => [day.getFullYear(), day.getMonth() + 1, day.getDate()]
        .map(part => String(part).padStart(2, "0")).join("-"));
    });
    await log(days[0], "182.5", "34");
    await log(days[1], "180.25", "33.5");
    const chart = page.locator("#measurement-trends");
    await chart.getByText("−2.25 lb", { exact: true }).waitFor();
    assert.equal(await chart.locator("[data-chart-point]").count(), 2);
    await chart.getByRole("combobox", { name: /^Measure/ }).selectOption("waistIn");
    await chart.getByText("−0.5 in", { exact: true }).waitFor();
    await chart.getByLabel("Date range").selectOption("30");
    assert.equal(await chart.locator("[data-chart-point]").count(), 1);
    await chart.getByLabel("Date range").selectOption("90");
    await chart.locator("[data-chart-point]").first().focus();
    assert.match(await chart.locator("[data-chart-readout]").textContent(), /34 in/);
    await assertLayout(page);
    await screenshot(page, "mobile-body-measurements");

    await page.getByRole("button", { name: /Edit measurement for/ }).first().click();
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.getByLabel("Date", { exact: true }).inputValue(), days[1]);
    await dialog.getByLabel("Waist (in)").fill("33.25");
    await dialog.getByLabel("Left arm (in)").fill("12.5");
    await dialog.getByLabel("Height (in)",{exact:true}).fill("70");
    await dialog.getByLabel("Body fat (%)",{exact:true}).fill("20");
    await dialog.getByRole("button", { name: "Save measurement" }).click();
    await chart.getByText("−0.75 in", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("Left arm · 12.5 in", { exact: true }).waitFor();
    await page.getByText(/Fat-free mass index ·/).waitFor();
    await page.getByRole("button",{name:"Log blood oxygen"}).click();
    await dialog.getByLabel("Blood oxygen (%)").fill("98");
    await dialog.getByLabel("Pulse (bpm, optional)").fill("72");
    await dialog.getByRole("button",{name:"Save reading"}).click();
    await page.getByText("Blood oxygen · 98% SpO₂").waitFor();
    await page.getByRole("button",{name:"Log measurement"}).click();
    assert.equal(await dialog.getByLabel("Height (in)",{exact:true}).inputValue(),"70");
    await dialog.getByRole("button",{name:"Close dialog"}).click();
    assert.equal(await page.getByRole("button", { name: /Edit measurement for/ }).count(), 2);
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Settings" }).click();
    const endpoint = route => new URL("/api/v1/index.cfm?r=" + route, base).href;
    const headers = { "X-Training-Client": "1" };
    const readState = async () => (await context.request.get(endpoint("state"))).json();
    const exerciseId = (await readState()).exercises[0].id;
    const setStar = starred => context.request.put(endpoint("favorites"), { headers, data: { id: exerciseId, starred } });
    await setStar(true);
    const meal = await context.request.post(endpoint("nutrition-entries"), { headers, data: {
      name: "Breakfast", loggedOn: days[1], protein: 10, carbs: 20, fat: 3, eatenAt: "07:05"
    } });
    const mealId = (await meal.json()).id;
    const downloads = {};
    const manage = page.getByRole("button",{name:"Manage read-only connection"});
    await manage.click();
    assert.equal(await page.getByLabel("Server URL").inputValue(),new URL("/api/v1/mcp.cfm",base).href);
    await page.getByRole("button",{name:"Create token"}).click();
    assert.ok((await page.getByLabel("Read-only token",{exact:true}).inputValue()).startsWith("ll_read_"));
    await page.getByRole("button",{name:"Close dialog"}).click();
    await manage.click();
    await page.getByRole("button",{name:"Revoke access"}).click();
    await page.getByText("AI access revoked.").waitFor();
    for (const format of ["JSON","CSV"]) {
      const ready = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export " + format }).click();
      const download = await ready;
      downloads[format] = await readFile(await download.path(), "utf8");
    }
    assert.equal(JSON.parse(downloads.JSON).measurements.length, 2);
    assert.match(downloads.CSV, /"measurement"/);
    assert.deepEqual(JSON.parse(downloads.JSON).favoriteIds, [exerciseId]);
    assert.equal(JSON.parse(downloads.JSON).nutrition.entries[0].name, "Breakfast");
    assert.match(downloads.CSV, /"nutrition entry"/);
    assert.match(downloads.CSV, /"favorite"/);
    await setStar(false);
    await context.request.delete(endpoint("nutrition-entries&id=" + mealId), { headers });
    await page.goto(new URL("#measurements", base).href);
    page.once("dialog", confirmation => confirmation.accept());
    await page.getByRole("button", { name: /Edit measurement for/ }).last().click();
    await page.getByRole("button", { name: "Delete entry" }).click();
    await page.getByText("Measurement deleted.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /Edit measurement for/ }).count(), 1);
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Restore from JSON" }).click();
    await page.getByLabel("Train JSON backup").setInputFiles({
      name: "backup.json", mimeType: "application/json", buffer: Buffer.from(downloads.JSON)
    });
    await page.getByRole("button", { name: "Restore backup" }).click();
    await page.getByText("Backup restored. 3 records added.").waitFor();
    const restored = await readState();
    assert.deepEqual(restored.favoriteIds, [exerciseId]);
    assert.equal(restored.nutrition.entries[0].eatenAt, "07:05");
    await page.goto(new URL("#measurements", base).href);
    await chart.getByText("−2.25 lb", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("Home suggests the local weekday split and starts its saved exercises", async () => {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage({ timezoneId: "America/Denver", serviceWorkers: "block" });
    const exercises = ["Incline dumbbell press", "Goblet squat", "Hammer curl", "Plank", "Dead bug", "Split squat"].map((name, i) => ({
      id: i + 1, name, muscle: ["chest","legs","arms","core","core","legs"][i], available: true, tracking: "reps", measurement: "per_dumbbell"
    }));
    const routines = ["Thursday Upper Body", "Friday Lower Body"].map((name, i) => ({
      id: i + 10, weekdays: i ? [0] : [2, 4], name, category: i ? "lower" : "upper",
      exercises: [{ exerciseId: i + 1, sets: 3, repsMin: 8, repsMax: 12, restSeconds: 90 }]
    }));
    routines[0].exercises.push({...routines[0].exercises[0], exerciseId: 2});
    const earlier = { id: randomUUID(), status: "completed", title: "Morning press", finishedAt: Date.UTC(2026,10,26,15),
      volume: 0, exercises: [{ exerciseId: 1, name: exercises[0].name, measurement: "per_dumbbell", tracking: "reps",
        sets: Array.from({length:3}, (_, i) => ({kind:"working", side:"both", reps:8, weight:25, performedAt: Date.UTC(2026,10,26,15,i)})) }] };
    await page.route("**/index.cfm?r=state", route => route.fulfill({ json: {
      account: { id: 1, email: "home@example.test" }, settings: {}, exercises, routines,
      recommendations: {2:[{side:"both",load:30,value:11}],3:[{side:"both",load:15,value:14}]},
      workouts: [{...earlier, id:"legacy", startedAt:Date.UTC(2026,10,29,16), finishedAt:Date.UTC(2026,10,29,17),
        exercises:[{...earlier.exercises[0],sets:earlier.exercises[0].sets.map(set => ({...set,performedAt:undefined}))}]},
        {...earlier, id:"later", exercises:[{...earlier.exercises[0], sets:[
        {...earlier.exercises[0].sets[0], performedAt:Date.UTC(2026,10,27,1)},
        {...earlier.exercises[0].sets[0], performedAt:undefined}
      ]}]}, earlier], equipment: [], muscles: [], records: []
    } }));
    // 05:30 UTC is still the previous evening in Denver.
    for (const [utcDay, expected] of [[27, routines[0].name], [25, routines[0].name], [28, ""], [30, routines[1].name]]) {
      await page.clock.setFixedTime(new Date(Date.UTC(2026, 10, utcDay, 5, 30)));
      await page.goto(base);
      const hero = page.locator(".daily-menu");
      await hero.getByRole("heading", { name: expected || "Suggested exercises" }).waitFor();
      const timeline = page.getByRole("region", {name:"Today’s exercise timeline"});
      if (utcDay === 27) {
        await hero.getByRole("button", {name:/Incline dumbbell press.*Block complete/}).waitFor();
        const summaries = timeline.locator("summary");
        assert.equal(await summaries.count(), 2);
        assert.match(await summaries.first().innerText(), /8:00.*8:02.*3 sets/s);
        assert.match(await summaries.last().innerText(), /6:00.*1 set/s);
        await summaries.first().click();
        assert.equal(await timeline.locator("details[open] .block-sets li").count(), 3);
      } else if (utcDay === 30) {
        const row = timeline.locator("summary");
        assert.match(await row.innerText(), /Time not recorded.*Incline dumbbell press.*3 sets.*Outside Friday Lower Body/s);
        await row.click();
        assert.equal(await timeline.locator(".block-sets li").filter({hasText:"Time not recorded"}).count(), 3);
      } else {
        assert.equal(await timeline.locator("summary").count(), 0);
      }
      if (!expected) {
        assert.equal(await hero.locator(".daily-choice:visible").count(),3);
        assert.equal(await hero.locator(".other-exercises").getAttribute("open"),null);
        await hero.locator(".other-exercises summary").click();
        await hero.getByLabel("Find an exercise").fill("dead bug");
        assert.equal(await hero.locator(".other-exercises").getByRole("button").count(),1);
      }
      const extra = hero.getByRole("region", {name:"Outside today’s routine"});
      if (utcDay === 30) {
        const press = extra.getByRole("button", {name:/Incline dumbbell press.*Block complete/});
        await press.waitFor();
        assert.equal(await press.locator(".has-photo").count(), 1);
        assert.equal(await hero.locator('button[data-search-name="incline dumbbell press"]').count(), 1);
      } else {
        assert.equal(await extra.count(), 0);
      }
      if (utcDay === 25) await hero.getByRole("button", {name:/Incline dumbbell press.*3 sets/}).waitFor();
      assert.ok(await hero.locator("button.daily-choice").count());
    }
    await page.route("**/index.cfm?r=workout", r => r.fulfill({json:{version:1}}));
    const home = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link",{name: "Exercise"});
    const setForm = page.locator('form[data-form="set"]').last();
    await page.locator(".suggestion-card .daily-choice").filter({hasText:"Goblet squat"}).getByText("Next set · 11 reps at 30 lb each",{exact:true}).waitFor();
    await page.locator(".suggestion-card .daily-choice").filter({hasText:"Goblet squat"}).click();
    assert.equal(await setForm.locator('[name="weight"]').inputValue(),"30");
    assert.equal(await setForm.locator('[name="reps"]').inputValue(),"11");
    await home.click();
    await page.getByText("Choose another exercise",{exact:true}).click();
    await page.locator(".other-exercises .daily-choice").filter({hasText:"Hammer curl"}).getByText("Next set · 14 reps at 15 lb each",{exact:true}).waitFor();
    await page.locator(".other-exercises .daily-choice").filter({hasText:"Hammer curl"}).click();
    assert.equal(await setForm.locator('[name="weight"]').inputValue(),"15");
    assert.equal(await setForm.locator('[name="reps"]').inputValue(),"14");
    await home.click();
    await page.route("**/index.cfm?r=cancel-session", r => r.fulfill({json:{ok:true}}));
    await page.getByRole("button",{name:"Cancel session",exact:true}).click();
    await page.getByRole("button",{name:"Cancel session",exact:true}).waitFor({state:"hidden"});
    await page.getByRole("button", {name:"Swap Goblet squat",exact:true}).click();
    await page.getByRole("dialog").getByRole("button",{name:"Split squat",exact:true}).click();
    await page.reload();
    const swapped = page.locator(".suggestion-card .daily-choice").filter({hasText:"Split squat"});
    await swapped.waitFor();
    assert.match(await swapped.innerText(),/Today in place of Goblet squat/);
    await page.clock.setFixedTime(new Date(Date.UTC(2026,11,7,5,30)));
    await page.reload();
    await page.locator(".suggestion-card .daily-choice").filter({hasText:"Goblet squat"}).waitFor();
    await page.getByRole("button", {name:"Swap Goblet squat",exact:true}).click();
    await page.getByRole("dialog").getByRole("button",{name:"Split squat",exact:true}).click();
    await page.getByRole("button",{name:"Swap Split squat",exact:true}).click();
    const restore = page.getByRole("dialog").getByRole("button",{name:/Restore original.*Goblet squat/});
    assert.equal(await restore.locator(".has-photo").count(),1);
    await restore.click();
    await page.reload();
    await page.locator(".suggestion-card .daily-choice").filter({hasText:"Goblet squat"}).waitFor();
    await page.getByRole("button",{name:"Swap Goblet squat",exact:true}).click();
    await page.getByRole("dialog").getByRole("button",{name:"Split squat",exact:true}).click();
    await swapped.click();
    await page.getByRole("heading", { name: "Split squat" }).waitFor();
    assert.equal(await page.getByLabel("Workout name").inputValue(), "Split squat");
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Exercise" }).click();
    await page.locator(".daily-menu").getByRole("link", { name: "Resume session" }).waitFor();
  } finally {
    await browser.close();
  }
});

test("paused routine shows remaining working sets and resumes the chosen exercise", async () => {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage({ viewport: {width: 390, height: 844}, serviceWorkers: "block" });
    const press = {id: 1, name: "Press", available: true, tracking: "reps", measurement: "total"};
    const row = {...press, id: 2, name: "Row", unilateral: true};
    const set = {kind: "working", weight: 25, reps: 8, side: "both"};
    const workout = {id: randomUUID(), version: 1, status: "paused", title: "Upper body", startedAt: Date.now(), exercises:
      [press, row].map(exercise => ({...exercise, id: randomUUID(), exerciseId: exercise.id, plan: {sets: 2},
        sets: exercise === press ? [set, set] : [{...set, side: "left"}, {...set, side: "right", kind: "warmup"}]}))};
    await page.route("**/index.cfm?r=state", route => route.fulfill({ json: {
      account: {id: 1, email: "resume@example.test"}, settings: {}, workouts: [workout], exercises: [press,row],
      routines: [], equipment: [], muscles: [], records: []
    }}));
    await page.route("**/index.cfm?r=estimate", route => route.fulfill({json:{}}));
    await page.route("**/index.cfm?r=workout", route => {
      const saved = route.request().postDataJSON();
      workout.status = saved.status;
      workout.version++;
      for (const entry of saved.exercises) workout.exercises.find(item => item.id === entry.id).sets = entry.sets;
      return route.fulfill({json:{version:workout.version}});
    });
    await page.goto(new URL("#workout", base).href);
    await page.getByText("1 of 2 planned exercises complete · 3 working sets left").waitFor();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", {name: "Exercise"}).click();
    await page.getByRole("heading", {name: "Exercise",exact:true}).waitFor();
    await page.getByText("Workout paused", {exact:true}).waitFor();
    const picker = page.getByRole("region", {name: "Resume with an exercise"});
    await picker.getByRole("heading", {name:"Upper body"}).waitFor();
    await picker.getByText("1 of 2 planned exercises complete · 3 working sets left").waitFor();
    await picker.getByRole("button", {name: /Press Complete.*Next set/s}).waitFor();
    await picker.getByRole("button", {name: /Row Remaining: left 1 · right 2/}).click();
    await page.getByRole("heading", {name:"Log sets"}).waitFor();
    assert.equal(new URL(page.url()).hash, "#workout");
    const editor = page.getByRole("form", {name:"Row"});
    assert.equal(await editor.evaluate(el => el === document.activeElement), true);
    await editor.getByLabel("Side").selectOption("right");
    await editor.getByRole("button", {name:"Log set"}).click();
    await page.getByText("1 of 2 planned exercises complete · 2 working sets left").waitFor();
    await page.reload();
    await page.getByRole("button", {name:/Row Remaining: left 1 · right 1/}).waitFor();
    await assertLayout(page);
  } finally {
    await browser.close();
  }
});

test("edit an untimed set from Home and correct its time after timeline sorting", async () => {
  const browser = await chromium.launch({channel});
  try {
    const context = await browser.newContext({timezoneId:"UTC", locale:"en-US"});
    const url = r => new URL("/api/v1/index.cfm?r=" + r, base).href;
    const headers = {"X-Training-Client":"1"};
    assert.equal((await context.request.post(url("register"), {headers, data:{
      email:randomUUID()+"@example.test", password:"Workout-"+randomUUID()
    }})).status(),200);
    const state = async () => (await context.request.get(url("state"))).json();
    const exercise = (await state()).exercises.find(e => e.name === "Incline dumbbell press");
    const now = Date.now();
    const set = {kind:"working",side:"both",weight:25,reps:8};
    const workout = {id:randomUUID(),version:0,status:"completed",title:"Press",startedAt:now,finishedAt:now,notes:"",
      exercises:[{id:randomUUID(),exerciseId:exercise.id,sets:[set,{...set,reps:10},set]}]};
    assert.equal((await context.request.put(url("workout"),{headers,data:workout})).status(),200);
    const page = await context.newPage();
    await page.goto(base);
    const timeline = page.getByRole("region",{name:"Today’s exercise timeline"});
    await timeline.locator("summary").click();
    for (const [label,time] of [["Time not recorded","08:12"],["8:12 AM","09:15"]]) {
      const button = timeline.locator('button[data-index="1"]');
      assert.equal(await button.textContent(),label);
      await button.click();
      await page.getByLabel("Time performed").fill(time);
      const synced = page.waitForResponse(response => response.url() === url("workout") && response.request().method() === "PUT" && response.ok());
      await page.getByRole("button",{name:"Save time"}).click();
      await synced;
      await page.reload();
      await timeline.locator("summary").click();
    }
    const sets = (await state()).workouts[0].exercises[0].sets;
    assert.deepEqual(sets.map(s => s.reps),[8,10,8]);
    assert.equal(sets[0].performedAt,undefined);
    assert.equal(new Date(sets[1].performedAt).toISOString().slice(11,16),"09:15");
    assert.equal(sets[2].performedAt,undefined);
    const remove = timeline.getByRole("button",{name:"Delete set",exact:true}).first();
    page.once("dialog",dialog => dialog.dismiss());
    await remove.click();
    assert.equal((await state()).workouts[0].exercises[0].sets.length,3);
    page.once("dialog",dialog => dialog.accept());
    const deleted = page.waitForResponse(r => r.url() === url("remove-logged"));
    await remove.click();
    assert.equal((await deleted).status(),200);
    assert.deepEqual((await state()).workouts[0].exercises[0].sets.map(s=>s.reps),[8,8]);
    await page.goto(base+"#history/"+workout.id);
    page.once("dialog",dialog => dialog.accept());
    const removed = page.waitForResponse(r => r.url() === url("remove-logged"));
    await page.getByRole("button",{name:"Delete logged exercise"}).click();
    assert.equal((await removed).status(),200);
    assert.equal((await state()).workouts.length,0);
  } finally { await browser.close(); }
});

test("cancel empty and logged sessions from Home", async () => {
  const browser = await chromium.launch({channel});
  try {
    const context = await browser.newContext();
    const url = r => new URL("/api/v1/index.cfm?r="+r,base).href;
    const headers = {"X-Training-Client":"1"};
    assert.equal((await context.request.post(url("register"),{headers,data:{
      email:randomUUID()+"@example.test",password:"Workout-"+randomUUID()
    }})).status(),200);
    const state = async () => (await context.request.get(url("state"))).json();
    const exerciseId = (await state()).exercises.find(item => item.name === "Incline dumbbell press").id;
    const now = Date.now();
    const set = {weight:25,reps:8,kind:"working",side:"both"};
    const page = await context.newPage();
    for (const logged of [false,true]) {
      const session = {id:randomUUID(),version:0,status:logged?"paused":"active",title:"Press",startedAt:now,
        exercises:[{id:randomUUID(),exerciseId,sets:logged?[set,set]:[]}]};
      assert.equal((await context.request.put(url("workout"),{headers,data:session})).status(),200);
      await page.goto(base);
      await page.reload();
      const button = page.getByRole("button",{name:"Cancel session",exact:true});
      if (logged) {
        page.once("dialog",async dialog => {assert.match(dialog.message(),/2 logged sets/);await dialog.dismiss();});
        await button.click();
        assert.equal((await state()).workouts[0].exercises[0].sets.length,2);
        page.once("dialog",dialog => dialog.accept());
      }
      const canceled = page.waitForResponse(r=>r.url()===url("cancel-session"));
      await button.click();
      assert.equal((await canceled).status(),200);
      await button.waitFor({state:"hidden"});
      await page.reload();
      assert.equal((await state()).workouts.length,0);
      assert.equal(await button.count(),0);
    }
  } finally {await browser.close();}
});

test("open-day cards weigh muscle history and the next two scheduled days", async () => {
  const browser = await chromium.launch({channel});
  try {
    const page = await browser.newPage({timezoneId:"America/Denver",locale:"en-US",serviceWorkers:"block"});
    const sunday = Date.UTC(2026,10,29,19);
    await page.clock.setFixedTime(new Date(sunday));
    const exercises = [["Row","back"],["Press","chest"],["Squat","legs"],["Curl","arms"],["Crunch","core"],["Fly","chest"],["Lunge","legs"],["Calf raise","legs"]]
      .map(([name,muscle],i) => ({id:i+1,name,muscle,available:true,tracking:"reps",measurement:"total"}));
    const workouts = [6,1,7,5,undefined,undefined].flatMap((ago,i) => {
      if (ago === undefined) return [];
      const time = sunday - ago * 86400000;
      return [{id:randomUUID(),title:"Session",status:"completed",startedAt:time,finishedAt:time,volume:50,
        exercises:[{...exercises[i],exerciseId:i+1,sets:[{kind:"working",reps:5,weight:10}]}]}];
    });
    workouts.push({...workouts[0],id:randomUUID(),exercises:[{...exercises[6],exerciseId:7,
      sets:[{kind:"warmup",side:"both",weight:15,reps:12,performedAt:sunday-86400000}]}]});
    for (const daysAgo of [29, 30]) {
      const time = sunday - daysAgo * 86400000;
      workouts.push({...workouts[0], id:randomUUID(), startedAt:time, finishedAt:time, exercises:[]});
    }
    const routine = {name:"Leg day",weekdays:[1,4],exercises:[{exerciseId:3}]};
    const state = {account:{id:1,email:"rank@example.test"},settings:{},workouts,exercises,routines:[routine],records:[],muscles:[],equipment:[]};
    state.recommendations = {7:[{side:"both",reason:"build",value:13,load:15}],
      8:[{side:"both",reason:"baseline",load:10}]};
    await page.route("**/index.cfm?r=state",r=>r.fulfill({json:state}));
    await page.goto(base);
    const cards = page.locator(".daily-menu > .daily-grid .daily-choice");
    await cards.first().waitFor();
    assert.deepEqual(await cards.locator("b").allTextContents(),["Row","Curl","Crunch"]);
    const context = page.locator(".daily-menu > .daily-grid .exercise-context");
    assert.equal(await context.first().getAttribute("open"),null);
    const sections = await page.locator(".content > section, .home-summary > section").evaluateAll(items => items.map(item => item.getAttribute("aria-label") || item.querySelector("h2")?.textContent));
    assert.deepEqual(sections.slice(0,5),["Suggested exercises","Today’s exercise timeline","Training summary","Progress","Recent activity"]);
    assert.ok(await cards.first().evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    const metrics = page.locator('[aria-labelledby="home-training"] .summary-metrics');
    assert.deepEqual(await metrics.locator("dt").allTextContents(),
      ["Workouts past 7 days","Workouts past 30 days","Volume past 7 days"]);
    assert.deepEqual(await metrics.locator("dd").allTextContents(),["4","6","200 lb"]);
    const activity = page.locator(".recent-activity");
    const rows = activity.locator(".data-row:visible");
    assert.equal(await rows.count(),1);
    assert.equal(await rows.first().getAttribute("href"),"#history/"+workouts.toSorted((a,b)=>b.finishedAt-a.finishedAt)[0].id);
    await activity.getByRole("button",{name:"See more"}).click();
    assert.equal(await rows.count(),3);
    await activity.getByRole("button",{name:"See less"}).click();
    assert.equal(await rows.count(),1);
    await context.first().locator("summary").click();
    await context.last().locator("summary").click();
    assert.match(await context.first().innerText(),/Last logged.*Nov 23, 2026/);
    assert.match(await context.last().innerText(),/Never logged/);
    assert.match(await context.first().innerText(),/back · Last trained 6 days ago/);
    assert.match(await context.first().innerText(),/Tomorrow · Leg day works other groups/);
    assert.match(await context.last().innerText(),/core · No working sets logged/);
    routine.weekdays = [4];
    await page.reload();
    await cards.first().waitFor();
    await context.first().locator("summary").click();
    assert.deepEqual(await cards.locator("b").allTextContents(),["Squat","Row","Curl"]);
    assert.match(await context.first().innerText(),/Thursday · Leg day also trains this group/);
    routine.weekdays = [];
    await page.reload();
    await cards.first().waitFor();
    await context.first().locator("summary").click();
    assert.match(await context.first().innerText(),/No upcoming routine scheduled/);
    assert.equal(await page.getByRole("button",{name:"Swap Row",exact:true}).isDisabled(),true);
    await page.getByRole("button",{name:"Swap Squat",exact:true}).click();
    const chooser = page.getByRole("dialog");
    const unused = chooser.getByRole("button",{name:"Calf raise",exact:true});
    await unused.waitFor();
    assert.match(await unused.innerText(),/Never logged/);
    assert.match(await unused.innerText(),/Next set · Establish a baseline at 10 lb total/);
    const logged = chooser.getByRole("button",{name:"Lunge",exact:true});
    assert.match(await logged.innerText(),/Nov 28, 2026/);
    assert.match(await logged.innerText(),/15 lb × 12 reps · Warm-up/);
    assert.match(await logged.innerText(),/Next set · 13 reps at 15 lb total/);
    await chooser.getByRole("button",{name:"Close dialog"}).click();
    assert.deepEqual(await cards.locator("b").allTextContents(),["Squat","Row","Curl"]);
    await page.getByRole("button",{name:"Swap Squat",exact:true}).click();
    await chooser.getByRole("button",{name:"Lunge",exact:true}).click();
    assert.deepEqual(await cards.locator("b").allTextContents(),["Lunge","Row","Curl"]);
    await page.reload();
    await cards.first().waitFor();
    assert.deepEqual(await cards.locator("b").allTextContents(),["Lunge","Row","Curl"]);
    await page.route("**/index.cfm?r=estimate", r => r.fulfill({json:{volume:50}}));
    await page.route("**/index.cfm?r=workout", r => r.fulfill({json:{version:1}}));
    await cards.first().click();
    const form = page.locator('form[data-form="set"]');
    assert.equal(await form.locator('[name="weight"]').inputValue(),"15");
    assert.equal(await form.locator('[name="reps"]').inputValue(),"13");
    await form.locator('[name="weight"]').fill("10");
    await form.locator('[name="reps"]').fill("11");
    const preview = page.waitForRequest(req => req.url().includes("r=estimate") && req.method() === "POST");
    await page.getByRole("button",{name:"Log set",exact:true}).click();
    const loggedSet = (await preview).postDataJSON().set;
    assert.equal(loggedSet.weight,10);
    assert.equal(loggedSet.reps,11);
    await page.getByRole("button",{name:"Add set",exact:true}).waitFor();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link",{name: "Exercise"}).click();
    await cards.first().waitFor();
    assert.deepEqual(await cards.locator("b").allTextContents(),["Row","Curl","Crunch"]);
    await page.getByRole("region",{name:"Today’s exercise timeline"}).getByText("Lunge",{exact:true}).waitFor();
  } finally {await browser.close();}
});

test("Home rotates around recent sessions and primary or secondary soreness", async () => {
  const browser = await chromium.launch({channel});
  try {
    const page = await browser.newPage();
    const now = Date.UTC(2026,10,29,19);
    await page.clock.setFixedTime(new Date(now));
    const exercises = [["Press","chest",["arms"]],["Row","back",[]],["Squat","legs",[]],["Curl","arms",[]]]
      .map(([name,muscle,secondary],i) => ({id:i+1,name,muscle,secondary,available:true}));
    const state = {account:{id:1,email:"rotation@example.test"},settings:{age:67},workouts:[],exercises,routines:[],
      records:[],muscles:[],equipment:[],recoveryRotation:{hours:72,preferOtherUntil:{back:now+3600000}},
      muscleSoreness:[{muscle:"arms",loggedOn:"2026-11-29"},{muscle:"legs",loggedOn:"2026-11-28"}]};
    await page.route("**/index.cfm?r=state",r=>r.fulfill({json:state}));
    await page.goto(base);
    const picks = page.locator(".daily-menu > .daily-grid .daily-choice b");
    await picks.first().waitFor();
    assert.deepEqual(await picks.allTextContents(),["Squat"]);
    state.routines = [{id:1,name:"Upper",weekdays:[0],exercises:[{exerciseId:1},{exerciseId:2}]}];
    await page.reload();
    await page.getByRole("heading",{name:"Suggested instead"}).waitFor();
    assert.deepEqual(await picks.allTextContents(),["Squat"]);
    state.muscleSoreness.push({muscle:"legs",loggedOn:"2026-11-29"});
    await page.reload();
    await page.getByText(/Consider a rest day/).waitFor();
    state.recoveryRotation.preferOtherUntil.back = now;
    await page.reload();
    await picks.first().waitFor();
    assert.deepEqual(await picks.allTextContents(),["Row"]);
  } finally { await browser.close(); }
});

test("exercise training groups combine with existing filters and open a form guide", async () => {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(base);
    await page.getByLabel("Email").fill("lift-log-guides-" + randomUUID() + "@example.test");
    await page.getByLabel("Password").fill("Workout-test-" + randomUUID());
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByRole("heading", { name: "Exercise", exact: true }).waitFor();
    await page.goto(new URL("#exercises", base).href);
    const group = page.getByLabel("Training group");
    const rows = page.locator("#exercise-results a");
    for (const [name, file, guide, url] of [
      ["Dumbbell bench press", "dumbbell-bench-press-v1", "ExRx.net form guide", "https://exrx.net/WeightExercises/PectoralSternal/DBBenchPress"],
      ["Standing dumbbell curl", "standing-dumbbell-curl-v1", "Muscle & Strength form guide", "https://www.muscleandstrength.com/exercises/standing-dumbbell-curl.html"],
      ["Hammer curl", "hammer-curl-v4", "ExRx.net form guide", "https://exrx.net/WeightExercises/Brachioradialis/DBHammerCurl"]
    ]) {
      await rows.filter({ hasText: name }).click();
      const video = page.getByLabel(name + " demonstration");
      await video.waitFor();
      assert.equal(await video.getAttribute("src"), "./videos/" + file + ".mp4");
      assert.equal(await page.getByRole("link", { name: guide }).getAttribute("href"), url);
      await assertLayout(page);
      await video.evaluate(async player => {
        await player.play();
        player.currentTime = 5;
      });
      await page.waitForFunction(() => {
        const player = document.querySelector("video");
        return player && !player.seeking && player.currentTime > 5 && player.videoWidth === 1080;
      }, null, { timeout: 10000 });
      await page.goBack();
    }
    await rows.filter({ hasText: "Incline dumbbell press" }).click();
    await page.getByRole("heading", { name: "Exercise details" }).waitFor();
    assert.equal(await page.locator("video").count(), 0);
    await page.goBack();
    await rows.filter({hasText:"Dumbbell Decline Bench Press"}).click();
    await page.getByRole("heading", { name: "Exercise details" }).waitFor();
    assert.equal(await page.locator("video").count(), 0);
    assert.equal(await page.getByRole("link",{name:"ExRx.net form guide"}).getAttribute("href"),
      "https://exrx.net/WeightExercises/PectoralSternal/DBDeclineBenchPress");
    await page.goBack();
    for (const [value, count] of [["upper", 25], ["legs", 8], ["core", 7], ["push", 15], ["pull", 10]]) {
      await group.selectOption(value);
      assert.equal(await rows.count(), count);
    }
    await page.getByLabel("Muscle group", { exact: true }).selectOption("shoulders");
    await page.getByLabel("Equipment availability").selectOption("available");
    await page.getByLabel("Search exercises").fill("reverse fly");
    assert.equal(await rows.count(), 1);
    await assertLayout(page);
    await rows.first().click();
    assert.equal(await page.getByRole("link", { name: "ExRx.net form guide" }).getAttribute("href"),
      "https://exrx.net/WeightExercises/DeltoidPosterior/DBRearLateralRaise");
    assert.equal(await page.getByRole("link", { name: "Muscle & Strength form guide" }).getAttribute("href"),
      "https://www.muscleandstrength.com/exercises/bent-over-dumbbell-reverse-fly.html");
  } finally {
    await browser.close();
  }
});

test("exercise stars sync across two browsers, including offline edits and an older device import", async () => {
  const browser = await chromium.launch({ channel });
  try {
    const desktop = await browser.newContext();
    const phone = await browser.newContext({viewport:{width:390,height:844},isMobile:true});
    const credentials = {email:"stars-" + randomUUID() + "@example.test",password:"Test-" + randomUUID()};
    const url = new URL("/api/v1/index.cfm",base);
    for (const [device,route] of [[desktop,"register"],[phone,"login"]]) {
      const response = await device.request.post(url + "?r=" + route,{headers:{"X-Training-Client":"1"},data:credentials});
      assert.equal(response.status(),200);
    }
    const page = await desktop.newPage();
    const mobile = await phone.newPage();
    const {account,exercises} = await (await desktop.request.get(url + "?r=state")).json();
    const press = exercises.find(item => item.name === "Dumbbell floor press");
    const legacyKey = "lift-log-favorites-" + account.id;
    const oldStar = JSON.stringify(["exercise-" + press.id]);
    await page.goto(base);
    await page.evaluate(([key,value])=>localStorage.setItem(key,value),[legacyKey,oldStar]);
    await page.reload();
    async function ids() {
      return (await (await phone.request.get(url + "?r=favorites")).json()).favoriteIds;
    }
    await assertEventually(async()=> (await ids()).includes(press.id));
    await mobile.goto(new URL("#routines",base).href);
    await mobile.getByRole("link",{name:"View Push exercises"}).click();
    await mobile.waitForURL("**/#routines/push");
    const button = mobile.getByRole("button",{name:"Favorite Dumbbell floor press",exact:true});
    assert.equal(await button.getAttribute("aria-pressed"),"true");
    await phone.setOffline(true);
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"),"false");
    await phone.setOffline(false);
    await assertEventually(async()=> !(await ids()).includes(press.id));
    await page.evaluate(([key,value])=>localStorage.setItem(key,value),[legacyKey,oldStar]);
    await page.reload();
    await page.waitForFunction(key=>localStorage.getItem(key)===null,legacyKey);
    assert.deepEqual(await ids(),[]);
    await button.click();
    await assertEventually(async()=> (await ids()).includes(press.id));
    await page.goto(new URL("#routines",base).href);
    await page.reload();
    await page.getByRole("link",{name:"View Push exercises"}).click();
    await page.reload();
    assert.equal(await page.getByRole("button",{name:"Favorite Dumbbell floor press",exact:true}).getAttribute("aria-pressed"),"true");
    await page.getByRole("link",{name:"All routines"}).click();
    const push = page.getByRole("link",{name:"View Push exercises"});
    await push.getByText(/1 favorite$/).waitFor();
    await push.click();
    const second = page.locator(".routine-detail li").filter({hasNotText:"unavailable"})
      .getByRole("button",{pressed:false}).first();
    const secondName = (await second.getAttribute("aria-label")).slice("Favorite ".length);
    await second.click();
    await page.getByRole("link",{name:"All routines"}).click();
    await push.getByText(/2 favorites$/).waitFor();
    assert.deepEqual((await (await desktop.request.get(url + "?r=state")).json()).routines,[]);
    await page.getByRole("link",{name: "Exercise",exact:true}).click();
    const suggested = page.locator(".suggestion-card .daily-choice");
    const star = name => page.getByRole("button",{name:"Favorite " + name,exact:true});
    for (const name of [press.name, secondName]) {
      assert.equal(await star(name).getAttribute("aria-pressed"),"true");
    }
    const third = suggested.filter({hasNotText:press.name}).filter({hasNotText:secondName}).first();
    const thirdName = await third.locator("b").innerText();
    const thirdId = Number(await third.getAttribute("data-id"));
    assert.equal(await star(thirdName).getAttribute("aria-pressed"),"false");
    await star(thirdName).click();
    assert.equal(await star(thirdName).getAttribute("aria-pressed"),"true");
    await assertEventually(async()=> (await ids()).includes(thirdId));
    await star(thirdName).click();
    await assertEventually(async()=> !(await ids()).includes(thirdId));
    assert.equal(await star(thirdName).getAttribute("aria-pressed"),"false");
    const homeUndo = page.getByRole("button",{name:"Undo removal of " + thirdName,exact:true});
    await homeUndo.click();
    assert.equal(await star(thirdName).getAttribute("aria-pressed"),"true");
    await assertEventually(async()=> (await ids()).includes(thirdId));
    assert.equal(await homeUndo.count(),0);
    await star(thirdName).click();
    const seeAll = page.getByRole("button",{name:"See all favorites",exact:true});
    await seeAll.click();
    const favoritesDialog = page.getByRole("dialog",{name:"All favorites"});
    assert.equal(await favoritesDialog.locator(".daily-choice").count(),2);
    await favoritesDialog.getByRole("button",{name:"Close dialog"}).click();
    await page.goto(new URL("#routines/push",base).href);
    for (let i = 0; i < 2; i++) {
      await page.locator(".routine-detail li").filter({hasNotText:"unavailable"}).getByRole("button",{pressed:false}).first().click();
    }
    await page.getByRole("link",{name: "Exercise",exact:true}).click();
    const today = await suggested.locator("b").allTextContents();
    assert.equal(today.length,3);
    await seeAll.click();
    const names = await favoritesDialog.locator("b").allTextContents();
    assert.equal(names.length,4);
    const outside = names.find(name => !today.includes(name));
    assert.ok(outside);
    const removed = exercises.find(item => item.name === names.find(name => name !== outside));
    await favoritesDialog.getByRole("button",{name:"Unstar " + removed.name,exact:true}).click();
    assert.equal(await favoritesDialog.getByText(removed.name,{exact:true}).count(),0);
    await assertEventually(async()=> !(await ids()).includes(removed.id));
    const undo = favoritesDialog.getByRole("button",{name:"Undo removal of " + removed.name,exact:true});
    await undo.click();
    await favoritesDialog.getByRole("button",{name:"Unstar " + removed.name,exact:true}).waitFor();
    assert.equal(await undo.count(),0);
    await assertEventually(async()=> (await ids()).includes(removed.id));
    await favoritesDialog.getByText(outside,{exact:true}).click();
    await page.locator(".workout-card").getByRole("heading",{name:outside,exact:true}).waitFor();
  } finally { await browser.close(); }
});

test("mobile nutrition diary logs recipe portions and manual macros", { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true});
    page.setDefaultTimeout(10000);
    await page.goto(base);
    await page.getByLabel("Email").fill("nutrition-" + randomUUID() + "@example.test");
    await page.getByLabel("Password").fill("Nutrition-" + randomUUID());
    await page.getByRole("button",{name:"Create account",exact:true}).click();
    await page.getByRole("link",{name:"Nutrition",exact:true}).click();
    const click = name => page.getByRole("button",{name,exact:true}).click();
    const fill = (label,value) => page.getByLabel(label,{exact:true}).fill(value);
    await page.evaluate(()=>{
      window.SpeechRecognition=class {
        start(){queueMicrotask(()=>{this.onresult({results:[[{transcript:"A caramel macchiato and a bacon gouda sandwich at Starbucks"}]]});this.onend();});}
        abort(){}
      };
    });
    await page.getByRole("link",{name: "Nutrition",exact:true}).click();
    await click("Speak a meal");
    await page.getByText(/What size was the caramel macchiato/).waitFor();
    await fill("What did you have?","A hot grande caramel macchiato and a bacon gouda sandwich at Starbucks");
    await fill("Date","2024-07-12");
    await click("Save and look up");
    const pixels=await page.evaluate(()=>document.createElement("canvas").toDataURL("image/jpeg").split(",")[1]);
    await page.getByRole("button",{name:"Log this meal"}).waitFor();
    for (const label of ["Package cover","Nutrition label and ingredients"]) {
      await page.getByLabel("Photo description").selectOption(label);
      await page.getByLabel("Add a photo").setInputFiles({name:"product.jpg",mimeType:"image/jpeg",buffer:Buffer.from(pixels,"base64")});
      await page.getByRole("img",{name:label,exact:true}).waitFor();
    }
    assert.ok(await page.getByRole("button",{name:"Log this meal"}).isDisabled());
    const photoFixture=process.env.TRAIN_PHOTO_FIXTURE==="1";
    if (photoFixture) {
      await fill("What did you have?","I ate 150 g of rice and a bacon gouda sandwich at Starbucks");
    } else {
      await click("Remove photo 2");
      await click("Remove photo 1");
    }
    await click("Save and look up");
    if (photoFixture) {
      await page.getByText("Nutrition label · photo 2",{exact:true}).click();
      await page.getByText("Portion eaten: 150 g. Label values apply to 100 g.").waitFor();
    }
    await click("Log this meal");
    await page.getByRole("dialog").waitFor({state:"hidden"});
    await page.waitForURL("**/#nutrition/2024-07-12");
    await page.getByRole("link",{name:"Next day",exact:true}).click();
    const quick=page.getByRole("heading",{name:"Quick log"}).locator("..");
    await quick.getByRole("button",{name:"Log for this day"}).first().click();
    await quick.getByText("Logged for this day",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Diary date, July 13, 2024"}).click();
    const calendar=page.getByRole("dialog",{name:"Nutrition calendar"});
    await calendar.getByRole("button",{name:"July 12, 2024, has entries",exact:true}).waitFor();
    assert.ok(await calendar.getByRole("button",{name:"July 13, 2024, has entries",exact:true}).getAttribute("data-logged")!==null);
    await calendar.getByRole("button",{name:"July 14, 2024",exact:true}).waitFor();
    await calendar.getByRole("button",{name:"Next month"}).click();
    await calendar.getByText("August 2024",{exact:true}).waitFor();
    await calendar.getByRole("button",{name:"Previous month"}).click();
    await calendar.getByRole("button",{name:"July 13, 2024, has entries",exact:true}).click();
    await calendar.waitFor({state:"hidden"});
    await page.getByRole("link",{name:"Previous day",exact:true}).click();
    await page.waitForURL("**/#nutrition/2024-07-12");
    await page.getByRole("button",{name:"View meal note"}).first().click();
    await page.getByRole("dialog").waitFor();
    assert.equal(await page.locator("[data-spoken-gallery] figure").count(),photoFixture ? 2 : 0);
    await page.getByRole("dialog").getByText(photoFixture ? "I ate 150 g of rice and a bacon gouda sandwich at Starbucks" : "A hot grande caramel macchiato and a bacon gouda sandwich at Starbucks").waitFor();
    await page.reload();
    await page.getByRole("link",{name:"Nutrition",exact:true}).click();
    await click("Scan meal photo");
    const photo = await page.evaluate(()=>document.createElement("canvas").toDataURL("image/jpeg").split(",")[1]);
    await page.getByLabel("Meal photo",{exact:true}).setInputFiles({name:"meal.jpg",mimeType:"image/jpeg",buffer:Buffer.from(photo,"base64")});
    await fill("Time eaten","07:35");
    await click("Save photo for later");
    await click("Review");
    await fill("Search USDA foods","banana");
    const match = page.getByLabel("Confirm food or recipe");
    const ref = await match.locator('option[value^="fdc-"]').first().getAttribute("value");
    await match.selectOption(ref);
    await fill("Amount eaten","110");
    await click("Save draft");
    await page.getByRole("button",{name:"Review",exact:true}).waitFor();
    await page.reload();
    await click("Review");
    assert.equal(await page.getByLabel("Amount eaten").inputValue(),"110");
    assert.equal(await match.inputValue(),ref);
    assert.equal(await page.getByLabel("Time eaten").inputValue(),"07:35");
    await click("Log confirmed meal");
    await page.getByText(/110 g weighed/).waitFor();
    page.once("dialog",dialog=>dialog.accept());
    const weighedEntry = page.locator(".data-row").filter({hasText:"110 g weighed"});
    assert.equal(await weighedEntry.locator("time").getAttribute("datetime"),"07:35");
    await weighedEntry.getByRole("button",{name:"Delete"}).click();
    await weighedEntry.waitFor({state:"detached"});
    await click("Add food");
    await fill("Food name","Yogurt");
    await fill("Serving size","100 g");
    await fill("Protein (g)","8");
    await fill("Carbs (g)","4");
    await fill("Fat (g)","0");
    await click("Save food");
    await click("Create recipe");
    await fill("Recipe name","Yogurt bowl");
    await fill("Portions in the whole recipe","2");
    await page.locator("[data-ingredient] select").selectOption({label:"Yogurt (100 g)"});
    await fill("Food servings","3");
    await click("Save recipe");
    await page.locator(".data-row").filter({hasText:"Yogurt bowl"}).getByRole("button",{name:"Log",exact:true}).click();
    await fill("Servings eaten","0.5");
    await click("Log entry");
    await page.getByText("0.5 servings · 6 g protein · 3 g carbs · 0 g fat").waitFor();
    await click("Log macros");
    await fill("Meal or food name","Snack");
    await fill("Protein (g)","2");
    await fill("Carbs (g)","5");
    await fill("Fat (g)","1");
    await click("Log entry");
    await page.getByText("Snack",{exact:true}).waitFor();
    await page.reload();
    await page.getByText("Snack",{exact:true}).waitFor();
    assert.deepEqual(await page.locator(".measurement-stats dd").allTextContents(),["8 g","8 g","1 g"]);
    await page.getByRole("link",{name: "Exercise",exact:true}).click();
    await page.locator("#home-training").waitFor();
    assert.equal(await page.locator(".energy-cards, #home-nutrition, .nutrition-actions").count(), 0);
    await page.getByRole("link",{name:"Nutrition",exact:true}).click();
    await page.getByRole("link",{name:/Today.s calories/}).click();
    await page.locator(".energy-cards section").filter({has:page.getByRole("heading",{name:"Calories in"})}).getByText("73 kcal").waitFor();
    await page.getByRole("link",{name:"Today's diary"}).click();
    await page.getByRole("heading",{name:"Daily totals"}).waitFor();
    await page.getByRole("link",{name:"Settings",exact:true}).click();
    await page.getByLabel("Non-workout activity level").selectOption("active");
    await page.getByText(/Baseline reference: 2,000.2,700 kcal/).waitFor();
    assert.equal(await page.getByLabel("Basal burn (kcal/day)").isVisible(),false);
    await page.getByRole("link",{name: "Nutrition",exact:true}).click();
    await page.getByRole("link",{name:/Today.s calories/}).click();
    await page.locator(".burn-breakdown").waitFor();
    assert.deepEqual(await page.locator(".burn-breakdown dt").allTextContents(),["Resting burn (range)","Daily activity (range)","Logged exercise today"]);
    assert.deepEqual(await page.locator(".burn-breakdown dd").allTextContents(),["1,290–1,745 kcal","710–955 kcal","0 kcal"]);
    assert.equal(await page.locator(".energy-output .energy-value").textContent(),"2,000–2,700 kcal");
    assert.deepEqual(await page.locator(".intake-breakdown dt").allTextContents(),["Protein","Carbs","Fat"]);
    await page.getByRole("link",{name:"Logged exercise today"}).click();
    await page.getByText("No completed workouts for today.").waitFor();
    await page.getByRole("link",{name:"Back to calories",exact:false}).click();
    await page.locator(".burn-breakdown").waitFor();
    await page.getByRole("link",{name:"Settings",exact:true}).click();
    await fill("OpenRouter API key","sk-or-test-" + randomUUID());
    await click("Save key");
    await page.getByText("Your OpenRouter key is saved.").waitFor();
    assert.equal(await page.getByLabel("OpenRouter API key").inputValue(),"");
    await page.getByRole("link",{name:"Nutrition",exact:true}).click();
    await page.route("**/index.cfm?r=meal-photo",async route=>{
      assert.match(route.request().postDataJSON().image,/^data:image\/jpeg;base64,/);
      await route.fulfill({json:{foods:["Yogurt"]}});
    });
    await page.reload();
    await click("Scan meal photo");
    const jpeg = await page.evaluate(()=>document.createElement("canvas").toDataURL("image/jpeg").split(",")[1]);
    await page.getByLabel("Meal photo",{exact:true}).setInputFiles({name:"meal.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpeg,"base64")});
    await click("Identify foods");
    await page.getByLabel("Confirm food or recipe").selectOption({label:"Yogurt · 100 g (100 g per serving)"});
    assert.equal(await page.getByLabel("Measure in").inputValue(),"grams");
    assert.equal(await page.getByLabel("Amount eaten").inputValue(),"");
    await fill("Amount eaten","150");
    await page.getByText("12 g protein · 6 g carbs · 0 g fat · 72 kcal estimated from macros").waitFor();
    await click("Log confirmed meal");
    await page.getByText("150 g weighed · 12 g protein · 6 g carbs · 0 g fat").waitFor();
    await click("Log beverage");
    await fill("Search drinks","unlistedbrand");
    await click("Vodka");
    await fill("Search drinks","unlistedbrand vodka");
    await page.getByLabel("USDA reference").selectOption("174818");
    await page.getByLabel("Pour size").selectOption("1");
    await fill("Name to save (optional)","Test vodka");
    await page.locator("[data-drink-total]").getByText(/97\.02 kcal.*14\.03 g alcohol/).waitFor();
    await click("Save and log drink");
    await page.getByRole("heading",{name:"My beverages"}).waitFor();
    await click("Log drink");
    assert.equal(await page.getByLabel("USDA reference").inputValue(),"174818");
    await page.getByText("Identify from a photo",{exact:true}).click();
    let attempts=0;
    await page.route("**/index.cfm?r=meal-photo",route=>{
      attempts++;
      return route.fulfill({json:attempts===1 ? {name:"",query:""} : {name:"Test lager",query:"light beer"}});
    });
    await page.getByLabel("Beverage photo").setInputFiles({name:"drink.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpeg,"base64")});
    await page.getByText(/Could not identify the drink/).waitFor();
    await click("Retry photo");
    await page.getByText("Photo suggests Test lager. Choose a matching reference.").waitFor();
    await page.waitForFunction(()=>document.querySelector('[name="drinkQuery"]')?.value==="light beer");
    assert.equal(await page.getByLabel("USDA reference").inputValue(),"");
    await fill("Search drinks","beer regular");
    await page.getByLabel("USDA reference").selectOption("168746");
    await page.getByLabel("Pour size").selectOption("1");
    await click("Save and log drink");
    await page.getByText("Test lager",{exact:true}).first().waitFor();
    await page.route("**/index.cfm?r=package-scan",async route=>{
      assert.deepEqual(Object.keys(route.request().postDataJSON().photos).sort(),["cover","label"]);
      await route.fulfill({json:{name:"Frozen lasagna",serving:"1 tray",servingGrams:"280",servingsPerPackage:"1",calories:"350",protein:"20",carbs:"40",fat:"10",micronutrients:[{name:"Sodium",amount:570,unit:"mg"}],ingredientText:"Pasta, tomatoes, ricotta."}});
    });
    await click("Scan packaged food");
    const capturePhoto = label=>page.getByLabel(label,{exact:true}).setInputFiles({name:"package.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpeg,"base64")});
    await page.getByRole("heading",{name:"Scan the package cover"}).waitFor();
    assert.equal(await page.getByLabel("Nutrition label",{exact:true}).count(),0);
    await capturePhoto("Package cover");
    await page.getByRole("heading",{name:"Scan the nutrition label"}).waitFor();
    await capturePhoto("Nutrition label");
    await page.getByRole("heading",{name:"Scan the ingredients"}).waitFor();
    assert.equal(await page.getByText("Choose existing photo",{exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"Use nutrition label photo",exact:true}).count(),1);
    await capturePhoto("Separate ingredients photo");
    await page.getByRole("heading",{name:"Review your photos"}).waitFor();
    await click("Retake Separate ingredients photo");
    await click("Use nutrition label photo");
    await click("Read package label");
    await page.getByLabel("Product name").waitFor();
    assert.equal(await page.getByLabel("Ingredients",{exact:true}).inputValue(),"Pasta, tomatoes, ricotta.");
    const sodium = page.locator("[data-micro-row]");
    assert.equal(await sodium.locator("[data-micro-name]").inputValue(),"Sodium");
    await sodium.locator("[data-micro-amount]").fill("560");
    await fill("Protein (g)","21");
    await click("Save packaged food");
    await page.getByText("Frozen lasagna",{exact:true}).waitFor();
    await page.reload();
    await click("View label");
    await page.getByRole("dialog").locator("summary").filter({hasText:"Vitamins and minerals"}).click();
    await page.getByRole("dialog").getByText(/Sodium.*560 mg/).waitFor();
    await page.getByText("Pasta, tomatoes, ricotta.",{exact:true}).waitFor();
    await page.getByText(/21 g protein.*40 g carbs.*10 g fat/).last().waitFor();
    await click("Close dialog");
    await assertLayout(page);
  } finally { await browser.close(); }
});

async function assertEventually(predicate) {
  const deadline = Date.now() + 10000;
  while (!await predicate()) {
    assert.ok(Date.now() < deadline, "Timed out waiting for favorite synchronization");
    await new Promise(resolve => setTimeout(resolve,100));
  }
}

test("tapping the home weight graph opens every weigh-in, newest first", async () => {
  const browser = await chromium.launch({channel});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    const measurements = Array.from({length:15}, (_,i) => ({
      id:i+1, measuredOn:"2024-01-"+String(i+1).padStart(2,"0"), weightLb:190-i
    }));
    measurements.push({id:16,measuredOn:"2024-01-16",waistIn:32});
    const state = {account:{id:1,email:"weight@example.test"},settings:{},workouts:[],exercises:[],
      routines:[],records:[],muscles:[],equipment:[],measurements};
    await page.route("**/index.cfm?r=state", route => route.fulfill({json:state}));
    await page.goto(base);
    const link = page.getByRole("link",{name:"View full weigh-in history"});
    await link.locator("svg").first().tap();
    await page.getByRole("heading",{name:"Weight history"}).waitFor();
    const rows = page.getByRole("table",{name:"Weigh-ins, newest first"}).locator("tbody tr");
    assert.equal(await rows.count(),15);
    assert.match(await rows.first().innerText(),/176 lb/);
    assert.match(await rows.last().innerText(),/190 lb/);
    assert.equal(await page.locator("[data-chart-point]").count(),15);
    await assertLayout(page);
    await page.reload();
    await page.getByRole("heading",{name:"Weight history"}).waitFor();
    await page.goBack();
    await link.waitFor();
  } finally { await browser.close(); }
});

test("muscle diagram highlights primary groups by sets in the selected range", async () => {
  const browser = await chromium.launch({channel});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    const muscles = [["legs","Legs & glutes"],["chest","Chest"],["back","Back"],["shoulders","Shoulders"],
      ["biceps","Biceps"],["triceps","Triceps"],["core","Core"]].map(([id,name])=>({id,name}));
    const past = days => Date.now() - days * 86400000;
    const state = {account:{id:1,email:"map@example.test"},settings:{},workouts:[],exercises:[],equipment:[],
      routines:[],records:[],muscles,muscleProgress:[
        {at:past(10),groups:{legs:{sets:6,volume:0},core:{sets:2,volume:0}}},
        {at:past(40),groups:{chest:{sets:6,volume:1000}}},
        {at:past(120),groups:{back:{sets:9,volume:400}}}
      ]};
    await page.route("**/index.cfm?r=state",r=>r.fulfill({json:state}));
    await page.goto(new URL("#progress",base).href);
    const map = page.locator(".muscle-map");
    await map.waitFor();
    assert.equal(await map.locator("svg").count(),2);
    const heat = id => map.locator('[data-muscle="'+id+'"]').evaluateAll(nodes =>
      nodes.map(node=>parseFloat(node.style.getPropertyValue("--heat"))));
    assert.deepEqual(await heat("legs"),[0,0]);
    assert.equal(await map.locator(".map-leaders").count(),0);
    await page.getByRole("button",{name:"Last 28 days"}).tap();
    assert.deepEqual(await heat("legs"),[100,100]);
    const [core] = await heat("core");
    assert.ok(core>0 && core<100);
    assert.match(await map.locator(".map-leaders").innerText(),/Legs & glutes · 6 sets/);
    await page.getByRole("button",{name:"Last quarter"}).tap();
    assert.deepEqual(await heat("chest"),[100]);
    assert.match(await map.locator(".map-leaders").innerText(),/6 sets each/);
    await page.getByRole("button",{name:"Last year"}).tap();
    assert.deepEqual(await heat("back"),[100]);
    assert.match(await map.locator(".map-leaders").innerText(),/Back · 9 sets/);
    await assertLayout(page);
    await screenshot(page,"mobile-muscle-map");
  } finally {await browser.close();}
});

async function tapBackFromLongDialog(dialog,back) {
  for (const fraction of [0.5,1]) {
    const scroll = await dialog.evaluate((el,fraction) => {
      el.scrollTop = (el.scrollHeight - el.clientHeight) * fraction;
      return el.scrollTop;
    },fraction);
    assert.ok(scroll > 100);
    assert.ok(await back.evaluate(button => {
      const rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2));
    }), "Back must be tappable without scrolling the dialog");
  }
  await back.tap();
}

test("muscle taps show exercise set counts for the selected range", async () => {
  const browser = await chromium.launch({channel});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    const past = days => Date.now() - days * 86400000;
    const state = {account:{id:1,email:"muscles@example.test"},settings:{},workouts:[],exercises:[],equipment:[],
      routines:[],records:[],muscles:[{id:"chest",name:"Chest"},{id:"back",name:"Back"}],muscleProgress:[
        {at:past(1),groups:{chest:{sets:5,volume:120,exercises:{
          2:{name:"Press <bench>",sets:3},3:{name:"Push-up",sets:2}
        }}}},
        {at:past(15),groups:{chest:{sets:40,volume:0,exercises:{3:{name:"Push-up",sets:40}}}}}
      ]};
    const backExercises = Object.fromEntries(Array.from({length:40},(_,i)=>[i+10,{name:"Row variation "+(i+1),sets:1}]));
    state.muscleProgress.push({at:past(45),groups:{back:{sets:40,volume:0,exercises:backExercises}}});
    const push = {name:"Push-up",exerciseId:3,muscle:"chest",measurement:"bodyweight",tracking:"reps",sets:[{reps:10,side:"both",kind:"working"}]};
    const press = {name:"Press <bench>",exerciseId:2,muscle:"chest",measurement:"per_dumbbell",tracking:"reps",
      sets:[{weight:15,reps:12,kind:"warmup",side:"both",performedAt:past(1)},
        {weight:25,reps:8,kind:"working",side:"left"},{weight:25,reps:8,kind:"working",side:"right"}]};
    const session = (days,title,exercises) => ({id:randomUUID(),status:"completed",finishedAt:past(days),title,exercises});
    state.workouts = [session(1,"Recent session",[press,push,push]),
      session(15,"Earlier session",[{...push,sets:Array.from({length:40},()=>push.sets[0])}]),
      session(1,"Different saved group",[{...push,muscle:"back"}]),
      {...session(1,"Still training",[push]),status:"active"}];
    await page.route("**/index.cfm?r=state",r=>r.fulfill({json:state}));
    await page.goto(new URL("#progress",base).href);
    const map = page.locator(".muscle-map");
    await map.locator('[data-muscle="chest"] path').first().tap();
    const dialog = page.getByRole("dialog");
    const cells = dialog.locator("tbody td");
    assert.deepEqual(await cells.allTextContents(),["Press <bench>","3","Push-up","2"]);
    await dialog.getByRole("button",{name:"Press <bench>"}).tap();
    assert.deepEqual(await dialog.locator(".exercise-session li b").allTextContents(),
      ["15 lb each × 12 reps","25 lb each × 8 reps · left","25 lb each × 8 reps · right"]);
    assert.match(await dialog.locator(".exercise-session li small").first().innerText(),/Warm-up/);
    await dialog.getByRole("button",{name:"Back to exercise list",exact:true}).tap();
    await dialog.getByRole("button",{name:"Push-up"}).tap();
    assert.equal(await dialog.locator(".exercise-session li").count(),2);
    assert.match(await dialog.locator(".exercise-session li").first().innerText(),/10 reps/);
    await dialog.getByRole("button",{name:"Close dialog"}).click();
    await page.getByRole("button",{name:"Last 28 days"}).click();
    await map.locator('[data-muscle="chest"]').press("Enter");
    assert.deepEqual(await cells.allTextContents(),["Push-up","42","Press <bench>","3"]);
    await dialog.getByRole("button",{name:"Push-up"}).tap();
    assert.equal(await dialog.locator(".exercise-session li").count(),42);
    const sessions = await dialog.locator(".exercise-session h3").allTextContents();
    assert.equal(sessions.length,2);
    assert.match(sessions[0],/Recent session/);
    assert.match(sessions[1],/Earlier session/);
    const selectedDates = await dialog.locator("p.muted").innerText();
    const back = dialog.getByRole("button",{name:"Back to exercise list",exact:true});
    await tapBackFromLongDialog(dialog,back);
    await dialog.getByRole("heading",{name:"Chest",exact:true}).waitFor();
    assert.ok((await dialog.locator("p.muted").innerText()).startsWith(selectedDates));
    assert.deepEqual(await cells.allTextContents(),["Push-up","42","Press <bench>","3"]);
    await dialog.getByRole("button",{name:"Push-up",exact:true}).tap();
    const sessionLink = dialog.getByRole("link",{name:/Recent session/});
    assert.equal(await sessionLink.getAttribute("href"),"#history/"+state.workouts[0].id);
    await sessionLink.tap();
    await page.getByRole("heading",{name:"Recent session",exact:true}).waitFor();
    await page.getByRole("heading",{name:"Press <bench>",exact:true}).waitFor();
    assert.equal(await page.getByRole("heading",{name:"Push-up",exact:true}).count(),2);
    await page.goBack();
    const earlierDate = dialog.getByRole("link",{name:/Earlier session/});
    const dateOffset = () => earlierDate.evaluate(link =>
      link.getBoundingClientRect().top - link.closest("dialog").getBoundingClientRect().top);
    await dialog.evaluate(el => { el.scrollTop = 120; });
    const beforeWorkout = await dateOffset();
    assert.ok(await dialog.evaluate(el => el.scrollTop > 0));
    await earlierDate.tap();
    await page.getByRole("heading",{name:"Earlier session",exact:true}).waitFor();
    await page.clock.setFixedTime(new Date(Date.now()+2*86400000));
    await page.reload();
    const returnLink = page.getByRole("link",{name:"Back to set history"});
    await returnLink.waitFor();
    for (const fraction of [0.5,1]) {
      const scroll = await page.evaluate(fraction => {
        const root = document.scrollingElement;
        root.scrollTop = (root.scrollHeight - root.clientHeight) * fraction;
        return root.scrollTop;
      },fraction);
      assert.ok(scroll > 100);
      assert.ok(await returnLink.evaluate(link => {
        const rect = link.getBoundingClientRect();
        return link.contains(document.elementFromPoint(rect.left + 24, rect.top + rect.height/2));
      }), "Return link must stay tappable while the workout scrolls");
    }
    await returnLink.tap();
    await dialog.getByRole("heading",{name:"Push-up",exact:true}).waitFor();
    assert.ok(Math.abs(await dateOffset() - beforeWorkout) <= 1, "Return to the tapped date at its previous position");
    assert.ok(await earlierDate.evaluate(link => document.activeElement === link));
    assert.equal(await dialog.locator("p.muted").innerText(),selectedDates);
    assert.equal(await dialog.locator(".exercise-session li").count(),42);
    await sessionLink.tap();
    await page.getByRole("heading",{name:"Recent session",exact:true}).waitFor();
    await page.goBack();
    await dialog.getByRole("heading",{name:"Push-up",exact:true}).waitFor();
    assert.equal(await dialog.locator(".exercise-session li").count(),42);
    await page.goBack();
    await dialog.getByRole("heading",{name:"Chest",exact:true}).waitFor();
    assert.deepEqual(await cells.allTextContents(),["Push-up","42","Press <bench>","3"]);
    await page.goBack();
    await dialog.waitFor({state:"hidden"});
    assert.equal(await page.getByRole("button",{name:"Last 28 days"}).getAttribute("aria-pressed"),"true");
    assert.equal(await page.locator(".muscle-range-dates").innerText(),selectedDates);
    await page.goForward();
    await dialog.getByRole("heading",{name:"Chest",exact:true}).waitFor();
    await dialog.getByRole("button",{name:"Back to diagram",exact:true}).tap();
    await dialog.waitFor({state:"hidden"});
    await page.waitForFunction(() => Math.abs(window.scrollY - history.state.setHistory.scrollY) <= 1);
    assert.equal(await page.locator(".muscle-range-dates").innerText(),selectedDates);
    assert.equal(await page.getByRole("button",{name:"Last 28 days"}).getAttribute("aria-pressed"),"true");
    await page.goForward();
    await dialog.getByRole("heading",{name:"Chest",exact:true}).waitFor();
    await page.goForward();
    await dialog.getByRole("heading",{name:"Push-up",exact:true}).waitFor();
    await dialog.press("Escape");
    await dialog.getByRole("heading",{name:"Chest",exact:true}).waitFor();
    await dialog.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await page.locator(".muscle-table").getByRole("button",{name:"Back",exact:true}).tap();
    await dialog.getByText("No sets logged for this muscle group in this period.").waitFor();
    await dialog.getByRole("button",{name:"Back to diagram",exact:true}).tap();
    const year = page.getByRole("button",{name:"Last year"});
    await year.tap();
    const yearDates = await page.locator(".muscle-range-dates").innerText();
    await map.locator('[data-muscle="back"] path').first().tap();
    assert.equal(await dialog.locator("tbody tr").count(),40);
    await tapBackFromLongDialog(dialog,dialog.getByRole("button",{name:"Back to diagram",exact:true}));
    await dialog.waitFor({state:"hidden"});
    assert.equal(await year.getAttribute("aria-pressed"),"true");
    assert.equal(await page.locator(".muscle-range-dates").innerText(),yearDates);
    await assertLayout(page);
  } finally {await browser.close();}
});
