// Shared helpers for talking to Notion and reading/writing extension config.

const NOTION_VERSION = "2022-06-28";
const NOTION_BASE = "https://api.notion.com/v1";

// Deal Stage is always set to this value on every new lead.
export const DEFAULT_STAGE = "Lead";

// Default column-name mapping. These match the user's "CRM" database out of the
// box; they can be overridden on the options page.
export const DEFAULT_PROP_MAP = {
  email: "Email",
  website: "Website",
  linkedin: "LinkedIn URL",
  dealValue: "Deal Value",
  services: "Service(s)",
  source: "Source",
  stage: "Deal Stage",
  lastContacted: "Last contacted"
};

export async function getConfig() {
  const stored = await chrome.storage.local.get(["token", "databaseId", "propMap"]);
  return {
    token: stored.token || "",
    databaseId: stored.databaseId || "",
    propMap: { ...DEFAULT_PROP_MAP, ...(stored.propMap || {}) }
  };
}

export async function saveConfig({ token, databaseId, propMap }) {
  await chrome.storage.local.set({ token, databaseId, propMap });
}

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json"
  };
}

// Reads the database definition so we can see its columns and their types.
export async function fetchDatabase(token, databaseId) {
  const res = await fetch(`${NOTION_BASE}/databases/${databaseId}`, {
    method: "GET",
    headers: headers(token)
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.message || `Notion returned ${res.status}`);
  }
  return body;
}

// Ensures a URL is stored with an https:// scheme (upgrades http, adds if missing).
export function ensureHttps(u) {
  const s = String(u).trim();
  if (!s) return "";
  return "https://" + s.replace(/^\s*https?:\/\//i, "");
}

// Turns a value into the shape Notion expects for a given property type.
// Falls back to rich text for anything unusual.
function formatValue(type, value) {
  switch (type) {
    case "title":
      return { title: [{ text: { content: String(value) } }] };
    case "rich_text":
      return { rich_text: [{ text: { content: String(value) } }] };
    case "email":
      return { email: String(value) };
    case "phone_number":
      return { phone_number: String(value) };
    case "url":
      return { url: ensureHttps(value) };
    case "number":
      return { number: Number(value) };
    case "select":
      return { select: { name: String(value) } };
    case "status":
      return { status: { name: String(value) } };
    case "multi_select": {
      const arr = Array.isArray(value) ? value : String(value).split(",");
      return { multi_select: arr.map((v) => ({ name: String(v).trim() })).filter((o) => o.name) };
    }
    case "date":
      return { date: { start: String(value) } };
    case "checkbox":
      return { checkbox: /^(true|yes|1)$/i.test(String(value).trim()) };
    default:
      return { rich_text: [{ text: { content: String(value) } }] };
  }
}

function hasValue(v) {
  if (v === undefined || v === null) return false;
  if (Array.isArray(v)) return v.length > 0;
  return String(v).trim() !== "";
}

// Builds the `properties` object for a new page, adapting to the real schema.
// `fields` may include: name, email, website, linkedin, dealValue, services.
export function buildProperties(schema, propMap, fields) {
  const props = {};
  const schemaProps = schema.properties || {};

  // Name always goes into whatever column is the database's title.
  const titleEntry = Object.entries(schemaProps).find(([, p]) => p.type === "title");
  if (hasValue(fields.name) && titleEntry) {
    const [titleName, titleProp] = titleEntry;
    props[titleName] = formatValue(titleProp.type, fields.name);
  }

  const mapping = {
    email: propMap.email,
    website: propMap.website,
    linkedin: propMap.linkedin,
    dealValue: propMap.dealValue,
    services: propMap.services,
    source: propMap.source
  };

  for (const [field, columnName] of Object.entries(mapping)) {
    if (!hasValue(fields[field]) || !columnName) continue;
    const prop = schemaProps[columnName];
    if (!prop) continue; // column not found — skip quietly
    props[columnName] = formatValue(prop.type, fields[field]);
  }

  // Deal Stage is always "Lead".
  if (propMap.stage && schemaProps[propMap.stage]) {
    props[propMap.stage] = formatValue(schemaProps[propMap.stage].type, DEFAULT_STAGE);
  }

  return props;
}

// Notes become the body content of the new page (one paragraph block).
function buildChildren(fields) {
  if (!hasValue(fields.notes)) return [];
  return [
    {
      object: "block",
      type: "paragraph",
      paragraph: { rich_text: [{ type: "text", text: { content: String(fields.notes).trim() } }] }
    }
  ];
}

// Creates the page using a schema we already have in hand (no extra fetch).
export async function createPageFromSchema(config, schema, fields) {
  const { token, databaseId, propMap } = config;
  const properties = buildProperties(schema, propMap, fields);
  const children = buildChildren(fields);

  const payload = { parent: { database_id: databaseId }, properties };
  if (children.length) payload.children = children;

  const res = await fetch(`${NOTION_BASE}/pages`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify(payload)
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.message || `Notion returned ${res.status}`);
  }
  return body;
}

// Convenience: fetch the schema, then create the page.
export async function createLeadPage(config, fields) {
  const schema = await fetchDatabase(config.token, config.databaseId);
  return createPageFromSchema(config, schema, fields);
}

// Pulls the option names for a multi_select column (e.g. Service(s)).
export function multiSelectOptions(schema, columnName) {
  const prop = (schema.properties || {})[columnName];
  if (!prop || prop.type !== "multi_select") return [];
  return prop.multi_select.options.map((o) => o.name);
}

// Pulls the option names for a status column (e.g. Deal Stage).
export function statusOptions(schema, columnName) {
  const prop = (schema.properties || {})[columnName];
  if (!prop || prop.type !== "status") return [];
  return prop.status.options.map((o) => o.name);
}

// Pulls option names for any choice column (select / multi_select / status).
export function optionsFor(schema, columnName) {
  const prop = (schema.properties || {})[columnName];
  if (!prop) return [];
  if (prop.type === "select") return prop.select.options.map((o) => o.name);
  if (prop.type === "multi_select") return prop.multi_select.options.map((o) => o.name);
  if (prop.type === "status") return prop.status.options.map((o) => o.name);
  return [];
}

// Derives a company label from a website domain: strips protocol/www/path and TLD,
// then capitalizes. e.g. "https://www.acme.com/team" -> "Acme".
export function companyFromWebsite(url) {
  const host = String(url).trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
  const label = host.split(".")[0];
  if (!label) return "";
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Sets the status (Deal Stage) of an existing card.
export async function updateStatus(config, schema, pageId, statusValue) {
  const col = config.propMap.stage;
  if (!col || !statusValue || !(schema.properties || {})[col]) return null;
  const res = await fetch(`${NOTION_BASE}/pages/${pageId}`, {
    method: "PATCH",
    headers: headers(config.token),
    body: JSON.stringify({ properties: { [col]: { status: { name: statusValue } } } })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `Notion returned ${res.status}`);
  return body;
}

// --- Editing existing cards ---------------------------------------------------

export function titlePropertyName(schema) {
  const entry = Object.entries(schema.properties || {}).find(([, p]) => p.type === "title");
  return entry ? entry[0] : null;
}

function titleText(page, titleName) {
  const rt = page.properties?.[titleName]?.title || [];
  return rt.map((t) => t.plain_text).join("") || "(untitled)";
}

function statusText(page, col) {
  return page.properties?.[col]?.status?.name || "";
}

// Searches the database by card title. Empty query returns recently edited cards.
export async function searchLeads(config, schema, query) {
  const titleName = titlePropertyName(schema);
  const payload = {
    page_size: 25,
    sorts: [{ timestamp: "last_edited_time", direction: "descending" }]
  };
  if (query && titleName) {
    payload.filter = { property: titleName, title: { contains: query } };
  }
  const res = await fetch(`${NOTION_BASE}/databases/${config.databaseId}/query`, {
    method: "POST",
    headers: headers(config.token),
    body: JSON.stringify(payload)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `Notion returned ${res.status}`);
  return (body.results || []).map((page) => ({
    id: page.id,
    title: titleText(page, titleName),
    status: statusText(page, config.propMap.stage)
  }));
}

// Normalizes a URL for comparison: lowercase, no protocol / www / trailing slash.
export function normalizeUrl(u) {
  if (!u) return "";
  return String(u).trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

// Checks whether the given website / LinkedIn URL already exists in the database.
// Returns an array of matching cards: { id, title, website, linkedin }.
export async function findDuplicates(config, schema, { website, linkedin }) {
  const nw = normalizeUrl(website);
  const nl = normalizeUrl(linkedin);
  const websiteCol = config.propMap.website;
  const linkedinCol = config.propMap.linkedin;
  const props = schema.properties || {};

  const or = [];
  if (nw && props[websiteCol]) or.push({ property: websiteCol, url: { contains: nw } });
  if (nl && props[linkedinCol]) or.push({ property: linkedinCol, url: { contains: nl } });
  if (!or.length) return [];

  const res = await fetch(`${NOTION_BASE}/databases/${config.databaseId}/query`, {
    method: "POST",
    headers: headers(config.token),
    body: JSON.stringify({ filter: or.length === 1 ? or[0] : { or }, page_size: 50 })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `Notion returned ${res.status}`);

  const titleName = titlePropertyName(schema);
  const matches = [];
  for (const page of body.results || []) {
    const w = normalizeUrl(page.properties?.[websiteCol]?.url || "");
    const l = normalizeUrl(page.properties?.[linkedinCol]?.url || "");
    const hitWebsite = !!nw && w === nw;
    const hitLinkedin = !!nl && l === nl;
    if (hitWebsite || hitLinkedin) {
      matches.push({ id: page.id, title: titleText(page, titleName), website: hitWebsite, linkedin: hitLinkedin });
    }
  }
  return matches;
}

// Replicates the "Log contact (today)" button: sets Last contacted to a date.
export async function logContact(config, schema, pageId, isoDate) {
  const col = config.propMap.lastContacted;
  if (!col || !(schema.properties || {})[col]) return null;
  const res = await fetch(`${NOTION_BASE}/pages/${pageId}`, {
    method: "PATCH",
    headers: headers(config.token),
    body: JSON.stringify({ properties: { [col]: { date: { start: isoDate } } } })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `Notion returned ${res.status}`);
  return body;
}

// Aggregates cards by Deal Stage: count and summed Deal Value.
// `onlyStages` (optional) restricts and orders which stages are returned; the
// total covers only those. Returns { rows: [{stage, count, sum}], total, url }.
export async function computePipeline(config, schema, onlyStages) {
  const stageCol = config.propMap.stage;
  const valueCol = config.propMap.dealValue;
  const stages = statusOptions(schema, stageCol);
  const totals = {};
  stages.forEach((s) => { totals[s] = { count: 0, sum: 0 }; });

  let cursor;
  do {
    const payload = { page_size: 100 };
    if (cursor) payload.start_cursor = cursor;
    const res = await fetch(`${NOTION_BASE}/databases/${config.databaseId}/query`, {
      method: "POST",
      headers: headers(config.token),
      body: JSON.stringify(payload)
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.message || `Notion returned ${res.status}`);
    for (const page of body.results || []) {
      const st = page.properties?.[stageCol]?.status?.name;
      const val = Number(page.properties?.[valueCol]?.number) || 0;
      if (!st) continue;
      if (!totals[st]) totals[st] = { count: 0, sum: 0 }; // stage outside the known options
      totals[st].count += 1;
      totals[st].sum += val;
    }
    cursor = body.has_more ? body.next_cursor : null;
  } while (cursor);

  const wanted = onlyStages && onlyStages.length
    ? onlyStages.filter((s) => s in totals)
    : Object.keys(totals);
  const rows = wanted.map((stage) => ({ stage, count: totals[stage].count, sum: totals[stage].sum }));
  const total = rows.reduce((a, r) => ({ count: a.count + r.count, sum: a.sum + r.sum }), { count: 0, sum: 0 });
  return { rows, total, url: schema.url };
}

// Appends a note as a new paragraph in the card's body.
export async function appendNote(config, pageId, text) {
  const res = await fetch(`${NOTION_BASE}/blocks/${pageId}/children`, {
    method: "PATCH",
    headers: headers(config.token),
    body: JSON.stringify({
      children: [
        {
          object: "block",
          type: "paragraph",
          paragraph: { rich_text: [{ type: "text", text: { content: text } }] }
        }
      ]
    })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `Notion returned ${res.status}`);
  return body;
}
