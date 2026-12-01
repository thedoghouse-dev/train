import { api, pendingWorkouts, saveJob } from "./storage.js";

export const workoutSyncTag = "lift-log-workouts";

export function withWorkoutSync(accountId, operation) {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request("lift-log-sync:" + accountId, operation) : operation();
}

export function workoutPayload(workout) {
  return {
    setTimeVersion: 1, id: workout.id, version: workout.version, title: workout.title.trim() || "Strength workout",
    status: workout.status, startedAt: workout.startedAt, finishedAt: workout.finishedAt, notes: workout.notes,
    exercises: workout.exercises.map(entry => ({
      id: entry.id, exerciseId: entry.exerciseId, notes: entry.notes, plan: entry.plan,
      sets: entry.sets.map(({ weight, reps, seconds, meters, kind, side, tested, rir, rpe, tempo, performedAt }) =>
        ({ weight, reps, seconds, meters, kind, side, tested, rir, rpe, tempo, performedAt }))
    }))
  };
}

export const sendWorkout = (accountId, body) => api("workout", "PUT", body, accountId);

export function isRetryable(error) {
  return error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
}

async function precedingVersion(accountId, job) {
  try {
    return (await sendWorkout(accountId, job.before)).version;
  } catch (error) {
    if ([400, 404, 413, 422].includes(error.status)) return job.workout.version;
    // A new workout can be saved as completed even when another device has an active session.
    if (error.status !== 409 || job.before.version !== 0 || job.before.status === "completed") throw error;
    const state = await api("state", "GET", undefined, accountId);
    if (state.workouts.some(item => item.id === job.workout.id)) throw error;
    return 0;
  }
}

export function drainOutbox(accountId) {
  return withWorkoutSync(accountId, async () => {
    const results = { saved: 0, records: 0, issue: undefined };
    const jobs = (await pendingWorkouts(accountId)).sort((a, b) => a.workout.finishedAt - b.workout.finishedAt);
    for (const job of jobs) {
      if (job.acknowledged || job.issue) continue;
      try {
        if (!job.request) {
          const version = job.before ? await precedingVersion(accountId, job) : job.workout.version;
          job.request = { ...workoutPayload(job.workout), version };
          delete job.before;
          // Save the exact request before sending so a lost response can be retried idempotently.
          await saveJob(accountId, job);
        }
        const response = await sendWorkout(accountId, job.request);
        if (!Number.isInteger(response.version)) throw new Error("The server did not acknowledge the workout.");
        job.acknowledged = response.version;
        await saveJob(accountId, job);
        results.saved++;
        results.records += response.newRecords?.length || 0;
      } catch (error) {
        if (isRetryable(error) || error.status === 401 || error.status === 403 || !error.status) {
          results.issue = error;
          break;
        }
        job.issue = { status: error.status, message: error.message };
        await saveJob(accountId, job);
      }
    }
    return results;
  });
}
