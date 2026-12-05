# Lead to Notion — Chrome extension

A one-click popup to capture a lead and save it straight into your Notion database.

Clicking the toolbar icon opens the extension in Chrome's **side panel**, which stays
open while you copy things from the page (a regular popup would close). The New lead
form also **auto-saves as you type** and restores on reopen, so nothing is lost.

A gear button in the header opens the settings page anytime. There are three tabs:

### New lead
Fields: Name, Website, LinkedIn URL, Deal Value, Service, Source (required) + Email
and Notes (optional).

- **Name → Card title** — type the person's first + last name; the **Card title**
  field auto-composes `Name x Company`, where Company is derived from the Website domain
  (drops `www.`, the path, and the `.com`/TLD, then capitalizes — e.g. `www.acme.com` →
  `Acme`). The Card title is **fully editable** — tweak it and it stops auto-updating;
  whatever it holds is what's saved as the Notion page title.
- **Sensible defaults on open** (an in-progress draft overrides them): Deal Value
  **2500**, Service **Discovery**, Source **Manual** — all changeable per lead.
- **Service** and **Source** are dropdowns pulled live from your database's options.
- **Notes** are written into the body of the card, date-stamped (e.g. `Jul 3 - …`),
  just like notes added later (open the lead in Notion to read them).
- **Deal Stage** is set to **"Lead"** automatically on every save.
- **URLs** — enter Website / LinkedIn with or without `https://`; they're always saved
  to Notion with an `https://` scheme (bare domains get it added, `http://` is upgraded).
- **Link mix-up check** — warns if the Website looks like a LinkedIn link, or the
  LinkedIn field isn't a `linkedin.com` link (catches paste swaps). Click Save again to
  keep them as-is.
- **Duplicate guard** — before saving, the Website and LinkedIn URL are normalized
  (protocol / `www.` / trailing slash stripped) and checked against the database. If
  a match already exists, you get a warning naming the existing card; click **Save**
  again to add it anyway.

### Add note
Search your database for an existing card by name (or leave the box blank for
recently edited cards), pick one, and append a note to its body — handy for logging
a follow-up without leaving the page you're on.

- Each note is **date-stamped** automatically (e.g. `Jul 3 - your note`).
- **Set status** (optional) — when you pick a card, this dropdown shows its **current**
  Deal Stage (the status also appears next to each card in the results list). Change it
  to move the card; leave it as-is to only add the note.
- **Also log contact** (ticked by default) sets the **Last contacted** column to today
  — this replicates the "Log contact (today)" Notion button, which can't be pressed
  through the API.

### Pipeline
An at-a-glance dashboard of the **active** pipeline — Lead, Qualified, Proposal,
Negotiation (closed/archived stages are left for the CRM itself):

- A **line chart** of total Deal Value summed per stage.
- A **breakdown list**: each of the four stages (with its win-probability weight), its
  card count and summed deal value, plus a total across the four.
- A **weighted forecast**: each stage's summed value × its win probability
  (Lead 10% · Qualified 25% · Proposal 50% · Negotiation 75%), summed. Weights live in
  `STAGE_WEIGHTS` in [popup.js](popup.js).
- An **Open CRM ↗** button that opens the Notion database in a new tab.

Numbers are read live when you open the tab; hit **Refresh** to recompute. The stage
list lives in `PIPELINE_STAGES` in [popup.js](popup.js) if you want to change it.

---

## 1. Create a Notion integration (get your token)

1. Go to **https://www.notion.so/my-integrations**.
2. Click **New integration**.
3. Give it a name (e.g. "Lead Capture"), pick your workspace, submit.
4. On the integration page, copy the **Internal Integration Secret** — it starts
   with `secret_` or `ntn_`. This is your **token**.

## 2. Share your database with the integration

1. Open your leads database in Notion.
2. Click the **•••** menu (top-right) → **Connections** → **Connect to** → pick the
   integration you just created.
   *(The extension can't see the database until you do this step.)*

## 3. Get your database ID

Open the database as a full page and look at the URL:

```
https://www.notion.so/yourworkspace/<32-CHARACTER-ID>?v=...
```

The 32-character chunk before the `?` is your **database ID**. You can also just
paste the whole URL into the settings page — it'll extract the ID for you.

## 4. Load the extension into Chrome

1. Go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder.
4. The "Lead to Notion" icon appears in your toolbar. (Pin it via the puzzle-piece
   menu for quick access.)

## 5. Configure it

1. Click the toolbar icon to open the side panel, then the **⚙ gear** (top-right) →
   settings. (Or right-click the icon → **Options**.)
2. Paste your **token** and **database ID**.
3. Click **Test connection** — it will confirm and list your database's columns
   with their types.
4. Under **Column mapping**, the defaults already match this database
   (`Email`, `Website`, `LinkedIn URL`, `Deal Value`, `Service(s)`, `Deal Stage`).
   Only change them if you rename columns. *(Name → title column, and Notes → card
   body, are handled automatically and aren't listed.)*
5. Click **Save settings**.

## 6. Use it

Click the toolbar icon to open the side panel, fill in the lead, hit **Save to
Notion**. The panel stays open while you switch tabs and copy details from the page,
and your input is auto-saved as a draft until you save. Done.

---

## Notes

- Your token is stored **locally on your device** (`chrome.storage.local`) and is
  only sent to `api.notion.com`. Because the token lives in the extension, keep
  this for **personal use** — don't publish it to the Chrome Web Store as-is.
- The extension reads your database schema on each save, so it adapts to your
  column types automatically (email, url, rich text, select, etc.).
- If a save fails, the popup shows Notion's error message (e.g. a column name that
  doesn't match, or the integration not being connected to the database).

## License

MIT, see [LICENSE](LICENSE). Free to use, change and share.
