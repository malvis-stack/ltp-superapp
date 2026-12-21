# App audit · 2 Dec 2026

Checked: all 129 buttons/actions in the app, what each one saves, what other phones load back, what the Drive Sync script copies to Google, and what has actually arrived in both shared drives.

## Working and confirmed

| Function | Saves to database | Reaches Google |
|---|---|---|
| Login, PINs, staff admin, roles | ✓ | n/a |
| Import, Sorting (incl. unusual photos), Wash, Dry (start + complete), Attires, Gas, Packing, Export | ✓ | ✗ (see B2) |
| Checklists, timed checks, water level | ✓ | ✗ (see B2) |
| All photos (tasks, packing, sorting, import, problems) | ✓ | ✓ Production tracker / Daily Tracker / Photos |
| DO upload | ✓ | ✓ the DO reader's factory folders; **round trip confirmed**: Alma House DO 001027 (2 Dec) was read, REVIEW at 95% |
| SKU count | ✓ | ✓ SKU COUNT sheets in SG client - Data entry (Imperial sheets seen) |
| Clarins bag count | ✓ | ✓ BAG COUNT — Clarins — ION |
| Stock take | ✓ | ✓ STOCK TAKE sheet |
| DO cross-check: resolve | ✓ | n/a |
| ⚑ Report a problem, Settings → Problems | ✓ | n/a |
| Settings (all tabs) | ✓ since today's fix | n/a |

## A · Broken or fake: fix before / during the trial

| # | Function | What is wrong |
|---|---|---|
| A1 ✅ fixed 2 Dec | **Work schedule: upload** | An Excel file is **not read**: the app silently publishes the built-in *sample* schedule instead. A CSV is read, but nothing is saved to the database, so no other phone sees it and it is gone on reload. |
| A2 ✅ fixed 2 Dec | **Roster builder** | Its setup is kept only in the browser it was used on (not shared between managers), and "Publish to app + Google Sheets" neither saves to the app's Work schedule nor writes to 16. WORK SCHEDULE in Drive. |
| A3 ✅ fixed 2 Dec | **Manuals: upload a new manual file** | Only the file *name* is kept; the PDF/Word/video itself is never uploaded, so staff open an empty manual. (Editing existing manuals works.) |

## B · Not connected to Google: fix before LaundryTrack Pro is switched off (Mon 14 Dec)

| # | Function | What is wrong |
|---|---|---|
| B1 ✅ fixed 2 Dec | **DO reader cross-check for SKU-count clients** (Coliwoo, Imperial, Alma, Ingle…) | The DO reader compares each DO with the **LaundryTrack Pro** sheets ("2nd December 2026", outlets across the top). It never reads the app's SKU COUNT sheets. Once LaundryTrack Pro stops, these clients get **no MISMATCH alerts**. Already today Alma shows "NO CROSS-CHECK — no ALMA column" on LaundryTrack. |
| B2 ✅ fixed 2 Dec | **Production entries and checklists → Drive** | Import, sorting, wash, dry, attires, packing, export, gas, checklists and water levels stay in the database only. The app's own "Where everything is stored" page promises Daily Tracker / Daily Task sheets; the Drive Sync script does not write them. |
| B3 ✅ fixed 2 Dec | **New client / outlet / SKU item in Settings** | Not passed to the DO reader's control sheet (DO OCR CONTROL: CLIENTS, OUTLETS, ITEMS, SYNONYMS) and no Drive folder is created. These still have to be added there by hand (e.g. Yellow Blanket was). The "done by itself" list shown after adding a client is not carried out. |
| B4 ✅ fixed 2 Dec | **Settings → DO OCR** (confidence %, synonyms, Drive copy) | Saved in the app but the DO reader never reads them; it uses its own control sheet. |

### How B was fixed (needs the steps in do-reader/EDITS.md and the new drive-sync/Code.gs)
- **B1:** the Drive Sync copies every SKU count into DO OCR CONTROL / `_APP_SKU`, keyed by the DO reader's own client + outlet.
  - The DO reader (`FromApp.gs`) compares Type B DOs with that first, and with LaundryTrack Pro only when the app has no count.
- **B2:** Production tracker / Daily Tracker / Mon YYYY gets two workbooks:
  - `PRODUCTION — MMM YYYY`: one tab per department, plus dryer loads and export lorries;
  - `CHECKLISTS — MMM YYYY`: one tab per department.
- **B3:** clients, outlets and items added in the app are queued in DO OCR CONTROL / `FROM APP`. The DO reader carries them out on its next run; new item columns go in first, through additems.gs.
- **B4:** app synonyms and the confidence threshold are written to SYNONYMS / SETTINGS. The "Drive copy" switch was removed, because DO photos must always reach Drive.
- **Also fixed:** Coliwoo ORCHARD DO photos were being filed in **Evolve's** Orchard folder (outlet matched without checking the client).

## Round 2 · 2 Dec (dates across midnight and timing). Details are in HOW-IT-WORKS.md, section 6.
| # | Found | Status |
|---|---|---|
| R1 | "Today" was fixed at the calendar date the page was opened, so one shift could be split across two dates, and sorting after midnight could miss the evening's import | ✅ work day is now 06:00 → 06:00 everywhere; open phones roll over at 06:00 |
| R2 | A DO read before its SKU count arrived stayed NO CROSS-CHECK | ✅ hourly re-check for 4 days |
| R3 | Dryer loads were filed in Drive by calendar date | ✅ filed by work day |
| R4 | DO status text was out of date | ✅ |

## C · Leftover prototype features (shown but not working)

| # | Function | What is wrong |
|---|---|---|
| C1 ✅ fixed 2 Dec | **Reports**: Day / Week / Month | Past days are never loaded, so only today shows. |
| C2 ✅ fixed 2 Dec (needs 012 + Drive Sync re-paste) | **Reports**: Email every Monday | Shows "Prototype" message; no email is sent. |
| C3 ✅ fixed 2 Dec (needs 012 + push function) | **Gas emergency button** | Shows the steps only; does not alert supervisors' phones or log the time. |
| C4 ✅ fixed 2 Dec (needs 012 + push function) | **Dryer alarm** | Rings only while the app is open on that phone; no push notification when closed. |
| C5 ✅ fixed 2 Dec (needs 012) | **Settings → Storage & clean-up** (Superadmin) | Storage figures are made up; "Clear photos" only clears the copy on that phone; "Copy to Google Drive · LTP / Archive" and "Delete for good" do nothing on the server. |

### Round 3 · 2 Dec (found while fixing C)
- Lists over 1000 rows were silently cut (Supabase limit): SKU counts (62 days) would have lost the **newest** days after ~5 weeks. All long lists now load in pages. ✅
- Reports "Day" would have shown 30 days once history loaded; today's DO mismatches counted all 14 days. ✅
- Dryer pop-up used `new Notification()`, which Android Chrome does not allow; now goes through the service worker. ✅
- An expired login token made the outbox drop an entry as "bad"; it now waits and retries. ✅
- Supervisors could open Settings → Machines & lists, but the database only let Managers save it. ✅ (013: Supervisors may save exactly those settings)
- A staff member finishing someone else's dryer load was quietly refused, so the load came back as running and kept ringing; the same for re-ticking someone else's sorting/checklist tick. ✅ (013: shared floor work; changes still logged)
- Any other update the database refuses now says "Not saved" instead of looking saved. ✅
- Supervisors saw "Add staff", which only Managers can use. ✅ hidden for them
- Drive Sync could skip SKU counts after a backlog of 200+. ✅
- INGLE: app and DO reader items match exactly. ✅ Alma synonym in place. ✅
- HMLET was in the app but not in the DO reader. Decided: add it, via `addHmletToDoReader()` in the Drive Sync → FROM APP.

## Problem reports, 3–4 Dec (p22)
- Sorting redesign: one clear state per outlet, Undo, tap Flagged / Not checked / Verified to list all lorries. ✅
- Sorting: an OK or FLAG is marked "check again" when Import changes its count; repeated imports of one outlet on a lorry are added up. ✅
- "Not on import" outlets no longer offer "0 correct". ✅
- Photo viewers show the whole photo on a computer; Settings → Problems photos open. ✅
- Wash and Dry lists: "Show all". ✅
- Undo by someone other than the first checker needs 013_shared_work.sql.

## DO reader control: reconcile (p23, 5 Dec)
- New outlets added in the app were only queued if added after the Drive Sync's first baseline, so Coliwoo ORCHARD (and HMLET) were never sent to the DO reader. The sync now compares with what DO OCR CONTROL actually has on every check and queues anything missing once (FROM APP). ✅
- A new outlet of a client billed per outlet (Coliwoo) becomes its own reader client, e.g. COLIWOO_ORCHARD; Billing Entity, Delivery Days and row-4 rates are still filled in by hand.

## p24 — SKU counts reach the DO reader even when the outlet is added later (5 Dec 2026)
- Bug: `syncSku_` fed a count to `_APP_SKU` only once, when first saved. Coliwoo Orchard's 5 Dec count was saved before COLIWOO_ORCHARD existed in DO OCR CONTROL, so `matchOutlet_` found nothing, the cursor moved on, and the DO showed "NO CROSS-CHECK".
- Fix: `skuBackfill_` runs hourly inside `syncAll` (after `syncControl_`): reads `_APP_SKU`, pulls the last 40 days of `sku_counts`, feeds any not yet there that now match. Logs counts that still have no reader outlet. `backfillAppSku()` runs it by hand.
- Audit of `_APP_SKU` on 5 Dec: Imperial ×7 outlets and Coliwoo MR linked; Coliwoo ORCHARD missing (fixed by backfill). Imperial "Table Cloth (180)" and "Table Cloth (72)" from the app have no SYNONYMS row → need mapping to "Table Cloth (180S)" / 'Table Cloth (72")'.
- DO reader `crossCheckLookup_` (FromApp.gs): no longer falls back to LaundryTrack Pro. App SKU count only; none → "NO CROSS-CHECK — no SKU count in the app for <date>", re-checked by `fa_recheck_` when the count lands.
- `fa_recheck_`: re-checks any NO CROSS-CHECK row (old LaundryTrack wording too) back to the 1st of the month.

## p25 — 7 Dec 2026: everyone locked out ("No connection")
- Cause: Live board → Latest photos sorted photo ids by time; one id from today's records had no row in `photos` (failed save, cleared, or filed under another date), so `PM(id).at` threw. Every logged-in user opens on Live board, so everyone was stuck, and the startup catch wrongly said "No connection".
- Fixed: photo lists skip ids with no details (`byTime`).
- Once and for all:
  - `render` now catches a broken screen and shows "This screen hit an error" inside the app, so the menu still works and other screens stay usable.
  - Startup errors show the real message plus Reload / Switch user; "No connection" only for real network errors.
  - Every app error (screens, taps, background) is logged automatically to Settings → Problems as "[Automatic] App error", at most once per error per session.
- Same pattern fixed elsewhere: DO / SKU screens used `cl(client).name` (crash if a client with recent DOs is switched off) → `clx()` fallback; `check()` handles an unknown client; Photos department names and FF sessions guarded.

## p26 — 8 Dec 2026: black / blank page on older phones
- Cause: all colours used CSS `light-dark()` (needs iOS 17.5 / Chrome 123, 2024) and some `color-mix()` (iOS 16.2 / Chrome 111); the script used `?.` and `??` (iOS 13.4 / Chrome 80) and `crypto.randomUUID` (iOS 15.4 / Chrome 92). Older phones got no colours (black in dark mode) or no app at all.
- Fixed: `light-dark()` → light value + `@media (prefers-color-scheme:dark)` rule; `color-mix()` gets a plain-colour fallback before it; `inset:0` gets top/right/bottom/left; `?.`/`??` rewritten in index.html and roster.html; polyfills for `crypto.randomUUID` and `Object.fromEntries`.
- New: an old-style startup script shows "Please update this phone's browser" (English + Burmese) if the phone still can't run the app, or "Could not load" if the database library didn't download, instead of a blank page.
- Supported now: iPhone iOS 12.2+ (iPhone 5s and later) and Chrome 64+.
- Rule for future edits: don't use `light-dark()`, `color-mix()` without a fallback, `?.`, `??`, `.at()`, `structuredClone`, `Object.hasOwn`, regex lookbehind.

## p27 — 8 Dec 2026: Report-a-problem round
- Packing/Export "no FF PM" (Zarith): on her phone the session client had been switched in Settings → Packing & export → Session client (one tap, no confirm) to a client with no sessions (Alma House), so no AM/PM anywhere and 14 FF packing entries on 7 Dec saved with no session. Now: `ffKey()` always resolves to a client that has sessions; Settings lists only clients with sessions and asks before changing.
- Packing proof photos: up to 15 (was 5).
- Sorting: "Anything unusual?" → "Photo log", up to 20 photos per outlet (was 15), neutral note placeholder. New pen tool (✏️ on any unsaved photo): draw/circle in red, yellow or white, Undo / Clear / Cancel / Done; Done replaces the photo before upload.
- Roster builder reloaded and lost work every time the app redrew (20 s refresh, taps): the frame now lives outside #root (`rosterSync`), so redraws never reload it; taller, plus a Full screen mode.
- Farah's "is the imported roster visible": yes, work_schedules has every week 30 Nov–28 Dec (7 Dec week from Excel, 58 people).
- Photo viewer: new "⬇ Save to phone" (every photo, not just Sorting). iPhone/iPad → share sheet (Save Image → Photos); Android/computer → download. The picture is fetched when the viewer opens so iPhone's share sheet can open straight from the tap. Photos taken with the in-app Camera are never in the phone's album otherwise; Drive (Production tracker / Daily Tracker / Mon YYYY) is the permanent copy.

## p28 — 8 Dec 2026: Import edit / undo, no duplicate rows
- Cause: Import's Save always inserted a new row, so re-keying a lorry + outlet left 2–3 rows that all counted (e.g. VRA · MOUTAI on 8 Dec: 1 bag at 16:53 and 0 bags at 16:54).
- Now one row per lorry + outlet per day: picking one that is saved loads its numbers ("Editing … saved by …"), the button becomes Update entry, and Update changes that row (logged in edit_history) and removes any extra rows for it. Photos from all of them are kept.
- Undo (on the form and on every row of Today's import) marks the row void after a confirm; duplicates are highlighted ⚠.
- supabase/014_import_edit.sql: any active staff may fix/undo Import rows (shared work, like checks in 013). Until it is run, only the person who keyed a row or a Supervisor+ can change it; others get "only a supervisor can change what someone else entered".

## p29 — 18 Dec 2026: problem reports of 10–11 Dec
- Pre-sort / Post-sort photos missing from Photos the same day (10 and 11 Dec): `loadToday` read every Sorting row in `checks` as a lorry + outlet row, so the checklists vanished at the next refresh (and showed as a stray "pre / _all" sorting row). `sorSec()` now tells the two apart. The photos were always saved and in Drive.
- A checklist sent twice in a day (two shifts) overwrote the first round's photo list; rounds are now added together, and the name/time shown is the latest round's.
- Figment in packing: the lists hold "NEIL ROAD", the client holds "FIGMENT - NEIL ROAD"; `outClient` fell back to Fitness First. It now also matches a client's outlet without the client-name prefix.
- "node to be removed is no longer a child": a field's change event asked for a render inside a render. `render()` now queues the second one.
- "Script error." with no details: raised outside our code (phone-browser script); no longer logged. supabase-js loads with crossorigin so its own errors carry details.
- Sorting cards: a small 📷 button (with a count if more than one) appears only when Import took a photo for that lorry + outlet; tapping opens it in the viewer. No picture is loaded until it is tapped.

## p30 — 18 Dec 2026: DOs stuck on "Reading" since 10 Dec
- The DO reader read every DO (Imperial: every outlet 1–18 Dec in its tracker, photo links identical to the app's), but nothing was copied back into the app after the DOs uploaded on 9 Dec ~23:45. 445 DOs "Reading" (FF 241, Imperial 61, Evolve 30, Pure 28, Coliwoo 26…). Clarins (bags, different path) still fine.
- Root cause (Apps Script log, 18 Dec): "Limit Exceeded: URLFetch URL Length" — the photo lookup put every waiting DO's photo id in one URL; past ~55 waiting DOs (10 Dec) it threw on every run. Now 40 ids per request (~1,565 characters).
- Also: `syncDoResults_` took the 150 OLDEST "reading" DOs every run, opened each tracker book once per outlet, ignored failed PATCHes (sbPatch_ muted errors), and gave up silently. Rewritten: newest first, up to 1000, 2-minute budget per run, books opened once per run, a DO not found waits 30 min before it is tried again, PATCH errors are logged.
- `checkDoResults()` (run from the editor) copies what it can and logs how many DOs are waiting for each reason, with examples.
- Needs: paste the new drive-sync/Code.gs into the LTP Drive Sync Apps Script project.

## p31 · 19 Dec — DO reader: 3rd-trip driver photos filed as TOP UP
- The DO OCR Pipeline's prompt said a DO is a top up "if it is marked as a second or special delivery for that day". Every 3rd-trip form fits that, so each 3rd-trip driver photo got its own "TOP UP 3RD" row and the trip was billed twice (FF ORQ Dec: 14 trips).
- Fix (do-reader/Code.gs, the full reader script now kept in the repo): top up only when TOP UP / NEW STOCK / ADDITIONAL / EXTRA is written; plus `looksLikeTopUp_` — a driver "top up" whose trip row has no driver photo yet and the same DO number is the normal driver photo.
- Clean-up: do-reader/FixTopUps.gs `fixTopUpTrips()` moves those photos back and deletes the duplicate rows (this month and last, all clients). Tested on the ORQ tab: 14 moved, the real 10 Dec PM top up kept.

## p32 · 20 Dec — Import trips (FF AM / PM / 3RD) + full audit
- Report (MALVIS, 19 Dec): "Under import entry the ff am pm 3rd option is missing again." Import never had a trip choice, in this app or in the old one (its code says Import and Sorting were organised by lorry instead of AM/PM). The 8 Dec fix (p27) was Packing / Export, where the stored session client had been switched to a client with no sessions.
- Now: picking a Fitness First outlet on Import shows Trip (AM, PM; 3RD only for thirdOutlets = ORQ). The trip is required for FF outlets and saved in entries.session (Drive Sync already writes that column). One row per lorry + outlet + trip; Edit / Undo keep it; outlet tiles show the count for the chosen trip (or each trip's count when none is chosen). Sorting gives each trip its own card ("WG AM", "ORQ 3RD"). An FF row saved earlier without a trip is loaded for editing and given the trip on Update, not duplicated.
- Session client: app_config.ffClient is still ALANGKAAR (from the 8 Dec mis-tap). ffKey() already fell back to Fitness First; the app now also corrects the value on load so the next settings save stores FITNESSFIRST.
- Banner no longer says the DO reader is "still to come".
- Audit (code): all 111 button actions and every `act:` have handlers, no unused handlers; every screen and department renders without errors; no `?.` / `??`.
- Audit (live data, last 14 days, read only): photos all saved to Drive; outlet→client lookup correct for AS / ORCHARD (two clients each), ORQ3, JNDC; 14 FF packing rows on 7 Dec have no session and VRA·FP was keyed twice on 7 Dec (both from before the p27/p28 fixes, left as they are); 34 DOs still Reading, 20 older than 2 days (Coliwoo MR / ORCHARD / RV268, Imperial TCL / AS, FF J10) — reader side; 7 open problem reports.

## p33 · 20 Dec — Photos kept in the app for 7 days
- Supabase storage email. Storage held 638 MB: task 328 MB, packing 206 MB, DO 77 MB, manuals 25 MB, problem 1 MB. Older than 7 days and already in Drive (first 1,000 rows): 408 task, 338 packing, 238 DO, 7 problem.
- Settings → Storage & clean-up now: keep 7 days (KEEPD) of every kind (task, packing, DO, problem). One red button clears everything from TD−7 and earlier that is already copied to Drive; anything not yet in Drive stays. Logged in purge_log. Home shows a reminder to a Superadmin when there is something to clear. Nothing is cleared automatically.
- A photo is marked cleared only when storage confirms it deleted the file (storage returns nothing, without an error, when the policy refuses), so a refused clear never hides photos without freeing space.
- DO photos are no longer exempt: the reader and the 5-year record use the Drive copy (SG client – Data entry). A cleared photo shows "Cleared from the app after 7 days" with its Drive location; DO photos (drive_path is the Drive file link) get an "Open in Google Drive" button.
- supabase/015_photo_week.sql: storage_week() gives the figures by day and kind for every photo. Until it is run, the screen falls back to storage_stats (task + packing figures only); clearing works either way.
- Removed the "of 100 GB on the Supabase Pro plan" line (the plan was a guess).

## p34 · 20 Dec — Supabase egress (bandwidth) warning
- After the 7-day clear: storage 270 MB (2,898 photos removed). The Supabase email was about **egress** (over 5.5 GB), not storage.
- Cause: every open phone downloaded the whole day every 20 s (entries + checks + photo rows ≈ 530 KB raw / 80 KB gzip), plus 14 days of DOs and 2 months of SKU counts every minute (≈ 75 KB gzip) and all settings every minute (≈ 20 KB) — about 20 MB an hour per open phone. Photo links were re-made every hour, so each phone downloaded the same pictures again.
- Fix: supabase/016_changed_at.sql adds changed_at (+ trigger, index) to entries, exports, dryer_loads, checks, photos, dos, do_resolutions, sku_counts, stock_counts. The app reads in full every 10 minutes and at the start of a work day; in between only rows whose changed_at moved (1-minute overlap, merged by key; void / cleared / done rows drop out). Before 016 runs it reads in full as before.
- Settings / staff / clients re-read every 10 minutes (was every minute).
- Photo links last 7 days and are kept on the phone (ltp-purl, max 1,500), so the browser cache serves repeat views; new uploads are stored with a 7-day cache time.

## p35 · 21 Dec — Supabase log ingestion (1.37 / 1 GB) + egress (16.4 / 5 GB)
- Log ingestion counts one log line per request, whatever its size. Each open phone made about 22 requests a minute (6 tables every 20 s, 4 more every minute, 8 settings tables every minute); Drive Sync made 4 requests plus a push-function call (itself 3–5 requests) every minute, day and night.
- supabase/017_fewer_requests.sql (needs 016):
  - pull_changes(p): everything a refresh needs in ONE request (changed rows since each table's cursor, or a full read when the cursor is null; alerts always in full). Runs as the caller, so row security applies.
  - sync_waiting(): photos / schedules / mail / push due, in ONE request; service_role only.
- App: loadToday and loadRecent use pull_changes when present (≈ 4 requests a minute per phone, was ≈ 22); falls back to the per-table reads otherwise.
- Drive Sync: one sync_waiting call a minute; the push function is called only when a dryer alarm or gas alert is due. Falls back to the old checks before 017.

## p36 · 21 Dec — Roster builder and DO cross-check removed from the app
- Staff now do both separately (HR's own roster link; DO checks in the DO OCR CONTROL sheet).
- Removed: both menu items and screens, the roster frame (web/roster.html deleted), the Roster builder column in Settings → Staff, the cross-check guide, the Resolve buttons, the DO mismatches figure in Reports.
- check(d) now only gives the DO reader status (Read / Reading). It is used by the Live board, DO upload, SKU count and the billing preview.
- Left in place, harmless: roster_setup, do_resolutions and schedule_exports tables; staff.roster column; Drive Sync's schedule export job (finds nothing new).

## p37 · 22 Dec — delivery date switches at 12:00 noon (was 18:00)
- Packing now starts about 3pm and runs to about 5am. Between 16:30 and 18:00, 4 Coliwoo packing entries (and matching DO uploads / SKU counts) were filed under the delivery that had already left.
- deliveryDate() and the DO "Uploaded today" list now share delivOf(t): from 12:00 it is the next day's delivery; 00:00–11:59 stays that morning's delivery (late loading, PM / 3RD trip at about 09:00).
- Work day (06:00 → 05:59) unchanged: no entries at all between 05:00 and 08:00 in two weeks.
- The DO reader dates a DO from the form itself; its 6-hour rule only applies to old LaundryTrack Pro sheets (no longer used). No reader change.
- On-screen notes changed from "after 6pm" to "from 12 noon" (DO upload, SKU count, Photos, How-to).

## p38 · 22 Dec — delivery days per outlet (Packing & Export show only what is due)
- Settings → Packing & export: Su–Sa buttons per outlet + On call (D.cfg.packDays, by export label; not set = every day, [] = on call). "Fill in from the last 4 weeks of export loads" ticks a weekday when the outlet was loaded on at least half of those weekdays.
- Packing and Export: "Due for <delivery date>" card (done / still to do per client, by session; clients with nothing due listed as not scheduled), client and outlet buttons only for what is due, "Not due today" to add an extra delivery for that date only (D.cfg.packExtra, kept 7 days). An outlet already packed or loaded for the date always counts as due. Weekday = the delivery date's, which switches at 12:00 noon.
- D.cfg.packDaysOut (client|outlet → days) is saved with it; Drive Sync syncDeliveryDays_ (every 5 minutes, or copyDeliveryDaysNow) writes OCR CONTROL → OUTLETS → Delivery Days, only cells that differ: every day = empty (client's days), on call = "On call". COLIWOO RV covers RV298/RV288/RV268. JNDC has no app outlet, so it is not copied.
- Confirm boxes now keep line breaks and scroll when long.
- 22 Dec: Export shows every client and outlet again; outlets not due are marked "not due today" and are not flagged on the Due card. "Pick all" picks only the due outlets. Packing still shows only what is due.
- 22 Dec: Packing also shows every client and outlet again, not-due ones marked "not due today" and not flagged on the Due card. The "Not due today" / extra-delivery step is removed (not needed: anything packed or loaded counts on the card).
