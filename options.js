import { getConfig, saveConfig, fetchDatabase, DEFAULT_PROP_MAP } from "./notion.js";

const els = {
  token: document.getElementById("token"),
  databaseId: document.getElementById("databaseId"),
  mapEmail: document.getElementById("map-email"),
  mapWebsite: document.getElementById("map-website"),
  mapLinkedin: document.getElementById("map-linkedin"),
  mapDealValue: document.getElementById("map-dealValue"),
  mapServices: document.getElementById("map-services"),
  mapSource: document.getElementById("map-source"),
  mapStage: document.getElementById("map-stage"),
  mapLastContacted: document.getElementById("map-lastContacted"),
  testBtn: document.getElementById("test-btn"),
  testStatus: document.getElementById("test-status"),
  schemaList: document.getElementById("schema-list"),
  saveBtn: document.getElementById("save-btn"),
  status: document.getElementById("status")
};

function normalizeId(raw) {
  // Accept a pasted URL or a bare id; pull out the 32-char hex chunk.
  const match = raw.replace(/-/g, "").match(/[0-9a-fA-F]{32}/);
  return match ? match[0] : raw.trim();
}

function showStatus(el, message, kind) {
  el.textContent = message;
  el.className = `status show ${kind}`;
}

(async function init() {
  const cfg = await getConfig();
  els.token.value = cfg.token;
  els.databaseId.value = cfg.databaseId;
  els.mapEmail.value = cfg.propMap.email ?? DEFAULT_PROP_MAP.email;
  els.mapWebsite.value = cfg.propMap.website ?? DEFAULT_PROP_MAP.website;
  els.mapLinkedin.value = cfg.propMap.linkedin ?? DEFAULT_PROP_MAP.linkedin;
  els.mapDealValue.value = cfg.propMap.dealValue ?? DEFAULT_PROP_MAP.dealValue;
  els.mapServices.value = cfg.propMap.services ?? DEFAULT_PROP_MAP.services;
  els.mapSource.value = cfg.propMap.source ?? DEFAULT_PROP_MAP.source;
  els.mapStage.value = cfg.propMap.stage ?? DEFAULT_PROP_MAP.stage;
  els.mapLastContacted.value = cfg.propMap.lastContacted ?? DEFAULT_PROP_MAP.lastContacted;
})();

els.testBtn.addEventListener("click", async () => {
  els.schemaList.innerHTML = "";
  els.testStatus.textContent = "Checking…";
  const token = els.token.value.trim();
  const databaseId = normalizeId(els.databaseId.value);

  if (!token || !databaseId) {
    els.testStatus.textContent = "Enter a token and database ID first.";
    return;
  }

  try {
    const db = await fetchDatabase(token, databaseId);
    const title = (db.title || []).map((t) => t.plain_text).join("") || "(untitled)";
    els.testStatus.textContent = `Connected to “${title}” ✓`;
    for (const [name, prop] of Object.entries(db.properties || {})) {
      const li = document.createElement("li");
      const nameSpan = document.createElement("span");
      nameSpan.textContent = name;
      const typeSpan = document.createElement("span");
      typeSpan.className = "type";
      typeSpan.textContent = prop.type;
      li.append(nameSpan, typeSpan);
      els.schemaList.appendChild(li);
    }
  } catch (err) {
    els.testStatus.textContent = `Failed: ${err.message}`;
  }
});

els.saveBtn.addEventListener("click", async () => {
  const config = {
    token: els.token.value.trim(),
    databaseId: normalizeId(els.databaseId.value),
    propMap: {
      email: els.mapEmail.value.trim(),
      website: els.mapWebsite.value.trim(),
      linkedin: els.mapLinkedin.value.trim(),
      dealValue: els.mapDealValue.value.trim(),
      services: els.mapServices.value.trim(),
      source: els.mapSource.value.trim(),
      stage: els.mapStage.value.trim(),
      lastContacted: els.mapLastContacted.value.trim()
    }
  };
  await saveConfig(config);
  els.databaseId.value = config.databaseId; // reflect the normalized id
  showStatus(els.status, "Settings saved ✓", "ok");
});
