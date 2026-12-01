# Soft launch · Packing + Export · 1 week

**Goal:** prove the app with real work before the whole factory switches, while LaundryTrack Pro keeps running as the safety net.

| | |
|---|---|
| Who | Packing & Folding: Aung Myat Thu, La Pyae, Hein Htet, Htet Aung, Ther Kyaw Htet. Export / lorry: Jamri, Sharman. Factory PIC: Azizan. Managers: Louis, Zarith, Shafinaz, Farah, Aqilah. |
| What they use | Packing (counts + proof photos), Export (lorry loading + before-5am list), DO upload, Work schedule, Manuals |
| Alongside | Keep keying LaundryTrack Pro as usual for the whole week |
| Feedback | The red **⚑ Report a problem** button on every screen → Settings → Problems |
| Dates (suggested) | Prep Wed 2 Dec · Trial Thu 3 Dec – Wed 9 Dec · Review Thu 10 Dec · Everyone switches Mon 14 Dec |

## Before day 1 (Malvis, ~1 hour)

1. In Supabase SQL Editor, run `supabase/010_problems.sql` (the ⚑ button's table).
2. Settings → Staff: add the people who will use the app but aren't on the list yet: **KAMALUDDIN** (Packing), and the drivers **AIRIL** and **DON** if they will upload DOs. Each gets a start PIN on screen; write it on a slip.
3. Print `secrets/pin-slips-trial.html` (13 slips, two per row), cut them out, hand each to the person, then delete the file.
4. Print the staff guide: open **app.tinylaundries.com/guide** and print it (one A4 page, English + Burmese). Pin one copy at Packing and one at the lorry bay.
5. 15-minute briefing at the start of the night shift: everyone opens the app, adds it to the home screen, logs in, chooses their PIN, and taps ⚑ once to send a test message.

## Each day of the trial

| When | Who | Check |
|---|---|---|
| During the shift | Trial staff | Key Packing/Export in **both** the app and LaundryTrack Pro. Upload DOs in the app only (it files them where the DO reader looks). |
| Before 5am lorry | Louis / Zarith | Before-5am card on Export shows every priority outlet ✓ |
| Morning | Malvis | Settings → **Problems**: read new reports, mark fixed ones. Send me anything that needs a change. |
| Morning | Malvis | Compare the app's Packing summary with LaundryTrack Pro for the same delivery date: same outlets, same counts? |
| Morning | Malvis | Open one outlet's DO folder in **SG client - Data entry**: last night's DOs are there; DO cross-check shows numbers once the DO reader has run. |

## Go / no-go on Thu 10 Dec

Switch everyone on Mon 14 Dec if:
- [ ] No lost entries all week (app and LaundryTrack Pro agree for packing and lorry loads)
- [ ] Every DO uploaded in the app reached Drive and came back with numbers from the DO reader
- [ ] No ⚑ problem left open that stops someone doing their job
- [ ] Trial staff can log in and work without help

If not: fix, and run another 3–4 days with the same group.

## Switch-over week (from Mon 14 Dec)

1. Print start-PIN slips for everyone else (I'll make them from `secrets/start-pins.csv`).
2. Department by department over 2–3 days: briefing, log in, choose PIN.
3. When all departments are on the app for 3 days with no blocking problems, stop keying LaundryTrack Pro.
