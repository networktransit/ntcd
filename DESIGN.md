# Connect Design

This document defines the target UI for Connect by Network Transit, the interface for NTCD. It applies to both the administrator console and the separate user workspace. The [administrator prototype](design/prototypes/connect-app-prototype.html) and [user prototype](design/prototypes/connect-user-prototype.html) illustrate the intended direction; their example data and simulated actions are not application behavior.

**Status:** This document defines the Connect design target and records the UI/UX currently implemented on the disposable staging host (`https://10.20.30.164/`). Staging carries the Connect administrator redesign; it is not yet a production release. The detailed issue register, latest build batches and remaining gaps are tracked in [`docs/UI-UX-FIX-PLAN.md`](docs/UI-UX-FIX-PLAN.md); the pre-fix Impeccable critique snapshot is in `.impeccable/critique/2027-01-01T18-13-10Z__10-20-30-164.md`. Historical audit records later in this file describe earlier states and are superseded by **Current Implemented Design (Staging)** and the fix plan.

## Purpose and principles

Connect should help an operator understand what is available, choose an action, and see its outcome without visual strain. The administrator view should support sustained monitoring and configuration, while the user view should make authorized access straightforward.

- Use the first approved dashboard direction: a quiet, light canvas, clear hierarchy, restrained depth, and distinct colors for meaningful data. A fine-pixel world map can support a geographic view when backed by real data; it is not a requirement to invent geographic metrics.
- Use motion to explain changes and live activity. Keep monitoring information readable while it updates; do not add dense decorative strands that obscure information.
- Preserve every existing function, permission check, policy, and connection path. A visual change must not turn a simulated prototype action into an apparently successful production action.
- Keep administrator, operator, and auditor experiences appropriate to their permissions. Navigation is not a security boundary; server-side authorization remains authoritative.
- Make the interface usable at desktop and mobile sizes, by keyboard, with assistive technology, and with reduced motion.

## Brand and visual language

Use the supplied `modules/meshcentral/public/images/connect-wordmark-logo-resized.svg` on the login page and in the application branding. The artwork reads **Connect Secure Access**. Maintain its proportions and provide sufficient space around it; do not duplicate its text beside the image. The product name is **Connect**. Use Title Case for section titles and card headings; use sentence case for explanatory text and controls unless a control is a proper name. Prefer concise, functional labels over decorative copy.

The design uses a cool, near-white page background; white surfaces; dark slate text; and blue, teal, violet, amber, and red accents. Color communicates category or state, not status alone. Use soft borders, modest shadows, and a limited number of elevations to distinguish navigation, content, and dialogs. Buttons must remain visibly distinct from their surrounding cards. Avoid low-contrast pastel text and busy backgrounds behind data.

The following are starting values from the approved prototype, not a complete validated token set:

| Purpose | Light starting value |
| --- | --- |
| Page background | `#f6f8fc` |
| Primary text | `#26344c` |
| Secondary text | `#5e7089` |
| Border | `#e7ecf4` |
| Blue accent | `#5f7de4` |
| Teal accent | `#20a58e` |
| Violet accent | `#9673d6` |
| Amber accent | `#c98937` |
| Red accent | `#c96879` |

Validate actual text, icon, border, and interactive-state combinations rather than assuming these values all pass contrast requirements. Choose accessible foreground and background pairs for each use.

### Appearance

Light is the default. Offer an optional dark appearance using a warm, neutral graphite palette rather than a conventional dark blue. Both appearances must cover all screens, dialogs, menus, form controls, charts, and empty, loading, error, disabled, and focus states. Persist the user's choice without exposing account information; ensure the control remains accessible on mobile. Never force a theme change during a task.

## Layout and navigation

On desktop, use a labelled sidebar for the administrator's workspaces and a clear top area for account and context controls. Keep related actions close to the content they affect. Show a single unambiguous active navigation item, with an icon and text label. Icons should reflect their function and use a consistent visual weight; do not rely on an icon alone for an unfamiliar action.

The operator workspace centers on **My Devices**, using only navigation and actions available to that account. The auditor experience retains its permitted audit and session functions; do not treat all non-administrators as interchangeable. Preserve account and sign-out access for all roles.

On narrow screens, replace the persistent wide sidebar with a compact, accessible navigation pattern appropriate to the role. Use single-column cards when needed, allow controls and toolbars to wrap, keep dialogs within the viewport, and avoid horizontal page scrolling. Do not hide an existing function merely to make a layout fit. Touch targets should normally be at least 44 by 44 CSS pixels. Test at 390 × 844 as well as other narrow and wide viewports, zoom, and landscape orientation.

## Workspaces

### Administrator

Implement the approved visual system across all existing administrator workspaces and dialogs, including Summary, Devices, users and access groups, Session Audit, Session Policy, Live Sessions, Credential Vault, Access Control and JIT, and System Settings. Preserve the actual product's complete set of controls and permission-dependent states. Inspect the running console and source when mapping each workflow: the prototype is a visual guide, not a complete behavioral contract.

Summary cards and charts must use real metrics and communicate their units, time range, and refresh state. A map should use realistic, fine-pixel geography and reveal only data the application actually supplies. Provide an accessible text or tabular equivalent for essential chart information. Do not fabricate traffic, locations, health, trends, or live activity.

Session Audit should make search, filtering, session details, recordings, and applicable playback actions discoverable without suggesting access to records the current user cannot view. Live Sessions should clearly distinguish active sessions and available actions. Credential Vault must preserve existing authorization, masking, and reveal behavior. Session Policy and System Settings must retain all existing fields, validation, save feedback, and consequences.

### User

Present assigned devices and web applications as functional resource cards, with a meaningful type icon, name, relevant connection details, and an explicit **Connect** action when available. Keep search, filters, status, empty states, and errors readable on small screens. Administrators may have additional management actions; ordinary users must not be shown administrator actions or credential-backed detail views merely because the prototype contains them.

A connection action must use the real application path and report meaningful loading and failure states. A session screen must identify the resource and connection state and provide the existing disconnect action. Do not portray a preview, an initiated connection, or a disconnected session as an active connection.

Desktop previews must check access for each target before connecting; bulk connect must report skipped targets, and disconnect must stop the previews. Bulk uploads must distinguish commands queued to agents from confirmed delivery and report targets that could not be queued. On mobile, the account workspace must provide an obvious return to My Devices and use the selected appearance throughout.

### Just-In-Time access

Keep the existing server-backed access gate for both device and web-application connections. An allowed request continues to the actual connection; a denied, non-gated request shows the server's denial; a gated request presents the policy and request form.

The request form displays the server-provided duration choices and approval information, requires a reason, and marks a ticket as required only when the policy requires it. Report validation and submission errors in context. A pending request shows its actual status and permits cancellation when supported. A requester cannot approve their own request. Once an administrator approves it, the user connects again unless the existing auto-approval flow proceeds automatically. Emergency break-glass is available only where the existing administrator permission and policy permit it. Avoid implying that client-side visibility replaces server-side enforcement.

## Interaction and accessibility

Use clear primary and secondary button styles, visible hover, pressed, disabled, and keyboard focus states, and sufficient space around dropdown arrows. Inputs need persistent visible labels, relevant required indicators, understandable validation messages, and status announcements when content changes. Dialogs need an accessible name, appropriate initial focus, keyboard containment, Escape behavior when safe, and focus restoration to the invoking control.

Target WCAG 2.2 AA: at least 4.5:1 contrast for normal text, 3:1 for large text and essential non-text UI, and keyboard-operable controls. Status must use text or iconography in addition to color. Respect browser zoom and user font settings. Announce important state changes without flooding screen readers during live updates.

Transitions between workspaces should be short and purposeful, preserve orientation, and never delay access to a control. Live visualizations may animate actual incoming changes without continuous distracting motion. Honor `prefers-reduced-motion` by removing nonessential movement while preserving information and functionality.

## Integration and acceptance

The current application overlays MeshCentral assets from `modules/meshcentral/`; the existing custom scripts and styles provide much of the NTCD interface. Build on real data, existing controls, and backend authorization rather than shipping the prototypes' static sample data. Keep the user and administrator presentations separate while sharing accessible components and design tokens where appropriate. Avoid logging or exposing credentials, session tokens, or sensitive resource data in visualizations or diagnostics.

For each workspace and dialog:

1. Inventory the current controls, roles, states, and backend actions; map each one to the redesign.
2. Implement the visual and interaction changes without changing security decisions or removing an existing capability.
3. Test success, loading, empty, denied, and failure states, including keyboard and screen-reader behavior where applicable.
4. Check desktop and mobile in both appearances, with reduced motion and zoom; verify contrast and focus visibility.
5. Exercise actual authorized workflows in a suitable test environment, including direct connection, policy-gated request, pending and cancellation, approval, auto-approval, and policy-dependent ticket requirements. Use test resources and do not create or terminate production sessions merely for visual testing.

Keep this document aligned with implemented behavior and update it when product decisions change. Record implementation gaps separately from the intended design; do not mark a workspace complete solely because its prototype looks finished.

## Current Implemented Design (Staging)

Last live verification: **2 January 2027**, staging `https://10.20.30.164/`, authenticated administrator `adib`, light default. This section records the design decisions currently implemented in `modules/meshcentral/public/scripts/custom.js`, `modules/meshcentral/public/styles/custom.css` and the four `modules/meshcentral/views/default*.handlebars` templates. It is not a release sign-off for every role or workflow.

### Brand and appearance

- The latest user-supplied `design/prototypes/connect-wordmark-logo-resize-new.svg` is copied byte-for-byte to `modules/meshcentral/public/images/connect-wordmark-logo-resized.svg`. The earlier `connect-wordmark-logo-resize.svg` remains preserved. The sidebar wordmark is 138px wide (52px tall at its 1600:600 ratio), left-aligned at the 24px navigation inset with 14px bottom clearance; the login wordmark remains 240×90. No text is duplicated beside the wordmark.
- Light is the default appearance: page canvas `#f6f8fc`, white surfaces, ink `#26344c`, primary action `#3657b3`, muted text `#52657d`, border `#e2e9f3`.
- Administrators have a visible **Dark / Light** pill (`#ntConnectAppearance`) in the masthead. The choice persists under `localStorage["connect-ui-appearance"]`. Full-admin dark preview requires both `body.nt-connect-dark` and `body.nt-admin-dark-preview`, and uses the warm graphite palette (`#242322` page, `#302e2c` surface, `#393633` raised, `#f4f0eb` ink, `#d0c7bd` muted, `#625b54` line, `#d3c1ff` action, `#493f52` action background). Operator view keeps its own `nt-connect-dark` behavior without the admin preview class. Login follows the browser dark preference only as an optional system-preference appearance; light remains the default.
- The login page is part of the Connect system: white 360px panel (354px at 390px), persistent labels (“Username or email”, “Password”, “Authenticator code”), 44px controls, 3px `#3657b3` focus rings, `lang="en"`, and pinch zoom enabled.

### Shell and navigation

- 220px white sidebar; 65px white masthead with breadcrumb `Connect / <Workspace>`, optional topbar clock (class `nt-top-clock`, hidden below 1100px), appearance control, notification bell and user menu.
- The authenticated footer is removed. The date/time clock has moved to the masthead; `#footer` is hidden. The login page retains its own legal links.
- Sidebar destinations are grouped into two labelled sections, in DOM and visual order:
  - **Workspace:** All Devices, Summary, Session Audit, My Files
  - **Administration:** Session Policy, Live Sessions, Credential Vault, Access Control, Users Account, Settings, Account, My Server
- The three extra real destinations beyond the prototype (My Files, Account, My Server) are preserved rather than hidden. Section labels are real DOM text, followed by real `.nt-nav-text` labels inside each link (no CSS-generated-only menu text). Each active link has `aria-current="page"`.
- At ≤850px the sidebar becomes the Connect mobile drawer (`#ntAdminMenuButton`, Escape closes, focus returns appropriately). All five overlay panels use `left:0/right:0` and full viewport width; desktop overlays start at x=220.

### Typography and control system

- System sans stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. No webfont is loaded.
- Page titles: 25px / 700 / 1.2 desktop, 24px mobile, across All Devices, Summary, Session Policy, Session Audit, Access Control, Settings, Credential Vault, Live Sessions, Users Account and native Account/Files/Server titles.
- Section scale: 20px / 700 for Server Statistics and Access groups; 18px / 700 for Your Resources; 16px / 700 for Summary panels; 14px / 700 for group/card titles.
- Functional metadata floor: 12px. Summary table headers, breadcrumbs, nav labels, stat labels, audit dates, vault metadata and group counts are at least 12px.
- Tabs (custom and native submenus): 12px / 700, padding `8px 14px`, minimum height 36px desktop / 44px touch, radius 6px, active `#eef2ff` / `#253f88`.
- Buttons: 36px desktop / 44px touch, radius 6px, padding `7px 12px`, 13px / 600; primary `#3657b3`, secondary white with `#a8b6c8` border, danger white with `#d9a0a5` border and `#a12637` ink, connect pale teal `#eaf9f4` with `#167d6e` ink. Icon-only controls are 36×36 / 44×44.
- Panels: radius 11px, padding 19px for Summary panels and 20px for the Session Policy editor; overlay heads use `20px 26px 14px`. Content padding is `27px 30px 50px` desktop and `14px 16px 24px` mobile.

### Workspace implementations

- **All Devices:** 4 stat cards; 3-column device grid at desktop, 2 at 701–1099px, 1 at ≤700px; visible availability pill (`Online`, `Ready`, `Offline`, etc.); Connect is icon-only and the rightmost action; the admin-only Assign access groups button sits immediately to its left; all card controls stay inside card bounds. Access groups render as light accordion cards with search, Refresh, Manage Groups, counts, Manage Devices and Delete. The page header uses the “YOUR COMMAND CENTER” eyebrow and 25px title, with actions aligned right and a 10px clearance above the underline.
- **Summary:** real server-backed data with four KPI cards, responsive SVG charts, text/tabular alternatives under “View chart data”, and ten analytics panels. The Summary/Events/Report tabs were moved out of the full-width `#topbar` into a compact segmented group at the top of `#column_l` (class `nt-summary-subtabs`); the empty 38px topbar is collapsed.
- **Session Audit:** custom replay controls use the Connect button/select treatment (36/44px, no native grey/outset or navy fills), aligned below tabs with `8px` gaps; the time label is nowrap on desktop and moves to its own full row at ≤700px. Tabs expose `role=tab`/`aria-selected`; unavailable recordings show an honest unavailable state; search has a no-results state and filtered count; raw ANSI is stripped from transcripts.
- **Live Sessions:** header actions are a horizontal row with the “ACTIVE n” counter beside the close button.
- **My Files:** uses Connect Font Awesome icons (`.nt-file-icon`) instead of MeshCentral `.fileIcon*` images; toolbar, path row and sort select are aligned and light/dark styled.
- **Access Control, Settings, Credential Vault, Live Sessions:** overlay panels share the 25px page-title scale, 11px radii, 36/44px controls and light/dark tokens. Tabs expose selected state; close buttons have accessible names.
- **Native pages:** Users Account, Account, My Files and My Server are intentionally kept functional and restyled into the Connect light system. Users Account’s title is “Users Account” (not “My Users”).
- **Dialogs:** shared `#xxAddAgentModal` dialogs have accessible names, initial focus, inert backgrounds, focus restoration on Escape/Cancel/X/OK, and light/dark form styling. Access Groups/Assign Groups rows are light with dark readable ink.

### Accessibility and runtime invariants

- Skip link is the first focusable element; `#column_l` is `role="main"`; masthead is banner, footer is contentinfo; `#page_leftbar nav` has `aria-label="Primary"`; a visually hidden `h1#ntPageHeading` names the active workspace and `document.title` is `<Workspace> — Connect`.
- All custom panels and native submenu tabs expose selected state/roles. Native view controls are keyboard operable on Enter and Space. Modals contain and restore focus. All native and custom controls have accessible names in audited views.
- The two-factor backup-code reminder notification has been removed. The “Manage backup codes” link in Account and the login MFA field remain.
- Server-backed permissions, JIT gates, preview selection guards, and the narrow `meshuser.js` `getDeviceDetails` request correlation are unchanged in intent; client visibility is not treated as authorization.
- Staging serves a minified production build generated by `npm run build:assets` (`scripts/build-connect-assets.js`) with Brotli compression enabled through MeshCentral `settings.compression = true`. The editable source remains unminified.

### Known open items

All five approved build batches have been implemented on staging as of 2 January 2027 (local and candidate suites: **471 passed, 0 failed, 0 skipped**). The full issue register, evidence and residual register are in [`docs/UI-UX-FIX-PLAN.md`](docs/UI-UX-FIX-PLAN.md). Remaining limitations are:

- The latest user-supplied wordmark (`connect-wordmark-logo-resize-new.svg`, 718,995 bytes) is used unmodified by requirement; Brotli compression is enabled.
- Static caching remains `Cache-Control: public, max-age=0`; the minified production build is generated by `npm run build:assets`.
- The legacy CSS still contains many literal colors outside the new semantic light-admin token block; a full legacy token migration remains future maintenance work.
- Real operator/auditor authenticated accounts were not available for live sign-in tests; their behavior is covered by automated fixtures.
- Real production has not been changed; only staging `10.20.30.164` carries this UI.

## Developer Handoff and Implementation Plan

This section is the detailed handoff for continuing the redesign. It describes the intended result and the evidence available at the time of writing; it is not a declaration of feature parity. When in doubt, inspect the current NTCD application, its source and the actual permissions before implementing. Do not remove an existing capability simply because it is absent from a prototype.

### Reference Files and Source of Truth

The interactive visual references are now included in this repository:

- [Administrator prototype](design/prototypes/connect-app-prototype.html)
- [User prototype](design/prototypes/connect-user-prototype.html)
- [Prototype logo](design/prototypes/connect-logo.svg); the resized application wordmark is `modules/meshcentral/public/images/connect-wordmark-logo-resized.svg`, copied from the latest supplied `design/prototypes/connect-wordmark-logo-resize-new.svg` (the earlier `connect-wordmark-logo-resize.svg` remains preserved). The earlier wordmark and standalone mark remain at `modules/meshcentral/public/images/connect-wordmark-logo.svg` and `modules/meshcentral/public/images/connect-logo.svg`.

Open the HTML files locally in a browser. They are visual and interaction studies with sample content, not the authoritative implementation of security or live data. The user's preferred direction is the **first dashboard design**, with its original flat world map refined into realistic, very fine pixels. Later explorations of a large three-dimensional globe and dense decorative traffic strands are not the requested final direction. The reference images supplied during design exploration inspired visual depth and traffic flow, but must not override the subsequent explicit request to return to the first design.

The administrator prototype is the approved **layout and visual target**, not merely a palette reference: match its branded left sidebar, grouped navigation, workspace header, page hierarchy, card proportions and light / warm-dark presentation. Preserve real controls and server-backed behavior even where the prototype simplifies them, and do not substitute its illustrative metrics or simulated actions for application data.

The working application is built on NTCD/MeshCentral and is not a standalone Go frontend. Preserve compatibility with the existing deployment and backend even if other product components use Go. Relevant starting points:

| Area | Source |
| --- | --- |
| Application shell and existing markup | `modules/meshcentral/views/default3.handlebars` |
| Connect and NTCD client behavior | `modules/meshcentral/public/scripts/custom.js` |
| Application styles and existing theme overrides | `modules/meshcentral/public/styles/custom.css` |
| Access and JIT | `modules/meshcentral/ntaccess.js` and related server entry points |
| Agent sessions and relay | `modules/meshcentral/meshuser.js`, `meshrelay.js`, `meshdesktopmultiplex.js`, `webserver.js` |
| Installation and deployment | `install.sh`, `scripts/`, and the repository README |
| Automated regression coverage | `tests/` |

Trace actual handlers and dependencies before replacing markup or changing a backend route. CSS and scripts currently include legacy styles and overrides, so check computed styles and actual behavior rather than assuming that a token or component applies everywhere. Keep application data and credentials out of prototype files.

### Design System Specification

**Visual hierarchy.** The logo and product identity anchor navigation, not the dashboard content. Each page has one clear page title, a concise description where useful, a primary action when appropriate, then logically grouped cards and tables. Card headings are smaller than page headings, metrics are prominent, and supporting labels and timestamps are quieter but legible. Align metrics, labels, actions, and card edges consistently. Use restrained borders and shadows to separate layers; avoid glossy effects or an illustration competing with the operational data.

**Typography.** Use a single coherent sans-serif stack throughout navigation, cards, dialogs, forms, and legacy controls. Define shared size, weight, line-height, and spacing tokens rather than independently styling individual screens. Suggested starting scale: 28–32 px page heading, 18–20 px section heading, 15–16 px card heading/body, 13–14 px secondary text and controls, and 12 px metadata where legible. The actual rendered size must remain readable on mobile and at browser zoom. Use tabular numerals where they improve alignment. Apply **Title Case to section and card headings**, preserving acronyms such as JIT, CPU, SSH, and RDP; explanatory text and ordinary control labels can use sentence case.

**Color and themes.** The light theme is the default. Use multicolor hues deliberately for categories, charts, and numbers, while retaining text and shape cues. The requested optional dark theme is warm charcoal/graphite, not the conventional dark blue. Existing operator tokens are useful starting points:

| Token | Light | Warm dark |
| --- | --- | --- |
| Page | `#f6f8fc` | `#242322` |
| Surface | `#ffffff` | `#302e2c` |
| Raised surface | `#f4f7fc` | `#393633` |
| Primary text | `#26344c` | `#f4f0eb` |
| Muted text | `#52657d` | `#d0c7bd` |
| Border | `#dce4ef` | `#625b54` |
| Action foreground | `#3657b3` | `#d3c1ff` |
| Action background | `#eef2ff` | `#493f52` |

These are implementation starting points, not evidence that every pairing passes accessibility checks. Derive accessible semantic tokens for primary and secondary actions, positive, warning, danger, focus, selected, disabled, chart series, and overlays. Apply them consistently to admin, user, login where relevant, account, tables, popovers, native controls, connection surfaces, and every dialog. Ensure custom controls have appropriate browser `color-scheme` and legible native menus. Persist theme per user's existing application behavior; check both choices after refresh.

**Components.** Build a reusable set of page headers, metric cards, resource cards, icon buttons, labeled buttons, status badges, tables, charts, form fields, switches, selects, dropdowns, tabs, popovers, dialogs, alerts, toasts, empty states, and loading indicators. Primary buttons need a clear filled treatment with readable text; secondary buttons need sufficient border and/or fill contrast against their surrounding card. Provide distinct hover, active, focus, and disabled states. Inputs need visible labels and sufficient padding; reserve space on the right of every select so its dropdown arrow never touches the control edge or overlaps text. Avoid visually muted controls that look disabled when they are actionable.

**Iconography.** Use one consistent icon family or a matching stroke weight, size, baseline, and container treatment. Choose icons that convey the function: processor for CPU, memory module for memory, drive for storage, server/device for a device, key or lock for vault, shield for policy, clock/history for audit, and a distinct live indicator for active sessions. Icons supplement labels and are decorative to assistive technology when the adjacent text already names the action. Do not substitute the same generic image for unrelated metrics or devices.

**Layout.** Desktop has persistent, labeled, role-appropriate navigation and a responsive main content area. On narrow screens use compact accessible navigation, cards that stack, wrapping controls, full-width or viewport-constrained dialogs, and tables that provide usable horizontal scrolling or an equivalent card layout. Keep actions reachable without page-level horizontal overflow. Allow long resource names and validation errors to wrap; keep session controls accessible in portrait and landscape. Touch targets should generally be 44 × 44 CSS pixels or larger. Explicitly verify 390 × 844 and smaller widths, desktop, landscape, and 200% zoom.

**Motion and live traffic.** Use short, purposeful transitions between workspaces, preserving orientation and never delaying interaction. Update charts from actual events or metrics; clearly label refresh status and time range. A subtle pulse or moving point may communicate live activity but must not suggest a connection or attack that is not in the data. The geographic map should be a fine-pixel world map with recognizable coastlines; display geographic activity only when supported by real data, provide a legend and accessible textual equivalent, and handle empty/unavailable data. Avoid continuous attention-grabbing movement, decorative strands, and the large globe exploration. Support `prefers-reduced-motion`; reduce or remove movement without losing information.

### Role and Navigation Model

Administrators manage and monitor the system; viewers/operators use only resources and actions they are authorized to access; auditors retain whatever audit capabilities the server grants them. The administrator and user views are distinct experiences, sharing visual primitives without exposing administrator actions to a viewer. The server remains the authority for every operation. Hide or disable an action only in a way that accurately reflects server capability, and still enforce permissions server-side. Inventory the actual application's role variants rather than assuming all non-administrators are identical.

The shared shell must offer clear current location, responsive navigation, theme choice, account access, and sign-out. Preserve breadcrumbs, back navigation, connection context, and browser history where these exist. A transition must not silently lose unsaved form edits, terminate a live connection, or imply success before the server confirms it.

### Administrator Workspace and Workflow Inventory

The following is the minimum review scope, not a claim that this list exhausts every installed NTCD feature. For each item, inspect **every button, menu item, row action, tab, form, dialog, and destination in the existing console**, including permission-specific and empty states; record the real handler, required permission, validation, server response and redesigned location before marking it done.

1. **Summary.** Retain all available system, device, CPU, memory, storage and resource indicators, charts, time ranges, alerts, refresh indicators and drill-downs. Give each metric its correct icon, unit, label and data source. Use real data for the map and live charts.
2. **Devices and Resources.** Retain device lists, search, filters, sorting, views, status, selection, details, creation, editing, removal, group membership, access assignment, connection actions and any bulk controls supported by the actual installation. Review both network resources and MeshAgent devices. Specifically inspect creation and management of additional agent groups when groups already exist.
3. **Users and Access Groups.** Retain invitations or creation, editing, status, roles, membership, assignment and deletion workflows, including confirmation, validation and role restrictions. Avoid displaying privileged actions to unauthorized users.
4. **Session Audit.** Preserve all filters, search, date/time context, session metadata, record details, available recording/playback/download actions and pagination. Show permissions and unavailable recordings honestly. Redesign playback controls and failure states as well as the table.
5. **Live Sessions.** Preserve active session listings, identifying context, filters, session details and authorized terminate/revoke actions, with confirmation and accurate completion or failure feedback. A request to terminate is not proof of termination.
6. **Session Policy and Access Control.** Preserve all existing policy fields, scopes, precedence, enablement, validation, saves, approvals and audit effects. Expose applicable duration, ticket and approval requirements as provided by the backend. Do not infer effective access from display state alone.
7. **JIT Workspace.** Preserve request queues, details, filtering, approve/deny/revoke, history, expiry, policy associations and permitted emergency paths. State who requested access, what target and capabilities are requested, the reason, duration and current status. Require server authorization for all decisions.
8. **Credential Vault.** Preserve credential types, creation, editing, deletion, assignments, permission checks, masking and permitted reveal/use flows. Never leak secrets into charts, logs, URLs, browser storage, screenshots or unauthorized UI. Show explicit save, validation and failure states.
9. **System Settings.** Inventory every existing category, field, toggle, validation rule, dependency, save/apply action, confirmation and restart indication. Preserve existing values and behavior; make consequential actions clear. Redesign all subordinate dialogs, not only settings navigation.
10. **Account and Shared Dialogs.** Preserve profile, account, sign-out, theme, notifications, contextual menus and any available security controls. Check all native and custom dropdown arrows, font sizes, focus handling and contrast in both themes.

For each workflow capture a parity record with: original location and screenshot, role, action, old handler/endpoint, redesigned location, all states, automated coverage and manual result. A screen with a redesigned card but a legacy or unreachable dialog is not complete.

### Viewer Workspace and Connection Flows

**My Devices.** Show authorized resources with correct device-specific icons, name, type, availability and a clear connection action. Preserve the actual search, filters, list/grid modes, grouping, selection and any management-independent details. Differentiate offline, unavailable, denied and connected states with text as well as color. Do not reveal admin-only management controls. Preserve existing available SSH, remote desktop, file and web application connection paths and protocol-specific options.

**Resource connection.** On Connect, ask the server whether the resource and requested capability are allowed. If the server requires JIT, show its real policy and the request flow; if access is granted, enter the actual resource connection. Show loading, connected, disconnected and error states accurately. A preview must never be shown as connected merely because a card rendered. Respect separate permissions for desktop, terminal, files and other capabilities.

**JIT request.** Present only server-provided duration options, approval requirements and ticket requirements. Require a meaningful reason, with a ticket only when policy requires one. Support validation failures, pending status, cancellation where supported, denial, expiry and retry. Do not allow requester self-approval; use server behavior for automatic approval and authorized break-glass. When access expires or is revoked, terminate affected sessions server-side and report the resulting state to the user. Do not assume a request approval automatically opens a session unless the actual workflow does so.

**Desktop previews and bulk actions.** Preserve the available desktop preview layouts, including the existing three- and five-preview modes, and make Connect All and Disconnect All explicit. For viewers, do not silently auto-connect previews; check access separately for every target. Report connected, denied, offline, skipped and failed targets. Disconnect All must actually close the affected sessions. Preserve selection, existing exports (including JSON/CSV where supported), bulk upload and other actions. A queued upload is not confirmed delivery: give per-target queued/skipped/error results and only claim completed transfer when confirmed by the real protocol. Keep preview controls and selected states usable on mobile.

**Account and navigation.** Preserve the viewer account page, sign-out and appearance controls, and provide an obvious return to My Devices on mobile. Check each menu, button, dialog, error and empty state in both themes. Viewer navigation must remain separate from administrator navigation.

### Server-Side JIT and Multiplexed Desktop Requirements

The UI is not an authorization boundary. Check the actual grant and requested capability at every connection entry point, relay and multiplexed viewer attachment. Apply effective policy and expiry using server state, not cached browser state. Deny on authorization errors. Verify direct connections as well as requests initiated by the redesigned UI.

For shared/multiplexed desktops, bind each viewer to that viewer's own grant and capability. Expiry or administrator revocation must detach the affected viewer promptly without disconnecting other still-authorized viewers or terminating unrelated sessions. Prevent a user from presenting as an agent or obtaining access through an alternate relay. Unsupported shared or cross-server cases must fail closed until correctly authorized; document any resulting functional limitation. Verify revocation and expiry for existing sessions, preview viewers, terminal and file connections, as applicable. Record authorization and revocation events without logging secrets.

### Status and Staging Handoff

The repository branch contains a partial implementation, not a complete app-wide redesign. Some styling is explicitly scoped to the operator view, and legacy interfaces and dialogs still need an inventory and migration. An automated test passing or a prototype looking complete does not prove production feature parity or that the real server enforces every path.

Previous work used disposable staging VM 118 at `10.20.30.164` with administrator `adib@nt.com.my` and viewer `hafiz@nt.com.my`. A MeshAgent and a viewer test access group were configured for testing; review and remove or tighten temporary grants and auto-approval settings when no longer needed. Do not put passwords, MFA codes, tokens, or private keys in this document or repository.

The prior test session observed a real desktop, terminal and file connection; preview layouts and connect/disconnect controls; JIT grant and natural expiry behavior; and a mixed-target bulk upload reporting its queue result. Mobile light and dark layouts were also inspected. These observations are historical and limited to the exercised cases and then-current deployment; repeat them against the actual code and policy before sign-off.

The multiplexed JIT changes in commit `cd8a926` have automated coverage but were not fully verified end to end on staging. The installer was reported to have copied server changes to disk without a confirmed service restart; a restart can therefore activate code that has not yet been live-validated. Verify the installed files, service process and deployed commit directly before relying on that status. Administrator-initiated revocation, multiple users sharing a multiplexed desktop, direct unauthorized entry points, and the full viewer and administrator workflow inventory remain unverified. Do not claim complete viewer delivery or production readiness until the remaining checks pass.

On the current staging pass, the administrator authorized a MeshCentral restart. The service reported active/running with a start time after the installed relay, user and multiplex files were updated, and those three files' SHA-256 hashes matched this checkout. This establishes the observed files and restart timing, not end-to-end authorization or multiplex lifecycle correctness; the outstanding workflow tests below still apply.

`scripts/install-connect-jit.sh` is a staging-oriented, baseline-aware server merge tool, not a general UI installer. It requires a full ancestor commit with `--base`, supports a non-writing `--check`, backs up affected server files during installation, and requires a service restart to activate changes. Verify the correct baseline and installed MeshCentral version and inspect the resulting merge before installation. Preserve local configuration and data; do not assume an unattended install is safe in production.

### Verification and Completion Checklist

Run the repository's applicable automated tests (for the current Node test files, `node --test tests/*.test.js`) and investigate failures. Add targeted tests for changed behavior, particularly authorization, capability separation, expiry, revocation and multiplexed viewers. Match the installed runtime and supported dependencies. Then complete these checks against a disposable environment, recording version, role, device, screenshots and results:

- [ ] Inventory every administrator and viewer control, nested dialog, destination and permission state against the existing console; reconcile all discrepancies.
- [ ] Check all pages, tables, cards, forms, dropdowns and dialogs at desktop and mobile sizes, in both light and warm dark themes, including long content, scrolling and zoom.
- [ ] Check consistent typography, icon meaning, Title Case headings, button visibility and dropdown arrow spacing in all workspaces.
- [ ] Check keyboard navigation, visible focus, dialog focus trapping and restoration, labels, screen-reader announcements, contrast, reduced motion and touch targets.
- [ ] Test viewer resource search, grouping, selection, exports, individual connections, previews in both layouts, Connect All, Disconnect All, bulk upload results and account navigation with valid and invalid targets.
- [ ] Test JIT allowed, denied, pending, cancellation, approval, rejection, auto-approval where configured, expiry, renewal and policy-dependent ticket requirements, for each supported connection capability.
- [ ] Test administrator-initiated revocation while a viewer is actively connected; verify prompt termination and accurate feedback.
- [ ] Test two independently authorized viewers sharing a multiplexed desktop; expire or revoke one grant and verify the other remains connected. Test attempts to attach without a valid grant or with the wrong capability.
- [ ] Exercise direct relay and alternate entry points without a valid grant, including unsupported shared and cross-server paths; confirm server-side denial.
- [ ] Test audit, recording/playback, vault, policy, user/group management and settings success, validation, permission denial, failure and confirmation workflows.
- [ ] Verify real chart/map data, refresh and empty states, and confirm no fabricated live activity is presented.
- [ ] Verify deployment version, backup/rollback procedure and service restart effects, and remove temporary staging access when testing is finished.

Document remaining gaps and actual evidence in the implementation or release record. Treat this specification as the intended design; update it only when an explicit product decision or verified implementation warrants a change.

## Detailed Function and Integration Inventory

This inventory expands the workflow requirements above using the repository source as the starting point. It includes native MeshCentral capabilities that may be visible only for certain roles, server features, domains, device types or configuration. **Availability is conditional:** do not enable or expose a function merely because it appears here. Conversely, preserve every capability actually present in the installed console. Because the inherited template alone contains thousands of lines and functionality can be dynamically enabled, this source inventory cannot independently prove that every runtime button has been found; the next implementer must complete the runtime button-by-button audit in the checklist and add any missing entries here.

### Authentication and Account

- Login: username/password, the existing MFA token input and validation, submission, errors, sign-in state, logout, and any domain-specific variants. Preserve session expiration and reauthentication behavior.
- Registration/account creation where enabled: username, email mapping, password and confirmation, password strength/rules and validation; administrator creation includes role, access-group assignment and MFA enrollment options where supported. Preserve existing restrictions, rather than inventing new registration access.
- Password reset and recovery: request/reset flows, password rules and strength feedback, confirmation, expired/invalid links, cancel and return to sign in.
- My Account: identity and account details, edit login username, password changes, existing MFA enrollment, confirmation and removal/recovery controls, account-specific security and other native actions visible for the current role. Preserve native dialogs and their server responses. Viewer mobile requires a visible return to My Devices.
- Entry points: `installCustomLogin`, `installSimpleRegistration`, `installResetPasswordStrength`, `installCombinedLogin`, `openLoginUsernameDialog`, `upgradeNativeMfaDialog` and account-creation helpers in `modules/meshcentral/public/scripts/custom.js`; account/login templates and native account handlers also need inspection. The server routes include `login`, `logout`, `changepassword`, `createaccount`, `resetpassword`, `resetaccount` and, if enabled, `deleteaccount`; availability and exact semantics come from the current server.

### Summary, Reporting and Status

- Show server CPU, memory, storage/disk, resource and device statistics that are actually supplied; retain server-statistics and disk detail/ring behavior, offline/unavailable and loading states, units and refresh information. Preserve links or drill-downs provided by the live app.
- Preserve Summary time-range controls including custom dates, session/account activity, group and user-to-device access information, charts and KPI details. Support the actual CSV export and HTML report downloads, with current filters and date range reflected accurately. Avoid creating or implying unimplemented traffic metrics.
- Source: `ntInstallDiskStatistic`, `renderServerStatistics`, `loadSummary`, `renderSummaryDashboard`, `bindSummaryControls`, `summaryCsvText`, `summaryHtmlReport`, `downloadSummaryCsv`, `downloadSummaryHtmlReport` in `custom.js`; `ntsummary.ashx`, `ntdrive.ashx`, `ntdevstatus.ashx` handlers in `webserver.js`.

### Devices, Groups and Applications

- Device directory: grid/list layouts where available; free-text search, web-app-inclusive search, device state and type filters, status refresh, selected counts, sorting and group views. Preserve device identity, OS/platform, online/offline/agentless status, address and actual connection affordances. Device and app cards must use distinct appropriate icons.
- Add Devices: preserve the unified type-first workflow, device-type-specific fields and validation, access-group assignment, agentless SSH and Windows/Linux agent paths, server-side credential storage and any role restrictions. Keep native add-device behavior and all error states. Keep agent download/installer links and gateway setup instructions for Windows and Ubuntu where provided, as well as Windows enforcement instructions and any provisioning progress. Do not expose agent bootstrap credentials.
- Agent devices: install/download agent, select or create the correct device group, check connectivity and assign access; ensure creation of an additional agent group works when one or more already exist. Preserve the native device detail panels and their actions, subject to device rights and features.
- Access Groups: create, inspect, rename/edit where supported, remove with confirmation, manage member users and assigned devices, add/remove memberships, save changes, prune unused groups and handle conflicting or partial updates. Preserve display of actual group names, not just counts. Keep device and user membership operations distinct.
- Web applications: list/create/edit/delete where authorized, assign access groups and relevant credential bindings, open through the existing proxy or isolated browser path, show actual session and download behavior, and retain application-specific policy and permissions. Review web-session audit and action/error states. Preserve managed browser cleanup, lifecycle and session termination.
- Relevant code: `ntShowAddDevicesDialog`, `openAddAgentFlow`, `ntGatewaySetupLinks`, `showEnforcementCommand`, `installNtDeviceStatusDashboard`, `renderGroupsSection`, `openGroupDevicesDialog`, `saveGroupDeviceChanges`, `installAccessGroupsUi`, `openGroupManager`, `saveDeviceGroups`, `saveUserGroups`, `openWebAppsDialog` and `openWebApp` in `custom.js`; `ntgroups.js`, `ntprovision.js`, `ntwebapps.js`, `ntbrowser.js`, `ntwebproxy.js`, `ntwebsession.js`; `ntgroups.ashx`, `ntwebapps.ashx`, `ntbrowser.ashx`, `ntdownloads.ashx` and `/ntweb/` handlers in `webserver.js`.

### Viewer Device Detail, Sessions and Files

Preserve both the redesigned resource cards and the native downstream device screens; clicking a card is only the beginning of the workflow. For each actual assigned target and role, inventory the existing capabilities and native buttons for device details, desktop, terminal, files, clipboard and connection/disconnection, and any protocol-specific dialogs, display/quality options, available session controls and errors. Preserve permission-dependent actions and protocol routing for agent desktop, SSH, RDP and web applications. Do not infer a feature exists for all resources.

- Desktop previews: explicit Connect All/Disconnect All, per-target connection and actual 3/5 layout choices, individual preview state, target-specific JIT checks, and mobile viewport behavior. Confirm reconnects do not create orphaned sessions and navigation does not silently misrepresent connection state.
- Terminal: connect/disconnect and any existing input/output actions, including copy selection and paste via supported clipboard permissions; preserve keyboard behavior, text selection and server audit capture. Do not bypass browser clipboard permissions.
- File manager: actual directory listing/navigation, permitted file operations, transfer progress and success/failure behavior provided by the native interface. Multi-target upload needs independent checks per target and queue-versus-delivery feedback. Preserve existing download and upload endpoints and permissions; do not invent a delivery receipt.
- Selection and exports: preserve target selection, bulk actions, JSON/CSV device list export where available, and accurate per-target results for partial failure or offline resources.
- Relevant code: `connectToNode`, `connectToNodeProceed`, `installOperatorPreviewGate`, `installOperatorSessionGate`, `installTerminalClipboard` in `custom.js`; native session and device panels in `default3.handlebars`; `uploadfile.ashx`, `uploadfilebatch.ashx`, `downloadfile.ashx` and relay handlers in `webserver.js` and the related server modules. Validate the exact native functions on the deployed version.

### Users and Roles

- Preserve administrator user list/search, user detail, creation, editing, deletion/disablement when the current system provides it, account role changes, access-group membership and session termination controls. Match existing validation, confirmation and minimum-administrator restrictions. Do not assume all options are exposed to every administrative role.
- Create Account must preserve role-dependent group requirements, MFA deferred/enrollment mode, generated MFA QR and validation, server errors and cancel behavior. Where the current product removes native user-group membership UI in favor of Access Groups, keep that product-specific behavior and underlying permissions intact.
- Preserve auditor read-only access as implemented, including audit and live-session watching where allowed; do not grant disconnect or administrative edit merely because a screen is visible.
- Source: `currentCreateAccountRole`, `injectCreateAccountRole`, `validateCreateAccountGroups`, `injectCreateAccountMfa`, `generateCreateAccountMfa`, `injectCreateAccountGroups`, `processUsersList`, `processUserDetail`, `stopUserSessions` in `custom.js`; native user handlers in `default3.handlebars` and `meshuser.js`.

### Session Audit and Live Sessions

- Session Audit: list and filter session records; show protocol, user, target, start/end, duration, status, metadata and associated activity as supplied. Retain source-specific web session activity as well as native recordings. Handle inaccessible, unavailable, empty and malformed recordings.
- Recording playback: keep SSH replay, GUI/desktop replay and native recording playback paths; play, restart, timeline/progress and downloads where supported, event decoding and input/output analysis. Respect the user's recording access rights; avoid exposing sensitive terminal content to unauthorized roles. Preserve selection context when returning from details.
- Live Sessions: current rows, durations, history and refresh; authorized read-only watch where supported; disconnect confirmation and real outcome; live state updates when a session ends elsewhere. Audit force-disconnect actions. Distinguish viewing a session from controlling it.
- Source: `renderAuditWorkspace`, `renderAuditDetail`, `auditMetadataRows`, `findAuditRecording`, `decodeAuditRecording`, `initSshReplay`, `initGuiReplay`, `loadWebAudit`, `loadRawActivity`, `installPlayerAuditBridge`, `requestSessions`, `watchSession`, `disconnectSession` in `custom.js`; `ntaudit.ashx`, `ntlivesessions.ashx`, WebSocket `ntlive.ashx`, `ntdisconnect.ashx`; `ntLiveSessions` and `ntDisconnectSession` commands in `meshuser.js`.

### Session Policy and JIT Access

Treat session policy and JIT policy as separate features with separate existing data and scopes. Do not replace one with the other.

- Session Policy: inspect and retain every actual field, allowed value, default, validation, scope and priority in `ntpolicy.js` and the `formHtml`/`collectForm` code. Preserve global, group and per-device policy resolution and clearing overrides, effective-policy display, save confirmation and any platform enforcement. Include control of actual session restrictions such as supported clipboard/key combinations where implemented. Do not guess policy field names or precedence; follow the backend resolver.
- JIT: My Access grants and requests; pending request cancellation; administrator approvals, denial, active grants and revoke; break-glass reviews and review action; global, group, device and web-application policy display, create/edit/remove overrides, and effective-policy behavior. Preserve single/dual approval and prevent the requester or the same administrator from satisfying approvals contrary to server rules. Display decision comments, ticket, reason, duration and expiry as returned by the server.
- Keep request creation and policy checks on both device and web application connections. Handle per-target access checks for bulk actions and previews, grant expiry and administrator revocation on active transports, and server audit of access events. Validate each server path independently.
- Source: `install`/`renderPanel` for Session Policy and `renderMine`, `renderApprovals`, `renderGrants`, `renderReviews`, `renderPolicies`, `openPolicyEditor`, `openRequestModal`, `gateConnect` for JIT in `custom.js`; `ntpolicy.js`, `ntaccess.js`, `ntGetPolicy`/`ntSetPolicy` WebSocket commands and `ntaccess.ashx`.

### Credential Vault, Rotation and Discovery

- Credentials tab: search by credential, user or target; list type, user/domain, bindings, access grants, usage and rotation status; add, edit, delete, authorized reveal, immediate rotation or mark-rotated where applicable. Preserve empty and no-results states, refresh, current busy/error state and audit trail.
- Editor: preserve supported credential types and fields, bindings to supported device/app references, principal/access-group grants, type-dependent fields, per-secret rotation settings, validation, and safe handling of unchanged secret material. Show secrets only after an authorized reveal and avoid caching or logging them.
- Rotation: global rule and per-credential rules; manual-only, scheduled and immediate rotation where supported; preflight, success, failure, rollback/partial-failure result and rotation history. Never falsely imply a remote password changed merely because a request was accepted. Preserve existing backend behavior, scheduling, audit and security checks.
- Discovery: run a scan, show in-progress and per-device errors, enumerate existing account findings and privilege/source, distinguish vaulted versus unvaulted, and start Vault Account from a finding. Preserve current reconciliation against bindings and any supported device-specific scan limitations.
- Source: `renderCredentialsMain`, `renderAuditSide`, `renderHistoryMain`, `renderDiscoveryMain`, `openEditor`, `openPolicyDialog`, `showReveal`, `startDiscovery`, `pollDiscovery`, `onPanelClick` in `custom.js`; `ntvault.js`, `ntrotation.js`, `ntvault.ashx` in `webserver.js`. The CLI `ntvault-cli.js` is an operational interface; do not assume it is a GUI function, but preserve compatibility with its underlying data.

### System Settings

- Network: current hostname, primary address/CIDR, gateway, DNS servers (add/remove entries), edit and apply; display validation and connectivity warnings. Preserve pending-change countdown, explicit Keep Changes and Revert Now, and server-side automatic rollback. An apply request is not a confirmed persistent change.
- Time synchronization: NTP enable/synchronization status, list of servers, validation and save outcome. Retain limits and supported input formats from server validation.
- Retention: enable/disable, retention periods for recordings, session/access audit and vault/JIT audit, save, preview cleanup, run cleanup with appropriate confirmation and actual result, last run and relevant paths. Preserve the actual exclusion of credentials and access policies from cleanup; do not claim every kind of data is retained without checking the backend. Zero-day values follow existing semantics.
- Syslog: destination list; create, edit, save, cancel, delete and test; name, host, port, transport, enabled state and event-category selection; per-destination status, validation, test result and errors. Preserve supported transports and configured categories.
- Source: `renderNetwork`, `renderRetention`, `renderSyslog`, `readSyslogForm`, `readRetentionForm` and corresponding `data-nt-settings` handlers in `custom.js`; `ntsettings.js` and `ntsettings.ashx` in `webserver.js`.

### Shared Technical Contracts and Migration Procedure

The UI uses a mixture of native MeshCentral markup/handlers, dynamically injected NTCD workspaces, HTTP endpoints and server WebSocket commands. Before implementing a screen, trace the existing control from DOM event through its client handler, endpoint/command, authorization check, persistence and response. Preserve domain prefixes through the existing URL helper, CSRF/session protections, error/status codes, response correlation and existing permission checks. Avoid replacing working native dialogs with static prototype forms.

The repository currently registers these NTCD-specific routes in `webserver.js`: `ntaudit.ashx`, `ntdevstatus.ashx`, `ntdrive.ashx`, `ntbrowser.ashx`, `ntgroups.ashx`, `ntsummary.ashx`, `ntwebapps.ashx`, `ntvault.ashx`, `ntaccess.ashx`, `ntsettings.ashx`, `ntdownloads.ashx`, `ntlivesessions.ashx`, `ntlive.ashx` (WebSocket), and `ntdisconnect.ashx`. Methods and permissions differ; read each handler rather than assuming they are interchangeable. Native MeshCentral endpoints and WebSocket commands remain part of the product and must be inventoried separately.

The custom client currently exposes these explicit action names; preserve their effect and server validation when redesigning their controls:

| Workspace | Current client actions |
| --- | --- |
| Vault | `add`, `close`, `delete`, `edit`, `mark-rotated`, `policy`, `refresh`, `reveal`, `rotate-now`, `run-discovery`, `tab`, `vault-account` |
| Access | `add-override`, `approve`, `cancel-req`, `delete-policy`, `deny`, `edit-policy`, `refresh`, `review`, `revoke`, `tab`; request and break-glass actions are also initiated by flow-specific handlers |
| Settings | `close`, `dns-add`, `dns-remove`, `edit-address`, `edit-hostname`, `network-apply`, `network-confirm`, `network-revert`, `ntp-apply`, `refresh`, `retention-preview`, `retention-run`, `retention-save`, `syslog-cancel-edit`, `syslog-delete`, `syslog-edit`, `syslog-new`, `syslog-save`, `syslog-test`, `tab` |

These strings are a source-derived navigation aid, not a substitute for inspecting dynamically constructed controls or native handlers. Avoid styling only these actions while overlooking native device, account, file and session controls.

Recommended execution order: (1) capture the runtime inventory for each role and server feature flag; (2) build shared theme, typography, controls and accessible shell; (3) migrate the viewer and its end-to-end device/JIT flows; (4) migrate administrator workspaces and all nested dialogs in the inventory; (5) run authorization and visual regression checks; (6) compare every original control and destination against the new interface and document evidence. Use small changes that preserve existing server contracts, and update this document as new source or runtime behavior is discovered.

## Runtime Audit Record — Viewer Staging Session

This is a partial runtime audit of the viewer account on the disposable staging console at `10.20.30.164`, recorded from the signed-in interface. It is evidence of the visible state and the specific interactions described below, not evidence that every button or outcome was exercised. The current account was `hafiz`; an administrator session was not available during this pass. The console may change, so repeat against the current build and record the deployment revision.

| Control or flow | Runtime observation | Redesign and follow-up requirement |
| --- | --- | --- |
| Resource cards | The viewer's My Devices page displayed three device cards and one web application, each with name, target/type and Connect. | Preserve authorized target types and route each Connect through its actual access check. |
| Device selection | Select All switched from cards to a native device list, selected three device rows and changed to Select None; the web application was not among those selected rows in this observed state. | Clearly communicate selection scope, keep each checkbox and Select None operable, and avoid implying web apps are included in a device-only action. |
| Group Action | After selecting devices, Group Action opened a dialog offering **Export device information** or **Upload files**, with Cancel and OK and a statement that actions require appropriate rights. The dialog was cancelled; neither operation was submitted in this pass. | Preserve both operations, proper per-target rights and result handling. Audit the follow-on export format and upload dialogs and actual results separately. |
| Search | The toolbar advertises name and prefixes `user:`/`u:`, `ip:`, `group:`/`g:`, `tag:`/`t:`, `atag:`/`a:`, `os:`, `amt:`, `desc:`, `wsc:` and `connectivity:`/`c:`, with `!` negation. | Preserve the native search language and expose it in accessible help; verify web application matching and the exact supported values against the implementation. |
| Device Filter | Options shown were All, Online, Offline, Sessions, Starred, Intel® AMT, Help, Tagged and Untagged. | Preserve each option if available to the role, ensure padded select arrow and visible selection, and test results rather than just the menu. |
| Sort | Options shown were Group, Power, Device, Tags, Group-Tags, Last Seen and Last Boot Up Time. | Preserve sort modes, labels, selected state and behavior in relevant views. |
| View and display | Toolbar included Columns, List and two Desktops buttons, an OS Name checkbox, Collapse All and, in desktop view, Small/Medium/Large size choices. | Give both desktop buttons distinct accessible names describing their layouts; retain OS name, collapse and size controls as applicable, and test each mode on mobile. The two desktop buttons had the same accessible name in the observed tree. |
| Desktop preview controls | The desktop view exposed Connect All, Disconnect All, Scroll To Top, Settings and its own search field. The observed device preview displayed Disconnected. | Preserve explicit connection controls, per-target authorization and truthful disconnected state; test each action and partial-failure reporting end to end. |
| Preview Settings | Settings opened **Remote Desktop Settings** with Agent, Quality (100% through 1%, including 20%), Scaling (100% through 12.5%), Frame Rate (Fast, Medium, Slow, Very Slow), Encoding (JPEG, PNG, TIFF, WEBP), Cancel and OK. This pass cancelled the dialog. | Redesign all fields and buttons with accessible labels, spaced dropdown arrows and consistent typography; preserve the available settings and actually apply/persist them as currently supported. Test settings outcomes on real previews. |
| JIT request | Connecting to the staging `ntcd` resource opened Request Access with policy summary, duration choices 15m, 1h, 4h, 8h and 1d, optional ticket and required reason. Clicking OK with an empty reason displayed **A reason is required**. The dialog was then cancelled; no new request was created. | Populate policy and choices from the server, preserve validation and cancellation, and test approval, denial, renewal, cancellation, expiry and revocation separately. These displayed values are staging policy, not hard-coded defaults. |
| Account menu | The signed-in header exposed the appearance switch and an account dropdown containing Logout in the observed view. A backup-code warning was displayed at session start. | Preserve theme and logout, accurately surface relevant account security notifications, and separately verify all account navigation and MFA flows. |
| Additional native controls | Device list exposed MeshCmd and Router download links; native map-search and reset controls also appeared in the accessibility tree, although their visible availability in the current view was not established. | Preserve download actions when actually available and authorized. Verify map control visibility and behavior in its intended mode; do not assume accessibility-tree presence means it is visible. |

**Still outstanding:** a complete administrator runtime audit; every viewer control and subsequent dialog, including individual session tabs, file actions, account/MFA, both desktop view modes and settings outcomes, exports, uploads and actual connection/JIT state changes; desktop/mobile and both themes. The previous handoff's historical tests are separate from this pass. Do not mark this audit complete or infer an action succeeded merely because its button or dialog appeared.

### Additional Viewer Runtime Observations

- **Device Information Export:** choosing Export device information and OK opened a separate dialog with CSV (`devicelist.csv`), JSON (`devicelist.json`) and an **Include device details** checkbox. Preserve both formats and the checkbox, including correct permissions for detailed data. This pass inspected the dialog but did not download either file.
- **Batch File Upload:** choosing Upload files and OK opened a dialog with **Choose Files**, **Linux Path**, **Create folder if it does not exists?** and **Overwrite if file exists?**; OK was disabled with no file selected. Preserve the destination and both options, validation and per-target result handling. The dialog was cancelled without uploading. Other platform-specific fields and actual upload results were not established in this pass.
- **Agentless SSH:** Connect on the disposable network device opened a separate SSH tab showing target name, **Connected**, terminal input and **Disconnect**. The browser exposed the tab but rejected subsequent control of that tab in this session, so disconnect was not verified in this pass. Preserve the separate-session navigation, status, keyboard input, disconnect and associated audit behavior.
- **Windows RDP:** Connect on the disposable Windows target opened a separate NTCD session page exposing **Files**, **Disconnect** and a **Session Recording Notice** with **I Acknowledge**. The notice and associated controls must be retained and restyled; preserve any gating before the session begins. The new tab could be inspected but could not be controlled in this session, so acknowledgement, file transfer and disconnection were not verified.
- **Device details:** clicking the staging agent device row without a grant also opened the Request Access dialog; both card and list entry points must enforce the same policy. Do not route the list row around the access gate.

### Agent Device Workspace — Runtime Control Inventory

Using an explicitly approved, auto-approved 15-minute staging JIT request, the viewer entered the `ntcd` agent workspace. The request advanced to the device page; desktop, agent terminal and agent file manager were each connected and then disconnected during this pass. This verifies those observed transitions for this staging grant only, not every control or JIT enforcement path.

- **Desktop header and connection:** Back, full screen, Connect and connection dropdown (Ask Consent + Bar, Ask Consent, Privacy Bar); connected view has Disconnect and dropdown options Disconnect and Lock / Disconnect. Status, latency and elapsed time are shown. Preserve actual permission-dependent behavior and labels, and distinguish browser full screen from workspace full screen.
- **Desktop actions and settings:** Actions opened Device Action with “No actions currently available” for this target; available actions vary by device and rights. Settings opened Quality, Scaling, Frame Rate and Encoding as described above. The desktop also exposes a key-combination selector and Send, Clipboard, Type, an Input toggle, Tools, refresh, clipboard upload/download, recording, screenshot, background toggle, and Open Web Address. The actual listed key combinations include Alt+Ctrl+Del, Win, Win+Down/Up/L/M/R/Left/Right, Shift+Win+M, Alt+F4, Ctrl+W and Alt+Tab. Enabled states changed upon connection. Preserve these controls and permission-dependent disabled states, but validate each individual command and related dialog before declaring parity.
- **Terminal:** Agent Connect dropdown offered Root Shell, User Shell and Login Shell. An SSH Connect option, alternate-port dropdown, SSH Port 22 link, Back, full screen, Actions, Ctrl-C, Ctrl-X, ESC, Ctrl-A through Ctrl-Z selector and Send were present. The agent terminal showed Connected and an input area; Disconnect returned it to Disconnected. Preserve permissions for shell type and do not assume SSH and agent terminal are equivalent. The special-key controls were observed but not individually sent.
- **Files:** Agent Connect and Ask Consent; SFTP Connect and Alternate Port; SSH Port 22; Disconnect and Actions. The toolbar included Up, Select All, Rename, Delete, Edit, New Folder, New File, Upload, Download, Cut, Copy, Paste, Zip, Unzip, Refresh, Find, GoTo and Open, with state dependent on connection and selection. It also had size units (Human Readable, Bytes, Kilobytes, Megabytes, Gigabyte), name/size/date ascending and descending sort, and a Root breadcrumb. Find opened a filter field with Search and Close; GoTo opened a path field and Cancel/OK. Connecting listed the remote root and Disconnect returned the interface to Disconnected. No destructive file operations were submitted in this audit; each action and its dialogs, authorization and error cases still need individual testing on disposable files.
- **Preview:** Connect All was clicked in one desktop preview layout while the grant was active, and Disconnect All subsequently displayed Disconnected. This is a UI observation, not evidence of multi-viewer multiplexing, deny paths or revocation behavior. Both layout buttons remain identically named “Desktops” in the accessibility tree and need distinct accessible names.

The remote SSH and Windows pages opened as separate tabs that could be inspected but not controlled by the browser session. Record them as unverified rather than treating their Disconnect buttons or recording acknowledgement as tested. The temporary JIT grant expires by policy; verify its expiration and clean up temporary test access as appropriate.

## Runtime Audit Record — Administrator Staging Session

The following observations came from the signed-in administrator on disposable staging, with dialogs opened and cancelled unless otherwise stated. They supplement the source inventory; they are not proof that every button, mutation, permission, responsive state or downstream dialog works. No policy, account, credential, network or retention change was submitted during this pass. Avoid copying account enrollment keys, credentials, private audit content or session-bearing URLs into design artifacts.

| Area and entry point | Observed controls and destination | Implementation and test requirement |
| --- | --- | --- |
| Navigation | All Devices, Summary, Session Audit, Session Policy, Live Sessions, Credential Vault, Access Control, Settings and Users Account. Summary also exposes Summary, Events and Report sub-navigation. | Keep all destinations reachable with role-appropriate navigation. The Events and Report tabs are separate functions from Session Audit and the summary dashboard. |
| All Devices | Add Devices, Agent Devices, Add Group, Enforcement Command; category chips All Devices, SSH, Windows, Linux, Web Application; each card has Connect and Assign Access Groups. Shared device toolbar has list/columns/desktop layouts, search, filter, sort, select and group actions; an Auto checkbox is exposed for previews in this administrator view. | Preserve native features and role-specific controls. Test each chip, selection, preview and bulk operation; do not assume viewer and admin menus have identical actions. |
| Add Devices | The type selector contains Windows, Linux, SSH and Web Application. Windows displayed IP Address, Nickname, Username, Password, Critical Device, Access Groups, Cancel and disabled-until-valid OK. Web Application displayed Name, URL and Access Groups and explained that unassigned apps are administrator-only. | Type-specific fields and validation must update without dropping entered data or breaking real provisioning. Server-side group rules and vault behavior remain authoritative. Linux and SSH type-specific details still need individual runtime inspection. |
| Agent Devices | The first dialog selected an existing device group. Continuing opened Add Mesh Agent, with OS choices Windows; Linux/BSD; Linux/BSD/macOS Binary Installer; Apple macOS; Mobile Device; MeshCentral Assistant; and uninstall variants for Windows, Linux/BSD and macOS. Windows offered Background & Interactive, Background Only and Interactive Only, architecture-specific x86-32, x86-64 and ARM-64 downloads and copy-link controls. | Preserve installer group binding, all OS-specific branches and uninstall instructions. Test creating an additional agent group when one exists; this first dialog showed only the existing group selector in the observed configuration. No installer was downloaded or run. |
| Groups and assignments | Add Group opened Access Groups with name, optional description, Create Group, existing group counts and per-group Delete. Card-level Assign Groups opened group checkboxes and Cancel/OK. A group's Manage Devices opened a searchable list of device checkboxes and Cancel/OK. | Preserve multi-group assignments, accurate counts, search, unsaved/cancel behavior and server authorization. Inspect group removal confirmations and membership changes with disposable data; no group was created, deleted or reassigned here. |
| Summary | Time controls Last 7 Days, Last 30 Days, All Time, Custom, Refresh, Download CSV and Download HTML Report. Cards/charts included total sessions, connection time, active users, targets, session/account activity, daily and hourly peak connections, concurrent target sessions, top devices, longest sessions, active user groups, target groups, user-to-device access and most active users. | Bind every visualization and export to real selected-range data, retain readable chart alternatives and preserve report content. Test custom range validation and both exports. |
| Events | Events tab had log-type filter All, Agent, Relay, Manual, Run Command, Batch Upload, Change Node and Remove Node; result limit Last 60/120/250/500/1000 or No Limit; Download Events; entries link to user and device. | Preserve filters, limit, download and drill-down, and ensure sensitive event contents are visible only to authorized users. |
| Report | Generate Report opened type choices Remote Sessions, User Traffic Usage, User Logins and Database Records; Group By User/Device/Day; Device Group; Time Range/Last Day/Last 7 Days/Last 30 Days; Show Traffic; Cancel/OK. | Retain report types, dynamic field behavior, scopes, time validation, generation and download. No report was generated in this pass. |
| Session Audit | Search, All Protocols/Desktop/SSH/Web filter, Refresh Recordings and selectable session rows; selected recording showed Replay, Connection Metadata, Transcript and Activity Events and Open Native Player. The embedded desktop player exposed Play/Pause/Restart, speed 1/4 through 10×, seek back/forward and Convert to WebM. Metadata included status, user, device, protocol, format, start, duration, source/target, session ID, size and integrity. | Preserve all tabs and player controls, native playback and conversion where supported. The list briefly showed “No recorded sessions” before data finished loading, and some records displayed negative durations such as `-1:-1:-1`; handle loading and invalid/unknown durations correctly rather than presenting them as real negative elapsed time. Test every protocol and playback outcome. |
| Session Policy | Global, Group Policy and Devices scopes. Global form: idle auto-disconnect, idle minutes, warning seconds, blocked key combinations, restricted process names, clipboard checkbox, Save Policy. Selecting a configured group revealed group priority, Remove Group Policy and the same controls; higher priority is described as winning when a device is in multiple groups. | Preserve priority, inheritance, overrides, precise fields and server-side policy resolution. Inspect device override and conflict behavior and test save/remove using disposable policy data. No policy was changed. |
| Live Sessions | This pass showed zero active sessions, automatic refresh, Refresh Now and Live Session Access History with time, viewer, action, session user, session and details. The UI states that watching is silent. | Preserve read-only watching and authorized disconnect, status and history for device and web sessions. An active row, watch and forced disconnect were not exercised in this administrator pass. |
| Credential Vault | Refresh, Rotation Policy, Run Discovery, Add Credential; health cards for due/failed/shared/unvaulted/manual/orphaned; Credentials, Rotation History and Account Discovery tabs; credential search, Edit/Rotate Now/Reveal/Delete and audit history. Add Credential had Password/Token or SSH Private Key, name, username, optional RDP domain, secret input, target binding, per-secret scheduled days and after-use inheritance, and optional user/group use grants. A binding replaces the existing credential in that slot. | Preserve all paths, masked secret handling, replace-binding semantics, authorization and audit. No actual secret was revealed, rotated or modified. Inspect SSH-key conditional fields and all health-card destinations individually. |
| Rotation & Discovery Policy | Dialog had scheduled max age in days, discovery interval in hours, scheduler enabled and rotate-after-use. It described 0 as disabling scheduled rotation or making discovery manual-only, and web-app credentials as manual-only. | Preserve global inheritance, individual overrides and server validation. No settings changed. |
| JIT Access | My Access, Approvals, Active Grants, Break-glass Reviews, JIT Policies and Refresh. Policies page showed global and group scopes and Add Device / Web App Override. Group policy editor included enable JIT, single/dual administrator approval, maximum duration, duration options, review deadline, short-request auto-approval threshold, administrator break-glass, ticket requirement, Remove JIT Policy and Cancel/OK. | Keep server-backed scopes, policy resolution and all decision states; honor independent authorization on every connection. No policy was edited or removed. Approve/deny/revoke/review and live revocation were not exercised. |
| Settings | Network tab had hostname/address edits, gateway, add/remove DNS, Apply and rollback guidance; NTP server status and save. Retention tab had enablement, three retention periods, Save, Preview Cleanup and Run Cleanup. Syslog had destination name/host/port, UDP/TCP, enabled switch, System & Security / Device & Session / Vault / JIT categories and Add Destination. | Preserve pending network confirmation and rollback, retention preview and destructive action confirmation, syslog edit/test/delete when configured, and exact backend validation. Only tabs and forms were inspected; no settings were applied. |
| Users Account | Select All, Group Action, New Account, Filter, Broadcast, Download User Information, Batch Create and list settings. The user bulk Group Action menu showed Lock Account, Unlock Account and Delete Account. Account creation included username, email, password and confirmation, User/Administrator/Auditor role, immediate MFA enrollment or deferred enrollment, randomized password, remove prior events, forced password reset, access groups and password-rule feedback. Batch import dialog accepted JSON or CSV with `user`, `pass`, `email`, `resetNextLogin` examples and file picker. | Preserve current role restrictions, validation, MFA and group semantics, bulk action confirmations, import validation/results, broadcast and export. Never include actual MFA seeds or credentials in logs or docs. No accounts were created, imported, locked, unlocked or deleted. Broadcast and export were visible but not executed. |

### Runtime Audit Gaps and Evidence Rules

This pass visited all administrator top-level workspaces and inspected representative controls, but **it is not a completed button-by-button audit**. Remaining work includes each type-dependent device/agent flow, every device and group row action, account-detail dialogs and each role variant, all vault tabs and health cards, all JIT decision dialogs, active-session watch/disconnect, audit tabs and protocol-specific replay, report generation, all mutating settings, both themes and mobile layouts. Some controls are conditional on data, feature flags or permissions; create suitable disposable test fixtures before testing them. Record the exact control, destination, role, observed state and outcome separately from “visible only.” Never mark a destructive action, remote operation, approval or settings change as successful just because its dialog opened.

### Additional Administrator Dialog Findings

- **Linux device creation:** choosing Linux added Linux Access choices Graphical Desktop (RDP) and Terminal (SSH), Linux Elevation choices Sudo (reuse entered username/password) or Root Credential, and a Custom SSH Port checkbox. Selecting Root Credential revealed Root Username and Root Password. Preserve conditional fields, elevation requirements, validation and credential confidentiality. Choosing SSH removed the Linux-specific access/elevation fields in the observed dialog. No device was created.
- **User detail:** selecting a viewer in Users Account opened General with Back, Access Groups, email, User/Administrator/Auditor role selector, creation time, last login, group names, Delete User and Change Password. Access Groups opened membership checkboxes with per-group device/web-app counts and Cancel/OK. Preserve the existing server-authorized role and membership behavior, including empty and error states; the dialog was cancelled without changing membership.

## Additional Administrator Audit — Mobile and Conditional Dialogs

The following are observations on the staging administrator session at a 390 × 844 CSS-pixel viewport, plus targeted desktop interaction. The temporary viewport override was reset after inspection. These are defects and verification notes for the implementer, not approved examples of the intended design.

| Item | Observation | Required redesign or follow-up |
| --- | --- | --- |
| Mobile shell / All Devices | The administrator shell retained a dark navy sidebar and header with white server-statistics cards. The narrow icon-only navigation and action controls occupied substantial horizontal width; the fixed footer consumed the bottom of the viewport. No administrator appearance switch was visible in the states inspected. | Implement the approved light default and optional warm-graphite dark appearance consistently for administrator workspaces; provide an accessible theme control and responsive navigation. Confirm touch target sizes and that footer/navigation never obscure content. This pass did not verify an administrator light/dark toggle or both themes. |
| Mobile Credential Vault | The heading and header buttons overlapped/clipped, and the introductory text wrapped into an extremely narrow column; actions extended beyond the viewport. | Reflow the header, toolbar, health cards, tables and dialogs into a usable single-column layout; allow actions to wrap and make each available without page-level clipping. Check long names and all vault tabs at narrow widths. |
| Mobile JIT Policies | Policy content was heavily compressed; the summary counts ran together and the group-policy table/actions were constrained within narrow scroll regions. | Separate each count semantically, stack policy cards/controls, and provide legible scoped table scrolling or equivalent cards with accessible row actions. Verify empty and populated tabs and editor dialogs. |
| Mobile Settings / Syslog | The destination card put the add button beside a very narrow description column, causing excessive word wrapping and a tall, cramped card. | Stack card title, description and actions; use full-width form fields and retain clear add/edit/test/delete controls. Test Network, Retention and Syslog with long values and validation. |
| Mobile Session Audit | Search/filter controls and recorded-session list were visible, with the detail/player below in a nested vertical layout and a persistent footer. | Ensure the list, detail tabs, replay and footer remain separately reachable and readable, including long sessions and 200% zoom; test keyboard and screen reader as well as visual layout. |
| Retention Preview | Clicking Preview Cleanup generated a preview using the current form values and displayed counts/estimated bytes for recordings, session/access audit and vault/JIT audit. No cleanup or save was performed. | Preserve the distinction between previewing unsaved form values and saving/applying settings; show the data scope, timestamp, estimate and errors. Test actual cleanup only with disposable records. |
| Vault discovery drill-down | Clicking Unvaulted Privileged Accounts navigated to Account Discovery with scan status, per-device scan failures, findings and Vault Account actions. Vault Account opened an Add Credential dialog prefilled with the discovered account and target binding. | Preserve scan error details, safe prefill and explicit disclosure that binding replaces the previous credential at that slot. The editor was cancelled; no credential was stored. |
| SSH private-key editor | Switching credential type from Password / Token to SSH Private Key replaced the password input with a PEM/OpenSSH private-key text area and optional key passphrase field. | Preserve type-dependent fields, empty/unchanged-secret behavior, safe input handling and all applicable validation without exposing secrets. No key was entered or saved. |
| Audit Transcript / Activity Events | Transcript stated that desktop input evidence is prepared from recorded scan codes and lacks application/password-field context. Activity Events listed session start/end, screen activity and remote input events for the selected recording. | Preserve the limitations of reconstructed evidence; do not imply field-level context or certainty unavailable in the recording. Restrict access to authorized roles and test SSH/web variants. |
| JIT Revoke | An active staging grant displayed a Revoke button. Clicking it produced no observable dialog or changed grant state in this browser session; a subsequent view still showed the grant active. | Investigate the client prompt/handler and retest manually with a disposable grant, including confirmation, server response and active-session termination. Do not mark revocation as successful on this evidence. |

The checks above do not complete the full administrator audit. Account mutation, approval and break-glass decisions, an active live-session watch/disconnect, saved syslog destination actions, individual report exports, additional installer variants, the device policy override and role-specific screens remain to be exercised with appropriate disposable fixtures. A complete audit also needs every relevant dialog in both themes and mobile layouts. Continue recording exact outcomes and environment state rather than inferring functionality from button presence.

### Further Runtime Findings

- **JIT override:** Add Device / Web App Override opened a target chooser listing devices and web apps; proceeding opened the selected target's Access Policy editor. The chooser states a target override takes precedence over Access Group policies. The editor was cancelled without saving. Preserve both steps and cancellation; verify effective precedence with server-side tests.
- **Report field dependencies:** Remote Sessions shows grouping, device group, time and Show Traffic; User Traffic Usage shows time; User Logins shows User/Day grouping and time; Database Records showed only report type. Generating the default Remote Sessions report produced a session table and Download Report link. The download and other generated report types were not tested.
- **Live Sessions with an active test connection:** a disposable administrator SSH connection appeared in the active list with Watch and Disconnect. Watch opened a separate read-only Live Monitor with a Disconnect User control, and the access history showed the administrator watching. This confirms navigation and an audit-history entry, not that every monitor stream or disconnection works. After an initial delay, the active count became zero and the access history recorded the administrator disconnecting the test SSH session with no reason provided. This confirms the observed server-side disconnect for that one test session; it does not validate JIT revocation or other protocols. The separate session/monitor tabs were not controllable from this browser session. Active JIT-grant revocation and multi-viewer termination remain separate unverified tests.

### Administrator Bulk Device Actions

Selecting device rows and opening Group Action displayed Delete Devices, Device Notification, Edit Tags, Export Device Information, Move to Device Group, Power Off Devices, Reset Devices, Run Commands, Sleep Devices, Uninstall Agent, Upload Files and Wake-up Devices. Availability is rights- and selection-dependent. Run Commands opened controls for command type (Linux/BSD/macOS shell or Agent Console in the observed selection), execution identity (agent, user with agent fallback, or user required), and source (text box, local file, or server file). No commands or other bulk actions were submitted. Preserve confirmation, authorization and per-device outcomes for each action; inspect all type-dependent variants and test against disposable resources before sign-off.

### Incremental Administrator Implementation

The working checkout introduces a light administrator shell and incremental light styling for Settings, Session Policy, Credential Vault, Access Control, Session Audit, Live Sessions, user administration and the shared administrator dialog. Mobile reflow was added for these workspaces, but mobile layouts, role variants, dialogs and workflow states have not all been verified and must not be marked complete. Administrator dark appearance remains unavailable until complete coverage is verified.

A staging review found that earlier user-detail and device-detail customizations hid native controls. The working checkout stops suppressing native user-detail fields, the server rights editor, Previous Logins, group and direct-device assignments, device detail tabs and admin preview containers; it retains server-side permission checks. Account, My Server and My Files navigation are no longer unconditionally hidden by the custom shell. Runtime checks confirmed that a staging administrator can see the restored user-detail controls, but do not establish authorization or behavior for other roles. Audit detail now distinguishes an unselected list from an empty list.

These changes were installed incrementally on the disposable staging host without a service restart. They are not a release sign-off: confirm responsive layouts, contrast, keyboard behavior, both appearances and the role-specific and server-backed workflows in the acceptance checklist before delivery.

### Continued Mobile and JIT Review

At 390 × 844, the administrator Summary showed two narrow metric columns with clipped or heavily wrapped labels, Session Policy stacked the group list and policy but used tight text columns, Live Sessions' history extended horizontally beyond the visible viewport, and Users Account had clipped table columns and a densely packed toolbar. The Events page likewise placed its filter and result-limit controls beyond the right edge. These observations are for the existing administrator styling; no administrator appearance control was exposed in the header or account menu during this pass, so an administrator light/warm-dark comparison cannot be completed until the control and theme coverage exist. Recheck every workspace, dialogs, table scrolling and focus order after implementation, including both themes and landscape.

Source review of `custom.js` adds these conditional JIT interaction details (not yet independently exercised against all server outcomes): Approve and Deny use optional comments; a first approval in a dual-approval policy may leave a request pending for another administrator. Revoke requests an optional reason and can report how many live sessions were disconnected. Break-glass review requires a nonempty note, and the UI restricts self-review when multiple administrators exist. The request form's emergency action requires a reason of at least five characters and a confirmation before requesting a 30-minute break-glass grant. Treat these as current client behavior and check `ntaccess.js` for actual server authority, validation, policy and role rules. Redesign these native prompts as accessible dialogs that preserve cancellation, server errors and audit semantics. A pending request from a separate viewer and an appropriate second administrator are needed to verify approval/denial and dual-approval/review cases; no such outcomes were established by source inspection alone.

### Administrator Light UI — Live Consistency Audit

Desktop administrator staging, light appearance, 1 January 2027. This is a defect inventory, not an acceptance sign-off; no credentials were revealed and no configuration or policy was changed.

- **Across workspaces:** headings, descriptions, controls and metadata do not yet use one type scale or button system. The approved prototype uses the system sans-serif stack; the implementation mixes that stack with Inter-based rules and separately styled native controls. Standardize by semantic role, not by a blanket font-size override. Source inspection found chart labels as small as 8–10px and audit metadata around 9–10px; confirm computed values and improve legibility without losing chart information.
- **Devices:** live computed button examples include 14px/31px-high header actions, 13px/32px family tabs, 13px/36px Connect actions, and 11px group controls. Header actions still mix dark navy, blue and other treatments; group panels retain dark controls. The device toolbar's bulk selection and grouped sorting do not have verified parity with the visible cards; native selection can include collapsed rows. Do not perform bulk actions until their scope is clear and verified.
- **Add Devices dialog:** the initial light-admin desktop view had low-contrast floating labels, dark internal scrollbars, an unnamed dialog and unnamed type/text fields. A subsequent staging update made the labels readable and the accessibility snapshot named the dialog and visible Windows fields. Opening Access Groups afterward also showed its correct dialog name. Both dialogs were cancelled without entering or saving data. Keyboard behavior, conditional field variants, mobile and other shared-dialog transitions still require verification.
- **Summary:** the range control and chart scrollbar have been lightened; confirm every chart/table scroller and focus state. The native Summary/Events/Report row still differs structurally from custom tabs. Verify typography, long labels, custom ranges and report/download states rather than relying on a single populated screenshot.
- **Session Audit:** page title and inner “Recorded sessions” title compete; replay controls use grey native buttons and a dark speed selector with a different type scale from surrounding controls. The terminal replay surface may remain dark for legibility, but its surrounding controls should follow the light system. At least one recording displays an invalid negative duration; show an honest unknown/unavailable state and preserve the underlying data.
- **Live Sessions:** the page title, empty-state heading and history table use a different scale and font stack from Summary and Policy. The empty-state eye graphic differs from the product icon family. Test the populated state separately.
- **Credential Vault:** header actions, tabs, status badges and item actions vary in size and weight. Nested list and audit-table scrollbars remain dark in the light view; the audit table can require horizontal scrolling. Keep secrets masked and do not exercise reveal or rotation during visual review.
- **Access Control:** header, tabs, summary counts and empty tables use their own spacing and control style. Preserve actual JIT authorization, status and policy behavior; dialogs and populated states still need separate review.
- **Settings:** native form labels, compact icon buttons, helper text and page heading use inconsistent sizes relative to other screens. The content scrollbar remains dark in the light view. Network controls were inspected only; no values were changed.
- **Users:** the native toolbar, table headers and row text do not yet follow the same hierarchy as the custom panels; primary and secondary action colors vary across native and custom screens. The user list was inspected without editing accounts.
- **My Files:** the native action bar is visually dense, and its breadcrumb/sort row overlaps the boundary of the toolbar and file list in the observed desktop layout. Disabled and available actions need a clearer common treatment; preserve the native file operations and selection behavior.
- **Navigation and shell:** the tested Summary → Session Policy → Users → Summary route settles on one active sidebar item, but current-view updates can briefly lag. When Session Policy was opened above Session Audit, a live Tab-key check reached multiple obscured Audit inputs and buttons after the sidebar. Prevent keyboard and assistive-technology interaction with obscured content without losing the underlying view or blocking the sidebar. Audit feature availability and classic startup visibility require role-specific testing. The operator/auditor, mobile, dark-preview, zoom, other keyboard paths, dialog and failure-state variants are not verified by this desktop-admin pass.

For implementation, use the existing design-system starting scale: a consistent system sans-serif stack; page titles 28–32px, section titles 18–20px, card/body text 15–16px, controls and supporting text 13–14px, and metadata normally at least 12px. Use consistent weights and line heights, 36px minimum desktop controls (34px only for genuinely compact contexts) and normally 44px touch targets. Establish shared primary, secondary, destructive, disabled and focus treatments, with accessible contrast in each actual state. Preserve monospace for terminals and technical data where appropriate. Validate the final values against the prototype, content density, zoom, mobile and accessibility rather than claiming the current implementation already meets them.
