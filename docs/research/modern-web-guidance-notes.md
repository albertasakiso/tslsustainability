# Modern Web Guidance — UI & Web Platform Standards for TSL Sustainability & TSL Academy

> Synthesized from **Modern Web Guidance** (`npx -y modern-web-guidance@latest`) retrieved on 2026-12-12.
> All UI builders (public website, TSL Academy enrollment/ticketing, Admin CMS, Event Check-In, Badge/Certificate print views) MUST follow these patterns and mandatory fallback rules strictly.

---

## Project Browser Support & Framework Adaptation Policy

- **Baseline Default**: Features that are **Baseline Widely available** can be used without fallbacks. Features that are **Newly available** or **Limited availability** MUST implement the exact fallback strategy specified below.
- **React 19 + TypeScript Adaptation**:
  - Spread/cast newly shipped HTML attributes rather than dropping them or modifying `@types/react` globally:
    `{...({ closedby: 'any', popover: 'hint', interestfor: id, commandfor: id, command: 'show-modal' } as Record<string, unknown>)}`
  - Call `showModal()` / `close()` / `showPopover()` via `useRef` on native DOM elements.
  - Generate unique per-instance IDs via React's `useId()` (especially for `<label htmlFor>`, `aria-labelledby`, `aria-describedby`, `popovertarget`, `commandfor`, and explicit `anchor-name`s).
  - Keep `:root`, `@starting-style`, and `@view-transition` top-level/unscoped (implemented in [src/styles/tokens.css](../../src/styles/tokens.css) and [src/styles/index.css](../../src/styles/index.css)).
  - Guard `window` / `HTMLElement` / `CSS.supports` checks for SSR/non-DOM safety. Load polyfills via bare dynamic `import(...)` ONLY after feature-detecting missing native support—never load polyfills unconditionally.

---

## 1. Modal Dialog & Light Dismiss

**Source guides**: `light-dismiss-a-dialog`, `dialog`, `prevent-page-scroll-under-modal-dialog`, `animate-to-from-top-layer`

### Choose the Right Overlay Primitive
1. **Blocking interruption (confirmations, registration modals, sign-in, destructive deletes)**: Native `<dialog>` opened via `showModal()` (or `command="show-modal"`).
   - **DO NOT** add `role="dialog"`, `aria-modal="true"`, custom focus traps, manual `inert` toggling, or manual `Esc` listeners—`showModal()` handles top-layer promotion, inert background, focus containment, `Esc`/back-gesture dismissal, and focus restoration to the invoker automatically.
   - **DO NOT** open modal dialogs via the `open` attribute or `show()`.
   - **DO** name every dialog via `aria-labelledby` (pointing to its `<h1>` dialog title) or `aria-label`.
   - **DO** include a visible native `<button type="button">` close button and set `autofocus` on the primary control (or safe Cancel action for destructive confirmations).
   - **DO** reset `dialog.returnValue = ''` inside the `close` listener after reading it so stale values don't leak across `Esc` dismissals.
   - **DO NOT** set `display` unconditionally on `dialog` (scope layout display to `dialog[open]`).
2. **Non-modal interactive panels (find bars, inspectors, floating drawers where background stays usable)**: `<dialog popover="manual">` (or `popover="auto"` for light-dismiss) with a visible close button. Never `showModal()`.
3. **Menus, dropdowns, tooltips, toasts**: Semantic elements with `popover`, NEVER `<dialog>`.

### Light Dismiss (`closedby`) & Mandatory Safari Fallback
- Use `closedby="any"` on `<dialog>` for backdrop click + `Esc` dismissal.
- Use `closedby="none"` + a `cancel` event guard for dirty forms with unsaved changes (and show a visible message linked via `aria-describedby` on the focused confirmation button without shifting button layout—reserve message space with `visibility`).
- **Browser support for `closedby`**: Limited availability (Chrome/Edge 134+, Firefox 141+; **unsupported in Safari**).
- **Mandatory fallback**: Feature-detect `'closedBy' in HTMLDialogElement.prototype`. When unsupported, check pointer coordinates against `dialog.getBoundingClientRect()` on BOTH `pointerdown` and `pointerup` (requiring press AND release outside the box so text-selection drags ending on the backdrop do not dismiss):
  ```ts
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e: PointerEvent, dlg: HTMLDialogElement) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e, dialog); });
    dialog.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e, dialog)) dialog.close(); });
  }
  ```

### Prevent Background Page Scroll Under Modals
- **DO NOT** set `overflow: hidden` or `position: fixed` on `<html>` or `<body>` (causes scrollbar layout shift, scroll jump, and breaks `position: sticky`).
- **MANDATORY CSS** (already included in `src/styles/index.css`):
  ```css
  dialog:modal {
    overscroll-behavior: contain;
  }
  dialog::backdrop {
    overflow: hidden; /* Makes ::backdrop a scroll container so overscroll-behavior applies */
    overscroll-behavior: contain;
  }
  ```
- **Support note**: Non-scrollable container enforcement is Limited availability (Chrome/Edge 144+, Firefox 150+, unsupported in Safari). Treat as pure progressive enhancement—do NOT feature-detect with `@supports (overscroll-behavior: contain)` (returns `true` everywhere).

### Animating To/From the Top Layer
- Use `@starting-style`, `transition-property: opacity, transform, display, overlay`, and a **separate** `transition-behavior: allow-discrete` declaration AFTER any `transition` shorthand (never put `allow-discrete` inside the shorthand, or older browsers drop the entire `transition` rule).
- Wrap spatial `transform: scale(...)` inside `@media (prefers-reduced-motion: no-preference)`. Under `prefers-reduced-motion: reduce`, shorten fade duration (`0.1s`).
- **Support note**: `@starting-style` is Baseline Newly available (Chrome/Edge 117, Safari 17.5, Firefox 129); `overlay` is Chrome/Edge only; Firefox parses `allow-discrete` without animating `display` exits.
- **Exit fallback**: Entry animations work natively via `@starting-style`. For exit animations where `CSS.supports('overlay', 'auto')` or discrete `display` probe fails, set `data-closing`, await `Promise.race([Promise.allSettled(el.getAnimations({ subtree: true }).map(a => a.finished)), timeout])`, remove `data-closing`, then call `.close()` / `.hidePopover()`.

---

## 2. Responsive Data Tables

**Source guides**: `responsive-table`, `accessibility`

### Semantic Structure & Keyboard Scrolling
- Always use real `<table>`, `<caption>`, `<thead>`, `<tbody>`, `<th scope="col">`, and `<th scope="row">`. Never use tables for visual layout.
- Wrap every data table in a scrollable container with keyboard focus and landmark labeling:
  ```html
  <div tabindex="0" role="region" aria-labelledby="table-caption-id" class="table-wrapper">
    <table>
      <caption id="table-caption-id">Upcoming TSL Academy Cohorts</caption>
      ...
    </table>
  </div>
  ```
- Use `border-collapse: separate; border-spacing: 0;` so sticky borders render reliably.
- Use `font-variant-numeric: tabular-nums;` (`tabular-nums`) for all financial amounts (GHS/USD fees), capacities, attendance counts, and dates.

### Sticky Headers & Container Query Stacking
- Apply `container-type: inline-size;` on `.table-wrapper` so tables adapt to their **own container width** (e.g., narrow admin dashboard widgets or mobile viewports) rather than only `@media` viewport queries.
- Sticky `thead` (`position: sticky; inset-block-start: 0; z-index: 2;`) and sticky `tbody th` (`position: sticky; inset-inline-start: 0; background: var(--surface-card); z-index: 1;`).
- Inside `@container (width < 600px)`:
  - Switch `table, thead, tbody, tr, th, td` to `display: block;` and hide `thead` (`display: none;`).
  - Render each `tr` as a bordered card with sticky `tbody th` card header.
  - Inject per-column labels via `data-label` (`content: attr(data-label) ": ";`) or CSS variables (`--label-N`) on `td::before` so screen readers and mobile users retain header context without duplicating accessible names.

---

## 3. Accessible Form Validation

**Source guides**: `forms`, `validate-input-after-interaction`, `accessible-error-announcement`, `accessibility`

### Semantic Form Rules
- Wrap search/filter controls in `<search><form method="GET">...</form></search>`.
- Explicitly pair `<label htmlFor="id">` with `<input id="id">`. Never use `placeholder` as a label.
- Place format hints and password/field rules **above** the input (never below where mobile keyboards or browser autofill popovers cover them) and link them with `aria-describedby`.
- Set `autocomplete` (`name`, `email`, `tel`, `organization`, `organization-title`, `current-password`, `new-password`, `one-time-code`), `inputmode` (`numeric`, `tel`, `email`), and `enterkeyhint` (`next`, `done`, `search`).
- Disable autocorrect on identifiers/emails/codes (`autoCorrect="off" autoCapitalize="none" spellCheck={false}`).
- Never use `<input type="number">` for phone numbers, card numbers, or verification codes—use `type="text"` or `type="tel"` with `inputmode="numeric"`.
- Use single fields for Full Name (do not force rigid First/Last splits for international attendees) and never block copy/paste into password or verification code fields.
- Ensure `font-size: max(1rem, 1em)` on inputs (prevents iOS Safari zoom) and `min-block-size: 48px` (`52px` on `@media (pointer: coarse)`).
- Never disable the submit button to block invalid submission—let users submit, highlight errors, and route focus to the first invalid field (or error summary). Only disable/mark busy **after** a valid submit starts to prevent double submission.

### Selection Control Decision Matrix
| Option Count | Type | Native Element |
| :--- | :--- | :--- |
| 1 | Binary toggle | `<input type="checkbox">` |
| 2–5 | Exclusive choice | `<input type="radio">` inside `<fieldset><legend>` |
| 6+ | Exclusive choice | `<select>` |
| 10+ / Dynamic | Exclusive search | `<input list="...">` + `<datalist>` |
| 2+ | Multi-select | `<input type="checkbox">` inside `<fieldset><legend>` |

### Post-Interaction Validation (`:user-invalid`) & ARIA Sync
- **Timing rule**: Never yell on keystroke. Validate on `blur` (once edited) and `submit`, and clear errors immediately on `input` once fixed.
- **Visual state**: Use `:user-invalid` (Baseline Widely available since Nov 2023) wrapped in `:is(:user-invalid, .user-invalid-fallback)`—NEVER raw `:invalid` alone (which flags untouched empty required fields on page load).
- **Non-color cues**: Always pair red border/tint with an explicit visible error message + icon explaining **how to fix** the error.
- **CRITICAL ARIA Sync**: Native `:user-invalid` does NOT automatically update `aria-invalid` or `aria-describedby`:
  1. Initialize form controls with `aria-invalid="false"` (prevents Firefox/Safari from announcing empty required fields as invalid on page load).
  2. Link the error message ID in `aria-describedby` **ONLY while the error is visible** (referencing a hidden error ID in markup causes screen readers to read hidden errors immediately on focus).
  3. Use **one centralized `aria-live="polite"` visually-hidden announcer** per page (with ~500ms debounce on blur/change) rather than placing `aria-live` on every field error element.
  4. On failed submit, move focus programmatically to the first invalid field (or top error summary with anchor links).
- **Server-side authority**: Client-side validation is for UX; server-side Zod validation is mandatory for security.

---

## 4. Popover, Tooltip, Toggletip & Popup Menu

**Source guides**: `tooltip`, `menu`, `viewport-aware-dropdowns`, `declarative-dialog-popover-control`

### Distinguish Pattern Semantics Strictly
| Pattern | Markup | Semantics & Rules |
| :--- | :--- | :--- |
| **Tooltip** (brief non-essential hint on an action control) | `<button interestfor="tip-id">` + `<div id="tip-id" popover="hint">` | `role="tooltip"`, `aria-describedby` on trigger (never `aria-expanded`); must satisfy WCAG 1.4.13 (dismissible via `Esc`, hoverable, persistent). Never move focus into tooltip on hover/focus. |
| **Toggletip** ("i" or "?" help button for policy/fee details) | `<button type="button" interestfor="help-id" popovertarget="help-id" popovertargetaction="show" aria-label="More about ...">` + `<div id="help-id" popover="hint">` right after trigger | `role="tooltip"` on hint, `aria-expanded` synced via capturing `toggle` listener. Use `popovertargetaction="show"` (not `toggle`). |
| **Action Panel / Button Group Dropdown** | `<button commandfor="panel-id" command="toggle-popover">` (or `popovertarget`) + `<div id="panel-id" popover="auto">` | Plain buttons inside; **DO NOT** add `role="menu"`, `role="menuitem"`, or `aria-haspopup="menu"` unless full arrow-key menu contract is implemented. |
| **True Popup Menu** (composite widget, single Tab stop + Arrow/Home/End keys) | Trigger with `aria-haspopup="menu"`, `aria-expanded`, `commandfor`/`command="toggle-popover"` + `<div popover="auto">` containing nested `<div focusgroup="menu nomemory">` | Place popover directly after trigger. Do not combine `popovertarget` and `commandfor` on the same button. Use `<hr aria-hidden="true">` separators. |

### CSS Anchor Positioning & Mandatory Fallbacks
- **Popover API** (Baseline Newly available Jan 2025): Feature-detect `'popover' in HTMLElement.prototype` (or `Object.hasOwn(HTMLElement.prototype, 'popover')`); conditionally load `@oddbird/popover-polyfill` only when unsupported; style open state via `[popover]:is(:popover-open, .\:popover-open)`.
- **`popover="hint"`** (Limited availability — unsupported in Safari): Unsupported browsers coerce `"hint"` to `"manual"`. Detect with a probe element; for toggletips, switch `target.popover = "auto"` inside a capturing `beforetoggle` listener when `newState === "open"`.
- **Invoker commands (`command` / `commandfor`)** (Baseline Newly available Dec 2025): Feature-detect `'commandForElement' in HTMLButtonElement.prototype`; conditionally load `invokers-polyfill` or fall back to `popovertarget` / click handlers. Always set `type="button"` on command buttons inside `<form>`.
- **Interest invokers (`interestfor`)** (Limited availability — Chrome/Edge 149+ only): Feature-detect `'interestForElement' in HTMLButtonElement.prototype`; conditionally load `interestfor` polyfill or use standard click-opened toggletips (`popovertarget`).
- **CSS Anchor Positioning** (`position-area`, `position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline`):
  - Prefer logical keywords (`block-end span-inline-end`, `block-start`); never mix logical and physical keywords.
  - **CRITICAL no-polyfill guard**: NEVER set `inset: auto; margin: 0;` unconditionally on anchored popovers! Gate anchored rules inside `@supports (position-area: block-end)` so browsers without anchor positioning keep safe centered or bottom-sheet fallback positioning (or compute fixed viewport-clamped coordinates in `toggle` inside `@supports not (position-area: block-end)`).
- **`focusgroup`** (Limited availability — Chrome/Edge 150+): Feature-detect `'focusGroup' in HTMLElement.prototype`; when missing, attach `role="menu"`, `role="menuitem"`, and `ArrowUp`/`ArrowDown`/`Home`/`End` keyboard roving handler.

---

## 5. View Transitions & Navigation

**Source guides**: `same-document-transitions`, `cross-document-transitions`

### Same-Document SPA Transitions (React Router)
- Wrap route/view state transitions in `document.startViewTransition(...)` ONLY after checking support (`if (!document.startViewTransition)` -> execute state update directly as progressive enhancement). React Router v7 supports `viewTransition` prop on `<Link>`/`navigate()`.
- **Uniqueness rule**: At most **one** visible element in the old snapshot and one in the new snapshot may share a given `view-transition-name` (otherwise the transition aborts immediately). Clean up temporary `view-transition-name` styles once `transition.finished` settles.
- **Avoid text stretching**: Set `width: fit-content` on transitioned headings/titles; set `height: 100%` + `object-fit` on `::view-transition-old(name)` / `::view-transition-new(name)` for aspect-ratio-changing hero/card images.
- **Limit scope**: Transition only primary tracked anchors (e.g., event card cover image -> event detail hero, program card title -> detail heading). Never transition actively animating elements.
- **MANDATORY Accessibility Focus Routing**: View transitions do NOT manage focus. After every SPA route transition (`transition.finished.finally(...)` or fallback), programmatically focus the new view's main heading (`<h1 tabindex="-1">`) or route announcer so keyboard and screen reader users know navigation completed.

### Cross-Document Transitions & Reduced Motion
- Opt-in CSS (top-level in `src/styles/index.css`) wrapped strictly in `@media (prefers-reduced-motion: no-preference)`:
  ```css
  @media (prefers-reduced-motion: no-preference) {
    @view-transition {
      navigation: auto;
    }
  }
  ```
- Under `@media (prefers-reduced-motion: reduce)`, disable view-transition animations (`::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; }`).
- **Browser support**: Same-document View Transitions are Baseline Newly available (Oct 2025: Chrome/Edge 111, Safari 18, Firefox 144); cross-document transitions are Limited availability (Chrome/Edge 126, Safari 18.2; unsupported in Firefox). Both degrade cleanly to instant navigation.

---

## 6. Image Optimization, Loading & Core Web Vitals

**Source guides**: `optimize-image-priority`, `performance`, `accessibility`

### Image Priority & Loading Matrix
| Image Role | `fetchpriority` | `loading` | Required Attributes |
| :--- | :--- | :--- | :--- |
| **Hero / LCP image** (at most 1–2 per page) | `fetchpriority="high"` | **Omit** (or `eager`) — NEVER `lazy` | Explicit `width` & `height`, descriptive `alt`, `decoding="async"` |
| **Above-the-fold initially hidden** (offscreen carousel slides, mega-menu promos, modal media) | `fetchpriority="low"` | `loading="lazy"` (optional when many) | Explicit `width` & `height`, `alt` |
| **Below-the-fold content images** (cards, gallery, news, footer logos) | **Omit** (do NOT set `low` or `auto`) | `loading="lazy"` | Explicit `width` & `height`, `alt` |
| **Standard above-the-fold non-LCP images** | **Omit** | **Omit** | Explicit `width` & `height`, `alt` |

### Core Web Vitals & Media Rules
- **CLS prevention**: Always provide explicit `width` and `height` (or CSS `aspect-ratio`) on `<img>`, `<video>`, and `<iframe>` elements, and use reserved-space skeletons during async fetches.
- **Responsive formats**: Prefer `<picture>` with `<source type="image/avif">` / `<source type="image/webp">` and `srcset` + `sizes` whenever responsive variants exist.
- **Alt text rules**: Mandatory `alt` on every `<img>`. Use `alt=""` for decorative images; `aria-hidden="true"` on decorative inline `<svg>`; `role="img"` + `<title>` or `aria-label` on informative `<svg>`.
- **Resource hints**: Preconnect critical third-party origins (`https://wkrgdrzqiwspcmsaodcm.supabase.co` and font origins) in `index.html`; never use `fetchpriority="high"` on font preloads, and always include `crossorigin` on font `<link rel="preload" as="font">`.
- **INP (50ms rule)**: Keep main-thread tasks < 50ms; chunk heavy loops (e.g., batch CSV export or bulk PDF badge generation) using `scheduler.yield()` with a `setTimeout(0)` fallback.
- **Off-screen rendering**: For long grids (gallery albums, admin attendee lists), consider `content-visibility: auto` paired with content-derived `contain-intrinsic-block-size: auto <estimate>`. Never apply `content-visibility: auto` to above-the-fold content.
- **Caching & bfcache**: Never set `Cache-Control: no-store` on public pages (breaks Back-Forward Cache); use `no-cache` or short `max-age` + `stale-while-revalidate`.

---

## 7. Reduced Motion, Animations & General Accessibility

**Source guides**: `motion`, `accessibility`

### Motion & Reduced-Motion Discipline
- **Compositor-only properties**: Animate `opacity`, `transform` (`translate`, `scale`, `rotate`), and `clip-path` only—avoid animating `top`/`left`/`width`/`height`.
- **DO NOT** use a global `* { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }` reset! It makes some animations more jarring and kills helpful non-motion transitions (hover color/background cues).
- **Case-by-case strategy**:
  - **Opt-in (`@media (prefers-reduced-motion: no-preference)`)**: Wrap spatial motion, floating/sliding/scaling entrances, carousels, and scroll-driven effects so static final states are the default.
  - **Attenuate (`@media (prefers-reduced-motion: reduce)`)**: Shorten opacity cross-fades (`0.1s`) or slow subtle progress indicators while preserving non-motion state feedback (`color`, `background-color`, `border-color`).
- **Keep final state**: Disabled animations must still end at `opacity: 1` and visible focus/selection states.
- **Pause/Stop/Hide (WCAG 2.2.2)**: Any auto-advancing hero spotlight, announcement ticker, or carousel lasting > 5 seconds MUST provide a visible keyboard-accessible Pause/Play `<button>` (do not set `aria-pressed` if the label toggles between "Pause" and "Play").
- **Seizure safety (WCAG 2.3.1)**: Never flash content more than 3 times per second under any preference.
- **JS animation waits**: If code awaits `transitionend`/`animationend`, check `element.getAnimations().length === 0` first so reduced-motion users never get stuck waiting on an event that won't fire.

### Mandatory Accessibility Baseline (WCAG 2.2 AA)
- **Landmarks**: Single `<main>` per page, semantic `<header>`, `<nav aria-label="...">`, `<aside>`, `<footer>`, plus a top `.skip-link` targeting the main heading (`<h1 id="main-content" tabindex="-1">`).
- **Headings**: Strictly one `<h1>` per page (modal `<dialog>` may have its own `<h1>`), sequential hierarchy (`h1 -> h2 -> h3`, never skip levels), never put headings inside `<summary>`.
- **Focus indicators**: High-contrast `:focus-visible` outlines (`outline: 3px solid var(--focus-ring); outline-offset: 2px;`) on all interactive elements. Never remove focus outlines without an equivalent high-contrast replacement. Remember `clip-path`/`mask-image` clip outlines—apply focus ring on an unclipped parent if clipped.
- **Touch targets**: Minimum `24x24px` (WCAG 2.5.8) and `44–48px` recommended (`min-block-size: 48px` on form controls and primary mobile buttons, `52px` on `@media (pointer: coarse)`).
- **Visual hiding**: Use `.visually-hidden:where(:not(:focus-within, :active))` (using `clip-path: inset(50%)`), NEVER `display: none` for screen-reader text, and NEVER `aria-hidden="true"` on focusable controls.
- **Safari list semantics**: If `list-style: none` or `display: flex/grid` is applied to `<ul>`/`<ol>` outside `<nav>`, add `role="list"` so Safari VoiceOver retains list semantics.
- **Contrast**: Minimum `4.5:1` normal text, `3:1` large text and UI components/borders (all tokens in `src/styles/tokens.css` are pre-calibrated for AA/AAA contrast).
