import {
  getConfig,
  fetchDatabase,
  createPageFromSchema,
  multiSelectOptions,
  statusOptions,
  searchLeads,
  appendNote,
  findDuplicates,
  logContact,
  updateStatus as setCardStatus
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
const statusSelect = document.getElementById("status-select");

const searchInput = document.getElementById("search");
const searchBtn = document.getElementById("search-btn");
const resultsSelect = document.getElementById("results");
const updateNote = document.getElementById("update-note");
const appendBtn = document.getElementById("append-btn");
const updateStatus = document.getElementById("update-status");
const logContactCb = document.getElementById("log-contact");

const websiteInput = document.getElementById("website");
const linkedinInput = document.getElementById("linkedin");
let bypassDuplicate = false; // set true after we've warned once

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
  });
});

document.getElementById("open-options").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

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

function disableAll() {
  saveBtn.disabled = true;
  appendBtn.disabled = true;
  searchBtn.disabled = true;
}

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
    const stOpts = statusOptions(schema, config.propMap.stage);
    if (stOpts.length) fillSelect(statusSelect, stOpts, "— keep unchanged —");
  } catch (err) {
    loadError.textContent = `Couldn't load your database: ${err.message}`;
    loadError.style.display = "block";
    disableAll();
  }
})();

// Editing either URL clears a pending duplicate warning.
[websiteInput, linkedinInput].forEach((el) =>
  el.addEventListener("input", () => { bypassDuplicate = false; })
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

  const fields = {
    name: document.getElementById("name").value.trim(),
    email: document.getElementById("email").value.trim(),
    website: websiteInput.value.trim(),
    linkedin: linkedinInput.value.trim(),
    dealValue: document.getElementById("dealValue").value.trim(),
    services: [service],
    notes: document.getElementById("notes").value.trim()
  };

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
    setStatus(statusEl, "Saved to Notion ✓", "ok");
    form.reset();
    bypassDuplicate = false;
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
