# How the LTP app works · 2 Dec 2026

This covers what each function does, where it saves, what it is linked to, how the link is made, and which date or time is used to match things up across midnight.

---

## 1. The three parts and when they run

| Part | Where it lives | Runs |
|---|---|---|
| **LTP app** | app.tinylaundries.com, on staff phones | Every tap is saved to the database right away. If the phone is offline, saves wait in a queue on that phone (the outbox) and are sent when it reconnects. Every 20 seconds the phone re-reads today's work; about once a minute it re-reads the settings. |
| **Database** (Supabase, Singapore) | The single record of everything | Always on. |
| **LTP Drive Sync** (Apps Script) | Copies the database into Google Drive and into DO OCR CONTROL | **Every minute:** photos waiting, Roster builder publishes. **Every 5 minutes** (:00, :05, :10…): SKU counts, Clarins bag counts, stock take, DO results back to the app, Settings → DO OCR CONTROL, production entries, checklists. |
| **DO OCR Pipeline** (the DO reader, Apps Script) | Reads DO photos in Drive and writes the DO OCR TRACKER books | **Every hour:** first the FROM APP queue and late SKU counts, then new DO photos. **12 noon:** missing-DO check for yesterday. **6 pm:** daily digest email. **Monday 9 am:** folder discovery. **1st of the month, 2 am:** builds the new month's books. |

---

## 2. The two dates: work day and delivery date

Production runs past midnight, so the app never uses "the calendar date" on its own. Every record carries one of two dates.

### Work day: 06:00 to 06:00

**What happened on which shift.** Anything saved between **00:00 and 05:59 belongs to the day before**, so a 1:30 am wash on 3 Dec is part of the **2 Dec** shift. This matches the timed checks, which already run 8AM … 11PM, 12AM, 1AM … 4AM in that order.

- **Used by:** import, sorting, wash, dry, attires, gas, packing (its work date), checklists, timed checks, water level, stock take, task photos, and the Drive copies of all of these.
- **Phones left open overnight:** at 06:00 an open phone reloads itself into the new work day. It first sends its outbox, and waits until nobody has touched the screen for 2 minutes, so nothing half-keyed is lost.

### Delivery date: the 6 pm rule

**Which morning's lorry it goes on.** Before 18:00 it is **today**; from 18:00 onwards it is **tomorrow**. So a count at 10 pm on 2 Dec, or at 2 am on 3 Dec, is for the **3 Dec** delivery.

- **Used by:**
  - SKU count;
  - packing (its delivery date);
  - export lorries;
  - DO upload (the DO date, which staff can change);
  - the DO photo's file name (`IMPERIAL-MBS_031226_FACTORY-….jpg` = DO date 03/12/26);
  - Clarins bag count;
  - the DO cross-check.
- **Same rule as before:** this is the rule the DO reader always used for LaundryTrack Pro (keying time + 6 hours), so DOs and counts line up as they did.
- **Shown to staff:** the SKU count screen shows the delivery date it will save under ("Delivery date: Thu 3 Dec. Counts after 6pm go on the next morning's lorry").

### Example night shift, 2 → 3 Dec

| Time | What | Work day | Delivery date |
|---|---|---|---|
| 2 Dec 19:30 | Import Imperial MBS, 12 bags | 2 Dec | — |
| 2 Dec 23:10 | Wash load | 2 Dec | — |
| 3 Dec 01:20 | Sorting verifies MBS (finds the 19:30 import) | 2 Dec | — |
| 3 Dec 02:00 | Timed check "2AM" ticked | 2 Dec | — |
| 3 Dec 03:40 | Packing MBS, SKU count MBS | 2 Dec | **3 Dec** |
| 3 Dec 04:15 | Factory DO photo uploaded, export lorry loaded | 2 Dec | **3 Dec** |
| 3 Dec 05:00 | DO reader reads the DO (03/12/26) → finds the SKU count for 3 Dec → OK / MISMATCH | | **3 Dec** |

**Edge case to know:** a count or DO saved by a **day shift before 6 pm** for **tomorrow's** lorry gets **today's** delivery date. On SKU count, staff can see this on screen. On DO upload, staff can change the date before uploading.

---

## 3. Function by function

"Drive" means Google Drive.
- **Billing drive:** *SG client – Data entry*.
- **Production drive:** *Production tracker*.

### Login and staff

| | |
|---|---|
| What it does | Name, then a 4-digit PIN. A start PIN is handed over in person; staff choose their own PIN at first login. Five wrong PINs lock the name for 15 minutes; a manager's PIN reset unlocks it at once. |
| Saved to | `staff` and `staff_secret`, through the staff-admin function. Nothing is stored on the phone except the recently used names. |
| Linked to | Every record carries the staff id of whoever saved it (`by`), and Drive copies show the name. |

### Import

| | |
|---|---|
| What it does | Per lorry and outlet: bags, plus optional photos (up to 3 per outlet). |
| Saved to | `entries` (department imp, **work day**), with photos in `photos`. |
| Linked to | **Sorting** finds the import by work day + lorry + outlet to know the expected bag count. |
| Drive | PRODUCTION — MMM YYYY / Import tab. Photos go to Daily Tracker / Mon YYYY / Photos as `ddmmyyyy_Client_Outlet_Import-HHmm-xxxx.jpg`. |

### Sorting

| | |
|---|---|
| What it does | Verify each outlet's bags against import (✓ or flag the actual count), or flag an outlet that wasn't on the import list. "Unusual found" adds up to 15 photos and a remark per outlet. |
| Saved to | Bag checks go to `checks` (department sor, section = lorry, item = outlet, **work day**). Unusual finds go to `entries` (department sor) with photos. |
| Linked to | Import, by **the same work day**, which is why the 06:00 work day matters: a 1 am sort must see a 7 pm import. |
| Drive | CHECKLISTS / Sorting tab (bag checks), PRODUCTION / Sorting tab (unusual finds), and the photos folder. |

### Wash, attires, gas (LPG)

| | |
|---|---|
| What it does | One row per load or reading. |
| Saved to | `entries` (**work day**). |
| Drive | PRODUCTION — one tab per department. |

### Dry

| | |
|---|---|
| What it does | Start a load (dryer, items, minutes from Settings → dryer times), then mark it done with a quality check. |
| Saved to | `dryer_loads` (started, due, done times). |
| Linked to | The alarm rings on the phone when the load is due. It only rings while the app is open; see C4. |
| Drive | PRODUCTION / Dryer loads tab, filed under the **work day** of the start time. |

### Checklists, timed checks, water level

| | |
|---|---|
| What it does | Pre- and end-of-shift ticks, timed slots (8AM … 4AM), and water-level readings, some with photos. |
| Saved to | `checks`. There is one row per work day + department + section + item, so ticking again updates that same row. |
| Drive | CHECKLISTS — MMM YYYY, one tab per department. Photos go to the photos folder. |

### Packing

| | |
|---|---|
| What it does | Per outlet (and session for Fitness First): pack counts and up to 5 photos. |
| Saved to | `entries` (department pck), with **work day** and **delivery date**. |
| Linked to | Export shows which outlets are packed for the **delivery date**. Photos are named with the client and outlet. |
| Drive | PRODUCTION / Packing tab, plus the photos folder. |

### Export (lorry loading)

| | |
|---|---|
| What it does | Tick the outlets loaded on each lorry. |
| Saved to | `exports` (**delivery date**). |
| Drive | PRODUCTION / Export lorries tab, filed under the delivery date's month. |

### SKU count (Type B: Imperial, Coliwoo, Alma, Ingle, SportSG if switched on)

| | |
|---|---|
| What it does | Per outlet: clean and stain/torn per item (Coliwoo and Alma), or a single figure. Imperial table cloths are entered by size. |
| Saved to | `sku_counts`. There is **one count per client + outlet + delivery date**, so re-counting replaces it and the change is kept in the edit history. |
| Linked to | **The DO for the same outlet and delivery date**, both in the app's own DO check and in the DO reader (section 4). |
| Drive | **Billing drive:** DAILY TRACKER <client> / SKU COUNT — <client> — <outlet> — MMM YYYY, one row per item. **DO OCR CONTROL / _APP_SKU** (hidden tab): the same count keyed by the DO reader's client key + outlet code + delivery date, with clean + stain added up per item. |

### DO upload

| | |
|---|---|
| What it does | Choose client, outlet and session, then take the DO photo. The DO date defaults to the **delivery date** and staff can change it. A second DO for the same outlet, date and session asks first; "This is an amended DO" replaces the earlier one. |
| Saved to | `dos` and `photos`. The file name carries client, outlet, DO date, session and time. |
| Linked to | **Drive Sync** puts the photo in *the exact folder the DO reader watches* for that outlet (OUTLETS → Factory DO Folder), in a sub-folder named DO MMM YYYY, within a minute. **DO reader** reads it on its next hourly run, and **Drive Sync** brings the result back into the app within 5 minutes. |

### DO cross-check page (in the app)

| | |
|---|---|
| What it does | For each DO, it shows OK, MISMATCH or REVIEW against the SKU count (Type B), or against the driver's signed copy (Type A). |
| Rules | Torn pieces still bill, but come off the DO figure before comparing. Imperial table cloths compare as one total. Below the OCR confidence threshold it is REVIEW, and with no count it is NO CROSS-CHECK. A manager can resolve a row, which is saved to `do_resolutions`. |
| Linked by | Client + outlet + **delivery date** (= DO date). |

### Clarins bag count

| | |
|---|---|
| What it does | At DO upload, staff key bags picked up and bags delivered. |
| Saved to | `dos`. |
| Drive | DAILY TRACKER CLARINS / BAG COUNT — Clarins — ION — MMM YYYY, one row per DO file. |

### Stock take

| | |
|---|---|
| Saved to | `stock_counts` (**work day**). |
| Drive | Production drive: Daily Tracker / Mon YYYY / STOCK TAKE — MMM YYYY, with RESTOCK where a count is at or below the minimum set in Settings. |

### Photos (all kinds)

| | |
|---|---|
| How they are saved | The photo is uploaded to database storage straight away. Its row in `photos` starts as *pending*. |
| Linked to Drive | Drive Sync copies pending photos every minute (DOs first) and marks them *saved* with the Drive link. Names are `date_client_outlet_department-time-id` for packing, sorting and import; task photos are named by department and task. |

### ⚑ Report a problem

| | |
|---|---|
| What it does | Saves the problem with the staff name, the screen it was sent from, and an optional photo. |
| Saved to | `problems`. Managers mark it fixed in Settings → Problems. Not copied to Drive. |

### Work schedule (HR)

| | |
|---|---|
| What it does | Upload an Excel or CSV schedule, or an HR photo. |
| Saved to | `work_schedules`, one row per week + team. Every phone sees it. |

### Roster builder

| | |
|---|---|
| What it does | Opens inside the app. Its setup is shared between managers through `roster_setup`; if someone else saved first, you are warned instead of overwriting their work. |
| Publish | The weeks go to Work schedule (`work_schedules`), and the tab is queued in `schedule_exports`. Drive Sync writes it within a minute to the PHSB drive / 16. WORK SCHEDULE / yyyy-mm MONTH / Work Schedule — Month yyyy (same tab names and colours as before), then marks it saved with the link. |

### Manuals

| | |
|---|---|
| What it does | Steps are edited in the app. A file (PDF, Word or video, up to 50 MB) is uploaded to storage at manuals/<id>; "Open" gets a link that works for 1 hour. |
| Saved to | `manuals`. |

### Settings (all tabs)

| | |
|---|---|
| How it saves | On save, the app sends only the rows that changed (clients, departments, stock items, manuals, language, config). Other phones pick the change up within about a minute. Removed clients and stock items are switched off, not deleted. |

### New client, outlet or item (Settings → Clients)

| | |
|---|---|
| Linked to | DO OCR CONTROL, so the DO reader knows them. |
| How | Every 5 minutes **Drive Sync** compares the app's clients with what it saw last time (a hidden `_APP_BASE` tab). It creates the Drive folders and queues each addition in the **FROM APP** tab. At the start of its next hourly run, the **DO reader** carries it out: <ul><li>**client:** CLIENTS, OUTLETS and ITEMS rows, then this month's tracker book with a tab per outlet;</li><li>**outlet:** an OUTLETS row;</li><li>**item:** the tracker columns first, then the ITEMS row, also added to outlets that keep their own item list.</li></ul>It emails the alert list. If a tracker tab isn't in step it refuses and marks the row BLOCKED, changing nothing. |
| Still by hand | Billing Entity and Delivery Days on CLIENTS, and the **unit rate in row 4** of each new item column. |

### Settings → DO OCR

| | |
|---|---|
| Confidence threshold | Used by the app's DO check and written to DO OCR CONTROL / SETTINGS → Confidence Threshold within 5 minutes. |
| Synonyms | "WRITTEN AS = Billing name". Written into SYNONYMS for every client that bills that item. |

### Reports

- **Today** is counted live on the phone. **Past work days** (up to 30) come from the database function `report_days`, one row per work day (06:00 → 06:00): bags in, washer loads by washer, dryer loads, packed units, and the last LPG "Used today".
- Tonnes = washer loads × washer size (Settings → Machines & lists), using today's sizes. DO mismatches per day use the same rules as the DO cross-check page.
- **Email every Monday:** the addresses are kept in `app_config.reportMail` (Managers edit them). The Drive Sync checks every minute; on Monday after 07:00 it emails last week's seven work days once. `sendWeeklyReportNow()` in the script sends it on demand.

### Gas emergency

- Pressing it saves a row in `alerts` with the presser and the time, and shows the steps.
- Every phone loads open alerts (last 12 hours) on each refresh, beeps once, and shows a red banner until a Supervisor+ taps **All clear** (saved with their name).
- The `push` function alarms every Supervisor, Manager and Superadmin phone with alarms switched on. The Drive Sync emails the report list within a minute.

### Phone alarms (dryer and gas)

- Each phone switches them on once (menu → 🔔 Turn on phone alarms). This saves the phone in `push_subs` under whoever is logged in; a shared phone rings for the last person who logged in. iPhones need the app added to the Home Screen first.
- The `push` edge function sends what is due and marks it sent, so it never sends twice: a dryer load gets "due soon" (Settings → alarm minutes before) and "due now" (`dryer_loads.push_stage` 1 and 2), and a gas alert is marked `pushed_at`. The Drive Sync calls it every minute; the app also calls it the moment GAS EMERGENCY is pressed.
- When the app is open, the in-app alarm rings as before; both use the same tag, so one alarm never shows twice.

### Storage & clean-up (Superadmin)

- Figures come from `storage_stats()`: the real size of every file in the photos store, by kind, and task + packing photos still in the app per day.
- **Clear** works on one 2-week block whose last day is 14+ days old. It deletes from the app only photos already copied to Google Drive (`drive_status = saved`), marks them `cleared`, and logs the count in `purge_log`. DO photos are never cleared. Cleared photos show "cleared · in Drive" with their Drive path.

### Who may change what someone else saved

- Anyone on shift may finish a dryer load someone else started and re-tick a sorting check or checklist item (013). The first saver never changes, and every later change is kept in `edit_history`.
- Entries, SKU counts, stock takes and packing: only the person who saved them, or Supervisor+. If the database refuses, the phone now says "Not saved: only a supervisor can change what someone else entered."

---

## 4. The Type B cross-check, step by step

1. **Staff count.** Saving the SKU count stores client + outlet + **delivery date** + items. If the phone is offline, the save waits in its outbox and goes later.
2. **Drive Sync (within 5 minutes)** writes the SKU COUNT sheet and the `_APP_SKU` row. To find the DO reader's client and outlet for an app client and outlet:
   - the **outlet code** must match the DO reader's code or one of its aliases;
   - **and** the client must be the same one: keys or names agree on their first 5 letters, or the DO reader's client keeps its tracker in the same DAILY TRACKER folder.

   So AS goes to Coliwoo or Imperial correctly, J10 goes to Celebrity Fitness, and Coliwoo ORCHARD is never filed as Evolve.
3. **DO photo** reaches the outlet's watched folder within a minute. Its file name carries the DO date.
4. **DO reader (hourly)** reads the photo and asks for `_APP_SKU` for *its* client + outlet + the **DO date**.
   - **Found:** each billing column is compared as DO − torn against the count (clean + stain).
     - An item counted but not on the DO, or on the DO but not counted, is a difference.
     - Item names match through the SYNONYMS tab.
     - Result: **OK**, or **MISMATCH**, which sends an email straight away. The row always bills on the DO.
   - **Not found:** it falls back to LaundryTrack Pro (while it still runs), else **NO CROSS-CHECK** with the reason.
5. **Late count:** if the count arrives after the DO was read, every hourly run looks back **4 days** for "NO CROSS-CHECK — no SKU count in the app" rows. Once the count is there, it compares them and sends the MISMATCH email if needed. REVIEW stays REVIEW; RESOLVED and MISMATCH rows are never changed.
6. **Back in the app:** within 5 minutes Drive Sync copies the tracker reading into the app's DO page, which runs the same comparison.

**Worst-case timing** from DO photo to result: about 1 minute (photo to Drive) + up to 60 minutes (DO reader) + up to 5 minutes (back to the app). A late count is picked up on the next hourly run after it reaches `_APP_SKU`.

---

## 5. What each link matches on

| Link | Matched on |
|---|---|
| App record → Drive row | The record's id, kept in the last column. An amended record overwrites its own row; nothing is duplicated. |
| SKU count ↔ DO | DO reader client key + outlet code + delivery date (yyyy-mm-dd). |
| App client/outlet → DO reader client/outlet | Outlet code or alias, plus the same client (section 4, step 2). |
| App item → billing column | Name with spaces and punctuation ignored (brackets and inch marks kept), or a SYNONYMS row. |
| Sorting ↔ Import | Work day + lorry + outlet. |
| Packing / Export ↔ delivery | Delivery date + outlet (+ session for Fitness First). |
| Checklist tick ↔ its slot | Work day + department + section + item. |
| DO photo ↔ tracker row (back to the app) | The photo's Drive file id in the tracker's Factory Photo column. |

---

## 6. Audit round 2: found and fixed today

| # | Found | Fixed |
|---|---|---|
| R1 | **The app's "today" was the calendar date at the moment the page was opened, and never changed.** A phone opened at 5 pm saved the whole night under that day; one opened at 1 am saved under the next day. One shift could be split across two dates, and sorting after midnight on a freshly opened phone could not see the evening's import ("not on import list"). Packing also saved the calendar date as its work date. | Work day = 06:00 → 06:00 everywhere. Open phones move to the new work day at 06:00 by themselves. |
| R2 | A DO read within ~5 minutes of its SKU count being saved (or keyed on a phone that was offline) stayed **NO CROSS-CHECK** for good. | The DO reader re-checks those rows every hour for 4 days. |
| R3 | Dryer loads were filed in Drive by calendar date. | Filed by work day. |
| R4 | The DO page said "starts once Google Drive is connected". | It now says it waits for the hourly DO reader. |

## 7. Still open

- ✅ INGLE items now match the DO reader exactly (napkin, black napkin, green napkin, face towel, black shirt, table cloth). ✅ Alma synonym `DUVET COVER (Q)` is in SYNONYMS.
- **HMLET** (Owen House, Cantonment Road) was in the app but not in the DO reader. Decided 2 Dec: add it. Run `addHmletToDoReader()` once in the Drive Sync; the DO reader adds it on its next run. Then fill in its Billing Entity, Delivery Days and unit rates (row 4).
- Alma's `Bed Sheet (K)` and `Duvet Cover (K)` have no billing column in the DO reader. Fine while Alma has no King beds; add columns if it does.
- **After a day of counts,** run `checkSkuNames()` in the DO reader to list any other item names that don't match.
- C1–C5 are done (see the sections above).
