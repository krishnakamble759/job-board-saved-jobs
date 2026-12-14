// Reading and filtering the jobs. Pure functions, so they are easy to test.
import { readFile } from "node:fs/promises";

export async function loadJobs(path = new URL("../jobs.json", import.meta.url)) {
  const raw = await readFile(path, "utf8");
  return JSON.parse(raw);
}

/** Jobs whose title, company, location or role type contains the search words. */
export function searchJobs(jobs, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return jobs;
  const normalizedQuery = q.replace(/[-_]+/g, " ");
  return jobs.filter((j) => {
    const roleType = j.type ?? (/intern/i.test(j.title) ? "Internship" : "Full-time");
    return [j.title, j.company, j.location, roleType]
      .filter(Boolean)
      .some((f) => {
        const text = String(f).toLowerCase();
        return text.includes(q) || text.replace(/[-_]+/g, " ").includes(normalizedQuery);
      });
  });
}

export function findJob(jobs, id) {
  return jobs.find((j) => j.id === id) ?? null;
}
