# Connect Design

This document defines the target UI for Connect by Network Transit, the interface for NTCD. It applies to both the administrator console and the separate user workspace. The [administrator prototype](design/prototypes/connect-app-prototype.html) and [user prototype](design/prototypes/connect-user-prototype.html) illustrate the intended direction; their example data and simulated actions are not application behavior.

**Status:** This is a design specification, not a statement that the redesign is complete. The production interface still contains the existing NTCD styles and workflows. Implement and verify each workspace against the running application before treating it as complete. The visual references are included in this repository for handoff.

## Purpose and principles

Connect should help an operator understand what is available, choose an action, and see its outcome without visual strain. The administrator view should support sustained monitoring and configuration, while the user view should make authorized access straightforward.

- Use the first approved dashboard direction: a quiet, light canvas, clear hierarchy, restrained depth, and distinct colors for meaningful data. A fine-pixel world map can support a geographic view when backed by real data; it is not a requirement to invent geographic metrics.
- Use motion to explain changes and live activity. Keep monitoring information readable while it updates; do not add dense decorative strands that obscure information.
- Preserve every existing function, permission check, policy, and connection path. A visual change must not turn a simulated prototype action into an apparently successful production action.
- Keep administrator, operator, and auditor experiences appropriate to their permissions. Navigation is not a security boundary; server-side authorization remains authoritative.
- Make the interface usable at desktop and mobile sizes, by keyboard, with assistive technology, and with reduced motion.

## Brand and visual language

Use the supplied Connect mark with the wordmark on two lines:

> Connect<br>
> by Network Transit

Maintain the logo's proportions and provide sufficient space around it. The product name is **Connect**. Use Title Case for section titles and card headings; use sentence case for explanatory text and controls unless a control is a proper name. Prefer concise, functional labels over decorative copy.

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

## Developer Handoff and Implementation Plan

This section is the detailed handoff for continuing the redesign. It describes the intended result and the evidence available at the time of writing; it is not a declaration of feature parity. When in doubt, inspect the current NTCD application, its source and the actual permissions before implementing. Do not remove an existing capability simply because it is absent from a prototype.

### Reference Files and Source of Truth

The interactive visual references are now included in this repository:

- [Administrator prototype](design/prototypes/connect-app-prototype.html)
- [User prototype](design/prototypes/connect-user-prototype.html)
- [Prototype logo](design/prototypes/connect-logo.svg); the application logo is `modules/meshcentral/public/images/connect-logo.svg`.

Open the HTML files locally in a browser. They are visual and interaction studies with sample content, not the authoritative implementation of security or live data. The user's preferred direction is the **first dashboard design**, with its original flat world map refined into realistic, very fine pixels. Later explorations of a large three-dimensional globe and dense decorative traffic strands are not the requested final direction. The reference images supplied during design exploration inspired visual depth and traffic flow, but must not override the subsequent explicit request to return to the first design.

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
