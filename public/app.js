const jobsList = document.getElementById("jobs");
const jobsEmpty = document.getElementById("jobs-empty");
const savedList = document.getElementById("saved");
const savedEmpty = document.getElementById("saved-empty");
const savedCount = document.getElementById("saved-count");
const savedStat = document.getElementById("saved-stat");
const totalCount = document.getElementById("total-count");
const resultsMeta = document.getElementById("results-meta");
const search = document.getElementById("search");
const clearSearchBtn = document.getElementById("clear-search");
const resetSearchBtn = document.getElementById("reset-search-btn");
const errorBanner = document.getElementById("error");
const toast = document.getElementById("toast");

let currentJobs = [];
let savedJobs = [];
let allJobsCount = 0;
let toastTimer = null;

function createSvgIcon(paths, filled = false) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", filled ? "currentColor" : "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

const BOOKMARK_PATH = ["M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"];
const CHECK_PATH = ["M20 6L9 17l-5-5"];
const TRASH_PATH = ["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6"];

function showError(message) {
  errorBanner.textContent = message;
  errorBanner.hidden = false;
}

function clearError() {
  errorBanner.textContent = "";
  errorBanner.hidden = true;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("visible");
  }, 2400);
}

function createJobItem(job, button, { saved = false } = {}) {
  const li = document.createElement("li");
  li.className = saved ? "job-card is-saved" : "job-card";

  const info = document.createElement("div");
  info.className = "job-info";

  const title = document.createElement("div");
  title.className = "job-title";
  title.textContent = job.title;

  const company = document.createElement("div");
  company.className = "job-company";
  company.textContent = job.company;

  const tags = document.createElement("div");
  tags.className = "job-tags";

  const roleType = job.type ?? (/intern/i.test(job.title) ? "Internship" : "Full-time");
  const typeTag = document.createElement("span");
  typeTag.className = roleType === "Full-time" ? "tag tag-fulltime" : "tag";
  typeTag.textContent = roleType;

  const locationTag = document.createElement("span");
  const isRemote = String(job.location).toLowerCase() === "remote";
  locationTag.className = isRemote ? "tag tag-remote" : "tag";
  locationTag.textContent = job.location;

  const stipendTag = document.createElement("span");
  stipendTag.className = "tag tag-stipend";
  stipendTag.textContent = `Rs ${job.stipend.toLocaleString("en-IN")}/month`;

  tags.append(typeTag, locationTag, stipendTag);
  info.append(title, company, tags);
  li.append(info, button);
  return li;
}

function renderJobs() {
  const savedIds = new Set(savedJobs.map((job) => job.id));
  const query = search.value.trim();

  jobsList.innerHTML = "";
  jobsEmpty.hidden = currentJobs.length > 0;
  clearSearchBtn.hidden = search.value.length === 0;

  if (!query) {
    allJobsCount = currentJobs.length;
    totalCount.textContent = String(allJobsCount);
  }
  resultsMeta.textContent = query
    ? `${currentJobs.length} of ${allJobsCount || currentJobs.length} shown`
    : `${currentJobs.length} available`;

  for (const job of currentJobs) {
    const isSaved = savedIds.has(job.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = isSaved ? "btn btn-saved" : "btn btn-save";
    button.disabled = isSaved;
    button.setAttribute("aria-label", isSaved ? `${job.title} saved` : `Save ${job.title}`);
    button.append(
      createSvgIcon(isSaved ? CHECK_PATH : BOOKMARK_PATH, false),
      document.createTextNode(isSaved ? "Saved" : "Save")
    );
    button.addEventListener("click", () => saveJob(job, button));
    jobsList.append(createJobItem(job, button, { saved: isSaved }));
  }
}

function renderSaved() {
  savedList.innerHTML = "";
  savedCount.textContent = String(savedJobs.length);
  savedStat.textContent = String(savedJobs.length);
  savedEmpty.hidden = savedJobs.length > 0;

  for (const job of savedJobs) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-remove";
    button.setAttribute("aria-label", `Remove ${job.title}`);
    button.append(
      createSvgIcon(TRASH_PATH, false),
      document.createTextNode("Remove")
    );
    button.addEventListener("click", () => removeJob(job, button));
    savedList.append(createJobItem(job, button));
  }
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return data;
}

async function loadJobs(query = "") {
  clearError();
  try {
    currentJobs = await fetchJson(`/api/jobs?q=${encodeURIComponent(query)}`);
    renderJobs();
  } catch (err) {
    showError(err.message);
  }
}

async function loadSaved() {
  try {
    savedJobs = await fetchJson("/api/saved");
    renderSaved();
    renderJobs();
  } catch (err) {
    showError(err.message);
  }
}

async function saveJob(job, button) {
  clearError();
  button.disabled = true;
  try {
    await fetchJson("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id }),
    });
    await loadSaved();
    showToast(`Saved "${job.title}"`);
  } catch (err) {
    showError(err.message);
    renderJobs();
  }
}

async function removeJob(job, button) {
  clearError();
  button.disabled = true;
  try {
    await fetchJson(`/api/saved/${encodeURIComponent(job.id)}`, {
      method: "DELETE",
    });
    await loadSaved();
    showToast(`Removed "${job.title}"`);
  } catch (err) {
    showError(err.message);
    renderSaved();
  }
}

function resetSearch() {
  search.value = "";
  loadJobs("");
  search.focus();
}

search.addEventListener("input", () => loadJobs(search.value));
clearSearchBtn.addEventListener("click", resetSearch);
resetSearchBtn.addEventListener("click", resetSearch);

Promise.all([loadJobs(), loadSaved()]);
