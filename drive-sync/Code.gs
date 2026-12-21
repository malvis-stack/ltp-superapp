/**
 * LTP Drive Sync — copies what staff save in the LaundryTrack app into Google Drive.
 *
 *   SG client - Data entry   (billing only, by client)
 *     DAILY TRACKER <CLIENT> / <OUTLET> / DO <MON YYYY> / <DO photo, LaundryTrack file name>
 *     DAILY TRACKER <CLIENT> / SKU COUNT — <Client> — <Outlet> — <MON YYYY>   (sheet, one row per item per delivery date)
 *     DAILY TRACKER CLARINS  / BAG COUNT — Clarins — <Outlet> — <MON YYYY>    (sheet, bags picked up / delivered per DO)
 *
 *   Production tracker       (daily factory work)
 *     Daily Tracker / <Mon YYYY> / Photos / <task, checklist and packing photos>
 *     Daily Tracker / <Mon YYYY> / STOCK TAKE — <MON YYYY>                     (sheet, one row per item per count)
 *     Daily Tracker / <Mon YYYY> / PRODUCTION — <MON YYYY>                     (one tab per department, dryer loads, export lorries)
 *     Daily Tracker / <Mon YYYY> / CHECKLISTS — <MON YYYY>                     (one tab per department: ticks, timed checks, water level)
 *
 *   Email (to Settings → Reports → "Email every Monday" addresses)
 *     every Monday morning: last week's report · at once: any GAS EMERGENCY pressed in the app
 *   Phone alarms: every minute it asks the app's "push" function to ring due dryer loads and gas emergencies
 *
 *   DO OCR CONTROL (the DO reader's settings sheet)
 *     _APP_SKU   every SKU count, keyed by the DO reader's client + outlet, for its Type B cross-check
 *     FROM APP   clients / outlets in the app that the DO reader does not have yet (checked every run, so a new
 *                outlet is picked up whenever it is added), and items added in the app; the DO reader carries
 *                them out on its next hourly run and builds every month's tracker for them from then on
 *     SYNONYMS, SETTINGS → Confidence Threshold: written straight from Settings → DO OCR
 *
 * Setup (once): Project Settings → Script properties → add SUPABASE_URL and SUPABASE_KEY (a Supabase *secret* key).
 * Then run setup() once from the editor: it asks for Drive/Sheets permission and starts the 5-minute timer.
 * Safe to run again: everything is matched by name and re-counts overwrite their own rows.
 */
const OCR_CONTROL = '1rcnJXrU9Tq9qw0cvTmDiO-pZMdz0BnUkJzWq_AoHSxs';   // DO OCR CONTROL — Tiny Laundries (the DO reader's own settings)
const DRIVE = {
  BILLING: '0AGV-ozDi64y5Uk9PVA',      // SG client - Data entry
  PRODUCTION: '0AIvetKl-gvc8Uk9PVA',   // Production tracker
  PHSB: '0AGAmREBV8FIuUk9PVA',         // PHSB shared drive → 16. WORK SCHEDULE (Roster builder)
};
const TZ = 'Asia/Singapore';
const MON = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const Mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* ---------- entry points ---------- */
function setup() {
  cfg_();                                    // fails early if the keys are missing
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'syncAll').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncAll').timeBased().everyMinutes(1).create();
  syncAll(true);
  Logger.log('Drive sync is running every minute (photos), sheets every 5 minutes.');
}
/* Runs every minute. Most minutes it only asks Supabase "any new photos?" (about a second) and stops.
   Photos — DOs first — are copied the minute they arrive; the sheets and DO results every 5 minutes. */
function syncAll(full) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;           // a previous run is still going
  try {
    const sheetsDue = full === true || new Date().getMinutes() % 5 === 0;
    /* One request a minute (supabase/017 sync_waiting) instead of four plus a call to the push function:
       Supabase logs every request, and that log quota was being used up. The push function is only
       called when a dryer alarm or gas alert is actually due. Before 017 is run, the old checks are used. */
    let w = null;
    try { w = sbRpc_('sync_waiting', {}); } catch (e) { w = null; }
    if (!w || typeof w !== 'object' || Array.isArray(w)) {
      const waiting = path => { try { return sb_(path).length > 0; } catch (e) { console.error(e); return false; } };   // one missing table must not stop the rest
      w = { photos: waiting('photos?select=id&drive_status=eq.pending&limit=1'),
            sched: waiting('schedule_exports?select=id&drive_status=eq.pending&limit=1'),
            mail: waiting('alerts?select=id&mailed_at=is.null&limit=1'), push: true };
    }
    const photosWaiting = !!w.photos, schedWaiting = !!w.sched;
    if (w.push) try { pingPush_(); } catch (e) { console.error('pingPush_: ' + e); }
    if (w.mail) try { mailAlerts_(); } catch (e) { console.error('mailAlerts_: ' + e); }
    try { weeklyReport_(false); } catch (e) { console.error('weeklyReport_: ' + e); }
    if (!photosWaiting && !schedWaiting && !sheetsDue) return;
    const ctx = context_();
    if (photosWaiting) try { syncPhotos_(ctx); } catch (e) { console.error('syncPhotos_: ' + e); }
    if (schedWaiting) try { syncSchedules_(ctx); } catch (e) { console.error('syncSchedules_: ' + e); }
    if (sheetsDue) {
      const hourly = full === true || new Date().getMinutes() < 5;
      [syncSku_, syncBags_, syncStock_, syncDoResults_, syncControl_, syncDeliveryDays_, hourly ? skuBackfill_ : null, syncProduction_, syncChecks_].filter(Boolean).forEach(f => {
        try { f(ctx); } catch (e) { console.error(f.name + ': ' + e); }   // one failing part must not stop the others
      });
    }
  } finally { lock.releaseLock(); }
}

/* ---------- photos (DO photos → billing; everything else → production) ---------- */
function syncPhotos_(ctx) {
  const rows = sb_('photos?select=*&drive_status=eq.pending&order=kind.asc,created_at.asc&limit=40');   // 'do' sorts before 'packing' and 'task'
  rows.forEach(p => {
    try {
      const blob = sbFile_('photos/' + p.id + '.jpg');
      let folder, name;
      const [y, m] = p.photo_date.split('-');
      if (p.kind === 'do') {
        const parts = String(p.drive_path || '').split('/');           // <client folder>/<outlet>/<file name>
        name = parts.pop() || (p.id + '.jpg');
        const d = (sb_('dos?select=client,outlet&photo_id=eq.' + p.id)[0]) || {};
        if (!d.client) return;                                         // its DO record hasn't arrived yet — next run
        const hit = d.client ? matchOutlet_(ctx, d.client, d.outlet) : null;
        const base = hit && hit.folderId ? DriveApp.getFolderById(hit.folderId)                 // the folder the DO reader watches
                                         : folderPath_(folderPath_(DRIVE.BILLING, [parts[0]]), [parts[1] || 'OTHER']);
        folder = folderPath_(base, ['DO ' + MON[+m - 1] + ' ' + y]);
      } else {
        const dept = ctx.dept[p.dept] || p.dept || 'Other';
        const tm = Utilities.formatDate(new Date(p.created_at), TZ, 'HHmm'), tag = String(p.id).slice(0, 4);   // tag keeps photos taken in the same minute apart
        const lab = String(p.label || '').split(' · ');
        if (p.kind === 'packing' || ((p.dept === 'sor' || p.dept === 'imp') && lab.length > 1)) {
          // date_client_outlet_department-time, e.g. 01122026_Fitness_First_FP_Sorting-2315-a1b2.jpg
          const client = p.kind === 'packing' ? (p.sub || '') : lab[0];
          const outlet = p.kind === 'packing' ? (p.label || '') : lab.slice(1).join(' ');
          const day = p.photo_date.split('-').reverse().join('');
          name = [day, client, outlet, dept].filter(String).map(clean_).join('_') + '-' + tm + '-' + tag + '.jpg';
        } else {
          const t = Utilities.formatDate(new Date(p.created_at), TZ, 'ddMMyyyy');
          name = clean_(dept) + '_' + clean_(p.what || p.sub || 'Photo') + '-' + t + '-' + tm + '-' + tag + '.jpg';
        }
        folder = folderPath_(DRIVE.PRODUCTION, ['Daily Tracker', Mon[+m - 1] + ' ' + y, 'Photos']);
      }
      const existing = folder.getFilesByName(name);
      const file = existing.hasNext() ? existing.next() : folder.createFile(blob.setName(name));
      sbPatch_('photos?id=eq.' + p.id, { drive_status: 'saved', drive_path: p.kind === 'do' ? file.getUrl() : folder.getName() + '/' + name });
    } catch (e) {
      console.error('photo ' + p.id + ': ' + e);
      if (/404|not found|Object not found/i.test(String(e))) sbPatch_('photos?id=eq.' + p.id, { drive_status: 'failed' });
    }
  });
}

/* ---------- Roster builder → PHSB / 16. WORK SCHEDULE / <yyyy-mm MONTH> / Work Schedule — <Month yyyy> ----------
   Same workbook, tab and colours the Roster builder's own Apps Script used to write. */
function syncSchedules_(ctx) {
  const M = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  sb_('schedule_exports?select=*&drive_status=eq.pending&order=created_at.asc&limit=10').forEach(r => {
    try {
      const p = r.payload, y = String(p.year), m = Math.min(12, Math.max(1, +p.month || 1));
      const month = folderPath_(DRIVE.PHSB, ['16. WORK SCHEDULE', y + '-' + ('0' + m).slice(-2) + ' ' + M[m - 1].toUpperCase()]);
      const name = 'Work Schedule — ' + M[m - 1] + ' ' + y;
      const it = month.getFilesByName(name);
      const ss = it.hasNext() ? SpreadsheetApp.openById(it.next().getId()) : (() => { const n = SpreadsheetApp.create(name); DriveApp.getFileById(n.getId()).moveTo(month); return n; })();
      const sh = ss.getSheetByName(p.tabName) || ss.insertSheet(p.tabName);
      sh.clear(); sh.setFrozenRows(0); sh.setFrozenColumns(0);
      const width = p.rows.reduce((a, row) => Math.max(a, row.length), 1);
      const rows = p.rows.map(row => { const o = row.map(v => v === null || v === undefined ? '' : v); while (o.length < width) o.push(''); return o; });
      if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
      if (sh.getMaxRows() < rows.length + 2) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 2 - sh.getMaxRows());
      const range = sh.getRange(1, 1, rows.length, width);
      range.setNumberFormat('@').setValues(rows).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
      range.setBackgrounds(rows.map((row, i) => row.map(v => i < p.headerRows ? '#F0F7FF' : /^OFF/.test(String(v)) ? '#FCE8B2' : /^(AL|MC|RL|UL|EL)$/.test(String(v)) ? '#E7E0FA' : null)));
      sh.getRange(1, 1).setFontSize(13).setFontWeight('bold').setFontColor('#1E3A5F');
      if (p.headerRows > 1) sh.getRange(2, 1, p.headerRows - 1, width).setFontWeight('bold').setFontColor('#1E3A5F').setHorizontalAlignment('center');
      if (p.boldCols) sh.getRange(p.headerRows + 1, 1, Math.max(1, rows.length - p.headerRows), p.boldCols).setFontWeight('bold');
      if (p.centerFrom) sh.getRange(p.headerRows + 1, p.centerFrom, Math.max(1, rows.length - p.headerRows), width - p.centerFrom + 1).setHorizontalAlignment('center');
      (p.colWidths || []).forEach((w, i) => { if (w) sh.setColumnWidth(i + 1, w); });
      sh.setFrozenRows(p.headerRows || 1);
      if (p.freezeCols) sh.setFrozenColumns(p.freezeCols);
      const at = Utilities.formatDate(new Date(r.created_at), TZ, 'd MMM yyyy, h:mm a');
      sh.getRange(rows.length + 2, 1).setValue('Saved ' + at + ' by ' + (ctx.staff[r.by] || 'LTP app')).setFontColor('#6B7A90').setFontStyle('italic');
      const blank = ss.getSheetByName('Sheet1');
      if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);
      sbPatch_('schedule_exports?id=eq.' + r.id, { drive_status: 'saved', drive_url: ss.getUrl() + '#gid=' + sh.getSheetId() });
    } catch (e) {
      console.error('schedule ' + r.id + ': ' + e);
      sbPatch_('schedule_exports?id=eq.' + r.id, { drive_status: 'failed' });
    }
  });
}

/* ---------- SKU counts → one sheet per client + outlet + month, next to the DO OCR trackers ---------- */
function syncSku_(ctx) {
  const since = cursor_('SKU');
  const rows = sb_('sku_counts?select=*&or=(created_at.gt.' + q_(since) + ',amended_at.gt.' + q_(since) + ')&order=created_at.asc&limit=200');
  const feed = [];
  if (!SpreadsheetApp.openById(OCR_CONTROL).getSheetByName('_APP_SKU'))     // first run: give the DO reader the last 40 days too
    sb_('sku_counts?select=*&count_date=gte.' + Utilities.formatDate(new Date(Date.now() - 40 * 86400000), TZ, 'yyyy-MM-dd') + '&order=count_date.asc&limit=2000')
      .forEach(r => { const f = skuFeed_(ctx, r, skuLines_(ctx, r), ''); if (f) feed.push(f); });
  let last = since;
  rows.forEach(r => {
    const c = ctx.client[r.client] || { name: r.client, folder: 'DAILY TRACKER ' + r.client };
    const [y, m] = r.count_date.split('-');
    const sh = sheet_(folderPath_(DRIVE.BILLING, [c.folder]),
      'SKU COUNT — ' + c.name + ' — ' + r.outlet + ' — ' + MON[+m - 1] + ' ' + y,
      ['Delivery date', 'Item', 'Clean', 'Stain / torn', 'Total', 'Counted by', 'Saved at', 'Amended']);
    const out = skuLines_(ctx, r);
    replaceDay_(sh, r.count_date, out);
    const f = skuFeed_(ctx, r, out, sh.getParent().getUrl());
    if (f) feed.push(f);
    last = later_(last, r.created_at, r.amended_at);
  });
  if (feed.length) writeAppSku_(feed);
  setCursor_('SKU', rows.length === 200 ? rows[rows.length - 1].created_at : last);   // full page: more are waiting
}
function skuLines_(ctx, r) {
  const at = Utilities.formatDate(new Date(r.amended_at || r.created_at), TZ, 'dd/MM/yyyy HH:mm');
  const out = Object.entries(r.qty || {}).map(([item, q]) => [r.count_date, item, +q.c || 0, +q.s || 0, (+q.c || 0) + (+q.s || 0), ctx.staff[r.by] || '', at, r.amend_count > 0 ? 'Yes (' + r.amend_count + ')' : '']);
  const t = r.tc || {};
  Object.entries(t.sizes || {}).forEach(([size, n]) => out.push([r.count_date, 'Table Cloth (' + size + ')', +n || 0, 0, +n || 0, ctx.staff[r.by] || '', at, '']));
  if (t.tcOnly) out.push([r.count_date, 'Table Cloth (all sizes)', +t.tcOnly, 0, +t.tcOnly, ctx.staff[r.by] || '', at, '']);
  return out;
}
/* one _APP_SKU row: the DO reader's client + outlet, the delivery date, and {item: clean + stain} */
function skuFeed_(ctx, r, out, url) {
  const hit = matchOutlet_(ctx, r.client, r.outlet);
  if (!hit) return null;
  const tot = {};
  out.forEach(x => { const n = x[1] === 'Table Cloth (all sizes)' ? 'Table Cloth' : x[1]; tot[n] = (tot[n] || 0) + (+x[4] || 0); });
  return [hit.client, hit.code, r.count_date, JSON.stringify(tot), out.length ? out[0][6] : '', url, r.client, r.outlet];
}
/* Hourly, and by hand: any SKU count from the last 40 days that is not in _APP_SKU yet gets fed now. Catches counts saved
   before their client/outlet existed in the DO reader (Coliwoo Orchard on 5 Dec 2026), so the cross-check never needs a hand fix. */
function skuBackfill_(ctx) {
  const sh = SpreadsheetApp.openById(OCR_CONTROL).getSheetByName('_APP_SKU');
  const have = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 8).getDisplayValues().forEach(v => have[v[6] + '|' + v[7] + '|' + v[2]] = 1);
  const since = Utilities.formatDate(new Date(Date.now() - 40 * 86400000), TZ, 'yyyy-MM-dd');
  const feed = [], missed = [];
  sb_('sku_counts?select=*&count_date=gte.' + since + '&order=count_date.asc&limit=3000').forEach(r => {
    if (have[r.client + '|' + r.outlet + '|' + r.count_date]) return;
    const f = skuFeed_(ctx, r, skuLines_(ctx, r), '');
    if (f) feed.push(f); else missed.push(r.client + ' ' + r.outlet + ' ' + r.count_date);
  });
  if (feed.length) { writeAppSku_(feed); console.log('SKU backfill: fed ' + feed.length + ' count(s) to the DO reader: ' + feed.map(f => f[0] + ' ' + f[1] + ' ' + f[2]).join(', ')); }
  if (missed.length) console.log('SKU backfill: no DO reader outlet yet for ' + missed.join(', '));
  return { fed: feed.length, missed: missed };
}
/* run by hand: Run → backfillAppSku */
function backfillAppSku() {
  const r = skuBackfill_(context_());
  console.log(r.fed ? 'Fed ' + r.fed + ' SKU count(s).' : 'Nothing missing — every SKU count the reader can match is already in _APP_SKU.');
  if (r.missed.length) console.log('Waiting for a DO reader outlet: ' + r.missed.join(', '));
}
function writeAppSku_(feed) {
  const ss = SpreadsheetApp.openById(OCR_CONTROL), W = 8;
  let sh = ss.getSheetByName('_APP_SKU');
  if (!sh) {
    sh = ss.insertSheet('_APP_SKU');
    sh.getRange(1, 1, 1, W).setValues([['Client Key', 'Outlet Code', 'Delivery date', 'Counts (JSON)', 'Saved at', 'SKU sheet', 'App client', 'App outlet']]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.hideSheet();
  }
  const n = sh.getLastRow(), pos = {}, add = [];
  if (n > 1) sh.getRange(2, 1, n - 1, 3).getDisplayValues().forEach((v, i) => pos[v.join('|')] = i + 2);
  feed.forEach(r => {
    const k = r.slice(0, 3).join('|');
    if (pos[k] > 0) sh.getRange(pos[k], 1, 1, W).setNumberFormat('@').setValues([r]);
    else if (pos[k] < 0) { const old = add[-pos[k] - 1]; add[-pos[k] - 1] = r[5] || !old[5] ? r : old; }   // same count twice: keep the one with its sheet link
    else { add.push(r); pos[k] = -add.length; }
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, W).setNumberFormat('@').setValues(add);
  if (sh.getLastRow() > 4000) {                                             // keep about 70 days
    const cut = Utilities.formatDate(new Date(Date.now() - 70 * 86400000), TZ, 'yyyy-MM-dd');
    const all = sh.getRange(2, 1, sh.getLastRow() - 1, W).getDisplayValues();
    const keep = all.filter(v => v[2] >= cut);
    sh.getRange(2, 1, all.length, W).clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, W).setValues(keep);
  }
}

/* ---------- bags-only clients (Clarins) → BAG COUNT sheet from their DOs ---------- */
function syncBags_(ctx) {
  const bagClients = Object.keys(ctx.client).filter(k => ctx.client[k].bags);
  if (!bagClients.length) return;
  const since = cursor_('BAGS');
  const rows = sb_('dos?select=*&client=in.(' + bagClients.join(',') + ')&or=(created_at.gt.' + q_(since) + ',amended_at.gt.' + q_(since) + ')&order=created_at.asc&limit=200');
  let last = since;
  rows.forEach(r => {
    const c = ctx.client[r.client];
    const [y, m] = r.do_date.split('-');
    const sh = sheet_(folderPath_(DRIVE.BILLING, [c.folder]),
      'BAG COUNT — ' + c.name + ' — ' + r.outlet + ' — ' + MON[+m - 1] + ' ' + y,
      ['DO date', 'DO file', 'Bags picked up', 'Bags delivered', 'Uploaded by', 'Saved at', 'Status']);
    const o = r.ocr || {};
    const line = [r.do_date, r.file_name, +o['Bags picked up'] || 0, +o['Bags delivered'] || 0, ctx.staff[r.by] || '',
      Utilities.formatDate(new Date(r.amended_at || r.created_at), TZ, 'dd/MM/yyyy HH:mm'), r.void ? 'Cancelled' : r.replacement ? 'Replacement' : ''];
    const vals = sh.getDataRange().getValues();
    const i = vals.findIndex(v => v[1] === r.file_name);
    if (i > 0) sh.getRange(i + 1, 1, 1, line.length).setValues([line]); else sh.appendRow(line);
    last = later_(last, r.created_at, r.amended_at);
  });
  setCursor_('BAGS', last);
}

/* ---------- stock take → Production tracker, one sheet per month ---------- */
function syncStock_(ctx) {
  const since = cursor_('STOCK');
  const rows = sb_('stock_counts?select=*&or=(created_at.gt.' + q_(since) + ',amended_at.gt.' + q_(since) + ')&order=created_at.asc&limit=60');
  if (!rows.length) return;
  const items = sb_('stock_items?select=code,name,grp,min&order=sort.asc');
  let last = since;
  rows.forEach(r => {
    const [y, m] = r.count_date.split('-');
    const sh = sheet_(folderPath_(DRIVE.PRODUCTION, ['Daily Tracker', Mon[+m - 1] + ' ' + y]),
      'STOCK TAKE — ' + MON[+m - 1] + ' ' + y,
      ['Count date', 'Group', 'Item', 'Count', 'Restock at', 'Restock?', 'Counted by', 'Amended']);
    const v = r.vals || {};
    const out = items.map(it => {
      const n = v[it.code];
      return [r.count_date, it.grp, it.name, n === null || n === undefined ? '' : +n, +it.min || 0,
        n !== null && n !== undefined && +n <= (+it.min || 0) && +it.min > 0 ? 'RESTOCK' : '', ctx.staff[r.by] || '', r.amend_count > 0 ? 'Yes' : ''];
    });
    replaceDay_(sh, r.count_date, out);
    last = later_(last, r.created_at, r.amended_at);
  });
  setCursor_('STOCK', last);
}

/* ---------- helpers ---------- */
function cfg_() {
  const p = PropertiesService.getScriptProperties();
  const url = (p.getProperty('SUPABASE_URL') || '').replace(/\/$/, ''), key = p.getProperty('SUPABASE_KEY') || '';
  if (!url || !key) throw new Error('Add SUPABASE_URL and SUPABASE_KEY in Project Settings → Script properties first.');
  return { url, key };
}
function sb_(path) {
  const c = cfg_();
  const r = UrlFetchApp.fetch(c.url + '/rest/v1/' + path, { headers: { apikey: c.key }, muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Supabase ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function sbPatch_(path, body) {
  const c = cfg_();
  UrlFetchApp.fetch(c.url + '/rest/v1/' + path, { method: 'patch', contentType: 'application/json', payload: JSON.stringify(body),
    headers: { apikey: c.key, Prefer: 'return=minimal' }, muteHttpExceptions: true });
}
function sbRpc_(name, args) {
  const c = cfg_();
  const r = UrlFetchApp.fetch(c.url + '/rest/v1/rpc/' + name, { method: 'post', contentType: 'application/json', payload: JSON.stringify(args || {}),
    headers: { apikey: c.key }, muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Supabase ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function sbFile_(path) {
  const c = cfg_();
  const r = UrlFetchApp.fetch(c.url + '/storage/v1/object/' + path, { headers: { apikey: c.key }, muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('storage ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  return r.getBlob();
}
function context_() {
  const staff = {}, client = {}, dept = {};
  sb_('staff?select=id,name').forEach(s => staff[s.id] = s.name);
  sb_('clients?select=key,name,folder,bags,type,items').forEach(c => client[c.key] = c);
  sb_('departments?select=id,name').forEach(d => dept[d.id] = d.name);
  let ocr = null;
  return { staff, client, dept, get ocr() { return ocr || (ocr = ocrControl_()); } };
}

/* ---------- the DO reader (DO OCR Pipeline) ----------
   Its control sheet says which Drive folder each outlet's DOs go in. Its monthly tracker books
   (DO OCR TRACKER — <Client> — <MON YYYY>, one tab per outlet) hold what it read from each photo,
   with the photo's link on the row. We read those rows back into the app. */
function ocrControl_() {
  try {
    const ss = SpreadsheetApp.openById(OCR_CONTROL);
    const rows = n => ss.getSheetByName(n).getDataRange().getValues().slice(1);
    const clients = {};
    rows('CLIENTS').forEach(r => { if (/^y/i.test(r[0])) clients[r[1]] = { key: r[1], name: String(r[2]), type: String(r[4]), folder: String(r[5]) }; });
    const outlets = rows('OUTLETS').filter(r => /^y/i.test(r[0])).map(r => ({
      client: r[1], code: String(r[2]), folderId: idOf_(r[4]),
      tokens: [r[2]].concat(String(r[5] || '').split(/[,|]/)).map(norm_).filter(Boolean) }));
    const items = {}, syn = {};
    rows('ITEMS').forEach(r => { if (r[0] && r[1]) (items[r[0]] = items[r[0]] || []).push(String(r[1]).trim()); });
    rows('SYNONYMS').forEach(r => { if (r[0] && r[1]) (syn[r[0]] = syn[r[0]] || {})[nI_(r[1])] = String(r[2]).trim(); });
    return { clients, outlets, items, syn };
  } catch (e) { console.error('DO OCR control sheet: ' + e); return { clients: {}, outlets: [], items: {}, syn: {} }; }
}
function idOf_(v) { const m = String(v || '').match(/[-\w]{25,}/); return m ? m[0] : ''; }
function norm_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function nI_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9()"]/g, ''); }   // the DO reader's item key (its norm_)
/* app client + outlet → the DO reader's client + outlet. The outlet code must match AND the client must be the same one:
   AS is both Coliwoo and Imperial, ORCHARD is both Coliwoo and Evolve. Client keys or names agree on their first 5 letters
   (PURE ~ PURE_NACF, COLIWOO ~ COLIWOO_MR, Coliwoo ~ "Coliwoo — Middle Road"), or the reader client keeps its trackers
   in the same DAILY TRACKER folder as one that does (the app's Fitness First J10 is the reader's CELEBRITYFITNESS). */
function matchOutlet_(ctx, appClient, appOutlet) {
  const t = norm_(appOutlet), c = norm_(appClient), an = norm_((ctx.client[appClient] || {}).name), oc = ctx.ocr.clients;
  const p = (a, b) => { const l = Math.min(5, a.length, b.length); return l > 0 && a.slice(0, l) === b.slice(0, l); };
  const same = k => p(norm_(k), c) || (an && p(norm_((oc[k] || {}).name), an));
  const home = Object.keys(oc).filter(same).map(k => idOf_(oc[k].folder)).filter(Boolean);
  const hits = ctx.ocr.outlets.filter(o => o.tokens.indexOf(t) > -1);
  return hits.find(o => same(o.client)) || hits.find(o => oc[o.client] && home.indexOf(idOf_(oc[o.client].folder)) > -1) || null;
}
/* DOs still "Reading" in the app → the reader's result, if its tracker row is there yet.
   Newest first, so a pile of old DOs the reader will never have (wrong outlet, photo skipped) can no longer hold up
   today's. A DO not found is left alone for 30 minutes. Each run stops after 2 minutes; the next run carries on.
   Tracker books are opened once per run, not once per outlet. */
function syncDoResults_(ctx, report) {
  if (!ctx.ocr.outlets.length) { if (report) report.why['DO OCR CONTROL could not be read'] = 1; return; }
  const t0 = Date.now(), budget = report ? 330000 : 120000, cache = CacheService.getScriptCache();
  const since = Utilities.formatDate(new Date(Date.now() - 40 * 86400000), TZ, 'yyyy-MM-dd');
  const dos = sb_('dos?select=*&state=eq.reading&void=eq.false&do_date=gte.' + since + '&order=do_date.desc,created_at.desc&limit=1000');
  if (!dos.length) return;
  // 40 ids per request: Apps Script refuses web addresses over about 2,000 characters (150 at once is what stopped this on 10 Dec)
  const ph = {}, ids = dos.filter(d => d.photo_id).map(d => d.photo_id);
  for (let i = 0; i < ids.length; i += 40) sb_('photos?select=id,drive_path&id=in.(' + ids.slice(i, i + 40).join(',') + ')').forEach(p => ph[p.id] = p.drive_path || '');
  const books = {}, tally = (k, d) => { if (!report) return; report.why[k] = (report.why[k] || 0) + 1; if (d && (report.eg[k] || []).length < 3) (report.eg[k] = report.eg[k] || []).push(d.client + ' ' + d.outlet + ' ' + d.do_date); };
  let done = 0, skipped = 0;
  for (const d of dos) {
    if (Date.now() - t0 > budget) { tally('not reached this run (time)', d); continue; }
    if (!report && cache.get('dr_' + d.id)) { skipped++; continue; }
    try {
      const fileId = idOf_(ph[d.photo_id] || '');
      if (!fileId) { tally('photo not in Drive yet', d); continue; }
      const hit = matchOutlet_(ctx, d.client, d.outlet);
      const oc = hit && ctx.ocr.clients[hit.client];
      if (!oc) { tally('outlet not in DO OCR CONTROL', d); cache.put('dr_' + d.id, '1', 1800); continue; }
      const [y, m] = d.do_date.split('-').map(Number);
      let row = null;
      // the reader files by the date written on the form, so look in this month, then next and last
      for (const [yy, mm] of [[y, m], m === 12 ? [y + 1, 1] : [y, m + 1], m === 1 ? [y - 1, 12] : [y, m - 1]]) {
        row = trackerRow_(books, oc, hit.code, yy, mm, fileId);
        if (row) break;
      }
      if (!row) { tally('not in the reader\'s tracker yet', d); cache.put('dr_' + d.id, '1', 1800); continue; }
      const appItems = (ctx.client[d.client] || {}).items || [];
      const toApp = name => appItems.find(i => norm_(i) === norm_(name)) || appItems.find(i => norm_(name).indexOf(norm_(i)) === 0 || norm_(i).indexOf(norm_(name)) === 0) || name;
      const pack = arr => { const o = {}; (arr || []).forEach((q, i) => { if (q !== '' && q != null && row.items[i]) o[toApp(row.items[i])] = (o[toApp(row.items[i])] || 0) + (+q || 0); }); return o; };
      const patch = { state: 'read', do_no: row.doNo || '', conf: row.conf, ocr: pack(row.factory && row.factory.length ? row.factory : row.cells) };
      if (oc.type === 'A' && row.second && row.second.length) patch.driver = pack(row.second);
      sbPatchOk_('dos?id=eq.' + d.id, patch);
      done++; tally('copied to the app');
    } catch (e) { console.error('DO result ' + d.id + ': ' + e); tally('error: ' + String(e.message || e).slice(0, 120), d); }
  }
  console.log('DO results: ' + done + ' copied, ' + skipped + ' waiting their 30 minutes, ' + dos.length + ' reading, ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
/* Run from the editor: copies what it can now and logs why each other DO is still "Reading". */
function checkDoResults() {
  const report = { why: {}, eg: {} };
  syncDoResults_(context_(), report);
  Object.keys(report.why).forEach(k => Logger.log(report.why[k] + ' × ' + k + (report.eg[k] ? '   e.g. ' + report.eg[k].join(' | ') : '')));
  if (!Object.keys(report.why).length) Logger.log('Nothing is waiting: every DO has its reading.');
}
function sbPatchOk_(path, body) {
  const c = cfg_();
  const r = UrlFetchApp.fetch(c.url + '/rest/v1/' + path, { method: 'patch', contentType: 'application/json', payload: JSON.stringify(body),
    headers: { apikey: c.key, Prefer: 'return=minimal' }, muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Supabase ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
}
/* finds the tracker row whose Factory Photo link is this file */
function trackerRow_(books, oc, code, y, m, fileId) {
  const title = 'DO OCR TRACKER — ' + oc.name + ' — ' + MON[m - 1] + ' ' + y;
  const key = title + '|' + code;
  if (!(key in books)) {
    books[key] = null;
    const bk = 'book|' + title + '|' + (idOf_(oc.folder) || oc.folder);
    if (!(bk in books)) {
      books[bk] = null;
      try {
        const it = DriveApp.getFolderById(idOf_(oc.folder) || oc.folder).getFilesByName(title);
        while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) { books[bk] = SpreadsheetApp.openById(f.getId()); break; } }
      } catch (e) {}
    }
    const ss = books[bk];
    const tab = ss && ss.getSheetByName(code);
    if (tab && tab.getLastRow() >= 7) books[key] = { head: tab.getRange(6, 1, 1, tab.getLastColumn()).getValues()[0], rows: tab.getRange(7, 1, tab.getLastRow() - 6, tab.getLastColumn()).getValues() };
  }
  const b = books[key];
  if (!b) return null;
  const h = b.head.map(x => String(x).trim());
  const col = n => h.indexOf(n);
  const fPhoto = col('Factory Photo');
  if (fPhoto < 0) return null;
  const r = b.rows.find(v => String(v[fPhoto]).indexOf(fileId) > -1);
  if (!r) return null;
  let end = 4; while (end < h.length && h[end] && h[end] !== 'SGD' && h[end] !== 'Total') end++;
  const json = i => { try { return i > -1 && r[i] ? JSON.parse(r[i]) : null; } catch (e) { return null; } };
  const confTxt = String(r[col('OCR Conf.')] || '').replace('%', '');
  return { items: h.slice(4, end), cells: r.slice(4, end), doNo: String(r[3] || '').replace(/^'/, ''), status: String(r[col('Status')] || ''),
           conf: confTxt ? (+confTxt) / 100 : 0, factory: json(col('_FACTORY_QTY')), second: json(h.findIndex(x => /^_(DRIVER|LAUNDRYTRACK)_QTY$/.test(x))) };
}
/* ---------- Settings → the DO reader's control sheet (B3, B4) ----------
   Only what is ADDED in the app after this first ran is passed on (the first run just remembers what is there),
   so the old naming differences between the app and the control sheet are left alone. */
/* Delivery days are set in the app (Settings → Packing & export) and copied here into
   DO OCR CONTROL → OUTLETS → Delivery Days, so the DO reader's monthly rows and "missing DO" alerts follow the same days.
   App: null = every day (cell left empty, so the client's own days apply), [] = on call (written "On call": no fixed day).
   Only cells that differ are written. */
function syncDeliveryDays_(ctx) {
  const r = sb_('app_config?select=value&key=eq.packDaysOut');
  const map = r.length && r[0].value && typeof r[0].value === 'object' ? r[0].value : null;
  if (!map || !ctx.ocr.outlets.length) return;
  const sh = SpreadsheetApp.openById(OCR_CONTROL).getSheetByName('OUTLETS');
  const vals = sh.getDataRange().getValues();
  const ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let n = 0;
  Object.keys(map).forEach(k => {
    const i = k.indexOf('|'), appClient = k.slice(0, i), appOutlet = k.slice(i + 1);
    const hit = matchOutlet_(ctx, appClient, appOutlet);
    if (!hit) return;
    const row = vals.findIndex((v, j) => j > 0 && String(v[1]) === String(hit.client) && String(v[2]) === String(hit.code));
    if (row < 1) return;
    const d = map[k];
    const want = d === null ? '' : !d.length ? 'On call' : ORDER.filter(x => d.indexOf(x) > -1).join(', ');
    if (String(vals[row][6] || '').trim() === want) return;
    sh.getRange(row + 1, 7).setValue(want); n++;
    console.log('Delivery days ' + hit.client + ' ' + hit.code + ': ' + (want || '(client days)'));
  });
  if (n) console.log(n + ' delivery day cell(s) updated in OCR CONTROL');
}
function copyDeliveryDaysNow() { syncDeliveryDays_(context_()); }   // run by hand to copy straight away
function syncControl_(ctx) {
  const ss = SpreadsheetApp.openById(OCR_CONTROL);
  const apps = sb_('clients?select=key,name,type,folder,sessions,outlets,items&active=eq.true');
  const conf = {};
  sb_('app_config?select=key,value&key=in.(ocrThr,synonyms)').forEach(r => conf[r.key] = r.value);
  const syn = (conf.synonyms || []).filter(x => Array.isArray(x) && x[0] && x[1]);
  const now = { c: {}, syn: syn.map(x => nI_(x[0])), thr: conf.ocrThr == null ? null : +conf.ocrThr };
  apps.forEach(c => now.c[c.key] = { o: (c.outlets || []).map(String), i: (c.items || []).map(String) });

  let base = ss.getSheetByName('_APP_BASE');
  if (!base) { base = ss.insertSheet('_APP_BASE'); base.hideSheet(); base.getRange(1, 1).setValue(JSON.stringify(now)); return; }
  const was = JSON.parse(base.getRange(1, 1).getValue() || '{}'), W = was.c || {};
  const ocr = ctx.ocr, queue = [], done = [];
  if (!ocr.outlets.length) return;                                     // control sheet not readable this time: never guess "new"
  const known = (k, item) => (ocr.items[k] || []).some(x => nI_(x) === nI_(item)) || !!(ocr.syn[k] || {})[nI_(item)];
  const outletRow = (parent, o) => ({ code: norm_(o), name: o, folderId: folderPath_(parent, [o]).getId(), alias: norm_(o) !== o ? o : '' });

  // queued before (any status) → not again. To retry one, delete its FROM APP row.
  const fa0 = ss.getSheetByName('FROM APP'), seen = {};
  if (fa0 && fa0.getLastRow() > 1) fa0.getRange(2, 2, fa0.getLastRow() - 1, 3).getValues()
    .forEach(r => { seen[r[0] + '|' + r[1]] = 1; seen[r[0] + '|' + r[1] + '|' + r[2]] = 1; });
  const title = o => String(o).toLowerCase().replace(/\b[a-z]/g, x => x.toUpperCase());
  apps.forEach(c => {
    const outs = (c.outlets || []).map(String), items = (c.items || []).map(String), w = W[c.key];
    const per = outs.map(o => matchOutlet_(ctx, c.key, o)), hits = per.filter(Boolean);
    const rk = hits.map(h => h.client).filter((k, i, a) => a.indexOf(k) === i);
    const missing = outs.filter((o, i) => !per[i]);
    if (!hits.length && !ocr.clients[c.key]) {                           // the DO reader has none of this client
      const key = norm_(c.key);
      if (seen['CLIENT|' + key] || !outs.length) return;
      const folder = folderPath_(DRIVE.BILLING, [c.folder || 'DAILY TRACKER ' + String(c.name).toUpperCase()]);
      queue.push(['CLIENT', key, c.name + ' · ' + outs.length + ' outlets · ' + items.length + ' items',
        { key, name: c.name, type: c.type, folderId: folder.getId(), sessions: c.sessions || [], outlets: outs.map(o => outletRow(folder, o)), items }]);
      return;
    }
    const home = ocr.clients[c.key] ? c.key : rk[0];
    missing.forEach(o => {
      if (rk.length > 1) {                                               // each outlet is its own reader client (own billing entity)
        const key = norm_(c.key) + '_' + norm_(o), sib = ocr.clients[rk[0]];
        if (seen['CLIENT|' + key] || ocr.clients[key]) return;
        const folder = DriveApp.getFolderById(idOf_(sib.folder) || sib.folder);
        queue.push(['CLIENT', key, c.name + ' — ' + title(o) + ' · new outlet billed on its own',
          { key, name: c.name + ' — ' + title(o), type: sib.type, folderId: folder.getId(), sessions: c.sessions || [], outlets: [outletRow(folder, o)], items }]);
      } else {
        if (seen['OUTLET|' + home + '|' + o]) return;
        const parent = DriveApp.getFolderById(idOf_(ocr.clients[home].folder) || ocr.clients[home].folder);
        queue.push(['OUTLET', home, o, Object.assign({ client: home }, outletRow(parent, o))]);
      }
    });
    if (!w) return;                                                      // items: only those added in the app since the last check
    items.filter(i => w.i.indexOf(i) === -1).forEach(i => (rk.length ? rk : [home]).forEach(k => {
      if (!known(k, i)) queue.push(['ITEM', k, i, { client: k, item: i, outlets: hits.filter(h => h.client === k).map(h => h.code) }]);
    }));
  });

  // synonyms: an app synonym applies to every DO reader client that bills that item
  const synSh = ss.getSheetByName('SYNONYMS');
  syn.filter(x => (was.syn || []).indexOf(nI_(x[0])) === -1).forEach(([wr, to]) => Object.keys(ocr.items).forEach(k => {
    const col = ocr.clients[k] && ocr.items[k].find(it => nI_(it) === nI_(to));
    if (!col || (ocr.syn[k] || {})[nI_(wr)]) return;
    synSh.appendRow([k, nI_(wr), col]);
    done.push(['SYNONYM', k, wr + ' = ' + col]);
  }));

  // confidence threshold
  if (now.thr != null && was.thr != null && now.thr !== was.thr) {
    const st = ss.getSheetByName('SETTINGS'), v = st.getDataRange().getValues();
    const i = v.findIndex(r => String(r[0]).trim() === 'Confidence Threshold');
    if (i > 0) st.getRange(i + 1, 2).setValue(now.thr); else st.appendRow(['Confidence Threshold', now.thr, 'Below this, the row goes to REVIEW.']);
    done.push(['SETTING', '', 'Confidence Threshold = ' + Math.round(now.thr * 100) + '%']);
  }

  if (queue.length || done.length) {
    let fa = ss.getSheetByName('FROM APP');
    if (!fa) {
      fa = ss.insertSheet('FROM APP');
      fa.getRange(1, 1, 1, 8).setValues([['Queued at', 'What', 'Client Key', 'Detail', 'Data (JSON)', 'Status', 'Done at', 'Note']]).setFontWeight('bold').setBackground('#F0F7FF');
      fa.setFrozenRows(1);
    }
    const t = new Date();
    const out = queue.map(x => [t, x[0], x[1], x[2], JSON.stringify(x[3]), 'PENDING', '', 'the DO reader does this on its next run'])
      .concat(done.map(x => [t, x[0], x[1], x[2], '', 'DONE', t, 'written by LTP Drive Sync']));
    fa.getRange(fa.getLastRow() + 1, 1, out.length, 8).setValues(out);
  }
  base.getRange(1, 1).setValue(JSON.stringify(now));
}

/* One-off, run from the editor: a client that was in the app before FROM APP existed is not in the DO reader.
   This forgets it in _APP_BASE, so the next check queues it in FROM APP like a newly added client
   (CLIENTS row, outlets with their Drive folders, items). The DO reader carries it out on its next hourly run. */
function requeueClient_(key) {
  const sh = SpreadsheetApp.openById(OCR_CONTROL).getSheetByName('_APP_BASE');
  if (!sh) throw new Error('_APP_BASE not found: run syncAll once first');
  const was = JSON.parse(sh.getRange(1, 1).getValue() || '{}');
  if (!(was.c || {})[key]) Logger.log(key + ' was not in _APP_BASE');
  delete (was.c || {})[key];
  sh.getRange(1, 1).setValue(JSON.stringify(was));
  syncControl_(context_());
  const fa = SpreadsheetApp.openById(OCR_CONTROL).getSheetByName('FROM APP');
  const rows = fa ? fa.getDataRange().getValues().filter(r => String(r[2]) === key && String(r[5]) === 'PENDING') : [];
  Logger.log(rows.length ? key + ' queued in DO OCR CONTROL → FROM APP: ' + rows.map(r => r[1] + ' ' + r[3]).join('; ') + '. The DO reader adds it on its next run.'
                         : key + ' was NOT queued. It may already be in the DO reader, or not active in the app.');
}
function addHmletToDoReader() { requeueClient_('HMLET'); }

/* ---------- production entries → Production tracker / Daily Tracker / <Mon YYYY> / PRODUCTION — <MON YYYY> (B2) ---------- */
const H_ENT = ['Date', 'Time', 'Staff', 'Outlet', 'Session', 'Delivery date', 'Details', 'Photos', 'Status', 'Amended', 'ID'];
function syncProduction_(ctx) {
  const books = {};
  pull_('ENTRIES', 'entries?select=*', ['created_at', 'amended_at'], rows => {
    const g = {};
    rows.forEach(r => {
      const tab = ctx.dept[r.dept] || r.dept || 'Other';
      add_(g, r.work_date, tab, [r.work_date, (r.data || {}).time || hm_(r.created_at), ctx.staff[r.by] || '', r.outlet || '', r.session || '',
        r.delivery_date || '', flat_(r.data), (r.photo_ids || []).length || '', r.void ? 'Cancelled' : '', amended_(r), r.id]);
    });
    write_(books, g, 'PRODUCTION', H_ENT);
  });
  pull_('DRYER', 'dryer_loads?select=*', ['created_at', 'done_at', 'amended_at'], rows => {
    const g = {};
    rows.forEach(r => {
      const day = Utilities.formatDate(new Date(Date.parse(r.started_at) - 6 * 3600000), TZ, 'yyyy-MM-dd');   // the work day: a 2am load belongs to the evening shift before
      add_(g, day, 'Dryer loads', [day, r.dryer, r.session || '', flat_(r.items), hm_(r.started_at), r.due_at ? hm_(r.due_at) : '',
        r.done_at ? hm_(r.done_at) : 'still drying', ctx.staff[r.by] || '', amended_(r), r.id]);
    });
    write_(books, g, 'PRODUCTION', ['Date', 'Dryer', 'Session', 'Items', 'Started', 'Due', 'Done', 'Staff', 'Amended', 'ID']);
  });
  pull_('EXPORTS', 'exports?select=*', ['created_at', 'amended_at'], rows => {
    const g = {};
    rows.forEach(r => add_(g, r.delivery_date, 'Export lorries', [r.delivery_date, r.lorry, (r.items || []).map(i => i.o + (i.s ? ' ' + i.s : '')).join(', '),
      (r.items || []).length, ctx.staff[r.by] || '', Utilities.formatDate(new Date(r.created_at), TZ, 'dd/MM HH:mm'), r.void ? 'Cancelled' : '', amended_(r), r.id]));
    write_(books, g, 'PRODUCTION', ['Delivery date', 'Lorry', 'Outlets', 'How many', 'Staff', 'Loaded at', 'Status', 'Amended', 'ID']);
  });
}
/* ---------- checklists, timed checks, water level → … / CHECKLISTS — <MON YYYY>, one tab per department (B2) ---------- */
function syncChecks_(ctx) {
  const books = {};
  pull_('CHECKS', 'checks?select=*', ['created_at', 'amended_at'], rows => {
    const g = {};
    rows.forEach(r => add_(g, r.work_date, ctx.dept[r.dept] || r.dept || 'Other', [r.work_date, r.section, r.item, flat_(r.value),
      (r.photo_ids || []).length || '', ctx.staff[r.by] || '', hm_(r.amended_at || r.created_at), amended_(r), r.id]));
    write_(books, g, 'CHECKLISTS', ['Date', 'Section', 'Check', 'Result', 'Photos', 'Staff', 'Saved at', 'Amended', 'ID']);
  });
}
/* rows changed since the last run; the cursor only moves once they are written */
function pull_(key, path, cols, fn) {
  const since = cursor_(key), LIMIT = 300;
  const rows = sb_(path + '&or=(' + cols.map(c => c + '.gt.' + q_(since)).join(',') + ')&order=created_at.asc&limit=' + LIMIT);
  if (!rows.length) return;
  fn(rows);
  // a full page: carry on from the last created_at (later edits are simply written again); otherwise from the newest change
  setCursor_(key, rows.length === LIMIT ? rows[rows.length - 1].created_at
    : rows.reduce((a, r) => [a].concat(cols.map(c => r[c])).filter(Boolean).sort().pop(), since));
}
function add_(g, day, tab, row) { const k = String(day).slice(0, 7) + '|' + tab; (g[k] = g[k] || []).push(row); }
function write_(books, g, kind, header) {
  Object.keys(g).forEach(k => {
    const [ym, tab] = k.split('|'), [y, m] = ym.split('-').map(Number), title = kind + ' — ' + MON[m - 1] + ' ' + y;
    const ss = books[title] || (books[title] = book_(folderPath_(DRIVE.PRODUCTION, ['Daily Tracker', Mon[m - 1] + ' ' + y]), title));
    upsertRows_(tab_(ss, tab, header), g[k]);
  });
}
function book_(folder, title) {
  const it = folder.getFilesByName(title);
  while (it.hasNext()) { const x = it.next(); if (!x.isTrashed() && x.getMimeType() === MimeType.GOOGLE_SHEETS) return SpreadsheetApp.openById(x.getId()); }
  const ss = SpreadsheetApp.create(title);
  DriveApp.getFileById(ss.getId()).moveTo(folder);
  return ss;
}
function tab_(ss, name, header) {
  name = String(name).replace(/[\[\]*?\/\\:]/g, ' ').slice(0, 90);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#F0F7FF');
    sh.setFrozenRows(1);
    const blank = ss.getSheetByName('Sheet1');
    if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  }
  return sh;
}
/* the last column is the record's id: a changed record overwrites its own row, a new one is added */
function upsertRows_(sh, rows) {
  const w = rows[0].length, n = sh.getLastRow(), pos = {}, add = [];
  if (n > 1) sh.getRange(2, w, n - 1, 1).getValues().forEach((v, i) => pos[String(v[0])] = i + 2);
  rows.forEach(r => { const p = pos[String(r[w - 1])]; if (p > 0) sh.getRange(p, 1, 1, w).setValues([r]); else if (p < 0) add[-p - 1] = r; else { add.push(r); pos[String(r[w - 1])] = -add.length; } });
  if (add.length) {
    const start = sh.getLastRow() + 1;
    sh.getRange(start, 1, add.length, 1).setNumberFormat('@');           // keep dates as yyyy-mm-dd text
    sh.getRange(start, 1, add.length, w).setValues(add);
  }
}
/* {lorry:'L1', ok:true, temp:[60,62]} → "lorry: L1; ok: yes; temp: 60, 62" (photo ids and fields that have their own column are left out) */
function flat_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) return v.map(flat_).filter(String).join(v.some(x => x && typeof x === 'object') ? ' | ' : ', ');
  if (typeof v === 'object') return Object.keys(v).filter(k => !/^(time|outlet|session|photos|ph|photo_ids)$/.test(k))
    .map(k => { const x = flat_(v[k]); return x === '' ? '' : k + ': ' + x; }).filter(String).join('; ');
  return v === true ? 'yes' : v === false ? 'no' : String(v);
}
function hm_(t) { return Utilities.formatDate(new Date(t), TZ, 'HH:mm'); }
function amended_(r) { return r.amend_count > 0 ? 'Yes (' + r.amend_count + ')' : ''; }

const FOLDERS = {};
function folderPath_(root, names) {
  let f = typeof root === 'string' ? DriveApp.getFolderById(root) : root;
  names.forEach(n => {
    const want = String(n || '').trim();
    const key = f.getId() + '/' + want.toUpperCase();
    if (FOLDERS[key]) { f = FOLDERS[key]; return; }
    let hit = null;
    const it = f.getFolders();                       // match ignoring case and stray spaces ("DAILY TRACKER FITNESS FIRST ")
    while (it.hasNext()) { const x = it.next(); if (!x.isTrashed() && x.getName().trim().toUpperCase() === want.toUpperCase()) { hit = x; break; } }
    f = FOLDERS[key] = hit || f.createFolder(want);
  });
  return f;
}
function sheet_(folder, title, header) {
  const it = folder.getFilesByName(title);
  let ss = null;
  while (it.hasNext()) { const x = it.next(); if (!x.isTrashed() && x.getMimeType() === MimeType.GOOGLE_SHEETS) { ss = SpreadsheetApp.openById(x.getId()); break; } }
  if (!ss) {
    ss = SpreadsheetApp.create(title);
    DriveApp.getFileById(ss.getId()).moveTo(folder);
    const sh = ss.getSheets()[0];
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#F0F7FF');
    sh.setFrozenRows(1);
  }
  return ss.getSheets()[0];
}
/* one count per day: remove that day's old rows, then write the new ones (a re-count replaces, never duplicates) */
function replaceDay_(sh, day, rows) {
  const vals = sh.getDataRange().getValues();
  for (let i = vals.length - 1; i >= 1; i--) {
    const d = vals[i][0] instanceof Date ? Utilities.formatDate(vals[i][0], TZ, 'yyyy-MM-dd') : String(vals[i][0]);
    if (d === day) sh.deleteRow(i + 1);
  }
  if (rows.length) {
    const start = sh.getLastRow() + 1;
    sh.getRange(start, 1, rows.length, 1).setNumberFormat('@');   // keep dates as yyyy-mm-dd text
    sh.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
  }
}
function clean_(s) { return String(s).replace(/[\/\\:*?"<>|·]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/ /g, '_').slice(0, 60); }
function cursor_(k) { return PropertiesService.getScriptProperties().getProperty('CURSOR_' + k) || '2000-01-01T00:00:00Z'; }
function setCursor_(k, v) { PropertiesService.getScriptProperties().setProperty('CURSOR_' + k, v); }
function q_(t) { return encodeURIComponent('"' + t + '"'); }   // timestamps contain + and : which must be quoted
function later_(a, b, c) { return [a, b, c].filter(Boolean).sort().pop(); }

/* ---------- phone alarms, gas emergency email, Monday report ---------- */
// The push function only sends what is due and marks it sent, so calling it every minute is safe.
function pingPush_() {
  const c = cfg_();
  const r = UrlFetchApp.fetch(c.url + '/functions/v1/push', { method: 'post', contentType: 'application/json', payload: '{}',
    headers: { apikey: c.key }, muteHttpExceptions: true });
  const code = r.getResponseCode();
  if (code >= 300 && code !== 404) console.error('push ' + code + ': ' + r.getContentText().slice(0, 200));   // 404 = not deployed yet
}
function mailList_() {
  const r = sb_('app_config?select=value&key=eq.reportMail');
  const v = r.length ? r[0].value : [];
  return (Array.isArray(v) ? v : []).map(String).filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
}
function mailAlerts_() {
  const list = sb_('alerts?select=*&mailed_at=is.null&order=at.asc&limit=10');
  if (!list.length) return;
  const to = mailList_();
  list.forEach(a => {
    const who = (sb_('staff?select=name&id=eq.' + a.by)[0] || {}).name || 'someone';
    const when = Utilities.formatDate(new Date(a.at), TZ, 'd MMM yyyy, HH:mm');
    if (to.length && Date.now() - new Date(a.at).getTime() < 6 * 3600000) {
      MailApp.sendEmail({ to: to.join(','), subject: '🚨 GAS EMERGENCY pressed at the factory · ' + hm_(a.at),
        body: 'GAS EMERGENCY was pressed in LaundryTrack by ' + who + ' at ' + when + '.\n\n' +
              'Staff are told to switch OFF all dryers, close the gas valve and message the supervisor.\n' +
              (a.closed_at ? 'It has already been marked all clear.\n' : 'It shows on every phone until a supervisor taps "All clear".\n') +
              '\nhttps://app.tinylaundries.com' });
    }
    sbPatch_('alerts?id=eq.' + a.id, { mailed_at: new Date().toISOString() });
  });
}
function addDays_(ymd, n) { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// Monday from 07:00: last week's work days (Monday 06:00 → Monday 06:00), once.
function weeklyReport_(force) {
  const now = new Date(), P = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  if (!force && (Utilities.formatDate(now, TZ, 'u') !== '1' || +Utilities.formatDate(now, TZ, 'H') < 7 || P.getProperty('REPORT_SENT') === today)) return;
  const to = mailList_();
  if (!to.length) { if (!force) P.setProperty('REPORT_SENT', today); Logger.log('No report addresses set in the app (Reports → Email every Monday).'); return; }
  const d0 = addDays_(today, -7), d1 = addDays_(today, -1);
  const by = {}; sbRpc_('report_days', { d_from: d0, d_to: d1 }).forEach(r => by[r.day] = r);
  const cfg = {}; sb_('app_config?select=key,value&key=in.(washerKg,lpgKg)').forEach(r => cfg[r.key] = r.value);
  const lpgKg = Number(cfg.lpgKg) || 50, size = w => Number((cfg.washerKg || {})[w]) || 0;
  const nice = d => Utilities.formatDate(new Date(d + 'T12:00:00Z'), TZ, 'EEE d MMM');
  const f = (n, dp) => (Math.round(n * Math.pow(10, dp || 0)) / Math.pow(10, dp || 0)).toLocaleString('en-GB');
  const rows = [], tot = { imp: 0, was: 0, t: 0, dry: 0, pck: 0, lpg: 0 };
  for (let d = d0; d <= d1; d = addDays_(d, 1)) {
    const x = by[d] || {}, w = x.washers || {};
    const r = { d, imp: +x.imp || 0, was: Object.keys(w).reduce((a, k) => a + w[k], 0),
      t: Object.keys(w).reduce((a, k) => a + w[k] * size(k), 0) / 1000, dry: +x.dry || 0, pck: +x.pck || 0, lpg: +x.lpg || 0 };
    Object.keys(tot).forEach(k => tot[k] += r[k]); rows.push(r);
  }
  const perT = r => r.t ? f(r.lpg * lpgKg / r.t, 1) : '–';
  const head = ['Work day', 'Bags in', 'Washer loads', 'Tonnes', 'Dryer loads', 'Packed (bags · trolleys · hangers)', 'LPG cylinders', 'LPG kg per tonne'];
  const line = (r, b) => [b ? 'Total' : nice(r.d), f(r.imp), f(r.was), f(r.t, 2), f(r.dry), f(r.pck), f(r.lpg), perT(r)];
  const td = (v, b, i) => '<td style="padding:4px 10px;border-bottom:1px solid #ddd;' + (i ? 'text-align:right;' : '') + (b ? 'font-weight:bold;' : '') + '">' + v + '</td>';
  const html = '<p>LTP factory report for the week ' + nice(d0) + ' to ' + nice(d1) + ' (work days run 06:00 to 06:00).</p>' +
    '<table style="border-collapse:collapse;font:14px Arial"><tr>' + head.map(h => '<th style="padding:4px 10px;text-align:left;background:#ece6ff">' + h + '</th>').join('') + '</tr>' +
    rows.map(r => '<tr>' + line(r).map((v, i) => td(v, false, i)).join('') + '</tr>').join('') +
    '<tr>' + line(tot, true).map((v, i) => td(v, true, i)).join('') + '</tr></table>' +
    '<p style="color:#666">Tonnes = washer loads × washer size (Settings → Machines & lists). LPG at ' + lpgKg + ' kg a cylinder. ' +
    'DO mismatches are in the app (DO cross-check) and in the DO reader\'s MISMATCH emails.<br>Open the app for the full report: https://app.tinylaundries.com</p>';
  const text = head.join(' | ') + '\n' + rows.map(r => line(r).join(' | ')).join('\n') + '\n' + line(tot, true).join(' | ');
  MailApp.sendEmail({ to: to.join(','), subject: 'LTP weekly report · ' + nice(d0) + ' – ' + nice(d1), body: text, htmlBody: html });
  if (!force) P.setProperty('REPORT_SENT', today);
  Logger.log('Weekly report sent to ' + to.join(', '));
}
// Run this once from the editor: it asks for permission to send email and sends last week's report now.
function sendWeeklyReportNow() { weeklyReport_(true); }
