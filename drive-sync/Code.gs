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
    const photosWaiting = sb_('photos?select=id&drive_status=eq.pending&limit=1').length > 0;
    const schedWaiting = sb_('schedule_exports?select=id&drive_status=eq.pending&limit=1').length > 0;
    if (!photosWaiting && !schedWaiting && !sheetsDue) return;
    const ctx = context_();
    if (photosWaiting) syncPhotos_(ctx);
    if (schedWaiting) syncSchedules_(ctx);
    if (sheetsDue) { syncSku_(ctx); syncBags_(ctx); syncStock_(ctx); syncDoResults_(ctx); }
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
  let last = since;
  rows.forEach(r => {
    const c = ctx.client[r.client] || { name: r.client, folder: 'DAILY TRACKER ' + r.client };
    const [y, m] = r.count_date.split('-');
    const sh = sheet_(folderPath_(DRIVE.BILLING, [c.folder]),
      'SKU COUNT — ' + c.name + ' — ' + r.outlet + ' — ' + MON[+m - 1] + ' ' + y,
      ['Delivery date', 'Item', 'Clean', 'Stain / torn', 'Total', 'Counted by', 'Saved at', 'Amended']);
    const at = Utilities.formatDate(new Date(r.amended_at || r.created_at), TZ, 'dd/MM/yyyy HH:mm');
    const out = Object.entries(r.qty || {}).map(([item, q]) => [r.count_date, item, +q.c || 0, +q.s || 0, (+q.c || 0) + (+q.s || 0), ctx.staff[r.by] || '', at, r.amend_count > 0 ? 'Yes (' + r.amend_count + ')' : '']);
    const t = r.tc || {};
    Object.entries(t.sizes || {}).forEach(([size, n]) => out.push([r.count_date, 'Table Cloth (' + size + ')', +n || 0, 0, +n || 0, ctx.staff[r.by] || '', at, '']));
    if (t.tcOnly) out.push([r.count_date, 'Table Cloth (all sizes)', +t.tcOnly, 0, +t.tcOnly, ctx.staff[r.by] || '', at, '']);
    replaceDay_(sh, r.count_date, out);
    last = later_(last, r.created_at, r.amended_at);
  });
  setCursor_('SKU', last);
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
    return { clients, outlets };
  } catch (e) { console.error('DO OCR control sheet: ' + e); return { clients: {}, outlets: [] }; }
}
function idOf_(v) { const m = String(v || '').match(/[-\w]{25,}/); return m ? m[0] : ''; }
function norm_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
/* app client + outlet → the DO reader's client + outlet (AS exists for both Coliwoo and Imperial, so the client name decides) */
function matchOutlet_(ctx, appClient, appOutlet) {
  const t = norm_(appOutlet), c = norm_(appClient);
  const hits = ctx.ocr.outlets.filter(o => o.tokens.indexOf(t) > -1);
  if (hits.length < 2) return hits[0] || null;
  return hits.find(o => norm_(o.client).slice(0, 5) === c.slice(0, 5)) || hits[0];
}
function syncDoResults_(ctx) {
  if (!ctx.ocr.outlets.length) return;
  const since = Utilities.formatDate(new Date(Date.now() - 40 * 86400000), TZ, 'yyyy-MM-dd');
  const dos = sb_('dos?select=*&state=eq.reading&void=eq.false&do_date=gte.' + since + '&order=do_date.asc&limit=150');
  if (!dos.length) return;
  const ids = dos.filter(d => d.photo_id).map(d => d.photo_id);
  const ph = {};
  if (ids.length) sb_('photos?select=id,drive_path&id=in.(' + ids.join(',') + ')').forEach(p => ph[p.id] = p.drive_path || '');
  const books = {};
  dos.forEach(d => {
    try {
      const url = ph[d.photo_id] || '';
      const fileId = idOf_(url);
      if (!fileId) return;                                    // not in Drive yet
      const hit = matchOutlet_(ctx, d.client, d.outlet);
      const oc = hit && ctx.ocr.clients[hit.client];
      if (!oc) return;
      const [y, m] = d.do_date.split('-').map(Number);
      // the reader files by the date written on the form, so look in this month and next
      for (const [yy, mm] of [[y, m], m === 12 ? [y + 1, 1] : [y, m + 1], m === 1 ? [y - 1, 12] : [y, m - 1]]) {
        const row = trackerRow_(books, oc, hit.code, yy, mm, fileId);
        if (!row) continue;
        const app = ctx.client[d.client] || {};
        const appItems = app.items || [];
        const toApp = name => appItems.find(i => norm_(i) === norm_(name)) || appItems.find(i => norm_(name).indexOf(norm_(i)) === 0 || norm_(i).indexOf(norm_(name)) === 0) || name;
        const pack = arr => { const o = {}; (arr || []).forEach((q, i) => { if (q !== '' && q != null && row.items[i]) o[toApp(row.items[i])] = (o[toApp(row.items[i])] || 0) + (+q || 0); }); return o; };
        const ocr = pack(row.factory && row.factory.length ? row.factory : row.cells);
        const patch = { state: 'read', do_no: row.doNo || '', conf: row.conf, ocr: ocr };
        if (oc.type === 'A' && row.second && row.second.length) patch.driver = pack(row.second);
        sbPatch_('dos?id=eq.' + d.id, patch);
        break;
      }
    } catch (e) { console.error('DO result ' + d.id + ': ' + e); }
  });
}
/* finds the tracker row whose Factory Photo link is this file */
function trackerRow_(books, oc, code, y, m, fileId) {
  const title = 'DO OCR TRACKER — ' + oc.name + ' — ' + MON[m - 1] + ' ' + y;
  const key = title + '|' + code;
  if (!(key in books)) {
    books[key] = null;
    let ss = null;
    try {
      const it = DriveApp.getFolderById(idOf_(oc.folder) || oc.folder).getFilesByName(title);
      while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) { ss = SpreadsheetApp.openById(f.getId()); break; } }
    } catch (e) {}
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
