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
const DRIVE = {
  BILLING: '0AGV-ozDi64y5Uk9PVA',      // SG client - Data entry
  PRODUCTION: '0AIvetKl-gvc8Uk9PVA',   // Production tracker
};
const TZ = 'Asia/Singapore';
const MON = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const Mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* ---------- entry points ---------- */
function setup() {
  cfg_();                                    // fails early if the keys are missing
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'syncAll').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncAll').timeBased().everyMinutes(5).create();
  syncAll();
  Logger.log('Drive sync is running every 5 minutes.');
}
function syncAll() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;           // a previous run is still going
  try {
    const ctx = context_();
    syncPhotos_(ctx);
    syncSku_(ctx);
    syncBags_(ctx);
    syncStock_(ctx);
  } finally { lock.releaseLock(); }
}

/* ---------- photos (DO photos → billing; everything else → production) ---------- */
function syncPhotos_(ctx) {
  const rows = sb_('photos?select=*&drive_status=eq.pending&order=created_at.asc&limit=40');
  rows.forEach(p => {
    try {
      const blob = sbFile_('photos/' + p.id + '.jpg');
      let folder, name;
      const [y, m] = p.photo_date.split('-');
      if (p.kind === 'do') {
        const parts = String(p.drive_path || '').split('/');           // <client folder>/<outlet>/<file name>
        name = parts.pop() || (p.id + '.jpg');
        const client = folderPath_(DRIVE.BILLING, [parts[0]]);
        folder = folderPath_(client, [parts[1] || 'OTHER', 'DO ' + MON[+m - 1] + ' ' + y]);
      } else {
        const dept = ctx.dept[p.dept] || p.dept || 'Other';
        const t = Utilities.formatDate(new Date(p.created_at), TZ, 'ddMMyyyy-HHmm');
        name = clean_(dept) + '_' + clean_(p.kind === 'packing' ? 'Packing ' + (p.label || '') : (p.what || p.sub || 'Photo')) + '-' + t + '.jpg';
        folder = folderPath_(DRIVE.PRODUCTION, ['Daily Tracker', Mon[+m - 1] + ' ' + y, 'Photos']);
      }
      if (!folder.getFilesByName(name).hasNext()) folder.createFile(blob.setName(name));
      sbPatch_('photos?id=eq.' + p.id, { drive_status: 'saved', drive_path: folder.getName() + '/' + name });
    } catch (e) {
      console.error('photo ' + p.id + ': ' + e);
      if (/404|not found|Object not found/i.test(String(e))) sbPatch_('photos?id=eq.' + p.id, { drive_status: 'failed' });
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
  sb_('clients?select=key,name,folder,bags').forEach(c => client[c.key] = c);
  sb_('departments?select=id,name').forEach(d => dept[d.id] = d.name);
  return { staff, client, dept };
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
