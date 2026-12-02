# B2–B4 in the app: say where things really go now, run the new-client steps for real, drop the Drive copy switch
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

rep("""  ['DO photos','SG client – Data entry','DAILY TRACKER <client> / <outlet> / DO MMM YYYY','LaundryTrack Sync script (do_photo). Missing client folder → found by name, shortcut or search, else created'],
  ['DO OCR results','SG client – Data entry','DO OCR TRACKER — <client> — MMM YYYY (one tab per outlet + SUMMARY)','DO OCR Pipeline, runs on a timer'],
  ['Production entries (import, sorting, wash, dry, attires, packing, export, SKU count)','LTP (Daily Tracker)','Daily Tracker / MMM YYYY / <dept> / <date> sheet','LaundryTrack Sync script'],
  ['Checklists, slots, LPG, cleaning','LTP (Daily Task)','Daily Task / MMM YYYY / <dept> sheet','LaundryTrack Sync script'],
  ['Task photos (backwash, drain, pump, proof)','LTP','Daily Task / MMM YYYY / Photos / <dept>','App: saved in Supabase, copy to Drive. Cleared from the app every 2 weeks'],['Packing photos (1 to 3 per outlet)','LTP','Daily Tracker / MMM YYYY / Packing / <outlet>','App: saved in Supabase, copy to Drive. Cleared from the app every 2 weeks']])}
 <p class="note">In the new app the database becomes the record; phase 1 keeps writing these same Drive folders and sheets so the OCR keeps working.</p></section>""",
"""  ['DO photos','SG client – Data entry','The folder the DO reader watches for that outlet (DAILY TRACKER <client> / <outlet>) / DO MMM YYYY','LTP Drive Sync, within a minute'],
  ['DO OCR results','SG client – Data entry','DO OCR TRACKER — <client> — MMM YYYY (one tab per outlet + SUMMARY)','DO OCR Pipeline, every hour'],
  ['SKU count','SG client – Data entry','DAILY TRACKER <client> / SKU COUNT — <client> — <outlet> — MMM YYYY, and DO OCR CONTROL / _APP_SKU for the DO reader\\'s cross-check','LTP Drive Sync, every 5 minutes'],
  ['Clarins bag count','SG client – Data entry','DAILY TRACKER CLARINS / BAG COUNT — Clarins — <outlet> — MMM YYYY','LTP Drive Sync, every 5 minutes'],
  ['Production entries (import, sorting, wash, dry, attires, gas, packing), dryer loads, export lorries','Production tracker','Daily Tracker / Mon YYYY / PRODUCTION — MMM YYYY (one tab per department)','LTP Drive Sync, every 5 minutes'],
  ['Checklists, timed checks, water level','Production tracker','Daily Tracker / Mon YYYY / CHECKLISTS — MMM YYYY (one tab per department)','LTP Drive Sync, every 5 minutes'],
  ['Stock take','Production tracker','Daily Tracker / Mon YYYY / STOCK TAKE — MMM YYYY','LTP Drive Sync, every 5 minutes'],
  ['All other photos (tasks, checklists, packing, sorting, import, problems)','Production tracker','Daily Tracker / Mon YYYY / Photos (named date_client_outlet_department)','LTP Drive Sync, within a minute'],
  ['New clients, outlets, items, synonyms, OCR threshold (Settings)','SG client – Data entry','DO OCR CONTROL: FROM APP, then CLIENTS / OUTLETS / ITEMS / SYNONYMS / SETTINGS','LTP Drive Sync queues them; the DO reader carries them out on its next run']])}
 <p class="note">The database is the record. The Drive copies are for billing, the DO reader and anyone who works in Sheets; editing a Drive copy does not change the app.</p></section>""")

rep("""  <div class="lbl">The real app does these next, by itself</div><ul class="ticks">${r.real.map(x=>`<li>⏳ ${esc(x)}</li>`).join('')}</ul>
  <p class="note">In this prototype nothing leaves your browser, so the ⏳ steps are shown, not run.</p>""",
"""  <div class="lbl">Done next, by itself (within about an hour)</div><ul class="ticks">${r.real.map(x=>`<li>⏳ ${esc(x)}</li>`).join('')}</ul>
  <p class="note">Follow it in DO OCR CONTROL → FROM APP. You get an email when the DO reader has done it.</p>""")

rep("""   real:['Create folder "'+folder+'" in SG client – Data entry, with one folder per outlet','DO OCR CONTROL: add the CLIENTS row (Type '+d.type+', Active = YES), '+pl(d.outlets.length,'OUTLETS row')+', '+pl(d.items.length,'ITEMS row')+(d.syn.length?', '+pl(d.syn.length,'SYNONYMS row'):''),'Run setupTrackers() so its tracker sheet gets one billing column per item','Run validateConfig() and a dry run, and show any problem here','Log who added the client and when']};""",
"""   real:['Drive: folder "'+folder+'" in SG client – Data entry, with one folder per outlet (within 5 minutes)','DO OCR CONTROL: the CLIENTS row (Type '+d.type+', Active = YES), '+pl(d.outlets.length,'OUTLETS row')+', '+pl(d.items.length,'ITEMS row')+(d.syn.length?', '+pl(d.syn.length,'SYNONYMS row'):''),'This month\\'s DO OCR TRACKER book, one tab per outlet, one billing column per item','Still by hand afterwards: Billing Entity and Delivery Days on CLIENTS, and each item\\'s unit rate in row 4 of the tracker']};""")

rep("""${ER('Drive copy',`<div class="bg wide">${TOG('cfg.driveCopy',D.cfg.driveCopy,'Also save DO photos to Drive folders')}</div>`)}""",
"""${ER('Drive copy',`<p class="note">DO photos always go to the DO reader's Drive folders: it reads them there. Changes on this page reach DO OCR CONTROL (SETTINGS and SYNONYMS) within 5 minutes.</p>`)}""")
open(P,'w',encoding='utf-8').write(s);print('p13 applied')
