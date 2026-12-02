# B1–B4: the Drive Sync feeds the DO reader (SKU counts, new clients/outlets/items, synonyms, threshold)
# and copies production entries and checklists into the Production tracker drive.
P='/Users/mal/Desktop/LTP app/app/drive-sync/Code.gs'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

# ---- header ----
rep(""" *   Production tracker       (daily factory work)
 *     Daily Tracker / <Mon YYYY> / Photos / <task, checklist and packing photos>
 *     Daily Tracker / <Mon YYYY> / STOCK TAKE — <MON YYYY>                     (sheet, one row per item per count)
""",""" *   Production tracker       (daily factory work)
 *     Daily Tracker / <Mon YYYY> / Photos / <task, checklist and packing photos>
 *     Daily Tracker / <Mon YYYY> / STOCK TAKE — <MON YYYY>                     (sheet, one row per item per count)
 *     Daily Tracker / <Mon YYYY> / PRODUCTION — <MON YYYY>                     (one tab per department, dryer loads, export lorries)
 *     Daily Tracker / <Mon YYYY> / CHECKLISTS — <MON YYYY>                     (one tab per department: ticks, timed checks, water level)
 *
 *   DO OCR CONTROL (the DO reader's settings sheet)
 *     _APP_SKU   every SKU count, keyed by the DO reader's client + outlet, for its Type B cross-check
 *     FROM APP   clients / outlets / items added in the app, carried out by the DO reader's next run
 *     SYNONYMS, SETTINGS → Confidence Threshold: written straight from Settings → DO OCR
""")

# ---- every 5 minutes ----
rep("    if (sheetsDue) { syncSku_(ctx); syncBags_(ctx); syncStock_(ctx); syncDoResults_(ctx); }",
    "    if (sheetsDue) {\n      [syncSku_, syncBags_, syncStock_, syncDoResults_, syncControl_, syncProduction_, syncChecks_].forEach(f => {\n        try { f(ctx); } catch (e) { console.error(f.name + ': ' + e); }   // one failing part must not stop the others\n      });\n    }")

# ---- SKU counts: also feed the DO reader ----
rep("""function syncSku_(ctx) {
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
}""","""function syncSku_(ctx) {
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
  setCursor_('SKU', last);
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
}""")

# ---- DO OCR control: items + synonyms too ----
rep("""    return { clients, outlets };
  } catch (e) { console.error('DO OCR control sheet: ' + e); return { clients: {}, outlets: [] }; }""",
"""    const items = {}, syn = {};
    rows('ITEMS').forEach(r => { if (r[0] && r[1]) (items[r[0]] = items[r[0]] || []).push(String(r[1]).trim()); });
    rows('SYNONYMS').forEach(r => { if (r[0] && r[1]) (syn[r[0]] = syn[r[0]] || {})[nI_(r[1])] = String(r[2]).trim(); });
    return { clients, outlets, items, syn };
  } catch (e) { console.error('DO OCR control sheet: ' + e); return { clients: {}, outlets: [], items: {}, syn: {} }; }""")
rep("function norm_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }",
    "function norm_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }\nfunction nI_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9()\"]/g, ''); }   // the DO reader's item key (its norm_)")

# ---- outlet match: the client must match too (Coliwoo ORCHARD is not Evolve ORCHARD) ----
rep("""/* app client + outlet → the DO reader's client + outlet (AS exists for both Coliwoo and Imperial, so the client name decides) */
function matchOutlet_(ctx, appClient, appOutlet) {
  const t = norm_(appOutlet), c = norm_(appClient);
  const hits = ctx.ocr.outlets.filter(o => o.tokens.indexOf(t) > -1);
  if (hits.length < 2) return hits[0] || null;
  return hits.find(o => norm_(o.client).slice(0, 5) === c.slice(0, 5)) || hits[0];
}""","""/* app client + outlet → the DO reader's client + outlet. The outlet code must match AND the client must be the same one:
   AS is both Coliwoo and Imperial, ORCHARD is both Coliwoo and Evolve. Client keys or names agree on their first 5 letters
   (PURE ~ PURE_NACF, COLIWOO ~ COLIWOO_MR, Coliwoo ~ "Coliwoo — Middle Road"). */
function matchOutlet_(ctx, appClient, appOutlet) {
  const t = norm_(appOutlet), c = norm_(appClient), an = norm_((ctx.client[appClient] || {}).name);
  const p = (a, b) => { const l = Math.min(5, a.length, b.length); return l > 0 && a.slice(0, l) === b.slice(0, l); };
  return ctx.ocr.outlets.find(o => o.tokens.indexOf(t) > -1 &&
    (p(norm_(o.client), c) || (an && p(norm_((ctx.ocr.clients[o.client] || {}).name), an)))) || null;
}""")

# ---- new code: control sheet, production, checklists ----
rep("const FOLDERS = {};", r"""/* ---------- Settings → the DO reader's control sheet (B3, B4) ----------
   Only what is ADDED in the app after this first ran is passed on (the first run just remembers what is there),
   so the old naming differences between the app and the control sheet are left alone. */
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
  const known = (k, item) => (ocr.items[k] || []).some(x => nI_(x) === nI_(item)) || !!(ocr.syn[k] || {})[nI_(item)];
  const outletRow = (parent, o) => ({ code: norm_(o), name: o, folderId: folderPath_(parent, [o]).getId(), alias: norm_(o) !== o ? o : '' });

  apps.forEach(c => {
    const outs = (c.outlets || []).map(String), items = (c.items || []).map(String), w = W[c.key];
    const hits = outs.map(o => matchOutlet_(ctx, c.key, o)).filter(Boolean);
    const rk = hits.map(h => h.client).filter((k, i, a) => a.indexOf(k) === i);
    if (!w) {                                                            // a client added in the app
      if (hits.length || ocr.clients[c.key]) return;                     // the DO reader has it already
      const folder = folderPath_(DRIVE.BILLING, [c.folder || 'DAILY TRACKER ' + String(c.name).toUpperCase()]);
      queue.push(['CLIENT', norm_(c.key), c.name + ' · ' + outs.length + ' outlets · ' + items.length + ' items',
        { key: norm_(c.key), name: c.name, type: c.type, folderId: folder.getId(), sessions: c.sessions || [], outlets: outs.map(o => outletRow(folder, o)), items }]);
      return;
    }
    const home = ocr.clients[c.key] ? c.key : rk[0];
    if (!home) { now.c[c.key] = w; return; }                             // not in the DO reader (yet): look again next time
    outs.filter(o => w.o.indexOf(o) === -1 && !matchOutlet_(ctx, c.key, o)).forEach(o => {
      const parent = DriveApp.getFolderById(idOf_(ocr.clients[home].folder) || ocr.clients[home].folder);
      queue.push(['OUTLET', home, o, Object.assign({ client: home }, outletRow(parent, o))]);
    });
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
      const day = Utilities.formatDate(new Date(r.started_at), TZ, 'yyyy-MM-dd');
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

const FOLDERS = {};""")
rep('   (PURE ~ PURE_NACF, COLIWOO ~ COLIWOO_MR, Coliwoo ~ "Coliwoo — Middle Road"). */\nfunction matchOutlet_(ctx, appClient, appOutlet) {\n  const t = norm_(appOutlet), c = norm_(appClient), an = norm_((ctx.client[appClient] || {}).name);\n  const p = (a, b) => { const l = Math.min(5, a.length, b.length); return l > 0 && a.slice(0, l) === b.slice(0, l); };\n  return ctx.ocr.outlets.find(o => o.tokens.indexOf(t) > -1 &&\n    (p(norm_(o.client), c) || (an && p(norm_((ctx.ocr.clients[o.client] || {}).name), an)))) || null;\n}','   (PURE ~ PURE_NACF, COLIWOO ~ COLIWOO_MR, Coliwoo ~ "Coliwoo — Middle Road"), or the reader client keeps its trackers\n   in the same DAILY TRACKER folder as one that does (the app\'s Fitness First J10 is the reader\'s CELEBRITYFITNESS). */\nfunction matchOutlet_(ctx, appClient, appOutlet) {\n  const t = norm_(appOutlet), c = norm_(appClient), an = norm_((ctx.client[appClient] || {}).name), oc = ctx.ocr.clients;\n  const p = (a, b) => { const l = Math.min(5, a.length, b.length); return l > 0 && a.slice(0, l) === b.slice(0, l); };\n  const same = k => p(norm_(k), c) || (an && p(norm_((oc[k] || {}).name), an));\n  const home = Object.keys(oc).filter(same).map(k => idOf_(oc[k].folder)).filter(Boolean);\n  const hits = ctx.ocr.outlets.filter(o => o.tokens.indexOf(t) > -1);\n  return hits.find(o => same(o.client)) || hits.find(o => oc[o.client] && home.indexOf(idOf_(oc[o.client].folder)) > -1) || null;\n}')
rep("  const ocr = ctx.ocr, queue = [], done = [];\n","  const ocr = ctx.ocr, queue = [], done = [];\n  if (!ocr.outlets.length) return;                                     // control sheet not readable this time: never guess \"new\"\n")
open(P,'w',encoding='utf-8').write(s);print('p12 applied')
