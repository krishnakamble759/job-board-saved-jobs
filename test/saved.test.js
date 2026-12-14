import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadJobs } from "../lib/jobs.js";
import {
  addSavedId,
  loadSavedIds,
  removeSavedId,
  resolveSavedJobs,
} from "../lib/saved.js";
import { createApp } from "../server.js";

async function withServer(fn) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-test-"));
  const savedPath = join(dir, "saved.json");
  const server = createApp({ savedPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn({ baseUrl, savedPath });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
}

test("loadSavedIds returns an empty array when the file does not exist", async () => {
  const ids = await loadSavedIds(join(tmpdir(), `missing-${Date.now()}.json`));
  assert.deepEqual(ids, []);
});

test("addSavedId saves valid jobs once and rejects invalid or unknown ids", async () => {
  const jobs = await loadJobs();

  const first = addSavedId([], jobs, "j1");
  assert.equal(first.ok, true);
  assert.equal(first.added, true);
  assert.deepEqual(first.savedIds, ["j1"]);
  assert.equal(first.job.id, "j1");

  const duplicate = addSavedId(first.savedIds, jobs, "j1");
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.added, false);
  assert.deepEqual(duplicate.savedIds, ["j1"]);

  const unknown = addSavedId(first.savedIds, jobs, "does-not-exist");
  assert.equal(unknown.ok, false);
  assert.equal(unknown.status, 404);
  assert.match(unknown.error, /Unknown jobId/);

  const empty = addSavedId([], jobs, "  ");
  assert.equal(empty.ok, false);
  assert.equal(empty.status, 400);
});

test("removeSavedId removes saved ids and reports 404 when absent", () => {
  const removed = removeSavedId(["j1", "j2"], "j1");
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.savedIds, ["j2"]);

  const missing = removeSavedId(["j2"], "j1");
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 404);
});

test("resolveSavedJobs returns matching jobs in saved order without duplicates", async () => {
  const jobs = await loadJobs();
  const resolved = resolveSavedJobs(jobs, ["j4", "unknown", "j2", "j4"]);
  assert.deepEqual(resolved.map((j) => j.id), ["j4", "j2"]);
});

test("API saves, deduplicates, lists, and deletes saved jobs", async () => {
  await withServer(async ({ baseUrl }) => {
    const emptyRes = await fetch(`${baseUrl}/api/saved`);
    assert.equal(emptyRes.status, 200);
    assert.deepEqual(await emptyRes.json(), []);

    const saveRes = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j2" }),
    });
    assert.equal(saveRes.status, 201);
    const savedJob = await saveRes.json();
    assert.equal(savedJob.id, "j2");
    assert.equal(savedJob.company, "Kite Learning");

    const dupRes = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j2" }),
    });
    assert.equal(dupRes.status, 200);

    const listRes = await fetch(`${baseUrl}/api/saved`);
    assert.equal(listRes.status, 200);
    const list = await listRes.json();
    assert.deepEqual(list.map((j) => j.id), ["j2"]);

    const delRes = await fetch(`${baseUrl}/api/saved/j2`, { method: "DELETE" });
    assert.equal(delRes.status, 200);
    assert.deepEqual(await delRes.json(), { removed: "j2" });

    const afterDelRes = await fetch(`${baseUrl}/api/saved`);
    assert.deepEqual(await afterDelRes.json(), []);

    const delMissingRes = await fetch(`${baseUrl}/api/saved/j2`, { method: "DELETE" });
    assert.equal(delMissingRes.status, 404);
    assert.ok((await delMissingRes.json()).error);
  });
});

test("API returns clear errors for unknown job ids and invalid request bodies", async () => {
  await withServer(async ({ baseUrl }) => {
    const unknownRes = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "nope" }),
    });
    assert.equal(unknownRes.status, 404);
    assert.match((await unknownRes.json()).error, /Unknown jobId/);

    const missingIdRes = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(missingIdRes.status, 400);
    assert.ok((await missingIdRes.json()).error);

    const badJsonRes = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not-json",
    });
    assert.equal(badJsonRes.status, 400);
    assert.ok((await badJsonRes.json()).error);

    // Server still responds normally after error responses.
    const jobsRes = await fetch(`${baseUrl}/api/jobs`);
    assert.equal(jobsRes.status, 200);
    assert.ok((await jobsRes.json()).length >= 8);

    const pageRes = await fetch(`${baseUrl}/`);
    assert.equal(pageRes.status, 200);
    const html = await pageRes.text();
    assert.match(html, /Saved jobs/);

    const jsRes = await fetch(`${baseUrl}/app.js`);
    assert.equal(jsRes.status, 200);
    assert.match(await jsRes.text(), /\/api\/saved/);
  });
});

test("saved jobs persist across server restarts and handle concurrent saves", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-persist-"));
  const savedPath = join(dir, "saved.json");
  try {
    const server1 = createApp({ savedPath });
    await new Promise((resolve) => server1.listen(0, "127.0.0.1", resolve));
    const url1 = `http://127.0.0.1:${server1.address().port}`;

    const responses = await Promise.all(
      ["j1", "j3", "j6"].map((jobId) =>
        fetch(`${url1}/api/saved`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jobId }),
        })
      )
    );
    assert.ok(responses.every((r) => r.status === 201));
    await new Promise((resolve) => server1.close(resolve));

    const server2 = createApp({ savedPath });
    await new Promise((resolve) => server2.listen(0, "127.0.0.1", resolve));
    const url2 = `http://127.0.0.1:${server2.address().port}`;

    const res = await fetch(`${url2}/api/saved`);
    assert.equal(res.status, 200);
    const saved = await res.json();
    assert.deepEqual(saved.map((j) => j.id).sort(), ["j1", "j3", "j6"]);

    await new Promise((resolve) => server2.close(resolve));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
