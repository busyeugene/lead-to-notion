import {
  getConfig,
  fetchDatabase,
  createPageFromSchema,
  multiSelectOptions,
  searchLeads,
  appendNote,
  findDuplicates,
  logContact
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
const serviceBox = document.getElementById("service");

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

const CHIP_TONES = ["", "g", "p", "o"]; // rotate Notion tag colors

function fillServiceOptions(options) {
  serviceBox.innerHTML = "";
  if (!options.length) {
    serviceBox.innerHTML = `<span class="hint">No service options found in the database.</span>`;
    return;
  }
  options.forEach((name, i) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip " + CHIP_TONES[i % CHIP_TONES.length];
    chip.setAttribute("aria-pressed", "false");
    chip.textContent = name;
    chip.addEventListener("click", () => {
      const wasOn = chip.getAttribute("aria-pressed") === "true";
      serviceBox.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
      chip.setAttribute("aria-pressed", wasOn ? "false" : "true");
    });
    serviceBox.appendChild(chip);
  });
}

function selectedService() {
  const on = serviceBox.querySelector('.chip[aria-pressed="true"]');
  return on ? on.textContent : "";
}

function clearServiceSelection() {
  serviceBox.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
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
    fillServiceOptions(multiSelectOptions(schema, config.propMap.services));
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

  const service = selectedService();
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
    clearServiceSelection();
    bypassDuplicate = false;
  } catch (err) {
    setStatus(statusEl, `Couldn't save: ${err.message}`, "err");
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save to Notion";
  }
});

// --- Add note to existing card ---
async function runSearch() {
  updateStatus.className = "status";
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
      const opt = document.createElement("option");
      opt.value = lead.id;
      opt.textContent = lead.title;
      resultsSelect.appendChild(opt);
    }
  } catch (err) {
    resultsSelect.innerHTML = `<option value="">Search failed</option>`;
    setStatus(updateStatus, err.message, "err");
  }
}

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
    if (logContactCb.checked) {
      await logContact(config, schema, pageId, todayISO());
    }
    setStatus(updateStatus, logContactCb.checked ? "Note added + contact logged ✓" : "Note added ✓", "ok");
    updateNote.value = "";
  } catch (err) {
    setStatus(updateStatus, `Couldn't add note: ${err.message}`, "err");
  } finally {
    appendBtn.disabled = false;
    appendBtn.textContent = "Add note to card";
  }
});
