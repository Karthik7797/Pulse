import { randomUUID } from "node:crypto";

const JOBS = new Map();
const TTL_MS = 60 * 60 * 1000;

export function createJob(pages) {
  const id = randomUUID();
  const job = {
    id,
    status: "pending",
    createdAt: Date.now(),
    pages: pages.map((url) => ({ url, status: "queued" })),
    results: {},
    errors: {},
    completed: 0,
    cancelled: false,
    abortController: new AbortController(),
    subscribers: new Set(),
    siteReport: null,
    spaWarnings: [],
  };
  JOBS.set(id, job);
  return job;
}

export function getJob(id) {
  return JOBS.get(id);
}

export function broadcast(job, event) {
  for (const send of job.subscribers) {
    try {
      send(event);
    } catch {
      /* ignore */
    }
  }
}

export function cancelJob(id) {
  const job = JOBS.get(id);
  if (!job) return false;
  if (job.status === "done" || job.cancelled) return false;
  job.cancelled = true;
  job.status = "cancelled";
  job.abortController.abort();
  broadcast(job, { type: "cancelled" });
  return true;
}

setInterval(() => {
  const cutoff = Date.now() - TTL_MS;
  for (const [id, job] of JOBS) {
    if (job.createdAt < cutoff) JOBS.delete(id);
  }
}, 5 * 60 * 1000).unref();
