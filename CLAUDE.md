# CLAUDE.md — Lead to Notion Chrome extension

A Manifest V3 Chrome extension that captures leads into a Notion CRM database and
appends date-stamped notes to existing cards. Personal-use tool for a single user
(their Notion token lives in `chrome.storage`, never in the code — do **not**
hardcode secrets or publish to the Web Store as-is).

The UI runs in the **side panel** (not a popup) so it stays open while the user copies
from the page. The New lead form **auto-saves a draft** to `chrome.storage.local`
(`leadDraft`) on every edit and restores it on open, so nothing is lost if the panel
closes; the draft is cleared on a successful save.

Repo: https://github.com/busyeugene/lead-to-notion (**public**, as of 2026-07-16). Releases and
source are world-visible, so never commit a token or any secret. Scanned clean at v1.1.0
(nothing secret-bearing changed in v1.2.0, which was icons/CSS/HTML only).

Marketing site + setup guide: https://lead-to-notion.com (separate repo, see
`E:\Claude projects\Website LEAD TO NOTION`). Its Download button points at
`/releases/latest`, so **cutting a new release is what ships an update to users**.

## Architecture

Vanilla JS, no build step, no dependencies. Extension pages call the Notion API
directly (allowed cross-origin because `host_permissions` includes
`https://api.notion.com/*`).

| File | Role |
|------|------|
| `manifest.json` | MV3 manifest — side panel, options page, `storage`+`sidePanel` permissions, Notion host permission, busyless icons |
| `background.js` | Service worker: `setPanelBehavior({ openPanelOnActionClick: true })` so the icon opens the side panel |
| `notion.js` | ES module: all Notion API calls + config read/write. Imported by both popup and options |
| `popup.js` / `popup.html` | The side-panel UI (also the panel's `default_path`): three tabs (New lead / Add note / Pipeline) |
| `options.js` / `options.html` | Settings page: token, database ID, column mapping, "Test connection" |
| `styles.css` | Design system mirroring lead-to-notion.com, light + dark via `prefers-color-scheme` |
| `icons/` | busyless app icons (16/32/48/128) + `busyless-mark.png` (96px, used in the UI headers) |
| `fonts/` | Inter woff2 subsets (latin + latin-ext), copied from the website build — the site's typeface |

## Design system

Mirrors **lead-to-notion.com** (see `E:\Claude projects\Website LEAD TO NOTION`, `landing.css`):
Inter, Notion-warm neutrals (ink `#37352f`, sunken `#f7f6f3`), and **busyless teal `#004040`
as the single accent**. The CSS var is `--accent` (`--accent-strong` `#005c5c`, `--accent-tint`,
`--accent-text`); popup.js writes `var(--accent)` into the inline pipeline chart, so **don't
rename it without updating popup.js**. Dark mode lightens the accent to `#2e7d7d` /
text `#7cc4c4`, since `#004040` is unreadable on a dark surface.

Logo is the **busyless mark** (teal Penrose disc): `busyless-mark.png` at the repo root is the
192px master, and every icon is regenerated from it with Python/PIL (LANCZOS; the 16px one gets
a `MaxFilter(5)` + unsharp pass, otherwise the line-work turns to mush). Both UI headers show
`icons/busyless-mark.png`.

Both pages end with "Made with love by **busy people**" linking to https://busyless.space/,
matching the website footer (`.made`).

## Notion integration

- API version pinned to `2022-06-28`. Base `https://api.notion.com/v1`.
- **Schema-adaptive:** on open, the popup GETs the database schema once (`fetchDatabase`)
  and reuses it. `buildProperties` formats each value to the column's actual type, and
  the **title** column is auto-detected (Name always goes to whichever column is `type:
  "title"`), so we never assume column names for the title.
- **Column mapping** (`propMap`, editable on the options page) — defaults match this
  user's "CRM" database:
  - `email` → Email (email) · `website` → Website (url) · `linkedin` → LinkedIn URL (url)
  - `dealValue` → Deal Value (number) · `services` → Service(s) (multi_select)
  - `source` → Source (select) · `stage` → Deal Stage (status) · `lastContacted` → Last contacted (date)
  - Name → the title column (auto). Notes → the page **body** (paragraph block), not a property.
- Config stored in `chrome.storage.local`: `{ token, databaseId, propMap }`.
  `normalizeId()` on the options page extracts the 32-char id from a pasted URL.

### Key behaviors
- **New lead:** required fields except Email and Notes. Defaults on open (a restored
  draft overrides them): Deal Value `2500`, Service `Discovery`, Source `Manual`. Deal
  Stage is always set to `"Lead"`. The **title** is composed as `"{typed name} x
  {Company}"`, where Company comes from the Website domain via `companyFromWebsite`
  (strip protocol/`www.`/path, take the first label, capitalize). This shows in an
  editable **Card title** field (`#card-title`) that auto-updates from Name+Website
  until the user edits it (divergence tracked via `lastAutoTitle`); its value is saved.
  Notes are date-stamped (`Jul 3 - …`) into the card body, same as the Add note tab.
  A **link mix-up check** warns (soft, `bypassUrlCheck`) if Website contains
  `linkedin.com` or LinkedIn doesn't.
  Website/LinkedIn accept bare domains (inputs are `type="text"`, not `url`) and are
  stored with an `https://` scheme via `ensureHttps` (applied to any url property in
  `formatValue`). Before saving, `findDuplicates` normalizes Website/LinkedIn (strip
  protocol/`www.`/trailing slash, lowercase) and checks the DB; a match warns once,
  second click saves.
- **Add note:** searches by **title** only (`searchLeads`), appends a date-stamped
  paragraph (`Jul 3 - …`) to the card body, optionally logs contact (sets Last
  contacted = today, replicating the "Log contact (today)" Notion button, which the
  API can't press), and optionally changes status. Picking a card pre-selects its
  current status; status is only PATCHed when actually changed.
- **Pipeline:** `computePipeline` paginates the whole DB and aggregates count + summed
  Deal Value per stage. The popup restricts to `PIPELINE_STAGES`
  (`["Lead","Qualified","Proposal","Negotiation"]`) and draws an inline-SVG line chart
  + breakdown + total + a **weighted forecast** (Σ stage sum × `STAGE_WEIGHTS`:
  Lead .1 / Qualified .25 / Proposal .5 / Negotiation .75), with an Open-CRM link
  (`schema.url`).

## Conventions
- Popup element IDs are load-bearing (JS queries them) — keep them when editing HTML.
- Tabs: `.tab[data-tab]` toggles `.panel[data-panel]` via the `.active` class + `hidden`.
- The imported `updateStatus` is aliased to `setCardStatus` to avoid colliding with the
  `updateStatus` DOM element const in popup.js.

## Testing / running
- Load: `chrome://extensions` → Developer mode → Load unpacked → this folder. **Reload
  the extension after any file change.**
- API checks during a session are done with `curl` against the live DB (needs the
  current integration token — ask the user for it; it is not stored in the repo). When
  creating test cards, PATCH `{"in_trash": true}` afterward to clean up.

## Git
- Auto-commit + push after each completed change (user preference). End commit messages
  with the `Co-Authored-By: Claude Opus 4.8 (1M context)` trailer.

## Releasing

`manifest.json` `version` is the source of truth; tag the release to match it (**v1.2.0**, the
busyless rebrand, is the current public release, with `lead-to-notion-v1.2.0.zip` attached).
Package only the runtime
files (`manifest.json`, `background.js`, `notion.js`, `popup.*`, `options.*`, `styles.css`,
`icons/`, `fonts/`) with `manifest.json` at the **zip root**, not nested in a folder. The same zip is
what the Chrome Web Store wants. Then:

```bash
gh release create vX.Y.Z <zip> -R busyeugene/lead-to-notion --title "..." --notes "..."
```

## Open items / next up
- **Chrome Web Store:** paste-ready submission kit in `CHROME_WEB_STORE.md` (listing copy,
  permission justifications, privacy answers). Needs a developer account ($5), at least one
  screenshot, and a submit.
- **First-run onboarding** is the main blocker for a public launch: the default column mapping
  matches one specific Notion database, so a new user hits a Notion error on first save until
  they remap on the options page. Consider auto-mapping by detecting column types, or a guided
  first-run. https://lead-to-notion.com/guide Part 3 documents the manual workaround.
- **"Grab from current page"** button — auto-fill Name/Website/LinkedIn from the active
  tab (esp. LinkedIn company/profile pages). Needs `activeTab`/`scripting` permission.
- Possible Pipeline extras: average deal size per stage, weighted forecast.
- **Security:** the Notion token was shared in chat on 2026-07-03 — user should rotate
  it at notion.so/my-integrations and update the settings page.
