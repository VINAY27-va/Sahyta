# SAHYTA Frontend Redesign — AI Handoff Document

> **Purpose:** This document lets any AI (or human) continue the SAHYTA frontend recreation exactly where it was left off. Read it fully before touching code. The approved plan, all design decisions, completed work, remaining work, and hard constraints are recorded here.
>
> **Status (updated):** ALL WAVES A–F ARE COMPLETE and build-verified (`npm run build` ✓, `npm run lint` ✓ only pre-existing warnings). Landing page + GSAP live in a lazy chunk (`LandingPage-*.js` ~49 kB gz); main chunk has no GSAP. Fixes applied during final audit: ScrollTrigger `scroller: '.landing-root'` added to NameSection/StatsSection/MissionSection (child effects run before the parent's `defaults()`, so triggers were binding to `window` which never scrolls); stale dark-palette hexes swapped to light AA palette in CampSiteDiscovery/FamilyReconnect/HospitalPanel/OrgHeadChat/PersonnelPanel/VolunteerHub; `#f0f0f5` near-invisible text fixed in SidePanel alerts. Remaining OPTIONAL cleanup: theme-neutral static layout inline styles (flex/gap/margin) in the heavy panels could still be converted to panels.css primitives — zero visual impact, plan-permitted to keep. Manual browser click-through (login → panels → map popups → offline mode → landing scroll) is the only unautomated verification left.

---

## 1. Project Context

- **Project:** SAHYTA — a disaster-management & emergency-response PWA for India.
- **Location:** `E:\PROJECT\sahyta\frontend` (frontend), `E:\PROJECT\sahyta\worker` (Cloudflare Worker backend — **never touch**).
- **Stack:** React 19 + Vite (rolldown) + Leaflet + Capacitor (Android). Plain CSS (no Tailwind — intentionally). `oxlint` for linting.
- **Name meaning (central to the redesign):** SAHYTA ← **सहायता (Sahayata)**, Hindi for **"help / assistance"**. The redesign must showcase this meaning (auth brand panel does; landing page will).

### User's request (verbatim intent)
Recreate ONLY the frontend visuals — make it look professional, like it was built by a humanitarian/disaster-response organization (NDMA / Red Cross quality). **Do not change any functionality.** Use **Framer Motion AND GSAP**. Show the meaning of the name "Sahyta".

### Decisions the user approved (do not re-ask)
1. **Full public landing page** before login (tells the सहायता story, mission, features, stats; CTA → auth screen).
2. **Humanitarian LIGHT theme** everywhere (landing AND app). Warm off-white, ink text, red-orange emergency accent, institutional navy. The old dark theme is being replaced.
3. **Clean plain-CSS design system** — NO Tailwind installation.

---

## 2. HARD CONSTRAINTS (violating these = failure)

1. **Zero functionality changes.** All state, handlers, `api.*` calls, permission gating (`src/utils/permissions.js`), i18n `t()` calls, offline outbox (`src/utils/api.js`, `src/utils/idb.js`), `public/sw.js`, and the Vite/Capacitor build must behave identically. Only markup, classNames, CSS, and animations change (plus purely-presentational new landing components).
2. **Frozen Map.jsx selectors** — popups are raw HTML template strings; buttons are wired via `map.on('popupopen')` + `querySelector`. NEVER rename/remove these class names or data attributes, and never change the DOM structure order of the popup templates:
   - `.btn-claim-sos`, `.btn-resolve-sos`, `.btn-camp-occupancy`, `.btn-verify-route`
   - `data-id`, `data-delta` attributes
   - `#sos-trigger-btn` on the SOS button (App.jsx voice command clicks it — this id was MISSING and has been added; keep it)
3. **Do not touch:** `public/sw.js`, `src/utils/api.js`, `src/utils/idb.js`, `src/utils/permissions.js`, `src/utils/i18n.jsx`, `src/utils/OfflineAI.js`, anything under `worker/`, tile URLs in Map.jsx (default is already light OSM).
4. **SOS button must NOT become a framer-motion component.** It is centered via CSS `transform: translateX(-50%)`; framer's inline transform would break centering. Its press/pulse animations are pure CSS (`:active`, `sosPulse` keyframe). Also its pulse is exempted from reduced-motion (safety-critical visibility) — see `tokens.css` + `shell.css`.
5. **Keep data-driven inline styles** (colors computed from role/status/tier values, e.g. `getRoleColor(user)`); only replace *static* inline styles with classes.

---

## 3. Design System (implemented in `src/styles/`)

### Token strategy
The old 2,070-line `index.css` used CSS variables throughout. We KEPT the token *names* and swapped *values* to light theme, so untouched components inherit the light theme automatically.

### Key tokens (in `src/styles/tokens.css` — already written)
| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#faf8f5` | warm off-white page bg |
| `--color-bg-elevated` / `--color-bg-card` | `#ffffff` | cards, header, panels |
| `--color-bg-sunken` | `#f2ede6` | wells, alt sections, tab tracks |
| `--color-bg-glass` | `rgba(255,255,255,0.86)` | glass bars (+backdrop-blur) |
| `--color-primary` | `#e8491d` | emergency red-orange (light `#ff6a3c`, dark `#c23710`, tint `#fdece5`) |
| `--color-navy` / `--color-navy-dark` / `--color-navy-tint` | `#16385c` / `#0e2740` / `#e8eef5` | institutional accent: headings, auth brand panel, stats band, footer |
| `--color-text` / `-secondary` / `-muted` | `#1c1917` / `#57534e` / `#8a847c` | ink |
| `--color-border` / `--color-border-strong` | `#e7e1d8` / `#d6cec2` | |
| danger/success/warning/info | `#d92d20` / `#1a7f37` / `#b45309` / `#1d5fc2` + `-tint` variants | AA contrast on white |
| `--font-body` | Inter | |
| `--font-display` | Sora | headings, SAHYTA wordmark, stats |
| `--font-devanagari` | Noto Sans Devanagari | सहायता text |
| shadows | warm-tinted `rgba(28,25,23,…)` | soft, no black glows |
| `--z-landing` | 50 | added to existing z scale (map 1, panel 100, header 200, sos 300, modal 400, toast 500) |

Fonts load via `<link>` in `index.html` (already done), NOT via CSS `@import`.

### CSS file layout (all created; `src/index.css` is now imports-only)
```
src/index.css                 → @import entry only (main.jsx imports it, unchanged)
src/styles/tokens.css         → :root tokens + prefers-reduced-motion kill-switch (SOS exempt)
src/styles/base.css           → reset, html/body overflow:hidden, typography, scrollbars, ALL keyframes
                                (spin, slideUp, modalIn, toastIn, pulse-dot, markerPulse, sosPulse, sosPulseSoft, fadeIn)
src/styles/components.css     → .btn* (primary/secondary/danger/danger-outline/success/sm/full), .form-group,
                                .form-input, .card, .card-glass, .badge*, .modal*, .modal-backdrop, .toast*
                                (both `.toast.success` AND `.toast-success` spellings — App.jsx uses `toast-${type}`),
                                .spinner, .empty-state, .alert-card, .toggle-switch, .photo-picker, .progress-*
src/styles/shell.css          → .app-container, .main-layout, .app-loading, .app-header, .app-title(+ .app-title-sub),
                                .logo-icon, .header-*, .user-badge, .role-badge-pill, .voice-dock, auth screen
                                (.auth-screen, .auth-brand* split panel, .auth-main, .auth-card, .auth-tabs,
                                .auth-tab-pill, .auth-tier-*, .guest-*), .sos-button (+reduced-motion override),
                                .side-panel, .panel-header/.panel-title/.panel-close/.panel-content, .layer-*,
                                .bottom-bar, .bottom-bar-btn, .bottom-bar-active-pill, .bottom-bar-btn.logout,
                                .offline-banner*, .sync-*, simple-mode rules, responsive rules
src/styles/panels.css         → shared panel primitives (.panel-section/.panel-stack/.panel-row/.panel-grid-2,
                                .list-row, .stat-tile, .section-title, .hint-text, .pill) + personnel-*, admin-*,
                                offline-map/region classes, .gallery-panel/.discovery-panel/.terrain-panel/.terrain-card,
                                chat classes (.chat-panel/.chat-messages/.chat-bubble.user|.ai|.other/.chat-composer/
                                .chat-notice), .prediction-list/.prediction-card.severity-high|medium|low,
                                .lang-panel/.lang-grid/.lang-btn(.active), .voice-fab/.voice-fab-btn(.listening)/.voice-fab-text
src/styles/map.css            → light Leaflet overrides (zoom, attribution, popup wrapper/tip, layers control),
                                .popup-content, .popup-meta, .map-status-chip(.online/.offline), .status-dot,
                                marker classes (.custom-marker, .marker-*, .sos-marker-icon), avatar marker classes
src/styles/landing.css        → EMPTY placeholder — fill during Wave E
```

**IMPORTANT:** `card-glass` was used by ~23 component call sites but never defined in the old CSS — it IS now defined in components.css. Similarly `.chat-*`, `.prediction-*`, `.lang-*`, `.voice-fab*` classes are pre-defined in panels.css, ready for Wave C to use.

### Animation responsibility split
- **GSAP (+ScrollTrigger):** landing page ONLY, inside a lazy chunk. Hero timeline, pinned सहायता name-reveal, stat counters, section reveals (`once: true`).
- **Framer Motion:** app-wide micro-interactions. App uses `LazyMotion features={domAnimation}` + `m.*` components (NOT `motion.*` — smaller bundle; `strict` is deliberately NOT set so the landing chunk may use full `motion` if convenient). `MotionConfig reducedMotion="user"` wraps the app.
- Never both libraries on the same element.

---

## 4. WORK COMPLETED (Wave A — code-complete, unverified)

### Task list state
1. ✅ Install deps + baseline build — `framer-motion`, `gsap`, `@gsap/react` installed. Baseline build passed: `dist/assets/index-*.js` 631.59 kB (gzip 178.27), CSS 46.29 kB. (Rolldown warns about >500 kB chunk — pre-existing, ignore or improve via the lazy landing chunk.)
2. 🔄 **Wave A (in progress — all code written, build NOT yet run)**
3. ⬜ Wave B — Map light skin + popup restyle
4. ⬜ Wave C — restyle dead-Tailwind components
5. ⬜ Wave D — re-skin inline-style-heavy panels
6. ⬜ Wave E — landing page (GSAP + Framer)
7. ⬜ Wave F — platform files + final QA

### Files created in Wave A
- `src/styles/tokens.css`, `base.css`, `components.css`, `shell.css`, `panels.css`, `map.css`, `landing.css` (placeholder) — full contents as described in §3.

### Files modified in Wave A (exact changes)
1. **`src/index.css`** — replaced entirely with 7 `@import './styles/*.css'` lines. (Old 2,070-line content is fully superseded; every class name the JSX references was carried over and restyled.)
2. **`index.html`** —
   - favicon SVG: light bg `#faf8f5`, navy "SAHYTA" text, primary `#e8491d` circle
   - `theme-color` → `#faf8f5`; `apple-mobile-web-app-status-bar-style` → `default`
   - added preconnect + single Google Fonts stylesheet link: Inter (300–900), Sora (400,600,700,800), Noto Sans Devanagari (400,600,700,800), `display=swap`
   - Leaflet CSS link unchanged.
3. **`src/App.jsx`** —
   - added `import { LazyMotion, domAnimation, MotionConfig, AnimatePresence, m } from 'framer-motion';`
   - loading screen: dead Tailwind string → `<div className="app-loading"><Shield className="logo-icon" /><span>Loading …</span></div>`
   - toasts: mapped inside `<AnimatePresence>`, each toast is `m.div` with `initial={{opacity:0,y:-12,scale:0.96}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,x:40}}` spring 400/30; dead `flex items-center space-x-2` classes removed; kept `toast toast-${t.type}` class format and WifiOff icon on error
   - header: `main-layout` dead utilities removed; `<Shield className="logo-icon" />` (dropped `text-teal-400`); title now `<h1 className="app-title">SAHYTA<span className="app-title-sub">सहायता · Disaster Response Platform</span></h1>`; role badge + logout button untouched (role badge keeps data-driven inline colors — correct)
   - voice dock: dead `absolute bottom-18 left-4 z-[9999]` → `className="voice-dock"`
   - SidePanel render site now:
     ```jsx
     <AnimatePresence>
     {activePanel && (
     <SidePanel key="side-panel" activePanel={activePanel} ...ALL ORIGINAL PROPS UNCHANGED... />
     )}
     </AnimatePresence>
     ```
   - `App()` export now wraps: `I18nProvider > LazyMotion(domAnimation) > MotionConfig(reducedMotion="user") > AppContent`
   - **State/handlers 100% untouched.** `screen` is still `'auth' | 'map'` — the `'landing'` state is added in Wave E, not yet.
4. **`src/components/SidePanel.jsx`** —
   - added `import { m } from 'framer-motion';`
   - root: `if (!activePanel) return null;` KEPT (harmless safety), then root element changed from `<div className={\`side-panel ${activePanel ? 'open' : ''}\`}>` to:
     ```jsx
     <m.aside className="side-panel" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}>
     ```
     with matching `</m.aside>` at the end. The `.open` class no longer exists/needed (CSS `.side-panel` is now statically positioned at right:0; framer animates x).
   - settings panel (activePanel === 'settings') re-skinned: dead Tailwind block → `.panel-stack` / `.section-title` / `.card` / `.layer-toggle` with the SAME `simpleMode` checkbox binding (`checked={simpleMode} onChange={(e)=>setSimpleMode(e.target.checked)}`).
   - Note: during exit animation AnimatePresence re-renders SidePanel with its LAST props (activePanel still set), so internal early-return doesn't break exit. Children stay mounted ~300 ms longer during exit — acceptable, verified as harmless design decision.
   - **Everything else in this 874-line file untouched** (its other inline panels — layers/alerts/resources/report — still have old markup with some inline styles; they inherit light theme via tokens; optional polish belongs to Wave D).
5. **`src/components/Auth.jsx`** —
   - added `import { m } from 'framer-motion';`
   - all handlers/state 100% untouched; ONLY the returned JSX changed:
     - `.auth-screen` now contains `.auth-brand` (desktop-only left navy panel: brand logo, headline "Coordinated disaster response, even when networks fail.", mission paragraph, `.auth-brand-meaning` block with सहायता + "Sahayata — Hindi for help, assistance. The name is our mission.", footnote "Emergency? Dial 112", decorative `.auth-brand-watermark` सहायता, aria-hidden) + `.auth-main > .auth-container` (form column)
     - `.auth-logo`: `SAHY<span className="accent">TA</span>`, subtitle, new `.auth-logo-meaning` line with सहायता (Sahayata) · Hindi for "help"
     - tier chips: removed inline `background` (kept data-driven `color`/`borderColor`), CSS gives white bg
     - `.auth-card` is now `m.div` with entrance `initial={{opacity:0,y:16}} animate={{opacity:1,y:0}}`
     - tabs: `activeTab` derived const (`'guest' | 'signin' | 'register'`); each active tab renders `<m.span layoutId="auth-tab-pill" className="auth-tab-pill" />` (the sliding pill); onClick handlers identical
     - guest banner `UserCheck` icon: dead `text-emerald-400` → inline `style={{color:'var(--color-success)',flexShrink:0}}`
     - closing tags: form → `</m.div>` (card) → `</div>` (container) → `</div>` (auth-main) → `</div>` (auth-screen)
6. **`src/components/SOSButton.jsx`** — added `id="sos-trigger-btn"` to the button (fixes voice-command "Send SOS" which looks up this id in App.jsx; it previously didn't exist → voice SOS only showed a fallback toast). No other changes; stays a plain `<button>` (see constraint §2.4).
7. **`src/components/BottomBar.jsx`** — rewritten (same logic):
   - `PanelButton` signature dropped the dead `iconClass` param (all values were dead Tailwind color utilities); gating `if (!alwaysShow && !canAccessPanel(user, panelId)) return null;` identical; toggle onClick identical
   - active button renders `<m.span layoutId="bottombar-active" className="bottom-bar-active-pill" />`
   - same 20 PanelButtons in same order with same panelIds/labels/`t()` keys; logout button → `className="bottom-bar-btn logout"`, icon respects simpleMode
8. **`src/components/OfflineBanner.jsx`** — logic untouched; early `return null` replaced by `visible` const + `<AnimatePresence>{visible && <m.div className=... initial={{y:-44,opacity:0}} animate={{y:0,opacity:1}} exit={{y:-44,opacity:0}} spring 380/32>...</m.div>}</AnimatePresence>`. Inner markup/classes unchanged.
9. **`src/styles/shell.css`** (post-creation edit) — `.bottom-bar-btn.active` background removed (pill supplies it); added `.bottom-bar-active-pill` (absolute inset:2px, primary-tint, z-index:-1) and `.bottom-bar-btn.logout` colors.

### Known non-blocking notes
- `src/App.css` is DEAD (old Vite starter, imported nowhere) — delete in Wave F after re-verifying with `grep -rn "App.css" src/ index.html`.
- `src/assets/hero.png`, `react.svg`, `vite.svg` are unused starter assets — may delete in Wave F.
- Old CSS had duplicate `@keyframes spin` definitions — consolidated to one in base.css.
- Toast CSS supports both `.toast.success` and `.toast-success` spellings deliberately (App.jsx emits `toast-success`; some components might use the dotted variant).

---

## 5. IMMEDIATE NEXT STEP (do this first)

```bash
cd E:\PROJECT\sahyta\frontend
npm run build        # must succeed; expect CSS to shrink slightly, JS to grow ~20 kB gz (framer)
npm run dev          # then click through everything below
```

Wave A verification checklist (before starting Wave B):
1. App boots to **Auth** screen: split-screen on ≥900px (navy brand panel left), single column on mobile. Tab pill slides between Sign In / Register / Guest.
2. Guest login works → map screen. Header: white glass bar, SAHYTA + सहायता subline, role pill, logout.
3. Bottom bar scrolls horizontally; active tab shows sliding tint pill; panels open (side panel springs in from right, springs out on close).
4. Toasts animate in/out top-right. DevTools → offline: banner slides down; back online: banner exits + sync toast.
5. SOS button: pulsing red pill top-center (mobile: bottom above bar); press → toast flow.
6. Settings panel: Simple Mode checkbox still toggles large icons.
7. `npm run lint` passes (oxlint).
8. If anything renders unstyled, the class name is probably missing from the new styles/*.css — old index.css content is in git/undo history; re-add the class restyled, don't revert the split.

---

## 6. REMAINING WORK (Waves B–F, detailed specs)

### Wave B — Map light skin + popup restyle (`src/components/Map.jsx` ~781 lines + `src/styles/map.css`)
`map.css` is already written (light Leaflet overrides, markers, status chip, popup shell). Remaining work is INSIDE `Map.jsx`:
1. `grep -n "style=" src/components/Map.jsx` — the popup HTML template strings contain inline dark-theme colors (e.g. `style="color:#ef4444"`, dark backgrounds). Replace ONLY color/background/border values inside `style="…"` attributes with light-theme-appropriate values, or better: add classes (`.popup-meta`, semantic `.badge-*` already exist) and delete the replaced inline declarations.
2. **DO NOT** touch: `data-id` / `data-delta` attributes, button class names (`.btn-claim-sos`, `.btn-resolve-sos`, `.btn-camp-occupancy`, `.btn-verify-route`), element order, or the `map.on('popupopen')` wiring (lines ~236–310).
3. Draw-mode literals: `L.polygon(..., { color: '#ff6b00' ... })` and `L.polyline(..., { color: '#ff6b00' })` (lines ~61–67) → `'#e8491d'`. Vertex tooltip styling optional.
4. Check `StatusControl` (line ~148) and any divIcon HTML for hardcoded dark colors; recolor to light theme.
5. Tile layers (lines ~87–107): default OSM light — **leave all tile URLs alone** (sw.js caches `tile.openstreetmap.org`). Dark Matter stays as optional base layer.
6. Verify: every popup type opens (SOS / camp / route / worker / resource / track / prediction / flood), every popup button still fires its API call, layer control readable, status chip visible on light tiles.

### Wave C — Dead-Tailwind components (currently render nearly unstyled; CSS classes ALREADY EXIST in panels.css)
Replace utility-string classNames with the prepared classes; keep every handler, hook, and conditional branch:
- **`AiChatPanel.jsx`** (242 lines) → `.chat-panel`, `.chat-messages`, `.chat-bubble user` / `.chat-bubble ai`, `.chat-composer` (+ `.form-input`, `.btn btn-primary`), `.chat-notice` for the medical-guardrail note. Uses `useTranslation` — keep `t()` keys.
- **`PredictionPanel.jsx`** (195) → `.prediction-list`, `.prediction-card severity-high|medium|low` mapping from its severity value, `.section-title`, `.pill`.
- **`LanguageSelector.jsx`** (36) → `.lang-panel`, `.lang-grid`, `.lang-btn` + `.active` for current locale. Keep `setLocale` calls.
- **`VoiceAssistant.jsx`** (154) → `.voice-fab`, `.voice-fab-btn` (+ `.listening` when recognizing), `.voice-fab-text`. Keep all Web Speech API logic and `onCommand` mapping.

### Wave D — Inline-style-heavy panels (one file per step, verify each before next)
Order: `HospitalPanel` (94 inline styles), `VolunteerHub` (79), `CampSiteDiscovery` (67), `NgoIntegration` (60), `FamilyReconnect` (58), `OrgHeadChat` (41), `UserManagement`, `AnalyticsDashboard` (33), `RoutePhotosGallery` (31), `TerrainAnalysis` (32 inline, nearly zero classes), `PushSubscriber` (16).
- Rule: replace STATIC inline `style={{}}` objects with panels.css primitives (`.panel-stack`, `.panel-row`, `.panel-grid-2`, `.list-row`, `.stat-tile`, `.card`, `.pill`, `.section-title`, `.hint-text`, `.empty-state`, `.badge-*`). KEEP data-driven inline styles (status colors, computed widths).
- These panels already use semantic classes (`card-glass`, `auth-tabs`, `form-input`, `btn`) that are now styled — they will look decent before Wave D; this wave is refinement, not rescue.
- `PersonnelPanel.jsx`, `OfflineMapDownload.jsx` are already semantic → spot-check only.
- Also optional: SidePanel's inline panels (layers/alerts/resources/report) still contain small inline styles — tidy the same way.
- Run `npm run lint` + click-test the panel after each file.

### Wave E — Landing page (the centerpiece; `landing.css` is an empty placeholder)
1. **App.jsx state change (the ONLY logic touch allowed):**
   ```jsx
   const [screen, setScreen] = useState('landing'); // 'landing' | 'auth' | 'map'
   const LandingPage = lazy(() => import('./components/landing/LandingPage')); // top of file, React.lazy
   ```
   - The existing mount effect already does `setScreen('map')` when a token exists → logged-in users skip the landing with zero new logic. Logout still goes to `'auth'` (correct — operators want the login form).
   - Render: `{screen === 'landing' ? <Suspense fallback={<div className="app-loading" />}><LandingPage onEnter={() => setScreen('auth')} /></Suspense> : screen === 'auth' ? <Auth .../> : (main layout)}`
   - `registerCallbacks`'s `(scr) => setScreen(scr)` (session expiry → 'auth') keeps working untouched.
2. **New files** under `src/components/landing/` (only prop anywhere: `onEnter`):
   - `LandingPage.jsx` — scroll container + GSAP setup:
     ```jsx
     import gsap from 'gsap';
     import { ScrollTrigger } from 'gsap/ScrollTrigger';
     import { useGSAP } from '@gsap/react';
     gsap.registerPlugin(ScrollTrigger, useGSAP);
     // inside component:
     const scrollRef = useRef(null);
     useGSAP(() => {
       ScrollTrigger.defaults({ scroller: scrollRef.current });
       const mm = gsap.matchMedia();
       mm.add('(prefers-reduced-motion: no-preference)', () => { /* all timelines here */ });
       return () => { ScrollTrigger.defaults({ scroller: window }); };
     }, { scope: scrollRef });
     ```
     **CRITICAL:** `html/body/#root` are `overflow:hidden`, so the landing scrolls inside its own element: `.landing-root { position: fixed; inset: 0; overflow-y: auto; z-index: var(--z-landing); background: var(--color-bg); }` and EVERY ScrollTrigger must use that scroller (the `defaults` call handles it). Reset defaults on cleanup (shown above) or the app screen inherits a dead scroller.
   - `LandingNav.jsx` — sticky glass nav: Shield logo + SAHYTA, anchor links (Mission / Features / About the name), "Enter Platform" primary CTA (→ `onEnter`).
   - `HeroSection.jsx` — full-viewport: eyebrow ("Disaster Response Platform · India"), headline ("Help arrives faster when everyone is on the same map" or similar), sub-line, dual CTA ("Enter Platform" → onEnter, "Get Help Now" → onEnter too), subtle topographic-line SVG background, GSAP entrance timeline (staggered lines, CTA rise).
   - `NameSection.jsx` — **the सहायता centerpiece.** ScrollTrigger pin + scrub: (a) large Devanagari **सहायता** (var(--font-devanagari), navy, ~clamp(3rem,10vw,7rem)) staggers in per glyph; (b) "Sahayata" transliteration fades beneath; (c) crossfade two absolutely-stacked lines "Sahayata" → "SAHYTA" (do NOT attempt per-letter FLIP); (d) meaning line "Hindi for help — assistance" with underline wipe (scaleX from left); (e) closing paragraph "Help, delivered where networks fail."
   - `MissionSection.jsx` — three pillars: Respond (SOS + rescue dispatch) / Coordinate (camps, hospitals, resources) / Reconnect (family reunification). Cards with lucide icons, scroll-reveal `once:true`.
   - `FeatureShowcase.jsx` — 8 feature cards: Live SOS broadcasts · Offline-first outbox · Relief camp discovery · Family reconnect · Hospital & blood registry · Voice commands + 12 languages · On-device AI assistant · 5-tier access control. Framer `whileHover` lift on cards.
   - `StatsSection.jsx` — full-bleed navy band; GSAP counters (`gsap.to(obj, {val, snap:1, onUpdate})`, `once:true`): **12** languages · **5** access tiers · **100%** offline-capable · **24/7** response.
   - `CtaSection.jsx` — primary-tint band, big "Enter SAHYTA" button → `onEnter`.
   - `LandingFooter.jsx` — navy footer: सहायता meaning restated, emergency numbers (112 national, 108 ambulance, 1078 disaster helpline) with `tel:` links, disclaimer that it's a coordination platform.
3. **landing.css** — fill placeholder: `.landing-root`, `.landing-nav`, `.landing-section` paddings (desktop 96px/24px, mobile 64px/16px), hero styles, name-section styles, cards grid (auto-fit minmax(240px,1fr)), navy band, footer. Use display font for headings, keep AA contrast.
4. Copy is hardcoded English (pre-auth public page; no new i18n keys — scope control).
5. Verify: landing loads → scroll animations → Enter → auth → guest login → map. Refresh while logged in → straight to map AND landing/GSAP chunk absent from Network tab. Logout → auth (no landing — correct). Reduced-motion emulation → content readable without animation.

### Wave F — Platform files + final QA
1. `public/manifest.json`: `theme_color` → `#e8491d`, `background_color` → `#faf8f5`, regenerate the two inline-SVG icons (192/512) to match the new light favicon in index.html.
2. Delete `src/App.css` (verify `grep -rn "App.css" src/ index.html` finds nothing first). Optionally delete unused `src/assets/hero.png`, `react.svg`, `vite.svg` (verify unimported).
3. Final QA:
   - `npm run lint` && `npm run build && npm run preview`
   - compare bundle sizes to baseline (631.59 kB JS / 46.29 kB CSS); GSAP must be in the lazy landing chunk only
   - click through ALL ~20 bottom-bar tabs as guest; if admin credentials available, check personnel/terrain/org_chat/analytics/admin
   - map popup buttons (claim/resolve SOS, camp ±occupancy, verify route) still fire
   - offline smoke test (queue an action offline → banner badge → reconnect → sync)
   - PWA installability check (DevTools → Application → Manifest)
   - 360 px viewport pass; spot-check 2–3 languages (AiChatPanel, PredictionPanel, BottomBar use `t()`)
   - Capacitor sanity: `npx cap sync` copies dist without error (do not open Android Studio unless asked).

---

## 7. Reference: key file facts (verified, don't re-derive)

- `src/App.jsx` (~330 lines now): no router; `screen` state switch; `activePanel` string drives SidePanel; `registerCallbacks(toast, setScreen, setPendingCount)` from utils/api; geolocation reporter every 5 min for `access_level <= 3 || is_volunteer`; `handleVoiceCommand` maps voice → panels / `#sos-trigger-btn` click / `api.markSafe` / `tel:112`.
- `src/components/SidePanel.jsx` (~890 lines): renders 16 imported feature components + inline panels (layers, alerts, resources, report, settings) selected by `activePanel` string; permission checks via `hasPermission`.
- 5-tier access model in `src/utils/permissions.js`: 1 Master Admin, 2 Org Head, 3 Ground Worker, 4 Comm Officer, 5 Public; helpers `canAccessPanel`, `hasPermission`, `getRoleLabel/Color/Icon`; volunteers via `user.is_volunteer`.
- i18n: `useTranslation()` → `{ t, locale, setLocale, languages }`; 12 language JSONs in `src/i18n/`.
- Dev servers: frontend `npm run dev` (Vite); worker API in `../worker` via its own `npm run dev` (only needed to test live data; UI renders without it, API calls fail gracefully with toasts).

## 8. Verification philosophy

After every wave: `npm run lint`, `npm run dev` click-through of the touched surface, then `npm run build`. Never batch multiple waves without a build in between. If a build error mentions a missing CSS class or import, check §4's file list first — the most likely cause is a typo'd import path in `src/index.css` or a component referencing a class that needs adding to `panels.css`.
