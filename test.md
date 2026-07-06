# SAHYTA — Basic Disaster Test Plan

**Scenario: "Kochi Flood 2026"** — a severity-4 monsoon flood over Kochi / Ernakulam, Kerala (map center `9.9312, 76.2673`). This document seeds realistic disaster data and walks you through testing every major feature of the platform, including the redesigned frontend.

All seed data lives in **`worker/src/db/seed-test.sql`** (created alongside this file). Every seeded row uses a `_test_` id prefix so it's easy to identify and clean up.

---

## 1. Setup

### 1.1 Start the backend (Worker API)
```bash
cd worker
npm install            # first time only
npm run db:init        # creates tables (local D1/SQLite)
npx wrangler d1 execute sahyta-db --local --file=src/db/seed-test.sql   # load test data
npm run dev            # starts API on http://localhost:8787
```

### 1.2 Start the frontend
```bash
cd frontend
npm install            # first time only
npm run dev            # starts app on http://localhost:5173
```

### 1.3 Fake your GPS location (important!)
The app centers on your real location. To test against the Kochi data:
- Chrome DevTools → **⋮ → More tools → Sensors** → Location → **Other…** → enter `Latitude 9.9312`, `Longitude 76.2673` → reload.
- Or just pan/zoom the map to Kochi manually after login.

---

## 2. Test Accounts

Registration via the UI always creates a **Level 5 (Public)** account. To test privileged features, register accounts first, then promote them with SQL.

### 2.1 Register these accounts in the app (Register tab)
| Name | Phone | Password | Purpose |
|---|---|---|---|
| Test Admin | `9111111111` | `test123` | Will become Level 1 (Master Admin) |
| Test OrgHead | `9222222222` | `test123` | Will become Level 2 (Org Head) |
| Test Rescuer | `9333333333` | `test123` | Will become Level 3 (Ground Worker) |
| Test Citizen | `9444444444` | `test123` | Stays Level 5 (Public) |

### 2.2 Promote them (run once, after registering)
```bash
cd worker
npx wrangler d1 execute sahyta-db --local --command "UPDATE users SET access_level=1, is_verified=1 WHERE phone='9111111111'; UPDATE users SET access_level=2, is_verified=1, organization_id='org_test_ndrf' WHERE phone='9222222222'; UPDATE users SET access_level=3, is_verified=1, organization_id='org_test_ndrf' WHERE phone='9333333333';"
```
> Log out and log back in after promoting — the role is baked into the token.

### 2.3 Guest access
The **Guest** tab needs only a phone number (e.g. `9555555555`) — instant Level 5, 4-hour token. Use this for the quickest smoke test.

---

## 3. What the Seed Data Contains

| Data | Count | Details |
|---|---|---|
| Active disaster | 1 | FLOOD, severity 4, Kochi/Ernakulam |
| SOS alerts | 4 | 3 OPEN (rescue/medical/fire) + 1 CLAIMED — red pulsing 🆘 markers |
| Relief camps | 3 | St. Teresa's (210/500), Kadavanthra (760/800 → red bar), Fort Kochi (95/300, no medical) |
| Route reports | 4 | FLOODED (MG Road), BLOCKED (Banerji Rd, **unverified**), SAFE (NH-66), DAMAGED (Kundannoor) |
| Resources | 4 | Water (urgency 3), rescue boats (urgency 3), food, blankets — purple 📦 markers |
| Hospitals | 3 | Govt (operational), Private (**OVERWHELMED**, 0 beds), NDRF field unit |
| Beds / blood / ambulances | 7 / 5 / 3 | Includes O− shortage (2 avail, 15 needed) and an EN_ROUTE ambulance |
| Broadcast alert | 1 | Flood warning for Kaloor/Thevara, 15 km radius |
| Live worker locations | 2 | Rescuer + medic dots on the Response Teams layer |

---

## 4. Test Walkthrough

Work through these in order. ✅ = expected result.

### T1 — Landing page (new frontend)
1. Open `http://localhost:5173` in a logged-out browser (or clear localStorage).
   - ✅ Landing page loads with hero animation ("Help arrives faster when everyone is on the same map").
2. Scroll down slowly.
   - ✅ The **सहायता** section pins while glyphs animate in → "Sahayata" crossfades to "SAHYTA" → underline wipes under *Hindi for Help / Assistance*.
   - ✅ Mission pillar cards rise in; stats counters count up (12 / 5 / 100% / 24-7).
3. Click **Enter Platform**. ✅ Auth screen appears (navy brand panel on desktop ≥900px wide).

### T2 — Authentication
1. Try **Guest** tab with phone `9555555555`. ✅ Toast "Guest access granted", map loads.
2. Log out, sign in as **Test Rescuer** (`9333333333` / `test123`). ✅ Header role pill shows Ground Worker tier.
3. Refresh the page while logged in. ✅ Goes straight to map — landing page must NOT reappear.

### T3 — Map & disaster data (as Test Rescuer)
1. Pan to Kochi (or use the fake GPS from §1.3).
   - ✅ 4 red 🆘 SOS markers (pulsing), 3 green ⛺ camps, 4 route markers, 4 purple 📦 resources, 2 worker dots.
2. Click the Kaloor SOS ("Family of 4 trapped…").
   - ✅ Popup shows OPEN badge + **Claim SOS** button → click it → toast "SOS claimed successfully", marker updates.
3. Re-open the same SOS. ✅ Now shows **Resolve SOS** → click → toast "SOS resolved".
4. Click Kadavanthra camp. ✅ Occupancy 760/800 with red bar; use **+5 / −5** buttons → toast "Camp occupancy updated!".
5. Click the Banerji Road BLOCKED route. ✅ "Pending Verification" + **Verify Route** button → click → toast "Route report verified!".
6. Open the layers control (top-right) and the Layers panel (bottom bar) — toggle SOS/camps/routes off & on. ✅ Markers hide/show.

### T4 — SOS button (as Guest or Citizen)
1. Press the pulsing **SOS** button.
   - ✅ Toast "Acquiring location…", then "SOS broadcast sent successfully! NDRF/SDRF notified."
2. Log back in as Test Rescuer. ✅ Your new SOS appears on the map as OPEN.

### T5 — Panels (bottom bar)
| Panel | Test | Expected |
|---|---|---|
| Alerts | Open panel | Flood warning for Kaloor/Thevara visible |
| Hospitals | Open panel | 3 hospitals; Lakeshore shows OVERWHELMED, 0 beds; O− blood shortage visible |
| Find Camp | Search radius 5 km from map center | Camps listed with distance + occupancy |
| Resources | View / add a resource report | Seeded 4 items; new report submits with toast |
| Predictions | Open panel | Loads (empty is OK — no seeded predictions) |
| AI | Ask "how to treat a fracture" | Instant knowledge-base answer (offline Layer 1) |
| Family | Report a missing person | Form submits, appears in list |
| Settings | Toggle Simple Mode | Bottom bar switches to large icons; SOS button grows |
| Settings | Switch language to हिन्दी | Bottom-bar labels change to Hindi |

### T6 — Offline-first (the core promise)
1. With the app open, DevTools → **Network → Offline**.
   - ✅ Red "Offline Mode" banner slides down; map status chip flips to "Offline — Cached".
2. Press the SOS button while offline.
   - ✅ Toast "SOS alert queued offline!"; banner shows pending count `1`.
3. Set Network back to **No throttling**.
   - ✅ "Back online" banner + "Network connection restored. Syncing offline outbox…" toast; pending count clears; the SOS appears on the map.

### T7 — Voice assistant (Chrome only, needs mic permission)
1. Click the mic button (bottom-left dock) and say **"Send SOS"**. ✅ Triggers the SOS flow.
2. Say **"Find camp"**. ✅ Opens the Find Camp panel.
3. Say **"I am safe"**. ✅ "Marked safe" toast.

### T8 — Role gating
1. As **Test Citizen** (Level 5): ✅ No Personnel / Terrain / Org Chat / Analytics / Admin tabs in the bottom bar; SOS popups show NO Claim button.
2. As **Test OrgHead** (Level 2): ✅ Org Chat + Analytics + Personnel visible.
3. As **Test Admin** (Level 1): ✅ Admin (User Management) tab visible; can change a user's level.

### T9 — Reduced motion & mobile
1. DevTools → Rendering → **Emulate prefers-reduced-motion: reduce** → reload landing. ✅ All content readable without animation; SOS button still gently pulses (safety exemption).
2. DevTools device toolbar → 360×740. ✅ Landing, auth (single column), map, and panels (full-width drawer) all usable.

---

## 5. Pass/Fail Checklist

- [ ] T1 Landing page + सहायता animation
- [ ] T2 Guest login / sign-in / token persistence (no landing on refresh)
- [ ] T3 All seeded markers render; Claim / Resolve / Occupancy / Verify popup buttons work
- [ ] T4 SOS button end-to-end
- [ ] T5 All bottom-bar panels open and show seed data
- [ ] T6 Offline queue → reconnect sync
- [ ] T7 Voice commands (optional — Chrome + mic)
- [ ] T8 Role gating (L5 vs L2 vs L1)
- [ ] T9 Reduced motion + 360px viewport

---

## 6. Cleanup

Remove all test data (keeps your registered accounts):
```bash
cd worker
npx wrangler d1 execute sahyta-db --local --command "DELETE FROM live_locations WHERE location_id LIKE 'loc_test_%'; DELETE FROM alerts WHERE alert_id LIKE 'alert_test_%'; DELETE FROM ambulances WHERE ambulance_id LIKE 'amb_test_%'; DELETE FROM blood_bank WHERE blood_id LIKE 'bld_test_%'; DELETE FROM hospital_beds WHERE bed_record_id LIKE 'bed_test_%'; DELETE FROM hospitals WHERE hospital_id LIKE 'hosp_test_%'; DELETE FROM resources WHERE resource_id LIKE 'res_test_%'; DELETE FROM route_reports WHERE report_id LIKE 'route_test_%'; DELETE FROM relief_camps WHERE camp_id LIKE 'camp_test_%'; DELETE FROM sos_alerts WHERE sos_id LIKE 'sos_test_%'; DELETE FROM disasters WHERE disaster_id LIKE 'dis_test_%'; DELETE FROM users WHERE user_id LIKE 'usr_test_%'; DELETE FROM organizations WHERE org_id LIKE 'org_test_%';"
```

Or wipe everything and start fresh: delete `worker/.wrangler/state` and re-run `npm run db:init`.

---

## 7. Known Notes

- Seeded users (`usr_test_*`) have no passwords — they exist only so seeded SOS/camps/routes have valid owners. Log in with the accounts you registered in §2.
- SOS/camp/route actions your session performs while testing write real rows — re-run the seed file anytime to reset the scenario (`INSERT OR REPLACE` makes it idempotent).
- The Predictions and Terrain panels depend on external/AI endpoints and may show empty states locally — that's expected, not a failure.
- Emergency numbers used in test data (112, 108) are India's real emergency/ambulance lines — the seed data itself is entirely fictional.
