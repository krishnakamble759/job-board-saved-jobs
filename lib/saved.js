// Persistence and pure helpers for saved jobs.
import { readFile, writeFile } from "node:fs/promises";
import { findJob, loadJobs } from "./jobs.js";

export const DEFAULT_SAVED_PATH = new URL("../saved.json", import.meta.url);

export async function loadSavedIds(path = DEFAULT_SAVED_PATH) {
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("Saved jobs file must contain a JSON array");
    }
    return parsed.filter((id) => typeof id === "string" && id.length > 0);
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

export async function writeSavedIds(ids, path = DEFAULT_SAVED_PATH) {
  await writeFile(path, `${JSON.stringify(ids, null, 2)}\n`, "utf8");
}

/** Resolve saved job IDs to full job objects, preserving order and ignoring duplicates or missing IDs. */
export function resolveSavedJobs(jobs, savedIds) {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const seen = new Set();
  const result = [];
  for (const id of savedIds) {
    if (seen.has(id)) continue;
    const job = byId.get(id);
    if (job) {
      seen.add(id);
      result.push(job);
    }
  }
  return result;
}

/** Validate and add a jobId to the saved list without duplicating existing entries. */
export function addSavedId(savedIds, jobs, jobId) {
  if (typeof jobId !== "string" || !jobId.trim()) {
    return { ok: false, status: 400, error: "jobId must be a non-empty string" };
  }
  const job = findJob(jobs, jobId);
  if (!job) {
    return { ok: false, status: 404, error: `Unknown jobId: ${jobId}` };
  }
  if (savedIds.includes(jobId)) {
    return { ok: true, added: false, savedIds, job };
  }
  return { ok: true, added: true, savedIds: [...savedIds, jobId], job };
}

/** Remove a jobId from the saved list, returning 404 if it is not currently saved. */
export function removeSavedId(savedIds, jobId) {
  if (typeof jobId !== "string" || !jobId.trim()) {
    return { ok: false, status: 400, error: "jobId must be a non-empty string" };
  }
  if (!savedIds.includes(jobId)) {
    return { ok: false, status: 404, error: `Saved job not found: ${jobId}` };
  }
  return {
    ok: true,
    removed: true,
    savedIds: savedIds.filter((id) => id !== jobId),
  };
}

/** Create a serialized store backed by JSON files so concurrent requests never race on writes. */
export function createSavedStore({ jobsPath, savedPath = DEFAULT_SAVED_PATH } = {}) {
  let queue = Promise.resolve();

  function enqueue(fn) {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  }

  return {
    list() {
      return enqueue(async () => {
        const [jobs, savedIds] = await Promise.all([
          loadJobs(jobsPath),
          loadSavedIds(savedPath),
        ]);
        return resolveSavedJobs(jobs, savedIds);
      });
    },
    save(jobId) {
      return enqueue(async () => {
        const [jobs, savedIds] = await Promise.all([
          loadJobs(jobsPath),
          loadSavedIds(savedPath),
        ]);
        const result = addSavedId(savedIds, jobs, jobId);
        if (!result.ok) return result;
        if (result.added) {
          await writeSavedIds(result.savedIds, savedPath);
        }
        return { ok: true, added: result.added, job: result.job };
      });
    },
    remove(jobId) {
      return enqueue(async () => {
        const savedIds = await loadSavedIds(savedPath);
        const result = removeSavedId(savedIds, jobId);
        if (!result.ok) return result;
        await writeSavedIds(result.savedIds, savedPath);
        return { ok: true, jobId };
      });
    },
  };
}
