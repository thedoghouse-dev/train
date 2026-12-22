let connection;

function database() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open("lift-log", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("local");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return connection;
}

async function storage(mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("local", mode);
    const request = operation(transaction.objectStore("local"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

export const saved = key => storage("readonly", store => store.get(key));
export const save = (key, value) => storage("readwrite", store => store.put(value, key));
export const remove = key => storage("readwrite", store => store.delete(key));

const queuePrefix = accountId => "outbox:" + accountId + ":";
const jobKey = (accountId, id) => queuePrefix(accountId) + id;

export function pendingWorkouts(accountId) {
  const prefix = queuePrefix(accountId);
  return storage("readonly", store => store.getAll(IDBKeyRange.bound(prefix, prefix + "\uffff")));
}

export function enqueueWorkout(accountId, job) {
  return storage("readwrite", store => {
    const request = store.add(job, jobKey(accountId, job.workout.id));
    const draftKey = "draft:" + accountId;
    const current = store.get(draftKey);
    current.onsuccess = () => {
      if (current.result?.draft?.id === job.workout.id) store.delete(draftKey);
    };
    return request;
  });
}

export const saveJob = (accountId, job) => save(jobKey(accountId, job.workout.id), job);
export const removeJob = (accountId, id) => remove(jobKey(accountId, id));

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(resource, method = "GET", body, accountId) {
  const [route, ...query] = resource.split("&");
  const suffix = query.length ? "&" + query.join("&") : "";
  const options = {
    method,
    cache: "no-store",
    headers: { "X-Training-Client": "1" },
    signal: AbortSignal.timeout(["restore","backup"].includes(route) ? 120000 : route === "spoken-lookup" ? 65000 : ["meal-photo","package-scan","spoken-photos"].includes(route) ? 45000 : 12000)
  };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  options.headers["X-Training-UTC-Offset"] = String(-new Date().getTimezoneOffset());
  if (route === "state") options.headers["X-Training-Time-Zone"] = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (accountId !== undefined) options.headers["X-Training-Account"] = String(accountId);
  let response;
  try {
    response = await fetch("./api/v1/index.cfm?r=" + encodeURIComponent(route) + suffix, options);
  } catch {
    throw new ApiError("Can't reach the server. Check your connection.", 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || "The server could not complete this request.", response.status);
  return data;
}
