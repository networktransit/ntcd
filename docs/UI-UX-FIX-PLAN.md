# Connect UI/UX — Issue Register and Fix Build Plan

**Status:** APPROVED AND IMPLEMENTED ON STAGING — final deployed state recorded below; this document remains the issue register and evidence record.
**Date:** 2027-01-02
**Target reviewed:** `https://10.20.30.164/` (staging, authenticated administrator `adib`, light admin default)
**Source reviewed:** `/Users/adib/Documents/opencode/connect/ntcd`
**Authoritative design context:** `DESIGN.md`, `design/prototypes/connect-app-prototype.html`, `design/prototypes/connect-wordmark-logo-resize-new.svg` (latest supplied wordmark; earlier version preserved)

---

## 0. Current state and evidence basis

### Already deployed and verified

The combined UI candidate and all approved follow-up batches are live on staging. Current served hashes match the final deployed build:

| Asset | SHA-256 |
|---|---|
| `public/scripts/custom.js` | `4d719a313e6a9d0a5de989d217e36bd510033c71a65455634003339ab1ee5faf` |
| `public/styles/custom.css` | `cd2162c28a2f564034eceb3eeedbcef7e04d801526537a20cdfd1797ad0db48b` |
| `views/default.handlebars` | `66066eb7b91099dcf62674d1d724bdd849f4536af12e258da2f61e1f76afc6c2` |
| `views/default-min.handlebars` | `28f71237739b3cd6f93cddc20ce67ddd135abd360ae08492dabf6be1ae7e9aae` |
| `views/default3.handlebars` | `599233f1710169a4872a6948fa31d6715506d58fe309c8b8c90e0b9a8bade743` |
| `views/default3-min.handlebars` | `4880848eab1dc9a9c3421cb7cc565b7625754cd53de1edbc478a069368f2eece` |
| `meshuser.js` | `5d6a5be67b59a087145b035318a9477ddb00cc4faa369eb59c9c32820dc6f440` |
| `public/images/connect-wordmark-logo-resized.svg` | `cdfc2c2b548bcabe446e0e81d99485e4c6aae9b9f67f1f0a72a1084ffaf74c8b` |

- Service: `meshcentral.service` active, `MainPID=239030`, `NRestarts=9`, started `2027-01-02 16:17:14 +08`.
- Full local suite: **471 passed, 0 failed, 0 skipped**.
- Full candidate suite: **471 passed, 0 failed, 0 skipped**.
- Detector source scans for final `custom.js`, `custom.css` and all four templates: **`[]`** (no findings).
- `node --check` on `custom.js`: clean. `node scripts/sync-modal-min.js --check`: clean. `git diff --check`: clean.
- Staging deployment backups:
  - `/home/ntadmin/connect-ui-20270102-final-all/backup/` (all eight assets before the final deploy)
  - `/home/ntadmin/connect-ui-20270102-final-css/backup/custom.css`
  - `/home/ntadmin/connect-ui-20270102-followup/backup/` (includes `meshcentral-config.json`)
  - `/home/ntadmin/connect-ui-20270102-post-audit/backup/`
  - `/home/ntadmin/connect-ui-20270101/backup/`
- `Content-Encoding: br` is active for served JS, CSS and SVG (`settings.compression = true`). The minified production assets come from `npm run build:assets`; the editable source remains unminified.

### Evidence sources

1. **Impeccable Critique** — dual-agent run (Assessment A design review: `ses_d2db92185ffejnRbMRJa1ZfBhy`; Assessment B detector/browser evidence: `ses_d2db9070bffevg1Op4nFT703f8`). Pre-fix score: **22/40 (Acceptable)**. Snapshot: `.impeccable/critique/2027-01-01T18-13-10Z__10-20-30-164.md`.
2. **Impeccable Audit** — pre-fix score: **8/20 (Poor)**; **35 issues: P0 0, P1 13, P2 14, P3 8**.
3. **Independent live finding-by-finding verification** after the first remediation deployment (`ses_d2d51ea1fffeT8452jhl4c08re`).
4. **Prototype comparison** against the three supplied approved prototype screenshots and the inline CSS in `design/prototypes/connect-app-prototype.html`.
5. **Follow-up remediation verification** (CSS/JS/template follow-up agents plus local and candidate 363-test suites).

**Scoring caveat:** the 22/40 and 8/20 scores are the pre-fix baseline. The concrete detector and live checks were rerun after fixes, but a fresh full dual-agent critique/audit has not been scored again yet.

### Detector/overlay limitations

- Direct live-URL detector scan failed on self-signed HTTPS (`net::ERR_CERT_AUTHORITY_INVALID`). The live login page was scanned with a temporary certificate-ignoring Chromium wrapper; the authenticated DOM snapshot and source files were scanned separately.
- The live overlay injection was blocked by the staging CSP (`script-src-elem` for `http://localhost:8400/detect.js`; `connect-src`/`img-src` for health probes). No overlay is claimed. Fallback evidence is the CLI detector, rendered-DOM snapshots and direct browser measurements.
- The built-in browser blocks `Emulation.setDeviceMetricsOverride`; authenticated 390px/635px results were measured using same-origin sized frames, and login was measured in a clean Playwright context.
- Operator/auditor live authenticated sessions were not available; those states are covered by automated browser fixtures, not live account sign-in.

---

## 1. Complete issue register

### 1.1 Impeccable Audit findings (35)

Status key: **LIVE** = verified on deployed staging; **TEST** = fixed and covered by real-Chrome tests, not re-clicked live; **PARTIAL** = some remaining work; **CONSTRAINT** = deliberately not changed; **ACCEPTED** = product decision by user.

| ID | Sev | Finding | Status after deployed fixes | Evidence / remaining work |
|---|---|---|---|---|
| 1 | P1 | Admin light theme lost at ≤850px and 200% zoom | **LIVE FIXED** | 390/635/850/851/1270px all use `#f6f8fc` canvas and `#26344c` ink; live CSS no longer wraps the light shell in `@media (min-width:851px)`. |
| 2 | P1 | Mobile panels pushed `left:72px`, clipping controls | **LIVE FIXED** | At 390px all five panels (`#ntSettingsPanel`, `#ntAccessPanel`, `#ntVaultPanel`, `#ntSessionPolicyPanel`, `#ntLiveSessionsPanel`) are `left:0/right:0/width:390`; Refresh fits at x=16, 92×44. |
| 3 | P1 | Light-admin contrast failures | **FIXED (tests + live spot checks)** | Footer Terms 7.49:1, summary eyebrow 7.04:1, intro 5.62:1, Download button 6.62:1, table headers 7.31:1, KPI label 5.97:1, Linux 7.18:1, breadcrumb 5.97:1, placeholders 5.97:1, notification X 12.52:1. Remaining summary small labels/arrows were fixed in the follow-up CSS pass (`#52657d`, `#3657b3`). |
| 4 | P1 | Access Groups / Assign Groups dark rows on light modal | **LIVE FIXED** | Access Groups rows are white with `#26344c` text; Assign Groups rows are light with `#26344c` text; descriptions ≥5.97:1; responsive at 390px. |
| 5 | P1 | Login has no visible keyboard focus | **LIVE FIXED** | `#username`, `#password`, `#loginButton` all match `:focus-visible` with `outline: solid 3px rgb(54,87,179)` and 2px offset. |
| 6 | P1 | Login blocks pinch zoom | **LIVE FIXED** | Runtime viewport after head bootstrap: `user-scalable=1,initial-scale=1,minimum-scale=1` (no `maximum-scale`). Raw server HTML still contains `maximum-scale=1` until `custom.js` runs. |
| 7 | P1 | Login `<html>` lacks `lang` | **LIVE FIXED** | `document.documentElement.lang === "en"` after head bootstrap; raw upstream `login2.handlebars` is not in this repository and still omits it until JS runs. |
| 8 | P1 | View-selector `span[role=button]` not keyboard operable | **FIXED (tests)** | `#devViewButton1..5` now activate on Enter and Space once via `onkeydown` with `preventDefault`/`!repeat`; `#devViewButton4` (Map) is hidden on staging. |
| 9 | P1 | Unnamed search/filter/sort/checkbox/DNS controls | **LIVE FIXED** | Strict visible-control name scan: 79 controls at 1270px → 0 unnamed; 66 at 390px → 0 unnamed. Names include Search devices, Filter devices, Sort devices, Device size, Filter users, Select user …, Search access groups, DNS server. |
| 10 | P1 | 719KB wordmark SVG embeds two PNGs | **USER-SUPPLIED REPLACEMENT / CONSTRAINT** | The user supplied `connect-wordmark-logo-resize-new.svg` (718,995 B, SHA-256 `cdfc2c2b…`); the runtime copy is byte-identical to that new version and the earlier `connect-wordmark-logo-resize.svg` is preserved. Compression applies (`Content-Encoding: br`). Further shrinking requires a new optimized asset from the user. |
| 11 | P1 | Hidden 759KB `/commander.ashx` iframe eager load | **LIVE FIXED** | `#p14iframe` is `about:blank` on load; no `/commander.ashx` resource request; loaded on demand from view 14. |
| 12 | P1 | Unminified/uncompressed/uncached assets | **PARTIAL** | Brotli compression is now enabled and verified (`Content-Encoding: br` for JS/CSS/SVG). `Cache-Control: public, max-age=0` and unminified 653KB JS / 459KB CSS remain. |
| 13 | P1 | Login legacy unthemed UI | **LIVE FIXED** | Connect light white 360px panel, system font, 44px white inputs/button, `#3657b3` primary, labels, reduced-motion preserved, 390px responsive. |
| 14 | P2 | Missing h1/main/nav/footer landmarks and skip link | **LIVE FIXED** | Skip link is first Tab stop and appears at 178×44 on focus; `#column_l role="main" tabindex="-1"`, Primary/Breadcrumb nav labels, banner/contentinfo roles, hidden `h1#ntPageHeading`. |
| 15 | P2 | Modal focus restore / inert background | **FIXED (tests + live check)** | Access Groups captures invoker, focuses first field, makes background inert, restores focus on Cancel/Escape; selected tests for admin/classic pass. |
| 16 | P2 | Custom/native tabs missing selected state | **FIXED (tests + live spot check)** | Device tabs use `aria-pressed`; Session Audit/Vault/Access/Settings/Policy use `role=tab` + `aria-selected`; native Summary/Events/Report and Server submenu tabs now use `role=tablist`/`role=tab` + `aria-selected`, updated by `go()` and custom sync. |
| 17 | P2 | Functional text below 12px | **FIXED (tests + live spot checks)** | Raised `.nt-admin-nav-label`, eyebrows, stat labels, device address, summary table headers, audit dates/eyebrows, group counts, settings hints, notification badge, vault empty cells and audit recording dates to ≥12px (except icon-only sizing constraints, verified). |
| 18 | P2 | Touch targets <44px | **LIVE FIXED for sampled flows** | 390px scans: 0 controls under 44px on All Devices (after gear fix) and 0 on Users Account; panels 0 clipped; login controls 44px. Desktop keeps compact 36px density. |
| 19 | P2 | Admin dark appearance unreachable | **ACCEPTED / KEPT HIDDEN** | User chose “Keep hidden, fix mobile/light first”. `#ntConnectAppearance` remains `display:none`, no `nt-admin-dark-preview` is applied. Known dark gaps remain for a future phase (Users Account 1.61:1, white logo sticker, notification, login). |
| 20 | P2 | Theme hard-coded literals / `!important` | **PARTIAL** | New light overrides use literal colors; no semantic light token block yet. Audit count: 2,227 hex literals / 573 unique / 0 `:root` blocks / 450 `var(--)`; 257 light `body.nt-full-admin` rules with 326 hex literals and 0 `var()`. |
| 21 | P2 | Legacy dark base remains active under light admin | **LIVE FIXED for sampled widgets** | Light body/container color-scheme; Events `td.DevSt` now `rgb(238,243,250)`/`rgb(52,74,103)`; user menu white; user checkboxes light `rgb(232,237,244)`; group Refresh white. |
| 22 | P2 | Perpetual 180–2500ms intervals + width transitions | **PARTIAL** | All three `transition: width` progress-bar rules removed. Live All Devices still creates **28 active intervals** (source has 32 `setInterval(` calls); no observer/event refactor yet. |
| 23 | P2 | Live/checkout drift | **FIXED for CSS; intended production build** | Live `custom.css`/`custom.js` are the minified output of the final checkout (`npm run build:assets`), with the two intentional staging placeholder values (`irfan.syah`, `10.20.30.164/24`) retained in the candidate JS; login markup comes from upstream `login2.handlebars`, which is not tracked in this repo. |
| 24 | P2 | Sidebar DOM order vs visual order; CSS-generated labels | **FIXED (tests + live spot check)** | Nav links use real `.nt-nav-text` spans with `::after` suppressed; DOM order is All Devices, Summary, Session Audit, Session Policy, Live Sessions, My Files, Credential Vault, Access Control, Users Account, Settings, Account, My Server; section labels are inserted in DOM position (Workspace before All Devices, Manage before Credential Vault). |
| 25 | P2 | Notification role/live and close contrast/size | **LIVE FIXED** | `#notifiyBox` `role="status" aria-live="polite" aria-label="Notifications"`; close 44×44, 12.52:1; timestamp 5.97:1; notification content 14px. |
| 26 | P2 | Login placeholder-only labels | **LIVE FIXED** | Persistent labels “Username or email”, “Password”, “Authenticator code”; `getByLabel` resolves all three. |
| 27 | P2 | Users Account toolbar mixed styles/labels | **FIXED for named items** | `#UserNewAccountButton` now Connect primary `#3657b3` white, 36px desktop / 44px mobile; `#UserSearchInput` 36/44px; title changed from “My Users” to “Users Account”. Native table/filter styling still differs from custom panels (see residual R6). |
| 28 | P3 | Detector source findings (Inter, width transitions, Arial, src-less images) | **LIVE FIXED** | Final detector scans return `[]` for `custom.js` and `custom.css`; templates return `[]`; all 8 `Inter` declarations replaced; all width transitions removed; Arial in generated report CSS removed; src-less images given transparent placeholders. |
| 29 | P3 | `document.title` never changes | **LIVE FIXED** | Titles: “Sign in — Connect”, “All Devices — Connect”, “Summary — Connect”, “Session Audit — Connect”, “Users Account — Connect”, etc. |
| 30 | P3 | Select All state not announced | **FIXED (tests)** | `#SelectAllButton` updates `aria-pressed` and a polite live region message on select/clear. Device cards still do not visually show selection (residual R5). |
| 31 | P3 | Login unauthenticated `/ntwebapps.ashx` 401 | **LIVE FIXED** | Login Playwright: 0 `/ntwebapps.ashx` requests, 0 responses ≥400. Dashboard `install()` returns early on login. |
| 32 | P3 | Session Audit briefly shows a partial session count | **FIXED (tests + live spot check)** | Count sequence observed: “Loading sessions…” → “44 sessions”; nonsense search shows “0 of 44 sessions” and a no-results message. |
| 33 | P3 | Native “Toggle Light Mode” shown while Connect appearance hidden | **LIVE FIXED** | `#toggleNightMenuItem` has inline `display:none` in Connect roles; visible menu items are UI Settings, Personal Notes, My Account, Logout. |
| 34 | P3 | Group expand buttons identical names / 28×28 | **LIVE FIXED** | Unique labels (“Show devices in HR/IT/Viewer Test”), unique `aria-controls`, `aria-expanded`; 36×36 desktop, 44×44 touch. |
| 35 | P3 | Panel close button accessible name “×” | **LIVE FIXED** | Close buttons now have names such as “Close settings”, “Close access control”, “Close credential vault”, “Close session policy”, “Close live sessions”. |

### 1.2 Residual and open issues

These are the items still requiring build work, product decisions or acceptance:

| ID | Area | Issue | Recommended disposition |
|---|---|---|---|
| R1 | Performance / brand asset | `connect-wordmark-logo-resized.svg` is now the user-supplied `connect-wordmark-logo-resize-new.svg`, 718,995 B (still embedded PNGs plus metadata). Brotli reduces transfer but not the asset's size. | Keep the latest supplied asset unmodified per user instruction. Further optimization requires another user-approved asset. |
| R2 | Performance / delivery | `Cache-Control: public, max-age=0`; `custom.js` 653KB and `custom.css` 459KB are unminified; no minified production build exists. Brotli is enabled and verified. | Add a reviewable minified production build + versioned caching policy, or explicitly accept unminified/uncached delivery. Needs server/config decision because static caching is outside the eight asset files. |
| R3 | Performance | `custom.js` still uses 32 `setInterval` calls (28 active on All Devices, including 180ms/200ms/250ms/500ms loops) for install/sync work. | Replace install polling with event/MutationObserver-driven initialization, pause refresh work when `document.hidden`, and test CPU/DOM churn before/after. |
| R4 | Maintainability / theming | 2,227 hex literals, 573 unique colors, 974 `!important`, 0 `:root` blocks; light overrides repeat literals. | Define semantic light tokens (`--nt-light-*` or similar) on light full-admin scope and migrate high-traffic components; enforce no new literal colors in new light rules. |
| R5 | All Devices UX | Device cards do not display a selected state when Select All / hidden native checkboxes select resources; selection is only announced via `aria-pressed` on the button. | Add visible selected styling and `aria-pressed`/selected state to cards, synchronized with the existing selection model. |
| R6 | Standardization | Page title sizes are inconsistent: 25px/700 on All Devices, Summary, Session Policy, Users Account; **28px/700** on Access Control, Settings, Credential Vault, Live Sessions; **25px/500** on Session Audit workspace heading. Section headings are 16/18/20px. Tabs are 12px vs 13px with different padding; buttons are 12px/600, 13px/400 and 13px/700. Panel radius/padding varies (11px/19px summary vs 14px/18px policy editor vs fixed overlays). | Introduce a single admin typography/control token set and apply it across all custom workspaces. |
| R7 | Native pages | Users Account, Account, My Files and My Server remain native MeshCentral layouts beneath the Connect shell; their typography and controls do not fully match the custom panels. | Decide whether to reskin native pages or accept native styling as a deliberate boundary. |
| R8 | Prototype parity | Summary/All Devices/Session Policy structural differences listed in section 2. | Decide which are intentional product richness vs gaps to implement. |
| R9 | Header spacing | `#topbar` is a 38px empty band on All Devices and a tab strip on Summary/Events/Report; prototype has only one 65px header. | Hide or collapse `#topbar` when it has no visible content on a view. |
| R10 | Prototype typography | Live intentionally uses a 12px minimum for functional metadata vs prototype 9–11px. | Confirm whether accessible minimums stay (recommended) or whether exact prototype sizing is required. |
| R11 | Polish | Notification `#notifiyBox` auto-opens on every full page load with a reset timestamp and overlaps header actions; Summary shows “Last 30 days · 31 days”; Session Audit can show duplicate proxy/native twin rows and “2 Kb”; a few copy strings remain terse. | Fix in a polish batch after priority decisions. |
| R12 | Summary chart labels | X-axis zero labels crowd together near the baseline at 1270px and 390px widths. | Adjust tick/label density and/or chart min-width while preserving the text data table. |
| R13 | Dark mode (deferred) | Admin dark preview remains hidden per user decision. Known gaps if enabled later: Users Account contrast 1.61:1, white sticker behind wordmark, notification still pale yellow, login unthemed. | Keep hidden until complete light coverage and a separate dark-mode phase are approved. |

### 1.3 Prototype vs live differences (documented)

#### 1.3.1 Header wording and positioning

| Area | Prototype | Live staging |
|---|---|---|
| Sidebar width / top bar | 220px sidebar; 65px top bar, 29px side padding | 220px sidebar; 65px masthead, 28px side padding |
| Second header band | None | Extra 38px `#topbar`: blank on All Devices; Summary/Events/Report tabs on Summary |
| Breadcrumb root | `Workspace / …` | `Connect / …` |
| Page title alignment | Title left, action group right | Summary: actions right. All Devices: title plus four actions clustered left. Session Policy: title left, only close × right |
| All Devices header actions | Single `+ Add device` | `+ Add Devices`, `+ Add Group`, `Agent Devices`, `Enforcement command` plus four view icon buttons |
| Summary header actions | `Download CSV`, `HTML report` right | `Download CSV`, `Download HTML Report` right |
| Title casing | Sentence case (“Access summary”, “All devices”, “Session policy”) | Title Case (“Access Summary”, “All Devices”, “Session Policy”) |
| Brand block | Logo + “Connect / by Network Transit” | Supplied resized wordmark; no “by Network Transit” caption; no “Connected workspace” card |
| Top-right controls | Prototype search field, appearance icon, AD avatar, “Administrator” | Notification bell, user dropdown `adib` |

#### 1.3.2 Typography comparison

| Role | Prototype | Live staging |
|---|---|---|
| Font family | system stack | same system stack; no webfont |
| Base body | 13px/1.5 | 16px/1.5 computed; components override mostly 12–15px |
| Page title | 25px/700, 1.2, -0.8px | 25px/700; Summary -0.5px, All Devices/Policy normal tracking |
| Eyebrow | 9px/750, 1.3px uppercase | 12px/800, 1.68px uppercase |
| Sidebar section label | 9px/750 | 12px/700 |
| Sidebar item | 12px/600 | 12px/600 (match) |
| Breadcrumb | 11px | 12px |
| KPI label / value | 11px/600; 24px/730, -0.8px | 12px/600; 24px/730, -0.8px (value matches) |
| KPI sub-label | 10px | 12px |
| Panel title / subtitle | 13px/720; 10px | 16px/700; 12px |
| Table header / cell | 9px/700 uppercase; 11px | 12px/700 uppercase; 12px |
| Device name / address / platform | 12px/700; 10px; 10px | 15px/700; 12px; 13px |
| Standard button | 11px/650, padding 8×11, radius 7 | 12–13px, 400–700, padding 5–14px, radius 6 |
| Session Policy field label | 11px/650 | 14px/400 |

#### 1.3.3 Cards, buttons, spacing and padding

| Element | Prototype | Live staging |
|---|---|---|
| Content padding | `27px 30px 50px`, max-width 1500 | `18px 24px 30px`, width 1050 at 1270 |
| Metric/stat card | padding 17px, radius 11px, gap 13px, shadow blur 20px | padding 16px, radius 11px, gap 14px, shadow blur 14px; 240×150 |
| Device card | padding 16px, radius 11px, 3 columns, gap 12px, icon 36×36 | padding 17px, radius 11px, 4 columns, gap 14px, icon 42×42; 240×169 |
| Summary KPI | padding 17px, radius 11px, 4 cols, gap 13px | identical measurements (224×127 each) |
| Summary panel | padding 19px, radius 11px, grid gap 14px | padding 19px, radius 11px, grid gap 14px |
| Summary wrapper | not a separate bordered wrapper | `#ntSummaryDashboard` 979px, padding 22px, radius 14px |
| Group cards | table row | white accordion cards, radius 12px, head padding 12×14, height 66px at 1270 |
| Policy editor | overview card in prototype | form editor: padding 18px, radius 14px, 632×583 |
| Overlay panels | n/a | 1050×789 fixed at `[220,84]`, radius 0, header padding `20px 26px 14px` |
| Toolbar | gap 8px, margin-top 14px, inputs min-height 35px | padding 8×10, gap 6px, margin-bottom 12px; controls 36px |
| Standard button | 11px/650, min-height 36px, radius 7px | 36px desktop / 44px touch, radius 6px, weights/sizes vary by family |

#### 1.3.4 Standardization findings

**Consistent:** font stack, sidebar geometry, 65px masthead, 39px footer, 11–12px card radii, 13–14px card gaps, 36px desktop / 44px touch control heights, 12px functional metadata floor, light canvas across 390–1270px.

**Inconsistent (to fix in plan):**
1. Page titles: 25px/700 vs 28px/700 vs 25px/500 (Session Audit).
2. Section headings: 16px/18px/20px across Summary, Your Resources, Server Statistics, Access groups, Session Policy editor.
3. Tabs: 12px/700 with 8×15 padding (Summary), 12px/700 with 6×10 (Policy), 13px/600 with 7×12 (Access), 13px/600 with 8×13 (Settings).
4. Buttons: 12px/600 (summary/group), 13px/400 (vault utility/Add Devices), 13px/700 (primary policy/settings).
5. Panels: radius 11px/14px/0; padding 19px/18px/0 depending on panel.
6. Header action alignment: Summary right; All Devices beside title; Session Policy close only.
7. Native pages remain visually separate from custom panels.

#### 1.3.5 Per-screen prototype summary

**Summary**
- Matches: light canvas, four KPI cards, activity chart, target ranking, blue primary actions, sidebar structure.
- Differs: real live data vs illustrative data; Title Case labels; extra Summary/Events/Report tabs; more live panels (Concurrent Target Sessions, Top Longest Sessions, Top 10 Most Active User Groups, Top 10 Most Used Target Groups, User → Device Access, Most Active Users); “Last 30 days · 31 days” badge; footer with Terms & Privacy/clock instead of Connected workspace card.

**All Devices**
- Matches: light shell, four stat cards, category chips, white resource cards, status pills now visible, light Access groups section, resized wordmark.
- Differs: live has four top actions vs one, no “YOUR COMMAND CENTER” eyebrow, native MeshCentral toolbar controls instead of prototype search/filters/view buttons, Add Group at top instead of Your resources header, 4-column vs 3-column grid, access-group accordion cards + Manage Groups/Refresh instead of group table + Recent activity, extra assign-access-groups icon on each card, account 2FA notification overlay.

**Session Policy**
- Matches: destination, real policy controls (Global / Group Policy / Devices), light Connect cards and typography, Save action.
- Differs: prototype is a warm-dark overview dashboard with KPIs, Default policy summary, Review/Enabled badges, Assigned groups table, + New policy; live is a light editor form with tabs and fields. Prototype has a “Light” appearance button; live hides admin dark appearance. Live has close × and global default explanation card not in prototype.

---

## 2. Fix build plan (approval requested)

### Guiding constraints
- Preserve all real data, workflows, permissions, server-side authorization and existing NTCD behavior; never replace them with prototype illustrative data.
- Preserve the supplied Connect wordmark and `DESIGN.md` light/dark direction.
- Keep admin dark appearance hidden until light coverage is verified and separately approved.
- Use one coordinated verified deployment per accepted batch; full tests and live browser verification before calling a batch done.
- Every batch must have automatic rollback via backed-up assets; no direct edits to staging without backup and hash verification.

### Batch 1 — Typography, control and panel standardization (recommended first)
**Goal:** resolve R6 plus remaining standardization findings without changing product behavior.

**Files:**
- `modules/meshcentral/public/styles/custom.css`
- `tests/audit-*.test.js` (extend/add computed-style tests)

**Changes:**
1. Define a light-admin typography/control token block (size/weight/line-height/radius/padding) applied to all custom admin panels.
2. Unify page title style to **25px / 700 / line-height 1.2** across All Devices, Summary, Session Policy, Session Audit, Access Control, Settings, Credential Vault, Live Sessions, Users Account.
3. Set section/panel scale: section `h2` 18–20px/700 consistently; panel `h3` 16px/700; card title 14px/700; metadata 12px minimum.
4. Unify tabs: 12px/700, padding `8px 14px`, minimum height 36px desktop / 44px touch, radius 6px, active `#eef2ff`/`#3657b3`, for Summary/Events/Report, Policy, Access, Settings, Vault, Live, Session Audit.
5. Unify button families:
   - Primary: `#3657b3`, white, 13px/600, `8px 12px`, radius 6px.
   - Secondary: white, `#a8b6c8` border, `#26344c` text, same dimensions.
   - Danger: white with `#d9a0a5` border and `#a12637` text.
   - Connect: pale teal `#eaf9f4` with `#167d6e` text.
   - Icon buttons: 36×36 desktop / 44×44 touch.
   - All interactive heights 36px desktop, ≥44px at ≤850px/coarse pointer.
6. Normalize panel shells: 11px radius, 19–20px padding, consistent panel head margin/padding; bring Session Policy editor radius 14px to 11px and align its head spacing with other panels.
7. Remove the empty 38px `#topbar` band on All Devices when it has no visible tabs; keep Summary/Events/Report tabs.
8. Standardize All Devices header action alignment: keep title left and action group right (or document why product actions remain clustered left); ensure no overlap at 390px.
9. Add real Chrome tests asserting exact computed title/button/tab/panel tokens across all custom workspaces.

**Acceptance:** every custom workspace reports one page-title style (25/700), one tab spec, one button-height spec and no functional text below 12px; 390/635/850/851/1270px screenshots show no overflow or clipping; full suite green.

### Batch 2 — Prototype content/experience parity where real behavior allows
**Goal:** close R8 and R9 without inventing data.

**Files:**
- `modules/meshcentral/public/scripts/custom.js`
- `modules/meshcentral/views/default3.handlebars`, `default3-min.handlebars`
- `modules/meshcentral/public/styles/custom.css`
- tests

**Changes (subject to product decisions below):**
1. **All Devices**
   - Add the “YOUR COMMAND CENTER” eyebrow above the page title if approved.
   - Move `+ Add Group` to the Your Resources header if approved, or keep top action and document decision; keep all four real actions.
   - Add a real Recent Activity panel only if backed by an existing server data source; do not use prototype/stub data.
   - Consider a 3-column card grid at desktop widths (prototype) or retain 4 columns and document the intentional difference.
   - Add visible selected state to device cards when Select All/checkboxes select resources (R5).
   - Keep status pills and offline handling already deployed.
2. **Summary**
   - Fix chart x-axis label crowding; keep text table fallback (R12).
   - Correct “Last 30 days · 31 days” to the actual range wording.
   - Align KPI/section labels with prototype where wording differs, preserving Title Case per DESIGN.md or user preference.
   - Keep the additional real-data panels; document them as product richness rather than removing real functionality.
3. **Session Policy**
   - Recommended: retain the real editor (Global/Group Policy/Devices + all fields) and add an overview strip only if real backend metrics exist for Policies, Protected groups, Recording and Pending changes; otherwise document the prototype overview as illustrative and keep the editor.
   - Do not add a fake + New policy button or fake Assigned groups table.
   - Keep light appearance; dark preview stays hidden.
4. **Shell/nav**
   - Keep the three real extra destinations (`My Files`, `Account`, `My Server`); do not remove functions just to match the 9-item prototype.
   - Do not add the prototype-only “Connected workspace” card or prototype search field unless backed by real functionality.
   - Decide whether notification `#notifiyBox` should stop auto-opening on each load; if changed, preserve notification access via bell.
5. **Native pages**
   - Recommended separate sub-batch: align Users Account, Account, My Files and My Server typography/toolbar/table styles with the Connect light system while preserving native handlers.
   - Test every native page and role.

**Acceptance:** every added or changed element uses real data and existing handlers; no fake KPI, status, search or connection action; live screenshots at desktop and 390px compare acceptably; all existing permission/JIT/bulk tests pass.

### Batch 3 — Performance and maintainability
**Goal:** close R1, R2, R3, R4 without changing behavior.

**Files:** `custom.js`, `custom.css`, optional server deployment/config notes, tests/scripts.

1. **Semantic light tokens (R4):** define light-admin design tokens (surface, raised, ink, muted, line, primary, danger, success, focus, chart colors) on the light admin scope; migrate the 257 light admin rules with literals; retain dark preview selectors untouched.
2. **Minification/caching (R2):**
   - Decide whether to deploy minified `custom.js`/`custom.css` with a verified build step, or accept unminified files.
   - If caching is desired, change MeshCentral static `Cache-Control` for versioned custom assets or document the server limitation; verify no stale asset issues after deploys.
   - Brotli compression is already live; keep it in the deployment checklist.
3. **Polling/performance (R3):** replace install/sync `setInterval` loops with `MutationObserver`/event hooks where safe, coalesce one scheduler, pause nonessential refresh when `document.hidden`, and measure before/after with browser trace and DOM mutation counts. Keep all preview/JIT/role gates intact.
4. **Wordmark (R1):** keep supplied unmodified asset by default. If user wants file-size reduction, request/approve an optimized replacement asset and update branding tests; do not silently alter the user-supplied file.

**Acceptance:** no behavioral test regressions; detector clean; measured reduction in active intervals and DOM churn; compression still `br`; explicit decision recorded for asset size and caching.

### Batch 4 — Adapter/accessibility hardening
**Goal:** close remaining small accessibility and interaction gaps.

- Native submenu ARIA and all custom tab states are already implemented; verify with real generated markup.
- Ensure Summary/Events/Users native scroll areas, checkboxes and form labels keep accessible names at all widths.
- Keep skip link visible on focus, correct landmarks and focus restoration on all modal paths.
- Fix remaining small live polish: Session Audit duplicate proxy/native rows, “2 Kb”/raw copy, notification auto-open behavior, summary range wording.
- Re-run axe-equivalent/Impeccable detector on rendered DOM and add regression tests for each fix.

**Acceptance:** 0 unnamed visible controls at 1270px and 390px; 0 focusable covered controls; 0 contrast failures on audited views; keyboard-only flows pass for navigation, dialogs, device cards, view buttons, group expanders and skip link.

### Batch 5 — Optional dark appearance (only after explicit approval)
**Not included in the next deployment.** Keep `#ntConnectAppearance` hidden. If approved later:
- Complete dark coverage for native Users Account, login, notifications and all shared dialogs.
- Remove the white sticker behind the wordmark in dark mode.
- Expose the Connect appearance control and test persistence and contrast across all workspaces.

---

## 3. Decisions requested before implementation

1. **Typography floor:** keep the accessible 12px minimum and larger live labels (recommended; current state), or force exact prototype 9–11px scale? Exact prototype sizes would reintroduce contrast/legibility failures.
2. **Session Policy structure:** keep the real editor only (recommended unless real overview data exists), or add an overview strip with real backend metrics? Should we add the prototype’s KPI/Assigned groups view?
3. **All Devices structure:** keep the richer live cards/actions and add Recent activity only if real data exists (recommended), or restyle toward the prototype’s 3-column/single-action table view?
4. **Native pages:** reskin Users Account, Account, My Files and My Server to Connect light (recommended for consistency), or leave them native?
5. **Wordmark:** keep the latest supplied 718,995 B `connect-wordmark-logo-resize-new.svg` unchanged (default per requirement), or authorize an optimized replacement?
6. **Performance delivery:** approve minified production assets and/or caching changes, or accept current unminified `max-age=0` delivery with Brotli?

---

## 4. Verification and deployment gates for every batch

Run from `/Users/adib/Documents/opencode/connect/ntcd`:

```sh
node --check modules/meshcentral/public/scripts/custom.js
node scripts/sync-modal-min.js --check
git diff --check
CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
NTCD_TEST_MESHCENTRAL_DIR='/private/var/folders/_f/sq42n8ys0x96qwtnmvzqx_p80000gn/T/opencode/meshcentral-fixture.UQEbIa/package' \
npm test
```

Live verification after a deployment must check:
- HTTPS served hashes match the candidate manifest for all eight assets.
- `Content-Encoding: br` remains active.
- `meshcentral.service` is active with a new `MainPID`; logs have no errors.
- Clean-context login at 1270×873 and 390×844: `lang="en"`, no `maximum-scale`, labels, focus ring, no failed requests/console errors.
- Authenticated admin at 1270×873, 850/851px boundary, 635px (200% zoom) and 390×844: light canvas, no horizontal overflow, all five panels `left:0`, touch-target scan 0 under 44px.
- All Devices, Summary, Session Audit, Access Control, Settings, Credential Vault, Live Sessions, Users Account: no console errors or failed network requests.
- Access Groups/Assign Groups dialogs: light rows, readable contrast, focus restoration, 390px fit.
- Keyboard: Tab order excludes covered legacy controls; skip link appears on focus; modal Escape/Cancel restores focus; no duplicate activation.

**Rollback:** restore the applicable backed-up asset set from `/home/ntadmin/connect-ui-20270102-followup/backup/` (or `/home/ntadmin/connect-ui-20270102-followup/backup-css-gear/public/styles/custom.css` for CSS only), verify SHA-256, and restart `meshcentral.service`. If rolling back compression, restore `/home/ntadmin/connect-ui-20270102-followup/backup/meshcentral-config.json` and restart. If rolling back to the original pre-design staging baseline, use `/home/ntadmin/connect-ui-20270101/backup/` and remove the resized wordmark (recorded absent in `ABSENT.txt`).

---

## 5. Proposed execution order

1. Approve decisions in section 3.
2. Batch 1 — typography/control/panel standardization (CSS + tests).
3. Batch 4 accessibility polish items that do not depend on product decisions.
4. Batch 2 — prototype parity items that are approved and backed by real data.
5. Batch 3 — tokens, minification/caching, polling refactor.
6. Batch 5 — dark appearance only if separately approved.
7. Run full local + candidate suites, deploy once with backups, repeat live verification, then re-run Impeccable audit/critique for updated scores.
