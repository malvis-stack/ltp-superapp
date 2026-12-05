/*************************************************************************
 * FROM APP — what the LTP app tells the DO reader.
 *
 *   Files panel → + → Script → name it  FromApp  → paste this whole file → save.
 *   Then make the 5 small edits in Code.gs listed in do-reader/EDITS.md.
 *
 * 1. SKU COUNT CROSS-CHECK (Type B)
 *    The LTP Drive Sync copies every SKU count saved in the app into the
 *    hidden _APP_SKU tab of this control sheet, already keyed by THIS
 *    sheet's client key + outlet code + delivery date. writeTypeB_ now asks
 *    crossCheckLookup_(): the app's SKU count ONLY. The old LaundryTrack Pro
 *    is no longer used (5 Dec 2026). Same rules as before:
 *    torn comes off the DO figure, Imperial table cloths compare as one
 *    total, the row always bills on the DO.
 *
 * 2. NEW CLIENTS, OUTLETS AND ITEMS ADDED IN THE APP
 *    The Drive Sync queues them in the FROM APP tab. applyFromApp_() runs at
 *    the start of every runPipeline() and carries them out:
 *      CLIENT → CLIENTS + OUTLETS + ITEMS rows, then this month's book/tabs
 *      OUTLET → OUTLETS row (its tab is built the first time a DO arrives)
 *      ITEM   → tracker COLUMNS FIRST (additems.gs ai_plan_/ai_write_),
 *               then the ITEMS row. If a tab is not in step it refuses,
 *               marks the row BLOCKED with the reason, and changes nothing.
 *    Fix the cause, set Status back to PENDING, and the next run retries.
 *
 *    checkFromApp() shows what is queued. Writes nothing.
 *
 * 3. LATE SKU COUNTS
 *    A DO can be read before its SKU count reaches _APP_SKU (the count is
 *    copied every 5 minutes, or the phone was offline). That row says
 *    "NO CROSS-CHECK — no SKU count in the app". Every run looks back 4 days
 *    for such rows and, once the count is there, compares it exactly as
 *    writeTypeB_ would: OK, or MISMATCH with the usual email. REVIEW stays
 *    REVIEW; RESOLVED and MISMATCH rows are never touched.
 *
 * Needs additems.gs in this project (for ITEM rows).
 * Every helper is named fa_... so nothing clashes with Code.gs.
 *************************************************************************/

/* What the cross-check compared against, for the MISMATCH wording. */
var CHECK_SRC = 'SKU count';

/*═══════════════════════ 1. SKU COUNT CROSS-CHECK ═════════════════════*/

var _faSku = null;

/** _APP_SKU: Client Key | Outlet Code | Delivery date | Counts (JSON) | Saved at | SKU sheet | App client | App outlet */
function fa_skuRows_() {
  if (_faSku) return _faSku;
  _faSku = {};
  var sh = controlSs_().getSheetByName('_APP_SKU');
  if (!sh || sh.getLastRow() < 2) return _faSku;
  sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().forEach(function (r) {
    var d = r[2] instanceof Date ? Utilities.formatDate(r[2], CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(r[2]).trim();
    _faSku[String(r[0]).trim() + '|' + normCode_(r[1]) + '|' + d] = { json: r[3], at: r[4], url: r[5] };
  });
  return _faSku;
}

/** The app's SKU count for this delivery, lined up with the billing columns. null when there is none. */
function appSkuLookup_(client, clientKey, outletCode, d) {
  var day = Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  var hit = fa_skuRows_()[clientKey + '|' + normCode_(outletCode) + '|' + day];
  if (!hit) return null;
  var counts = {};
  try { counts = JSON.parse(hit.json) || {}; } catch (e) { return null; }

  // Every billing column starts at 0: an item on the DO that the count does not have is a difference.
  var qty = client.items.map(function () { return 0; });
  var unknown = [];
  var groups = COMPARE_GROUPS[String(clientKey).toUpperCase()] || [];

  Object.keys(counts).forEach(function (name) {
    var v = Number(counts[name]) || 0;
    var k = -1;
    for (var i = 0; i < client.items.length; i++)
      if (matchItem_(name, client.items[i], client)) { k = i; break; }
    if (k === -1) {                       // e.g. a table cloth size with no column of its own: it still counts in the group total
      groups.forEach(function (g) {
        if (k > -1 || !g.test.test(name)) return;
        for (var j = 0; j < client.items.length; j++) if (g.test.test(client.items[j])) { k = j; break; }
      });
    }
    if (k === -1) { if (v > 0) unknown.push(name + ' = ' + v); return; }
    qty[k] += v;
  });
  return { qty: qty, unknown: unknown, url: hit.url || '', delivers: fmtDate_(d) };
}

/** The LTP app's SKU count ONLY (from 5 Dec 2026 the old LaundryTrack Pro is not used for cross-checks).
    Same shape as laundrytrackLookup_(). No app count → NO CROSS-CHECK, and fa_recheck_ picks it up when the count lands. */
function crossCheckLookup_(client, clientKey, outletCode, d) {
  CHECK_SRC = 'SKU count';
  var app = null;
  try { app = appSkuLookup_(client, clientKey, outletCode, d); }
  catch (e) { Logger.log('App SKU lookup failed: ' + e.message); }
  if (app) return { qty: app, why: '' };
  return { qty: null, why: 'no SKU count in the app for ' + fmtDate_(d) };
}

/**
 * Run by hand after the first days of SKU counts: every item name the app
 * counted that has no billing column here. Each one would show as
 * "SKU count has an item with no billing column" on its DO.
 * Fix with a synonym (app: Settings → DO OCR → Synonyms, or the SYNONYMS
 * tab) or by renaming the item in the app. Writes nothing.
 */
function checkSkuNames() {
  loadConfig_();
  var seen = {};
  Object.keys(fa_skuRows_()).forEach(function (k) {
    var parts = k.split('|'), c = CONFIG.CLIENTS[parts[0]];
    if (!c) return;
    var groups = COMPARE_GROUPS[parts[0].toUpperCase()] || [];
    var counts = {};
    try { counts = JSON.parse(_faSku[k].json) || {}; } catch (e) {}
    Object.keys(counts).forEach(function (name) {
      if (!(Number(counts[name]) > 0)) return;
      if (c.items.some(function (it) { return matchItem_(name, it, c); })) return;
      if (groups.some(function (g) { return g.test.test(name); })) return;
      var key = parts[0] + ' · ' + name;
      seen[key] = (seen[key] || 0) + 1;
    });
  });
  var keys = Object.keys(seen).sort();
  if (!keys.length) { Logger.log('Every item counted in the app has a billing column. Nothing to fix.'); return; }
  Logger.log('Counted in the app, but no billing column (client · item · how many counts):');
  keys.forEach(function (k) { Logger.log('   ' + k + '  ×' + seen[k]); });
}

/*═══════════════════ 2. CLIENTS / OUTLETS / ITEMS ═════════════════════*/

/* FROM APP: Queued at | What | Client Key | Detail | Data (JSON) | Status | Done at | Note */
var FA_W = 8;

function checkFromApp() {
  var sh = controlSs_().getSheetByName('FROM APP');
  if (!sh || sh.getLastRow() < 2) { Logger.log('Nothing queued from the app.'); return; }
  sh.getRange(2, 1, sh.getLastRow() - 1, FA_W).getValues().forEach(function (r, i) {
    Logger.log('row ' + (i + 2) + '  ' + r[5] + '  ' + r[1] + '  ' + r[2] + '  ' + r[3] + (r[7] ? '  — ' + r[7] : ''));
  });
}

/** Runs first in every runPipeline(): the FROM APP queue, then the late-count re-check. */
function applyFromApp_() {
  if (DRY) return;
  try { fa_queue_(); } catch (e) { Logger.log('FROM APP queue: ' + e.message); }
  try { fa_recheck_(); } catch (e) { Logger.log('SKU re-check: ' + e.message); }
  CONFIG = null;
}

function fa_queue_() {
  var sh = controlSs_().getSheetByName('FROM APP');
  if (!sh || sh.getLastRow() < 2) return;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, FA_W).getValues();
  if (!rows.some(function (r) { return String(r[5]).trim().toUpperCase() === 'PENDING'; })) return;

  rows.forEach(function (r, i) {
    if (String(r[5]).trim().toUpperCase() !== 'PENDING') return;
    var at = sh.getRange(i + 2, 6, 1, 3);
    try {
      CONFIG = null; loadConfig_();
      var data = JSON.parse(r[4] || '{}');
      var res = String(r[1]).toUpperCase() === 'CLIENT' ? fa_client_(data)
              : String(r[1]).toUpperCase() === 'OUTLET' ? fa_outlet_(data)
              : String(r[1]).toUpperCase() === 'ITEM'   ? fa_item_(data)
              : { status: 'SKIPPED', note: 'unknown kind' };
      at.setValues([[res.status, new Date(), res.note || '']]);
    } catch (e) {
      at.setValues([['FAILED', new Date(), String(e.message || e).slice(0, 400)]]);
    }
    SpreadsheetApp.flush();
  });
  CONFIG = null;
}

function fa_ctl_(name) { return controlSs_().getSheetByName(name); }

/** {key, name, type, folderId, sessions:[], outlets:[{code,name,folderId,alias}], items:[]} */
function fa_client_(d) {
  if (CONFIG.CLIENTS[d.key]) return { status: 'DONE', note: 'already on CLIENTS' };
  fa_ctl_('CLIENTS').appendRow(['YES', d.key, d.name, d.name, d.type === 'A' ? 'A' : 'B', d.folderId, '', 'NO',
                                '', (d.sessions || []).join(', '), '']);
  (d.outlets || []).forEach(function (o) {
    fa_ctl_('OUTLETS').appendRow(['YES', d.key, o.code, o.name, o.folderId, o.alias || '', '', '', '', 'NO', '', '']);
  });
  (d.items || []).forEach(function (it) { fa_ctl_('ITEMS').appendRow([d.key, it, 'added in the LTP app']); });
  SpreadsheetApp.flush();

  CONFIG = null; loadConfig_();
  var c = CONFIG.CLIENTS[d.key], now = new Date();
  var ss = trackerSs_(c, d.key, now);
  Object.keys(c.outlets).forEach(function (code) { outletTab_(c, d.key, code, now); });
  refreshSummary_(ss, c);
  notify_('New client from the app — ' + d.name,
    d.name + ' was added in the LTP app and is now in DO OCR CONTROL (' + (d.outlets || []).length + ' outlets, ' +
    (d.items || []).length + ' items).\n\nTracker: ' + ss.getUrl() +
    '\n\nStill to do by hand:\n  · CLIENTS: Billing Entity, Delivery Days' +
    '\n  · put each item\'s unit rate in ROW 4 of its column, or it prices at 0');
  return { status: 'DONE', note: 'tracker ' + ss.getUrl() };
}

/** {client, code, name, folderId, alias} */
function fa_outlet_(d) {
  var c = CONFIG.CLIENTS[d.client];
  if (!c) return { status: 'BLOCKED', note: 'no client "' + d.client + '" on CLIENTS' };
  if (c.outlets[d.code]) return { status: 'DONE', note: 'already on OUTLETS' };
  fa_ctl_('OUTLETS').appendRow(['YES', d.client, d.code, d.name, d.folderId, d.alias || '', '', '', '', 'NO', '', '']);
  notify_('New outlet from the app — ' + c.displayName + ' ' + d.code,
    d.name + ' was added in the LTP app and is now on OUTLETS. Its tab is built when its first DO arrives.' +
    '\n\nCheck its Delivery Days on OUTLETS (blank = the client\'s days).');
  return { status: 'DONE', note: 'OUTLETS row added' };
}

/** {client, item, outlets:[codes whose Items Override should list it]} */
function fa_item_(d) {
  var c = CONFIG.CLIENTS[d.client];
  if (!c) return { status: 'BLOCKED', note: 'no client "' + d.client + '" on CLIENTS' };
  if (c.items.some(function (x) { return norm_(x) === norm_(d.item); }))
    return { status: 'DONE', note: 'already on ITEMS' };
  if (typeof ai_plan_ !== 'function' || typeof ai_write_ !== 'function')
    return { status: 'BLOCKED', note: 'additems.gs is not in this project' };

  var plan = ai_plan_(c, c.items.concat([d.item]));
  var noBook = !plan.ok && plan.blocked.every(function (b) { return /book found|no outlet tabs/.test(b); });
  if (!plan.ok && !noBook) return { status: 'BLOCKED', note: plan.blocked.join(' · ') };

  var cols = noBook ? 0 : ai_write_(plan, null);            // COLUMNS FIRST
  fa_ctl_('ITEMS').appendRow([d.client, d.item, 'added in the LTP app']);

  // outlets with their own item list should expect it too
  var os = fa_ctl_('OUTLETS'), vals = os.getDataRange().getValues();
  (d.outlets || []).forEach(function (code) {
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][1]).trim() !== d.client || String(vals[i][2]).trim() !== code || !yes_(vals[i][0])) continue;
      var list = String(vals[i][10] || '').trim();
      if (list) os.getRange(i + 1, 11).setValue(list + ' | ' + d.item);
    }
  });
  SpreadsheetApp.flush();
  notify_('New item from the app — ' + c.displayName + ': ' + d.item,
    d.item + ' was added in the LTP app. ' + (cols ? cols + ' tracker column(s) added this month.' : 'It appears on the trackers from the next book built.') +
    '\n\nPut its unit rate in ROW 4 of the new column on each outlet tab, or it prices at 0.');
  return { status: 'DONE', note: cols + ' column(s) added' };
}

/*══════════════════════ 3. LATE SKU COUNTS ════════════════════════════*/

var FA_LOOKBACK_DAYS = 4;

function fa_recheck_() {
  CONFIG = null; loadConfig_();
  _faSku = null;
  var sku = fa_skuRows_(), keys = Object.keys(sku);
  if (!keys.length) return;
  var now = new Date(), cut = new Date(now.getTime() - FA_LOOKBACK_DAYS * 86400000);
  cut.setHours(0, 0, 0, 0);
  var som = new Date(now.getFullYear(), now.getMonth(), 1);
  if (som < cut) cut = som;                                   // whole current month, so nothing in this billing month is left unchecked
  var months = [now];
  if (monthKey_(cut) !== monthKey_(now)) months.push(cut);

  Object.keys(CONFIG.CLIENTS).forEach(function (key) {
    var c = CONFIG.CLIENTS[key];
    if (c.type !== 'B' || !keys.some(function (k) { return k.indexOf(key + '|') === 0; })) return;
    months.forEach(function (m) {
      var ss;
      try { ss = trackerSs_(c, key, m); } catch (e) { return; }
      Object.keys(c.outlets).forEach(function (code) {
        var tab = ss.getSheetByName(code);
        if (tab && tab.getLastRow() >= DATA_START) fa_recheckTab_(tab, c, key, code, cut);
      });
    });
  });
}

function fa_recheckTab_(tab, c, key, code, cut) {
  var k = cols_(c, code);
  var vals = tab.getRange(DATA_START, 1, tab.getLastRow() - DATA_START + 1, k.width).getValues();
  vals.forEach(function (v, i) {
    var detail = String(v[k.detail - 1] || ''), status = String(v[k.status - 1] || '').toUpperCase();
    if (detail.indexOf('NO CROSS-CHECK') === -1) return;          // any wording, incl. the old LaundryTrack ones
    if (status !== 'OK' && status !== 'REVIEW') return;
    var t = dateOfRow_(rowDateText_(v[k.date - 1]));
    if (t === null || t < cut.getTime()) return;
    var d = new Date(t);
    var app = appSkuLookup_(c, key, code, d);
    if (!app) return;                                        // still no count

    var qty;
    try { qty = JSON.parse(v[k.fJson - 1] || '[]'); } catch (e) { return; }
    var torn = fa_torn_(detail, c.items), diffs = [];
    CHECK_SRC = 'SKU count';
    for (var j = 0; j < c.items.length; j++) {
      var tj = Number(torn[j] || 0), a = Number(qty[j] || 0) - tj, b = Number(app.qty[j] || 0);
      if (a !== b) diffs.push(c.items[j] + ': DO ' + Number(qty[j] || 0) + (tj ? ' (incl ' + tj + ' torn)' : '') + ' vs SKU count ' + b);
    }
    diffs = regroupDiffs_(diffs, c, key, qty, torn, app);
    (app.unknown || []).forEach(function (u) { diffs.push('SKU count has an item with no billing column: ' + u); });

    var tornPart = (detail.match(/TORN:[^]*$/) || [''])[0];
    var rest = detail.replace(/TORN:[^]*$/, '').split(/;\s*/)
      .filter(function (x) { return x && x.indexOf('NO CROSS-CHECK') !== 0; }).join('; ');
    var newDetail = diffs.length ? diffs.join('; ') + ' — billing on the DO' : rest;
    if (tornPart) newDetail = (newDetail ? newDetail + '; ' : '') + tornPart;
    var newStatus = status === 'REVIEW' ? 'REVIEW' : diffs.length ? 'MISMATCH' : 'OK';

    var row = DATA_START + i;
    tab.getRange(row, k.status).setValue(newStatus);
    tab.getRange(row, k.detail).setValue(newDetail);
    if (app.url) tab.getRange(row, k.dPhoto).setValue(app.url);
    tab.getRange(row, k.dJson).setValue(JSON.stringify(app.qty));
    Logger.log('Re-checked ' + key + ' ' + code + ' ' + fmtDate_(d) + ' against the late SKU count → ' + newStatus);

    if (newStatus === 'MISMATCH')
      notify_('🚨 MISMATCH — ' + c.displayName + ' ' + code + ' ' + fmtDate_(d),
        'The DO and the SKU count disagree (the count arrived after the DO was read). 24-HOUR DISPUTE WINDOW APPLIES.\n' +
        'The row bills on the DO.\n\n' + diffs.join('\n') +
        '\n\nDO No.: ' + (String(v[k.doNo - 1] || '').replace(/^'/, '') || '?') +
        '\nDO photo:   ' + (v[k.fPhoto - 1] || '') +
        '\nSKU count:  ' + (app.url || 'n/a') +
        '\nTracker: ' + tab.getParent().getUrl() +
        '\n\nSettle which count is right, correct the row, then set Status to RESOLVED.');
  });
}

/* "…; TORN: Bath Towel 1; Hand Towel 2" → [1, 2, 0…] lined up with the billing columns */
function fa_torn_(detail, items) {
  var out = items.map(function () { return 0; });
  var m = String(detail || '').match(/TORN:\s*([^]*)$/);
  if (!m) return out;
  m[1].split(';').forEach(function (part) {
    var p = part.match(/^\s*(.+?)\s+(\d+)\s*$/);
    if (!p) return;
    var i = items.indexOf(p[1].trim());
    if (i > -1) out[i] += Number(p[2]) || 0;
  });
  return out;
}
