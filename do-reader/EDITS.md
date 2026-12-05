# DO OCR Pipeline: changes for the LTP app

Make these changes in the **DO OCR Pipeline** Apps Script project, the one bound to *DO OCR CONTROL — Tiny Laundries*.

## 1. Add the new file

Go to Files panel → **+** → Script, and name it `FromApp`. Paste the whole of `do-reader/FromApp.gs`, then save.

`additems.gs` must also be in the project. It already is, and FromApp reuses it to add item columns safely.

## 2. Five small edits in Code.gs

Use **Ctrl+H** (Find and replace) in the editor. Each "find" text below appears exactly as shown.

**Edit A: read the app's queue at the start of every run.**

Find:
```
function runPipeline() {
  var cfg = loadConfig_();
```
Replace with:
```
function runPipeline() {
  try { applyFromApp_(); } catch (e) { Logger.log('From app: ' + e.message); }
  var cfg = loadConfig_();
```

**Edit B: cross-check against the app's SKU count first.**

Find (in `writeTypeB_`):
```
  var ltLook = laundrytrackLookup_(client, outletCode, meta.date);
```
Replace with:
```
  var ltLook = crossCheckLookup_(client, clientKey, outletCode, meta.date);
```

**Edit C: say which count it compared with.** Use **Replace all**; it should find 2 places.

Find:
```
' vs LaundryTrack '
```
Replace with:
```
' vs ' + CHECK_SRC + ' '
```

**Edit D: the MISMATCH email.**

Find:
```
'The DO and the LaundryTrack Pro entry disagree.
```
Replace with:
```
'The DO and the ' + CHECK_SRC + ' entry disagree.
```

**Edit E: the "no billing column" note.**

Find:
```
'LaundryTrack has an item with no billing column: '
```
Replace with:
```
CHECK_SRC + ' has an item with no billing column: '
```

Save, then run `dryRun()` once. It should finish without errors.

**Edit F: never adopt the app's SKU COUNT sheet as a tracker book.** (Added 5 Dec 2026, after Coliwoo Orchard's DOs landed inside "SKU COUNT — Coliwoo — ORCHARD — DEC 2026".)

Find:
```
  var n = String(name || '').toUpperCase();
  return n.indexOf(monthKey_(d)) > -1 &&
```
Replace with:
```
  var n = String(name || '').toUpperCase();
  if (/^\s*SKU COUNT/.test(n)) return false;   // the LTP app's SKU sheet, not a tracker
  return n.indexOf(monthKey_(d)) > -1 &&
```
Then add `FixBooks.gs` as a new script file, run `checkSkuBooks()` to list books that were picked up wrongly, and run `fixSkuBooks()` to move them.

## What changes

- **Type B DOs** (Imperial, Coliwoo ×5, Alma, Ingle, SportSG) are compared with the **SKU count keyed in the app** for the same outlet and delivery date.
  - MISMATCH lines read e.g. `Napkin: DO 40 vs SKU count 38`.
  - The LaundryTrack column on the tracker links to the app's SKU COUNT sheet.
- If the app has **no** SKU count for that delivery, the reader falls back to LaundryTrack Pro as before.
  - If neither has one, the row says `NO CROSS-CHECK — no SKU count in the app for …, and …`.
- An item on the DO that the SKU count does not list is now a difference (`DO 5 vs SKU count 0`), so a missed item cannot hide.
- **New clients, outlets and items added in the app** appear in the **FROM APP** tab within about 5 minutes. The next hourly run carries them out and emails the alert list.
  - Each new item still needs its **unit rate in row 4**. The email reminds you.
  - If a tracker tab is not in step, the item is marked **BLOCKED** with the reason and nothing changes. Fix the cause, then set Status back to `PENDING`.
- **Synonyms and the confidence threshold** set in the app (Settings → DO OCR) are written straight into SYNONYMS and SETTINGS by the Drive Sync.
