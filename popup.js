import {
  getConfig,
  fetchDatabase,
  createPageFromSchema,
  multiSelectOptions,
  statusOptions,
  optionsFor,
  companyFromWebsite,
  searchLeads,
  appendNote,
  findDuplicates,
  logContact,
  updateStatus as setCardStatus,
  computePipeline
} from "./notion.js";

// "Jul 3" style stamp for note prefixes.
function dateStamp() {
  return new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
// Local YYYY-MM-DD (not UTC) for the Last contacted date.
function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const form = document.getElementById("lead-form");
const saveBtn = document.getElementById("save-btn");
const statusEl = document.getElementById("status");
const needsSetup = document.getElementById("needs-setup");
const loadError = document.getElementById("load-error");
const serviceSelect = document.getElementById("service");
const sourceSelect = document.getElementById("source");
const statusSelect = document.getElementById("status-select");

const searchInput = document.getElementById("search");
const searchBtn = document.getElementById("search-btn");
const resultsSelect = document.getElementById("results");
const updateNote = document.getElementById("update-note");
const appendBtn = document.getElementById("append-btn");
const updateStatus = document.getElementById("update-status");
const logContactCb = document.getElementById("log-contact");

const nameInput = document.getElementById("name");
const titleInput = document.getElementById("card-title");
const emailInput = document.getElementById("email");
const websiteInput = document.getElementById("website");
const linkedinInput = document.getElementById("linkedin");
const dealValueInput = document.getElementById("dealValue");
const notesInput = document.getElementById("notes");
let bypassDuplicate = false; // set true after we've warned once
let bypassUrlCheck = false;  // set true after the link mix-up warning

const settingsBtn = document.getElementById("settings-btn");
const statsRefresh = document.getElementById("stats-refresh");
const chartEl = document.getElementById("chart");
const stageListEl = document.getElementById("stage-list");
const statsTotalEl = document.getElementById("stats-total");
const statsForecastEl = document.getElementById("stats-forecast");
const statsWeightsEl = document.getElementById("stats-weights");
const openCrmLink = document.getElementById("open-crm");
const statsStatusEl = document.getElementById("stats-status");
let statsLoaded = false;

let statusById = {};   // card id -> current status name
let originalStatus = ""; // selected card's status, to detect real changes

let config;
let schema; // fetched once on open, reused everywhere

function setStatus(el, message, kind) {
  el.textContent = message;
  el.className = `status show ${kind}`;
}

// --- Tabs ---
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    const target = tab.dataset.tab;
    document.querySelectorAll(".panel").forEach((p) => {
      p.hidden = p.dataset.panel !== target;
    });
    if (target === "stats") maybeLoadStats();
  });
});

document.getElementById("open-options").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});
settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());

function fillSelect(select, options, placeholder) {
  select.innerHTML = "";
  const first = document.createElement("option");
  first.value = "";
  first.textContent = options.length ? placeholder : "No options found";
  select.appendChild(first);
  for (const name of options) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  }
}

function setSelectIfPresent(select, wanted) {
  const opt = [...select.options].find((o) => o.value.toLowerCase() === String(wanted).toLowerCase());
  if (opt) select.value = opt.value;
}

// Fresh-form defaults (applied on open and after a save; a restored draft overrides).
function applyDefaults() {
  if (!dealValueInput.value) dealValueInput.value = "2500";
  setSelectIfPresent(serviceSelect, "Discovery");
  setSelectIfPresent(sourceSelect, "Manual");
}

// --- Card title preview: auto-compose "Name x Company", but stay editable ---
let lastAutoTitle = "";
function composeTitle() {
  const person = nameInput.value.trim();
  const company = companyFromWebsite(websiteInput.value);
  return person && company ? `${person} x ${company}` : person;
}
function updateTitlePreview() {
  const composed = composeTitle();
  // Only overwrite while the user hasn't manually diverged from our suggestion.
  if (titleInput.value === lastAutoTitle || titleInput.value === "") {
    titleInput.value = composed;
  }
  lastAutoTitle = composed;
}
nameInput.addEventListener("input", updateTitlePreview);
websiteInput.addEventListener("input", updateTitlePreview);

function disableAll() {
  saveBtn.disabled = true;
  appendBtn.disabled = true;
  searchBtn.disabled = true;
}

// --- Draft auto-save (so the New lead form survives the panel/popup closing) ---
const DRAFT_KEY = "leadDraft";

function currentDraft() {
  return {
    name: nameInput.value, title: titleInput.value, email: emailInput.value,
    website: websiteInput.value, linkedin: linkedinInput.value, dealValue: dealValueInput.value,
    service: serviceSelect.value, source: sourceSelect.value, notes: notesInput.value
  };
}

let draftTimer;
function saveDraftSoon() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => chrome.storage.local.set({ [DRAFT_KEY]: currentDraft() }), 250);
}

function clearDraft() {
  clearTimeout(draftTimer);
  chrome.storage.local.remove(DRAFT_KEY);
}

async function restoreDraft() {
  const stored = await chrome.storage.local.get(DRAFT_KEY);
  const d = stored[DRAFT_KEY];
  if (!d) return;
  nameInput.value = d.name || "";
  titleInput.value = d.title || "";
  emailInput.value = d.email || "";
  websiteInput.value = d.website || "";
  linkedinInput.value = d.linkedin || "";
  dealValueInput.value = d.dealValue || "";
  notesInput.value = d.notes || "";
  if (d.service && [...serviceSelect.options].some((o) => o.value === d.service)) {
    serviceSelect.value = d.service;
  }
  if (d.source && [...sourceSelect.options].some((o) => o.value === d.source)) {
    sourceSelect.value = d.source;
  }
}

// Persist on every edit of the New lead form.
form.addEventListener("input", saveDraftSoon);
form.addEventListener("change", saveDraftSoon);

(async function init() {
  config = await getConfig();
  if (!config.token || !config.databaseId) {
    needsSetup.style.display = "block";
    disableAll();
    return;
  }
  try {
    schema = await fetchDatabase(config.token, config.databaseId);
    fillSelect(serviceSelect, multiSelectOptions(schema, config.propMap.services), "— choose —");
    fillSelect(sourceSelect, optionsFor(schema, config.propMap.source), "— choose —");
    const stOpts = statusOptions(schema, config.propMap.stage);
    if (stOpts.length) fillSelect(statusSelect, stOpts, "— keep unchanged —");
    applyDefaults();
    await restoreDraft();
    updateTitlePreview();
  } catch (err) {
    loadError.textContent = `Couldn't load your database: ${err.message}`;
    loadError.style.display = "block";
    disableAll();
  }
})();

// Editing either URL clears the pending duplicate / link-mixup warnings.
[websiteInput, linkedinInput].forEach((el) =>
  el.addEventListener("input", () => { bypassDuplicate = false; bypassUrlCheck = false; })
);

// --- New lead ---
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  statusEl.className = "status";

  const service = serviceSelect.value;
  if (!service) {
    setStatus(statusEl, "Pick a service.", "err");
    return;
  }
  const source = sourceSelect.value;
  if (!source) {
    setStatus(statusEl, "Pick a source.", "err");
    return;
  }

  const title = titleInput.value.trim();
  if (!title) {
    setStatus(statusEl, "Enter a card title.", "err");
    return;
  }
  const fields = {
    name: title,
    email: emailInput.value.trim(),
    website: websiteInput.value.trim(),
    linkedin: linkedinInput.value.trim(),
    dealValue: dealValueInput.value.trim(),
    services: [service],
    source,
    notes: notesInput.value.trim() ? `${dateStamp()} - ${notesInput.value.trim()}` : ""
  };

  // Link mix-up double-check (soft; click Save again to keep as-is).
  if (!bypassUrlCheck) {
    const w = fields.website.toLowerCase();
    const l = fields.linkedin.toLowerCase();
    const issues = [];
    if (w.includes("linkedin.com")) issues.push("Website looks like a LinkedIn link");
    if (l && !l.includes("linkedin.com")) issues.push("LinkedIn isn't a linkedin.com link");
    if (issues.length) {
      setStatus(statusEl, `⚠ ${issues.join("; ")}. Click Save again to keep them.`, "err");
      bypassUrlCheck = true;
      return;
    }
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving…";
  try {
    // Duplicate check (skipped once the user has chosen to save anyway).
    if (!bypassDuplicate) {
      const dups = await findDuplicates(config, schema, fields);
      if (dups.length) {
        const d = dups[0];
        const which = d.website && d.linkedin ? "website & LinkedIn"
          : d.website ? "website" : "LinkedIn";
        setStatus(statusEl, `⚠ Already in CRM: “${d.title}” (${which}). Click Save again to add anyway.`, "err");
        bypassDuplicate = true;
        return;
      }
    }
    await createPageFromSchema(config, schema, fields);
    setStatus(statusEl, `Saved “${fields.name}” ✓`, "ok");
    form.reset();
    clearDraft();
    applyDefaults();
    lastAutoTitle = "";
    bypassDuplicate = false;
    bypassUrlCheck = false;
  } catch (err) {
    setStatus(statusEl, `Couldn't save: ${err.message}`, "err");
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save to Notion";
  }
});

// --- Add note to existing card ---
function syncStatusToCard() {
  originalStatus = statusById[resultsSelect.value] || "";
  // Show the card's current status in the dropdown (if it's a known option).
  const hasOption = [...statusSelect.options].some((o) => o.value === originalStatus);
  statusSelect.value = hasOption ? originalStatus : "";
}

async function runSearch() {
  updateStatus.className = "status";
  statusById = {};
  originalStatus = "";
  statusSelect.value = "";
  resultsSelect.innerHTML = `<option value="">Searching…</option>`;
  try {
    const leads = await searchLeads(config, schema, searchInput.value.trim());
    resultsSelect.innerHTML = "";
    if (!leads.length) {
      resultsSelect.innerHTML = `<option value="">No cards found</option>`;
      return;
    }
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = `— pick one of ${leads.length} —`;
    resultsSelect.appendChild(placeholder);
    for (const lead of leads) {
      statusById[lead.id] = lead.status;
      const opt = document.createElement("option");
      opt.value = lead.id;
      opt.textContent = lead.status ? `${lead.title}  ·  ${lead.status}` : lead.title;
      resultsSelect.appendChild(opt);
    }
  } catch (err) {
    resultsSelect.innerHTML = `<option value="">Search failed</option>`;
    setStatus(updateStatus, err.message, "err");
  }
}

resultsSelect.addEventListener("change", syncStatusToCard);

searchBtn.addEventListener("click", runSearch);
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); runSearch(); }
});

appendBtn.addEventListener("click", async () => {
  updateStatus.className = "status";
  const pageId = resultsSelect.value;
  const text = updateNote.value.trim();
  if (!pageId) { setStatus(updateStatus, "Pick a card first.", "err"); return; }
  if (!text) { setStatus(updateStatus, "Write a note to add.", "err"); return; }

  appendBtn.disabled = true;
  appendBtn.textContent = "Adding…";
  try {
    await appendNote(config, pageId, `${dateStamp()} - ${text}`);
    const done = ["Note added"];
    if (logContactCb.checked) {
      await logContact(config, schema, pageId, todayISO());
      done.push("contact logged");
    }
    if (statusSelect.value && statusSelect.value !== originalStatus) {
      await setCardStatus(config, schema, pageId, statusSelect.value);
      done.push(`status → ${statusSelect.value}`);
      originalStatus = statusSelect.value;
      statusById[pageId] = statusSelect.value;
      const opt = [...resultsSelect.options].find((o) => o.value === pageId);
      if (opt) opt.textContent = `${opt.textContent.split("  ·  ")[0]}  ·  ${statusSelect.value}`;
    }
    setStatus(updateStatus, `${done.join(" + ")} ✓`, "ok");
    updateNote.value = "";
  } catch (err) {
    setStatus(updateStatus, `Couldn't add note: ${err.message}`, "err");
  } finally {
    appendBtn.disabled = false;
    appendBtn.textContent = "Add note to card";
  }
});

// --- Pipeline (stats) ---
// Only the active-pipeline stages are shown; closed/archived live in the CRM.
const PIPELINE_STAGES = ["Lead", "Qualified", "Proposal", "Negotiation"];
// Win-probability weight per stage, used for the weighted forecast.
const STAGE_WEIGHTS = { Lead: 0.1, Qualified: 0.25, Proposal: 0.5, Negotiation: 0.75 };
const pctOf = (stage) => Math.round((STAGE_WEIGHTS[stage] ?? 0) * 100);

function money(n) {
  if (!n) return "$0";
  const abs = Math.abs(n);
  if (abs >= 1000) {
    const k = n / 1000;
    return "$" + (Math.abs(k) >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, "")) + "k";
  }
  return "$" + Math.round(n).toLocaleString();
}

function abbrev(stage) {
  const words = stage.split(/\s+/);
  if (words.length > 1) return words.map((w) => w[0]).join("").toUpperCase();
  return stage.length > 5 ? stage.slice(0, 4) : stage;
}

function renderChart(rows) {
  const n = rows.length;
  if (!n) return `<span class="hint">No stages to chart.</span>`;
  const W = 308, H = 128, padT = 14, padB = 26, padL = 12, padR = 12;
  const maxSum = Math.max(1, ...rows.map((r) => r.sum));
  const innerW = W - padL - padR;
  const x = (i) => (n === 1 ? W / 2 : padL + (i * innerW) / (n - 1));
  const y = (v) => (H - padB) - (v / maxSum) * (H - padB - padT);
  const pts = rows.map((r, i) => [x(i), y(r.sum)]);
  const poly = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `M ${pts[0][0].toFixed(1)},${H - padB} L ` +
    pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L ") +
    ` L ${pts[n - 1][0].toFixed(1)},${H - padB} Z`;
  const dots = pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="var(--accent)"/>`).join("");
  const labels = rows.map((r, i) =>
    `<text x="${x(i).toFixed(1)}" y="${H - 9}" text-anchor="middle" class="cx-label">${abbrev(r.stage)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Deal value by stage">
    <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" class="cx-axis"/>
    <path d="${area}" fill="var(--accent)" opacity="0.10"/>
    <polyline points="${poly}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}${labels}
  </svg>`;
}

async function loadStats() {
  statsStatusEl.className = "status";
  chartEl.innerHTML = `<span class="hint">Loading…</span>`;
  stageListEl.innerHTML = "";
  statsTotalEl.innerHTML = "";
  statsForecastEl.innerHTML = "";
  statsWeightsEl.textContent = "";
  statsRefresh.disabled = true;
  try {
    const { rows, total, url } = await computePipeline(config, schema, PIPELINE_STAGES);
    chartEl.innerHTML = renderChart(rows);
    stageListEl.innerHTML = rows.map((r) =>
      `<li><span class="sname">${r.stage}<span class="wt">×${pctOf(r.stage)}%</span></span><span class="scount">${r.count}</span><span class="ssum">${money(r.sum)}</span></li>`
    ).join("");
    statsTotalEl.innerHTML = `<span class="sname">Total</span><span class="scount">${total.count}</span><span class="ssum">${money(total.sum)}</span>`;
    const weighted = rows.reduce((a, r) => a + r.sum * (STAGE_WEIGHTS[r.stage] ?? 0), 0);
    statsForecastEl.innerHTML = `<span class="sname">Weighted forecast</span><span class="scount"></span><span class="ssum">${money(weighted)}</span>`;
    statsWeightsEl.textContent = "Weights · " + PIPELINE_STAGES.map((s) => `${s} ${pctOf(s)}%`).join(" · ");
    if (url) { openCrmLink.href = url; openCrmLink.style.display = ""; }
    else openCrmLink.style.display = "none";
    statsLoaded = true;
  } catch (err) {
    chartEl.innerHTML = "";
    setStatus(statsStatusEl, `Couldn't load pipeline: ${err.message}`, "err");
  } finally {
    statsRefresh.disabled = false;
  }
}

function maybeLoadStats() {
  if (!schema) {
    chartEl.innerHTML = `<span class="hint">Connect in settings first.</span>`;
    return;
  }
  if (!statsLoaded) loadStats();
}

statsRefresh.addEventListener("click", loadStats);
