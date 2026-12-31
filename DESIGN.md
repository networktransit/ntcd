# Connect Design

This document defines the target UI for Connect by Network Transit, the interface for NTCD. It applies to both the administrator console and the separate user workspace. The prototypes in `outputs/connect-app-prototype.html` and `outputs/connect-user-prototype.html` illustrate the intended direction; their example data and simulated actions are not application behavior.

**Status:** This is a design specification, not a statement that the redesign is complete. The production interface still contains the existing NTCD styles and workflows. Implement and verify each workspace against the running application before treating it as complete. The prototypes may live outside this repository in the design workspace.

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
