# Chrome Web Store submission kit — Lead to Notion

The release ZIP (`lead-to-notion-v1.2.0.zip`, from the GitHub release) is Web-Store-ready
as-is: Manifest V3, all files at the archive root, no remote code. Upload that same ZIP.

## Steps
1. Create a Chrome Web Store developer account (one-time **$5** fee):
   https://chrome.google.com/webstore/devconsole
2. **New item** → upload `lead-to-notion-v1.2.0.zip`.
3. Fill in the listing (copy below).
4. Upload the graphic assets (see "Assets you must create").
5. Complete the **Privacy** tab (single purpose, permission justifications, data disclosures,
   privacy policy URL).
6. **Submit for review** (typically a few days).

## Listing copy (paste-ready)

**Name:** Lead to Notion

**Summary** (max 132 chars):
Save leads to your Notion CRM in one click. Capture, add notes, and track your pipeline without leaving the page.

**Category:** Workflow & Planning (or Productivity)

**Language:** English

**Detailed description:**
Lead to Notion turns your Notion database into a working CRM. Open the side panel next to any
page, fill one short form, and the lead lands straight in your Notion database — with the card
title, deal value, and pipeline stage already set.

Three tabs, one job: keep your CRM current.
- New lead — type a name and website; the card title fills itself as "Name x Company", with smart defaults so most leads take about ten seconds. A duplicate check warns you before you save the same lead twice.
- Add note — search a card by name and append a date-stamped note. Move it to a new stage and mark it contacted today.
- Pipeline — see deal value by stage on a simple chart, with a weighted forecast of what your pipeline is really worth.

Your Notion token is stored locally on your device and is only ever sent to Notion's official
API. Nothing runs on our servers. Free, no account needed.

Setup guide: https://lead-to-notion.com

## Privacy tab

**Single purpose:**
Lead to Notion captures a lead into your own Notion database and updates existing records. Its
single purpose is creating and updating CRM records in Notion.

**Permission justifications:**
- `storage` — Stores your Notion integration token, database ID, and column mapping locally so you don't re-enter them, plus an auto-saved draft of the in-progress lead form.
- `sidePanel` — The UI runs in Chrome's side panel so it stays open while you read the page you're capturing a lead from.
- Host permission `https://api.notion.com/*` — The extension talks directly to the official Notion API to create and update pages in your database. It contacts no other server.

**Data usage disclosures:**
- The extension handles the lead details you type (name, email, website) — used only to write to your Notion database. Not sold. Not transferred to the developer.
- It stores your Notion authentication token locally and sends it only to Notion's API.
- Privacy policy URL: https://lead-to-notion.com/privacy

## Assets you must create
- Store icon 128×128 — already have `icons/icon128.png`. ✓
- At least one screenshot, 1280×800 or 640×400 (capture the side panel with the New lead / Pipeline tabs). Required.
- Optional: small promo tile 440×280, marquee 1400×560.

## Before public launch — onboarding note
The default column mapping (Email, Website, LinkedIn URL, Deal Value, Service(s), Source, Deal
Stage, Last contacted) matches one specific Notion database. A brand-new user whose database has
different columns will hit a Notion error on first save until they remap on the options page.
For a public Web Store launch, consider a clearer first-run flow (or auto-mapping by detecting
column types) so a fresh install works without manual setup.
