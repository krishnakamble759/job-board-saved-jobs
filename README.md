# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /` serves the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## Saved jobs feature

### What was built
- **API (`server.js`, `lib/saved.js`)**:
  - `GET /api/saved`: returns the list of saved job objects.
  - `POST /api/saved`: accepts `{ "jobId": "..." }`, validates the ID against `jobs.json`, keeps a single copy if saved more than once (`201` on first save, `200` if already saved), and returns clear `400`/`404` JSON errors for invalid payloads or unknown job IDs.
  - `DELETE /api/saved/:jobId`: removes a saved job (`200`), or returns `404` if it is not saved.
  - Persists saved job IDs in `saved.json` on the server (created automatically on first save).
- **UI (`public/index.html`, `public/app.js`)**:
  - Added a **Save** button on each job (updates to **Saved** once saved).
  - Added a **Saved jobs** section on the same page with count, empty state, and a **Remove** button on each saved item.
  - Reloads saved jobs from the server on page load and shows an inline error message if a request fails.
- **Tests (`test/saved.test.js`)**:
  - Unit tests for pure saved-job helpers and `ENOENT` handling.
  - HTTP integration tests against `createApp({ savedPath })` using temporary directories covering save, deduplication, listing, removal, error handling (`400`/`404`), concurrent saves, and persistence across server restarts.

### How to run it and the tests
Requires Node 20 or newer (no packages to install):

```
npm start      # starts the server on http://localhost:3000
npm test       # runs all tests in test/ with Node's built-in test runner
```

### One decision and why
**Store only job IDs in `saved.json` and serialize writes with an in-memory queue.**
Keeping `saved.json` as an array of IDs (e.g. `["j1", "j3"]`) leaves `jobs.json` as the single source of truth for job details, prevents stale duplicated job objects, and makes deduplication straightforward—`GET /api/saved` resolves each ID against `jobs.json`. Because `fs.writeFile` read-modify-write cycles can race on rapid clicks, `createSavedStore` serializes operations through a lightweight promise queue so concurrent requests do not overwrite each other.

### What I would do next
- Scope saved jobs per student (via session cookie or lightweight auth) rather than a single global `saved.json`.
- Move persistence from a JSON file to SQLite/Postgres once concurrent multi-process writes or larger datasets are needed.
- Add end-to-end browser tests for the UI interactions and optional saved-job notes/deadlines.
