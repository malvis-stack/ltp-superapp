/*************************************************************************
 * TINY LAUNDRIES — DO OCR PIPELINE v7.0
 * =======================================================================
 * v10 — LAUNDRYTRACK PRO IS THE THIRD SOURCE FOR TYPE B
 *
 * Coliwoo and Imperial have no driver's signed copy, but staff key the same
 * count into LaundryTrack Pro, which writes one sheet per date. That is now
 * read and compared against the DO, item by item, exactly as the driver copy
 * is for Type A. Disagreement raises MISMATCH and emails; the row bills on
 * the DO. So every client now has two independent records behind every line.
 *
 * Also: SETTINGS → "Only Process Last N Days" limits a run to recent DOs,
 * for trialling without touching the whole month.
 *
 * v9 — THE SHEETS NOW MATCH THE BILLING SHEETS
 *
 *   One BOOK per client per month   DO OCR TRACKER — Fitness First — AUG 2026
 *   One TAB per outlet inside it    WG · 100AM · MT · … · SUMMARY
 *   Dates ascending from day one, pre-filled from each outlet's schedule
 *   Header block, item columns, charge columns and the Total Quantity /
 *   Unit Price / Total Price footer laid out like the Master Consolidated
 *   Summary, so the left-hand block pastes straight into billing.
 *   The pipeline's own columns sit past a blank spacer, out of the way.
 *
 * Also in v9:
 *   · THE DATE ON THE FORM WINS. The filename is stamped at upload, so a
 *     10pm upload for tomorrow's run was being filed a day early. The form's
 *     year is unreliable (read as 24, not 26) so the year comes from the
 *     filename and only a gap of >3 days is flagged.
 *   · Auto Estate gets a reserved 90s of every run. The factory backlog was
 *     eating the whole budget and the signed copies were never archived.
 *   · Processed-photo memory moved into the control sheet, so it spans the
 *     month boundary — a 31 Aug DO uploaded on 1 Sep is still recognised.
 *   · Charge columns are per outlet, set on the OUTLETS tab.
 *
 * v8 — ONE EMAIL A DAY, PLUS MISMATCHES THE MOMENT THEY HAPPEN
 *
 *   MISMATCH            → email immediately. 24-hour dispute clock.
 *   everything else      → no email. Sits in the tracker, reported at 6pm.
 *
 * The 6pm mail is now a real status report: how many photos each client got
 * through today, how many failed, unresolved mismatches with how many days
 * they have been open, then everything else still outstanding.
 *
 * Also fixed: a driver filename ending "3rd" (ORQ's third trip) was matched
 * case-sensitively against "3RD", so it fell through to AM and would have
 * collided with the morning delivery.
 *
 * v7 — THE SIGNED-COPY ARCHIVE IS NOW ACTUALLY RELIABLE
 *
 * Every Auto Estate driver photo is copied into YOUR Drive before a single
 * character is read from it:
 *
 *   <client DAILY TRACKER folder>/DRIVER DO ARCHIVE/<OUTLET>/DO MMM YYYY/
 *       WG_260826PM_035760.jpeg        (outlet_date+session_DOnumber)
 *
 * Two faults found and fixed in that path:
 *   · a photo whose reading failed was marked done and never retried, so one
 *     Gemini outage would silently lose those rows for good. Now retried up
 *     to 3 times, then reported as given up on.
 *   · each retry made a second copy in the archive. The provisional name is
 *     now keyed on the source file, so a retry reuses the copy it made.
 *
 * v6 — TELLS TWO KINDS OF "+" APART
 *
 * A quantity written "2+1" is not always arithmetic. On Coliwoo's form the
 * printed row "Duvet Insert" gets annotated "(Q+S)" by hand, because the form
 * has no separate rows per size — so "2+1" there means 2 Queen and 1 Single:
 * two SKUs at two prices, NOT three of one thing.
 *
 *   label has a size note with "+"   → split into separate items, one per
 *   e.g. "Duvet Insert (Q+S)"          size. Flag split_by_variant.
 *   label has no size note           → plain arithmetic, return the total.
 *   e.g. "Pillow Case"  "30+2"         Flag arithmetic_summed.
 *
 * Also folded in: the no_signature flag no longer forces REVIEW (a factory
 * copy is photographed before delivery, so it can never be signed), and a
 * blank Sessions cell on the OUTLETS tab no longer wipes out the client's
 * sessions.
 *
 * v5 — ONE DO PER DELIVERY, ALWAYS
 *
 * Every client issues exactly one DO per outlet, per date, per session.
 * A second photo of the same delivery is a staff mis-upload, not a second
 * delivery, so the pipeline never creates a second row and never lets the
 * later photo quietly change the figures:
 *
 *   · byte-identical re-upload  → skipped silently (MD5 match, no OCR cost)
 *   · a different photo of the  → row keeps the FIRST reading, status goes
 *     same delivery               to REVIEW, both photo links are kept and
 *                                 the detail says which to check
 *
 * Nothing is overwritten on the quiet. A human decides which photo is right.
 *
 * A scheduled delivery with no factory DO by next-day noon is flagged
 * MISSING; one where only the driver's copy arrived sits at
 * PENDING-FACTORY and is chased by email.
 *
 * =======================================================================
 * THE CONFIG LIVES IN A SPREADSHEET, NOT IN THIS CODE
 *
 * Adding a client, an outlet, an item, a synonym or a public holiday is now
 * a row in the DO OCR CONTROL spreadsheet. You never touch this file again
 * unless the *logic* has to change.
 *
 *   setupControlSheet()  creates the control sheet and fills it with
 *                        everything currently configured below (SEED).
 *   discover()           walks Drive for client and outlet folders that
 *                        aren't in the control sheet yet and adds them,
 *                        switched off, for you to fill in and activate.
 *   validateConfig()     reads the control sheet and reports what's wrong
 *                        before a run does.
 *
 * The SEED block near the bottom is only used to populate an empty control
 * sheet. Once the sheet exists, the sheet wins — always.
 *
 * -----------------------------------------------------------------------
 * ADDING A NEW CLIENT, START TO FINISH
 *   1. Their DAILY TRACKER folder gets created in Drive as usual.
 *   2. Run discover() — the client and its outlet folders appear in the
 *      control sheet with Active = NO.
 *   3. Fill in: Type (A or B), the item columns on the ITEMS tab, and the
 *      delivery days/sessions. Set Active = YES.
 *   4. Run setupTrackers() — a tracker spreadsheet is created for them.
 *   5. Run validateConfig(), then dryRun(). Done. No code edit, no deploy.
 *
 * -----------------------------------------------------------------------
 * STATUSES
 *   OK · PENDING-DRIVER · PENDING-FACTORY · MISMATCH · REVIEW · TOP UP ·
 *   MISSING · RESOLVED (set by hand)
 * Billing export counts OK / RESOLVED / TOP UP only.
 *
 * FIRST RUN ORDER
 *   setupProperties() → listModels() → setupControlSheet() → discover()
 *   → validateConfig() → setupTrackers() → dryRun() → setupTriggers()
 *************************************************************************/

/* Populated from the control sheet at the start of every run. */
var CONFIG = null;

/* Drive folder that holds all the DAILY TRACKER <CLIENT> folders. */
var FACTORY_ROOT_DRIVE_ID = '0AGV-ozDi64y5Uk9PVA';

/*═══════════════ CONTROL SHEET — SCHEMA AND LOADING ═══════════════════*/

var TABS = {
  SETTINGS:  ['Setting', 'Value', 'Notes'],
  CLIENTS:   ['Active', 'Client Key', 'Display Name', 'Billing Entity', 'Type (A/B)',
              'DAILY TRACKER Folder', 'Auto Estate Folder Names',
              'Split Quantities', 'Delivery Days', 'Sessions', 'LaundryTrack Folder'],
  OUTLETS:   ['Active', 'Client Key', 'Outlet Code', 'Outlet Name', 'Factory DO Folder',
              'Aliases', 'Delivery Days', 'Sessions', 'Extra Sessions',
              'Closed Sun + PH', 'Items Override', 'Charge Columns'],
  ITEMS:     ['Client Key', 'Item', 'Notes'],
  SYNONYMS:  ['Client Key', 'Written As', 'Maps To'],
  HOLIDAYS:  ['Date (yyyy-mm-dd)', 'Holiday']
};

function controlSs_() {
  var id = PropertiesService.getScriptProperties().getProperty('CONTROL_SHEET_ID');
  if (!id) throw new Error('No control sheet yet — run setupControlSheet() first.');
  return SpreadsheetApp.openById(id);
}

/** Creates the control sheet and seeds it from SEED(). Safe to re-run. */
function setupControlSheet() {
  var props = PropertiesService.getScriptProperties();
  var existing = props.getProperty('CONTROL_SHEET_ID');
  if (existing) {
    Logger.log('Control sheet already exists: ' + SpreadsheetApp.openById(existing).getUrl());
    return;
  }

  var ss = SpreadsheetApp.create('DO OCR CONTROL — Tiny Laundries');
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clear();
    sh.appendRow(TABS[name]);
    sh.getRange(1, 1, 1, TABS[name].length)
      .setBackground('#1E3A5F').setFontColor('#FFFFFF').setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  var first = ss.getSheetByName('Sheet1');
  if (first) ss.deleteSheet(first);

  seedControlSheet_(ss);

  try {
    var file = DriveApp.getFileById(ss.getId());
    DriveApp.getFolderById(FACTORY_ROOT_DRIVE_ID).addFile(file);
    DriveApp.getRootFolder().removeFile(file);
  } catch (e) { Logger.log('Could not move control sheet: ' + e.message); }

  props.setProperty('CONTROL_SHEET_ID', ss.getId());
  Logger.log('Control sheet created → ' + ss.getUrl());
  Logger.log('Review it, then run validateConfig().');
}

function seedControlSheet_(ss) {
  var seed = SEED();

  var settings = [];
  Object.keys(seed.settings).forEach(function (k) {
    settings.push([k, seed.settings[k], seed.settingNotes[k] || '']);
  });
  writeBlock_(ss.getSheetByName('SETTINGS'), settings);

  var clients = [], outlets = [], items = [], syns = [];
  Object.keys(seed.clients).forEach(function (key) {
    var c = seed.clients[key];
    clients.push(['YES', key, c.displayName, c.billingEntity || '', c.type,
      c.rootFolderId, (c.aeFolderNames || []).join(', '),
      c.splitQuantities ? 'YES' : 'NO',
      c.schedule.days.join(', '), c.schedule.sessions.join(', '),
      c.laundrytrackFolderId || '']);

    c.items.forEach(function (it) { items.push([key, it, '']); });
    Object.keys(c.synonyms || {}).forEach(function (w) { syns.push([key, w, c.synonyms[w]]); });

    Object.keys(c.outlets).forEach(function (code) {
      var o = c.outlets[code];
      var extra = '';
      if (o.schedule && o.schedule.extraSessions)
        extra = Object.keys(o.schedule.extraSessions).map(function (s) {
          return s + ':' + o.schedule.extraSessions[s].join('/');
        }).join(', ');
      outlets.push(['YES', key, code, o.name, o.factoryFolderId,
        (o.aliases || []).join(', '),
        o.schedule ? o.schedule.days.join(', ') : '',
        o.schedule ? o.schedule.sessions.join(', ') : '',
        extra, o.closedSundayPH ? 'YES' : 'NO',
        (o.items || []).join(' | '),
        (o.chargeColumns || ['BT Min Charge', 'PH Charge']).join(', ')]);
    });
  });

  writeBlock_(ss.getSheetByName('CLIENTS'), clients);
  writeBlock_(ss.getSheetByName('OUTLETS'), outlets);
  writeBlock_(ss.getSheetByName('ITEMS'), items);
  writeBlock_(ss.getSheetByName('SYNONYMS'), syns);
  writeBlock_(ss.getSheetByName('HOLIDAYS'), seed.holidays);
}

function writeBlock_(sheet, rows) {
  if (!rows.length) return;
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

/** Reads the control sheet into CONFIG. Called at the start of every entry point. */
function loadConfig_() {
  if (CONFIG) return CONFIG;
  var ss = controlSs_();

  // ── SETTINGS ──
  var S = {};
  rowsOf_(ss, 'SETTINGS').forEach(function (r) {
    if (r[0]) S[String(r[0]).trim()] = r[1];
  });

  var cfg = {
    GEMINI_MODEL: str_(S['Gemini Model'], 'gemini-3.6-flash'),
    ALERT_EMAILS: splitList_(S['Alert Emails']),
    CONFIDENCE_THRESHOLD: num_(S['Confidence Threshold'], 0.95),
    QTY_SANITY_MAX: num_(S['Qty Sanity Max'], 2000),
    TIMEZONE: str_(S['Timezone'], 'Asia/Singapore'),
    MAX_RUNTIME_MS: num_(S['Max Runtime Minutes'], 4.5) * 60 * 1000,
    PH_HIGHLIGHT: str_(S['PH Row Highlight'], '#FFF1D0'),
    AE_YEAR_FOLDERS: splitList_(S['Auto Estate Year Folders']).map(folderId_),
    AE_LOOKBACK_DAYS: num_(S['Auto Estate Lookback Days'], 4),
    ONLY_LAST_DAYS: num_(S['Only Process Last N Days'], 0),   // 0 = no limit
    START_FROM: startDate_(S['Ignore DOs Before']),           // blank = no cutoff
        ONLY_LAST_DAYS: num_(S['Only Process Last N Days'], 0),   // 0 = no limit
    START_FROM: startDate_(S['Ignore DOs Before']),           // blank = no cutoff
    THINKING_LEVEL: (function (v) {                    // minimal | low | medium | high
      var s = String(v || '').trim().toLowerCase();
      return /^(minimal|low|medium|high)$/.test(s) ? s : '';   // a typo must not 400 the run
    })(S['Thinking Level']),
    PUBLIC_HOLIDAYS: {},
    CLIENTS: {}
  };

  // ── HOLIDAYS ──
  rowsOf_(ss, 'HOLIDAYS').forEach(function (r) {
    if (!r[0]) return;
    var key = (r[0] instanceof Date)
      ? Utilities.formatDate(r[0], cfg.TIMEZONE, 'yyyy-MM-dd')
      : String(r[0]).trim();
    cfg.PUBLIC_HOLIDAYS[key] = String(r[1] || 'Public Holiday');
  });

  // ── CLIENTS ──
  rowsOf_(ss, 'CLIENTS').forEach(function (r) {
    if (!yes_(r[0]) || !r[1]) return;
    var key = String(r[1]).trim();
    cfg.CLIENTS[key] = {
      displayName: str_(r[2], key),
      billingEntity: str_(r[3], ''),
      type: String(r[4] || 'B').trim().toUpperCase().charAt(0) === 'A' ? 'A' : 'B',
      rootFolderId: folderId_(r[5]),
      aeFolderNames: splitList_(r[6]),
      splitQuantities: yes_(r[7]),
      schedule: { days: splitList_(r[8]), sessions: sessionList_(r[9]) },
      laundrytrackFolderId: folderId_(r[10]),
      items: [], synonyms: {}, outlets: {}
    };
  });

  // ── ITEMS (row order sets column order) ──
  rowsOf_(ss, 'ITEMS').forEach(function (r) {
    var c = cfg.CLIENTS[String(r[0] || '').trim()];
    if (c && r[1] && c.items.indexOf(String(r[1])) === -1) c.items.push(String(r[1]).trim());
  });

  // ── SYNONYMS ──
  rowsOf_(ss, 'SYNONYMS').forEach(function (r) {
    var c = cfg.CLIENTS[String(r[0] || '').trim()];
    if (c && r[1] && r[2]) c.synonyms[norm_(r[1])] = String(r[2]).trim();
  });

  // ── OUTLETS ──
  rowsOf_(ss, 'OUTLETS').forEach(function (r) {
    if (!yes_(r[0]) || !r[1] || !r[2]) return;
    var c = cfg.CLIENTS[String(r[1]).trim()];
    if (!c) return;
    var code = String(r[2]).trim();
    var o = {
      name: str_(r[3], code),
      factoryFolderId: folderId_(r[4]),
      aliases: splitList_(r[5]),
      closedSundayPH: yes_(r[9]),
      items: splitList_(r[10], '|'),
      chargeColumns: splitList_(r[11]).length ? splitList_(r[11])
                                             : ['BT Min Charge', 'PH Charge']
    };
    var days = splitList_(r[6]), sess = splitList_(r[7]), extra = String(r[8] || '').trim();
    if (days.length || sess.length || extra) {
      o.schedule = {
        days: days.length ? days : c.schedule.days,
        sessions: sess.length ? sess : c.schedule.sessions
      };
      if (extra) {
        o.schedule.extraSessions = {};
        extra.split(',').forEach(function (part) {
          var bits = part.split(':');
          if (bits.length === 2)
            o.schedule.extraSessions[bits[0].trim().toUpperCase()] =
              bits[1].split('/').map(function (d) { return d.trim(); });
        });
      }
    }
    if (!o.items.length) delete o.items;
    c.outlets[code] = o;
  });

  CONFIG = cfg;
  return CONFIG;
}

function rowsOf_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var want = TABS[name].length;
  var have = Math.max(1, sh.getLastColumn());
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(want, have)).getValues();
  if (have < want) vals.forEach(function (r) { while (r.length < want) r.push(''); });
  return vals;
}

function str_(v, dflt) { var s = String(v == null ? '' : v).trim(); return s || dflt; }
function num_(v, dflt) { var n = Number(v); return isNaN(n) || v === '' || v == null ? dflt : n; }
function yes_(v) { return /^(y|yes|true|1|x)$/i.test(String(v == null ? '' : v).trim()); }

function splitList_(v, sep) {
  return String(v == null ? '' : v).split(sep || ',')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 0; });
}

/** Sessions may legitimately be a single blank entry (clients with no AM/PM). */
function sessionList_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return [''];
  var list = splitList_(s);
  return list.length ? list : [''];
}

/** Accepts a full Drive URL or a bare folder ID. */
function folderId_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  var m = s.match(/\/(?:folders|d)\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  return s.replace(/[^A-Za-z0-9_-]/g, '');
}

/*═══════════════════════ CONFIG VALIDATION ════════════════════════════*/

function validateConfig() {
  CONFIG = null;
  var cfg = loadConfig_();
  var problems = [], notes = [];

  if (!cfg.ALERT_EMAILS.length) problems.push('SETTINGS: no Alert Emails set.');
  if (!cfg.AE_YEAR_FOLDERS.length) notes.push('SETTINGS: no Auto Estate year folder — driver photos will not be scanned.');
  if (!Object.keys(cfg.PUBLIC_HOLIDAYS).length) notes.push('HOLIDAYS tab is empty.');

  var clientKeys = Object.keys(cfg.CLIENTS);
  if (!clientKeys.length) problems.push('No active clients.');

  clientKeys.forEach(function (key) {
    var c = cfg.CLIENTS[key];
    var outlets = Object.keys(c.outlets);
    if (!c.items.length) problems.push(key + ': no items on the ITEMS tab.');
    if (!outlets.length) problems.push(key + ': no active outlets.');
    if (!c.rootFolderId) problems.push(key + ': DAILY TRACKER Folder is blank.');
    else if (!folderReadable_(c.rootFolderId)) problems.push(key + ': DAILY TRACKER folder not reachable.');
    if (!c.schedule.days.length) problems.push(key + ': Delivery Days is blank.');
    if (c.type === 'A' && !c.aeFolderNames.length)
      problems.push(key + ': Type A but no Auto Estate Folder Names — driver copies will never be found.');

    outlets.forEach(function (code) {
      var o = c.outlets[code];
      if (!o.factoryFolderId) problems.push(key + '/' + code + ': Factory DO Folder is blank.');
      else if (!folderReadable_(o.factoryFolderId))
        problems.push(key + '/' + code + ': factory folder not reachable.');
      (o.items || []).forEach(function (it) {
        if (c.items.indexOf(it) === -1)
          problems.push(key + '/' + code + ': override item "' + it + '" is not in the client ITEMS list.');
      });
    });

    Object.keys(c.synonyms).forEach(function (w) {
      if (c.items.indexOf(c.synonyms[w]) === -1)
        problems.push(key + ': synonym "' + w + '" maps to "' + c.synonyms[w] + '", which is not an item.');
    });

    if (!PropertiesService.getScriptProperties()
           .getProperty('tracker_' + key + '_' + monthKey_(new Date()).replace(' ', '')))
      notes.push(key + ': no book for ' + monthKey_(new Date()) + ' yet — it will be made on the next run.');
  });

  // Two clients sharing an Auto Estate folder must not claim the same outlet code
  var claims = {};
  clientKeys.forEach(function (key) {
    var c = cfg.CLIENTS[key];
    if (c.type !== 'A') return;
    c.aeFolderNames.forEach(function (ae) {
      Object.keys(c.outlets).forEach(function (code) {
        allTokens_(c, code).forEach(function (tok) {
          var k = normCode_(ae) + '|' + tok;
          if (claims[k] && claims[k] !== key)
            problems.push('Auto Estate folder "' + ae + '": both ' + claims[k] + ' and ' + key +
                          ' claim outlet token "' + tok + '".');
          claims[k] = key;
        });
      });
    });
  });

  Logger.log('=== CONFIG CHECK ===');
  Logger.log(clientKeys.length + ' active clients, ' +
    clientKeys.reduce(function (n, k) { return n + Object.keys(cfg.CLIENTS[k].outlets).length; }, 0) +
    ' active outlets, ' + Object.keys(cfg.PUBLIC_HOLIDAYS).length + ' holidays.');
  if (problems.length) { Logger.log('\nPROBLEMS (' + problems.length + '):'); problems.forEach(function (p) { Logger.log('  ✗ ' + p); }); }
  if (notes.length) { Logger.log('\nNOTES (' + notes.length + '):'); notes.forEach(function (n) { Logger.log('  · ' + n); }); }
  if (!problems.length) Logger.log('\nNo blocking problems. Safe to run dryRun().');
  return problems;
}

function folderReadable_(id) {
  try { DriveApp.getFolderById(id); return true; } catch (e) { return false; }
}

function allTokens_(client, outletCode) {
  return [outletCode].concat((client.outlets[outletCode] || {}).aliases || [])
    .map(normCode_).filter(function (t) { return t; });
}

/*══════════════════════ DISCOVERY — NEW FOLDERS ═══════════════════════*/

/**
 * Finds client and outlet folders in Drive that aren't in the control sheet
 * yet, and appends them with Active = NO for you to fill in.
 * Nothing is switched on automatically.
 */
function discover() {
  var cfg = loadConfig_();
  var ss = controlSs_();
  var addedClients = [], addedOutlets = [];

  // folders that are plumbing, not outlets
  var IGNORE = /^(FACTORY DO|DO\s|DRIVER DO ARCHIVE|internal|pick up|ss$|DO OCR|DAILY TRACKER -)/i;

  // ── new clients: "DAILY TRACKER <NAME>" folders not yet listed ──
  var known = {};
  rowsOf_(ss, 'CLIENTS').forEach(function (r) { if (r[5]) known[folderId_(r[5])] = true; });

  try {
    var rootIt = DriveApp.getFolderById(FACTORY_ROOT_DRIVE_ID).getFolders();
    while (rootIt.hasNext()) {
      var f = rootIt.next();
      if (!/^DAILY TRACKER/i.test(f.getName())) continue;
      if (known[f.getId()]) continue;
      var key = normCode_(f.getName().replace(/^DAILY TRACKER/i, '')) || 'NEWCLIENT';
      addedClients.push(['NO', key, f.getName().replace(/^DAILY TRACKER\s*/i, '').trim(),
        '', '', f.getId(), '', 'NO', 'Mon, Tue, Wed, Thu, Fri, Sat, Sun', 'AM', '']);
    }
  } catch (e) { Logger.log('Could not scan the factory root: ' + e.message); }

  // ── new outlets under each active client ──
  var knownOutlets = {};
  rowsOf_(ss, 'OUTLETS').forEach(function (r) {
    if (r[1] && r[2]) knownOutlets[String(r[1]).trim() + '|' + normCode_(r[2])] = true;
    if (r[4]) knownOutlets['FOLDER|' + folderId_(r[4])] = true;
  });

  Object.keys(cfg.CLIENTS).forEach(function (key) {
    var c = cfg.CLIENTS[key];
    if (!c.rootFolderId) return;
    var it;
    try { it = DriveApp.getFolderById(c.rootFolderId).getFolders(); }
    catch (e) { return; }
    while (it.hasNext()) {
      var f = it.next();
      var name = f.getName().trim();
      if (IGNORE.test(name)) continue;
      if (knownOutlets['FOLDER|' + f.getId()]) continue;
      if (knownOutlets[key + '|' + normCode_(name)]) continue;
      addedOutlets.push(['NO', key, normCode_(name), name, f.getId(),
                         '', '', '', '', 'NO', '', 'BT Min Charge, PH Charge']);
    }
  });

  if (addedClients.length) appendRows_(ss.getSheetByName('CLIENTS'), addedClients);
  if (addedOutlets.length) appendRows_(ss.getSheetByName('OUTLETS'), addedOutlets);

  var msg = 'discover(): ' + addedClients.length + ' new client folder(s), ' +
            addedOutlets.length + ' new outlet folder(s).';
  Logger.log(msg);
  addedClients.forEach(function (r) { Logger.log('  NEW CLIENT  ' + r[2]); });
  addedOutlets.forEach(function (r) { Logger.log('  NEW OUTLET  ' + r[1] + ' / ' + r[3]); });
  if (addedClients.length || addedOutlets.length) {
    Logger.log('\nAll added with Active = NO. Fill in type, items, days and sessions, then set Active = YES.');
    notify_('New DO folders found — ' + (addedClients.length + addedOutlets.length),
      msg + '\n\n' +
      addedClients.map(function (r) { return 'CLIENT: ' + r[2]; }).join('\n') + '\n' +
      addedOutlets.map(function (r) { return 'OUTLET: ' + r[1] + ' / ' + r[3]; }).join('\n') +
      '\n\nThey are switched off in the control sheet until you complete them:\n' + ss.getUrl());
  }
}

function appendRows_(sheet, rows) {
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

/*═════════════════════ SETUP / ENTRY POINTS ═══════════════════════════*/

function setupProperties() {
  var KEY = 'PASTE_YOUR_GEMINI_API_KEY_HERE';
  if (KEY.indexOf('PASTE') > -1) throw new Error('Put your API key in setupProperties() first.');
  PropertiesService.getScriptProperties().setProperty('GEMINI_API_KEY', KEY);
  Logger.log('API key stored. Now clear it out of the source and save.');
}

function listModels() {
  var resp = UrlFetchApp.fetch(
    'https://generativelanguage.googleapis.com/v1beta/models?key=' + apiKey_(),
    { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200)
    throw new Error('HTTP ' + resp.getResponseCode() + ': ' + resp.getContentText().slice(0, 500));
  (JSON.parse(resp.getContentText()).models || []).forEach(function (m) {
    if ((m.supportedGenerationMethods || []).indexOf('generateContent') > -1)
      Logger.log(m.name.replace('models/', '') + '   —   ' + (m.displayName || ''));
  });
  Logger.log('\nPut the one you want into the control sheet, SETTINGS → Gemini Model.');
}

/**
 * Books are created on demand, one per client per month, the first time a
 * row is written. This just makes this month's up front so you can look at
 * the layout before any data lands.
 */
function setupTrackers() {
  var cfg = loadConfig_();
  var now = new Date();
  Object.keys(cfg.CLIENTS).forEach(function (key) {
    var c = cfg.CLIENTS[key];
    var ss = trackerSs_(c, key, now);
    Object.keys(c.outlets).forEach(function (code) { outletTab_(c, key, code, now); });
    refreshSummary_(ss, c);
    Logger.log(c.displayName + ' → ' + ss.getUrl());
  });
  Logger.log('');
  Logger.log('One book per client for ' + monthKey_(now) + ', one tab per outlet,');
  Logger.log('dates pre-filled from day one. Next month builds itself.');
}

  function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('runPipeline').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('checkYesterdayMissing').timeBased().atHour(12).everyDays(1)
    .inTimezone(loadConfig_().TIMEZONE).create();
  ScriptApp.newTrigger('sendDailyDigest').timeBased().atHour(18).everyDays(1)
    .inTimezone(loadConfig_().TIMEZONE).create();
  ScriptApp.newTrigger('discover').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(9).inTimezone(loadConfig_().TIMEZONE).create();
  ScriptApp.newTrigger('setupTrackers').timeBased().onMonthDay(1).atHour(2)
    .inTimezone(loadConfig_().TIMEZONE).create();
  Logger.log('Triggers installed: pipeline hourly · missing-check 12pm · digest 6pm · ' +
             'discover Mon 9am · month build 1st 2am.');
}

function dryRun() {
  DRY = true;
  try { runPipeline(); } finally { DRY = false; }
}
var DRY = false;

/*════════════════════════ MAIN PIPELINE ═══════════════════════════════*/

function runPipeline() {
  try { applyFromApp_(); } catch (e) { Logger.log('From app: ' + e.message); }
  var cfg = loadConfig_();
  var started = Date.now();
  var stats = { factory: 0, driver: 0, dupes: 0, skipped: 0, errors: 0 };
  CONSECUTIVE_FAILS = 0;
  /* Auto Estate FIRST, on a reserved slice of the budget. With a big factory
     backlog the driver scan used to be starved out completely and the signed
     copies were never archived. It now gets its share whatever else is queued. */
  var driverDeadline = started - CONFIG.MAX_RUNTIME_MS + DRIVER_SHARE_MS;
    /* The driver scan must never take the factory scan down with it. One bad
     folder, or a bug in an error handler, is not a reason to stop billing. */
  try {
    scanAutoEstate_(stats, driverDeadline);
  } catch (e) {
    stats.errors++;
    Logger.log('Auto Estate scan failed, carrying on with the factory scan: ' + e.message);
    notify_('Auto Estate scan is failing', 'The driver-copy scan threw:\n\n' + e.message +
            '\n\nThe factory scan and the books still ran. Signed copies are not being ' +
            'archived until this is fixed.');
  }

  Object.keys(cfg.CLIENTS).forEach(function (clientKey) {
    if (outOfTime_(started)) return;
    var c = cfg.CLIENTS[clientKey];
    Object.keys(c.outlets).forEach(function (outletCode) {
      if (outOfTime_(started)) return;
      scanFactoryOutlet_(c, clientKey, outletCode, stats, started);
    });
  });

  try {
    var now = new Date();
    Object.keys(cfg.CLIENTS).forEach(function (k) {
      refreshSummary_(trackerSs_(cfg.CLIENTS[k], k, now), cfg.CLIENTS[k]);
    });
  } catch (e) { Logger.log('Summary refresh skipped: ' + e.message); }

  Logger.log('runPipeline: factory=' + stats.factory + ' driver=' + stats.driver +
             ' duplicates=' + stats.dupes + ' skipped=' + stats.skipped +
             ' errors=' + stats.errors +
             ' in ' + Math.round((Date.now() - started) / 1000) + 's');
}

function outOfTime_(started) { return (Date.now() - started) > CONFIG.MAX_RUNTIME_MS; }

/* How much of each run is held back for Auto Estate before the factory
   backlog is allowed to consume the rest. */
var DRIVER_SHARE_MS = 240 * 1000;

/*──────────────────────── FACTORY SCANNING ────────────────────────────*/

function scanFactoryOutlet_(client, clientKey, outletCode, stats, started) {
  var outlet = client.outlets[outletCode];
  if (!outlet.factoryFolderId) return;

  var root;
  try { root = DriveApp.getFolderById(outlet.factoryFolderId); }
  catch (e) { Logger.log('Cannot open factory folder for ' + clientKey + '/' + outletCode); return; }

  var wanted = recentMonthFolderNames_(2);
  var folders = [];
  var subs = root.getFolders();
  while (subs.hasNext()) {
    var f = subs.next();
    if (wanted.indexOf(f.getName().toUpperCase().trim()) > -1) folders.push(f);
  }
  folders.push(root);

  folders.forEach(function (folder) {
    if (outOfTime_(started)) return;
    var files = folder.getFiles();
    while (files.hasNext()) {
      if (outOfTime_(started)) return;
      var file = files.next();
      if (!isImage_(file)) continue;
      if (seenFile_(clientKey, file.getId())) continue;

      var meta = parseFactoryName_(file.getName(), client, outletCode);
            if (meta && beforeStart_(meta.date)) continue;      // closed period — leave it
      if (meta && CONFIG.ONLY_LAST_DAYS > 0) {
        var ageDays = (Date.now() - meta.date.getTime()) / 86400000;
        if (ageDays > CONFIG.ONLY_LAST_DAYS || ageDays < -2) continue;   // trial window
      }
      if (!meta) {
        markState_(clientKey, file.getId(), '', 'unparseable filename: ' + file.getName());
        stats.skipped++;
        continue;
      }
      if (DRY) {
        Logger.log('[DRY][FACTORY] ' + clientKey + '/' + outletCode + ' ' +
                   fmtDate_(meta.date) + ' ' + (meta.session || '-') + '  ' + file.getName());
        stats.factory++;
        continue;
      }
      try {
        var hash = contentHash_(file);
        if (seenHash_(clientKey, hash)) {
          markState_(clientKey, file.getId(), hash, 'duplicate upload — identical to a photo already read');
          stats.dupes++;
          continue;
        }
                if (OCR_DOWN) { stats.skipped++; continue; }   // Gemini refused — leave it queued
        processPhoto_(client, clientKey, outletCode, file, meta, 'FACTORY');
                CONSECUTIVE_FAILS = 0;          // a success clears the systemic count
        markState_(clientKey, file.getId(), hash, 'ok');
        stats.factory++;
      } catch (e) {
        markState_(clientKey, file.getId(), '', errNote_(e));
        stats.errors++;
        var n = attemptsSoFar_(clientKey, file.getId());
        noteOnly_('Pipeline error — ' + client.displayName + ' ' + outletCode,
                file.getName() + '\n' + e.message + '\n' + file.getUrl() +
                '\n\nAttempt ' + n + ' of ' + MAX_ATTEMPTS + '. ' +
                (n >= MAX_ATTEMPTS ? 'GIVING UP — this photo will not be retried. Key it by hand.'
                                   : 'It will try again on the next hourly run.'));
      }
    }
  });
}

/**
 * FITNESSFIRST-WG_260826AM_FACTORY-000628.jpg
 * COLIWOOAS-AS_260826_FACTORY-232544.jpg      (no session)
 * EVOLVE-EVOLVER_260826_FACTORY-002955.jpg    (alias token)
 */
function parseFactoryName_(name, client, outletCode) {
  var m = String(name).match(/^([A-Z0-9]+)-([A-Z0-9]+)_(\d{6})[_\s-]?(AM|PM|3RD)?[_\s-]*FACTORY-(\d+)/i);
  if (!m) {
    var f = String(name).match(/_(\d{6})[_\s-]?(AM|PM|3RD)?[_.\s-]/i);
    if (!f) return null;
    return { date: ddmmyy_(f[1]), session: normaliseSession_(f[2], client, outletCode) };
  }
  if (!outletMatches_(client, outletCode, m[2])) return null;
  return { date: ddmmyy_(m[3]), session: normaliseSession_(m[4], client, outletCode) };
}

function outletMatches_(client, outletCode, token) {
  return allTokens_(client, outletCode).indexOf(normCode_(token)) > -1;
}

function normCode_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

/*──────────────────────── DRIVER SCANNING ─────────────────────────────*/

function scanAutoEstate_(stats, started) {
  var wantDays = {};
  for (var i = 0; i < CONFIG.AE_LOOKBACK_DAYS; i++) {
    var d = new Date(); d.setDate(d.getDate() - i);
    wantDays[dayFolderKey_(d)] = d;
  }
  var wantMonths = recentMonthTokens_(2);

  CONFIG.AE_YEAR_FOLDERS.forEach(function (yearId) {
    if (outOfTime_(started)) return;
    var year;
    try { year = DriveApp.getFolderById(yearId); }
    catch (e) { Logger.log('Cannot open AE year folder ' + yearId); return; }

    var months = year.getFolders();
    while (months.hasNext()) {
      if (outOfTime_(started)) return;
      var mf = months.next();
      var mTok = monthToken_(mf.getName());
      if (!mTok || wantMonths.indexOf(mTok) === -1) continue;

     
           /* Auto Estate used to file by day — MONTH / DAY / CLIENT / files. From
         September 2026 they dropped the day level and put the client folders
         straight under the month. Handle both shapes: if a month has no day
         folders, treat the month itself as the container and take each DO's
         date off its filename, which carries it anyway. */
      var sawDayFolder = false;
      var subs = mf.getFolders();
      while (subs.hasNext()) {
        if (outOfTime_(started)) return;
        var df = subs.next();
        var key = dayFolderKeyFromName_(df.getName(), mTok);
        if (!key) continue;
        sawDayFolder = true;
        if (wantDays[key]) scanAeDayFolder_(df, wantDays[key], stats, started);
      }
      if (!sawDayFolder) scanAeDayFolder_(mf, null, stats, started);
     }
  });
}


function scanAeDayFolder_(dayFolder, dayDate, stats, started) {
  var clientFolders = dayFolder.getFolders();
  while (clientFolders.hasNext()) {
    if (outOfTime_(started)) return;
    var cf = clientFolders.next();
    var candidates = aeClientKeys_(cf.getName());
    if (!candidates.length) continue;

    scanAeFiles_(cf, candidates, dayDate, '', stats, started);
    var sessFolders = cf.getFolders();
    while (sessFolders.hasNext()) {
      if (outOfTime_(started)) return;
      var sf = sessFolders.next();
      scanAeFiles_(sf, candidates, dayDate, sf.getName(), stats, started);
    }
  }
}

function scanAeFiles_(folder, candidateKeys, dayDate, sessionHint, stats, started) {
  var files = folder.getFiles();

  while (files.hasNext()) {
    if (outOfTime_(started)) return;
    var file = files.next();
    if (!isImage_(file)) continue;
    var name = file.getName();

    if (/(^|[\s_-])col([\s_.\-]|$)/i.test(name)) { stats.skipped++; continue; }

    var owner = null, meta = null;
    for (var i = 0; i < candidateKeys.length && !owner; i++) {
      var m = parseDriverName_(name, CONFIG.CLIENTS[candidateKeys[i]], sessionHint, dayDate);
      if (m) { owner = candidateKeys[i]; meta = m; }
    }
    if (!owner) { stats.skipped++; continue; }
        if (beforeStart_(meta.date)) continue;                // closed period — leave it
    if (seenFile_(owner, file.getId())) continue;

    var client = CONFIG.CLIENTS[owner];
    if (DRY) {
      Logger.log('[DRY][DRIVER] ' + owner + '/' + meta.outletCode + ' ' +
                 fmtDate_(meta.date) + ' ' + (meta.session || '-') +
                 (meta.variant ? ' variant=' + meta.variant : '') + '  ' + name);
      stats.driver++;
      continue;
    }
    try {
      var hash = contentHash_(file);
      if (seenHash_(owner, hash)) {
        markState_(owner, file.getId(), hash, 'duplicate upload');
        stats.dupes++;
        continue;
      }
            if (OCR_DOWN) { stats.skipped++; continue; }     // Gemini refused — leave it queued
      processPhoto_(client, owner, meta.outletCode, file, meta, 'DRIVER');
              CONSECUTIVE_FAILS = 0;          // a success clears the systemic count
      markState_(owner, file.getId(), hash, 'ok');
      stats.driver++;
    } catch (e) {
      markState_(owner, file.getId(), '', errNote_(e));
      stats.errors++;
      var na = attemptsSoFar_(owner, file.getId());
      noteOnly_('Pipeline error (driver) — ' + client.displayName,
              name + '\n' + e.message + '\n' + file.getUrl() +
              '\n\nThe signed copy IS already archived in your Drive — only the reading failed.' +
              '\nAttempt ' + na + ' of ' + MAX_ATTEMPTS + '. ' +
              (na >= MAX_ATTEMPTS ? 'GIVING UP — key this one by hand.'
                                  : 'It will try again on the next hourly run.'));
    }
  }
}

function parseDriverName_(name, client, sessionHint, dayDate) {
  var base = String(name).replace(/\.[a-z]+$/i, '');
  var m = base.match(/^([A-Za-z0-9]+)[_\s]+(\d{6})(AM|PM|3RD)?[_\s]*(.*)$/i);
  if (m) {
    var code = resolveAeOutlet_(client, m[1]);
    if (!code) return null;
    return { outletCode: code, date: ddmmyy_(m[2]),
             session: normaliseSession_(m[3] || sessionHint, client, code),
             variant: (m[4] || '').trim() };
  }
  var m2 = base.match(/^([A-Za-z0-9]+)/);
  if (!m2 || !dayDate) return null;
  var code2 = resolveAeOutlet_(client, m2[1]);
  if (!code2) return null;
  return { outletCode: code2, date: dayDate,
           session: normaliseSession_(sessionHint, client, code2), variant: '' };
}

function resolveAeOutlet_(client, token) {
  var found = null;
  Object.keys(client.outlets).forEach(function (code) {
    if (!found && outletMatches_(client, code, token)) found = code;
  });
  return found;
}

function aeClientKeys_(folderName) {
  var n = normCode_(folderName);
  var hits = [];
  Object.keys(CONFIG.CLIENTS).forEach(function (key) {
    var c = CONFIG.CLIENTS[key];
    if (c.type !== 'A') return;
    c.aeFolderNames.forEach(function (alias) {
      if (normCode_(alias) === n && hits.indexOf(key) === -1) hits.push(key);
    });
  });
  return hits;
}

/*═══════════════════════ PER-PHOTO PROCESSING ═════════════════════════*/
/*
 * A form read as collection-only is not written as a delivery — but it must
 * not vanish either. It used to return and be marked "ok": no row, no error,
 * nothing to find. Now it leaves a REVIEW row carrying the photo link, and
 * never touches any quantities, so a wrong judgement is visible instead of
 * silent.
 */
function noteCollectionOnly_(client, clientKey, outletCode, file, meta, r) {
  try {
    var tab = outletTab_(client, clientKey, outletCode, meta.date);
    var c   = cols_(client, outletCode);
    var idx = findOrInsertRow_(tab, client, outletCode, meta.date, meta.session || '');
    var have = readRow_(tab, client, outletCode, idx);
    var note = 'Read as COLLECTION ONLY (no delivery quantities) — nothing billed ' +
               'from this photo. Check it: ' + file.getUrl();
    var old = String(tab.getRange(idx, c.detail).getValue() || '');
    tab.getRange(idx, c.detail).setValue(old ? old + '; ' + note : note);
    if (!have.status) tab.getRange(idx, c.status).setValue('REVIEW');
  } catch (e) {
    noteOnly_('Collection-only photo could not be logged — ' +
              client.displayName + ' ' + outletCode,
              file.getName() + '\n' + e.message + '\n' + file.getUrl());
  }
}
function processPhoto_(client, clientKey, outletCode, file, meta, source) {
  var workFile = file;
  if (source === 'DRIVER') workFile = archiveDriverPhoto_(file, client, outletCode, meta);

  var r = extractDO_(workFile, client, outletItems_(client, outletCode));

  var flags = (r.flags || []).slice();

  /* THE DATE WRITTEN ON THE FORM IS THE DELIVERY DATE.
     The filename is stamped when staff upload, so a 10pm upload on the 28th
     for the 29th's delivery would otherwise be filed a day early. The form's
     YEAR is unreliable (it is routinely read as 24 instead of 26), so take
     day and month from the form and the year from the filename. Only a gap
     of more than a few days is worth flagging — that is a real error, not
     the normal overnight case. */
  var ocrDate = parseLooseDate_(r.date);
  if (ocrDate) {
    var corrected = new Date(meta.date.getFullYear(), ocrDate.getMonth(), ocrDate.getDate());
    var gapDays = Math.abs(corrected - meta.date) / 86400000;
    if (gapDays > 180) {                       // month/year rolled over
      corrected = new Date(meta.date.getFullYear() + (corrected > meta.date ? -1 : 1),
                           ocrDate.getMonth(), ocrDate.getDate());
      gapDays = Math.abs(corrected - meta.date) / 86400000;
    }
    if (gapDays <= 3) {
      meta.date = corrected;                   // trust the paper
    } else {
      flags.push('date_mismatch(form says ' + fmtDate_(corrected) +
                 ', file says ' + fmtDate_(meta.date) + ')');
    }
  } else {
    /* No readable date on the paper leaves only the filename, which is the
       upload stamp — right after midnight, a day early before it. Never let
       that reach an invoice unseen. */
    flags.push('date_unreadable(filed as ' + fmtDate_(meta.date) +
               ' from the filename — check the photo)');
  }
    /* The date on the form wins, and it may pull a photo back into August.
     If it does, stop here — nothing is written and no row is touched. */
  if (beforeStart_(meta.date)) return;
  if (meta.variant) flags.push('filename_variant(' + meta.variant + ')');
  r.flags = flags;

  if (flags.join(' ').indexOf('collection_only') > -1) {
    noteCollectionOnly_(client, clientKey, outletCode, workFile, meta, r);
    return;
  }

    /* The DO number goes in the description, not the name — the name stays as
     Auto Estate saved it. Drive full-text search covers descriptions, so
     searching 040038 still finds this photo. */
  if (source === 'DRIVER' && r.do_number) {
    try {
      var desc = String(workFile.getDescription() || '');
      var mark = 'DO ' + padDo_(r.do_number);
      if (desc.indexOf(mark) === -1)
        workFile.setDescription(desc + (desc ? ' ' : '') + mark + '.');
    } catch (e) { /* non-fatal */ }
  }

  if (client.type === 'B') writeTypeB_(client, clientKey, outletCode, workFile, r, meta);
  else mergeTypeA_(client, clientKey, outletCode, workFile, r, meta, source);
}

/**
 * Copies Auto Estate's signed DO into OUR Drive BEFORE anything is read.
 * Lands in:  <client DAILY TRACKER folder>/DRIVER DO ARCHIVE/<OUTLET>/DO MMM YYYY/
 * The provisional name is keyed on the source file, so if a later stage fails
 * and the photo is retried next hour we reuse that copy instead of making a
 * second one. Renamed to include the DO number once the read succeeds.
 */
function archiveDriverPhoto_(file, client, outletCode, meta) {
  var base = getOrCreateSub_(DriveApp.getFolderById(client.rootFolderId), 'DRIVER DO ARCHIVE');
  var monthFolder = getOrCreateSub_(getOrCreateSub_(base, outletCode),
    'DO ' + Utilities.formatDate(meta.date, CONFIG.TIMEZONE, 'MMM yyyy').toUpperCase());

  /* KEEP AUTO ESTATE'S OWN FILENAME, EXACTLY.
     It is the authoritative record of outlet, date and session — a machine
     wrote it, or a person deliberately filed the photo in a dated folder.
     Renaming it has twice put a photo under a date that the handwriting on
     the slip invented. The copy is never renamed again after this. */
  var wanted = file.getName();
  var tag = 'Source file id ' + file.getId();

  /* A name can legitimately repeat — a top up on a day that already had a
     delivery arrives as a second Auto Estate file with the same stem. So
     identity is the SOURCE FILE ID, recorded in the description below, never
     the name. Returning a same-named copy of a DIFFERENT photo would hang
     one reading on another photo's URL. */
  var it = monthFolder.getFilesByName(wanted);
  var taken = 0;
  while (it.hasNext()) {
    var f = it.next();
    taken++;
    var d = '';
    try { d = String(f.getDescription() || ''); } catch (e) {}
    if (d.indexOf(tag) > -1) return f;            // already archived, same source
  }

  var name = wanted;
  if (taken) {                                     // same name, different photo
    var dot = wanted.lastIndexOf('.');
    var stem = dot > 0 ? wanted.slice(0, dot) : wanted;
    var ext  = dot > 0 ? wanted.slice(dot)    : '';
    name = stem + '_' + String(file.getId()).slice(-6) + ext;
  }

  var copy = file.makeCopy(name, monthFolder);

  /* Everything the filename used to carry goes here instead. Drive's search
     indexes descriptions, so searching a DO number still finds the photo. */
  try {
    copy.setDescription('Auto Estate signed copy, archived ' +
      Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'd MMM yy HH:mm') +
      '. ' + tag + ', original name "' + wanted + '".' +
      ' Filed as ' + outletCode + ' ' +
      Utilities.formatDate(meta.date, CONFIG.TIMEZONE, 'ddMMyy') +
      ' ' + (meta.session || '-') + '.');
  } catch (e) { /* description is a nicety, not a requirement */ }
  return copy;
}

/*═════════════════════════ OCR EXTRACTION ═════════════════════════════*/
/*
 * Gemini 3.x dropped thinking_budget for thinking_level, and thinking tokens
 * bill at the OUTPUT rate ($7.50/M) — which is where almost all of the OCR
 * spend has been going. temperature is ignored by 3.x and may start returning
 * HTTP 400, so it is no longer sent.
 */
function genConfig_() {
  var g = { response_mime_type: 'application/json' };
    if (CONFIG.THINKING_LEVEL)    g.thinkingConfig = { thinkingLevel: CONFIG.THINKING_LEVEL };
  return g;
}
function extractDO_(file, client, items) {
  var splitRule = client.splitQuantities
    ? '- A "+" in a quantity means one of TWO different things. Decide which by reading the\n' +
      '  item label on that same row:\n' +
      '  (a) SEPARATE SIZES. The label carries a handwritten size note that itself contains\n' +
      '      "+" — e.g. the printed row "Duvet Insert" annotated "(Q+S)", or "Bed Sheet (K+Q)".\n' +
      '      The quantity parts then map POSITIONALLY to those sizes: "2+1" against "(Q+S)"\n' +
      '      means 2 of the Q size and 1 of the S size.\n' +
      '      Return these as SEPARATE items, one per size, each using the full expected item\n' +
      '      name — so two entries: "Duvet Insert (Q)" value 2, and "Duvet Insert (S)" value 1.\n' +
      '      In raw put the written expression and which side it came from, e.g. "2+1 (Q side)".\n' +
      '      Add flag split_by_variant.\n' +
      '      NEVER add these together. They are different products at different prices.\n' +
      '  (b) PLAIN ARITHMETIC. No size note on the label — e.g. "Pillow Case" with "30+2".\n' +
      '      Return the TOTAL as value (32), keep "30+2" in raw, add flag arithmetic_summed.\n' +
      '  If the number of quantity parts does not match the number of sizes annotated, do not\n' +
      '  guess: return only what you are certain of and add flag unreadable_field.\n'
    : '- Arithmetic like "32+5" → value is the sum (37); add flag arithmetic_summed.\n';

  /* CLARINS-STYLE FORMS. The printed item rows are left blank and staff
     hand-write the label — "PICK UP", "DELIVERY" — in the Description column
     of a lower row, with the quantity in the column that belongs to it.
     Both columns count here: Clarins is billed on the PICK UP figure.
     Scoped by the ITEMS list, so no other client can be caught by it. */
  var bagMode = (client.items || []).length > 0 &&
                client.items.every(function (n) {
                  return /\b(bags?|pick[\s-]*up|collection|deliver\w*)\b/i.test(n);
                });

  var pickName = (client.items || []).filter(function (n) {
                   return /\b(pick[\s-]*up|collection)\b/i.test(n); })[0] || 'Pick Up';
  var delvName = (client.items || []).filter(function (n) {
                   return /\bdeliver/i.test(n); })[0] || 'Delivery';

  var columnRule = bagMode
    ? '- THIS FORM USES HANDWRITTEN ROW LABELS, not the printed item names.\n' +
      '  The printed rows (Bath towel, Hand towel, Face towel, T-Shirts, Shorts,\n' +
      '  Socks, Vests) are left deliberately blank. Staff hand-write the label in\n' +
      '  the Description column of a lower numbered row — typically "PICK UP" on\n' +
      '  one row and "DELIVERY" on the next — and put that row\'s quantity in the\n' +
      '  column it belongs to: the Pick Up Qty column for a PICK UP row, the\n' +
      '  Delivery Qty column for a DELIVERY row.\n' +
      '- READ BOTH QUANTITY COLUMNS on this form. For every row carrying a\n' +
      '  handwritten label, return one item: "name" is that handwritten label,\n' +
      '  "value" is the number on the same row taken from whichever of the two\n' +
      '  columns it physically sits in, and "row" is the printed row number.\n' +
      '- Expect "' + pickName + '" and "' + delvName + '". Return them under exactly\n' +
      '  those names even when the handwriting is upper case or abbreviated.\n' +
      '- Return NOTHING for a printed item row with no quantity against it.\n' +
      '- Do NOT flag collection_only. These labelled rows ARE the billable lines.\n'
    : '- Read the DELIVERY quantity column ONLY. Ignore any Pick Up / Collection Qty column.\n';

  var prompt =
    'You are reading a photo of a handwritten TINY LAUNDRIES Delivery Order form.\n' +
    'Return STRICT JSON ONLY (no markdown fences):\n' +
    '{ "do_number": "the printed/stamped Delivery Order No., digits as printed including leading zeros",\n' +
    '  "date": "DD-MM-YY exactly as written on the form",\n' +
    '  "session": "AM, PM, 3RD, or empty if not written",\n' +
    '  "client_name": "the Delivered To / customer name as written",\n' +
        '  "is_top_up": true or false — true ONLY if the words TOP UP, TOP-UP, NEW STOCK,\n' +
    '               ADDITIONAL or EXTRA are written on the form. A 2nd, 3rd or PM trip is a\n' +
    '               normal delivery, NOT a top up, even when the form says 3RD or 2ND TRIP,\n' +
      '  "items": [ { "name": "item name", "row": the printed row number it sits on,\n' +
    '               "raw": "exactly as handwritten e.g. 30+2",\n' +
    '               "value": 32, "confidence": 0.0-1.0 } ],\n' +
    '  "overall_confidence": 0.0-1.0,\n' +
    '  "flags": ["any of: arithmetic_summed, split_by_variant, correction_visible,' +
        ' multiple_slips_in_photo, unreadable_field, collection_only, no_signature,' +
    ' row_alignment_doubt"] }\n' +
    'RULES:\n' +
        '- ORIENTATION FIRST. The photo may be rotated 90, 180 or 270 degrees, or badly\n' +
    '  skewed. Before reading anything, work out which way is up by finding the printed\n' +
    '  heading "Delivery Order" and the words "Description" and "Quantity ( Pcs )". Read\n' +
    '  the form in that orientation. Do NOT read it as loose columns of text.\n' +
    '- ALIGNMENT SECOND. Item names are PRINTED, one per numbered row, and each quantity\n' +
    '  is handwritten inside a bordered cell. Match each number to the printed row whose\n' +
    '  CELL it physically sits inside — follow the ruled box, not the reading order.\n' +
    '- Rows are routinely left blank, including the last one. LEAVE THEM BLANK. Never\n' +
    '  close a gap by shifting a number up, and never push the last number down to fill\n' +
    '  the bottom row. One row out bills the wrong product at the wrong price.\n' +
    '- If the borders are too skewed or blurred to tell which cell a number is in, give\n' +
    '  that item confidence 0.4 and add flag row_alignment_doubt. Do not guess.\n' +
    '- Report "row" for every item: the printed number to the left of its label.\n' +
    columnRule +
    splitRule +
    '- Ignore handwritten stain/remark lines squeezed into blank bottom rows — they repeat\n' +
    '  quantities already counted above.\n' +
       (bagMode ? '' :
    '- If the form records only bag or collection counts with no item quantities, flag collection_only.\n') +
    '- If the customer signature box is empty, flag no_signature.\n' +
    '- Expected items for this outlet: ' + items.join('; ') + '\n' +
    '- Omit any item with no quantity written. Do not invent items.\n' +
    '- Be conservative with confidence. If a digit is ambiguous, say so in confidence.';

  var body = {
    contents: [{ parts: [
      { text: prompt },
      { inline_data: { mime_type: file.getMimeType(),
                       data: Utilities.base64Encode(file.getBlob().getBytes()) } }
    ]}],
       generationConfig: genConfig_()
  };

  var resp = fetchWithRetry_(
    'https://generativelanguage.googleapis.com/v1beta/models/' + CONFIG.GEMINI_MODEL +
    ':generateContent?key=' + apiKey_(),
    { method: 'post', contentType: 'application/json',
      payload: JSON.stringify(body), muteHttpExceptions: true });

  var parsed = JSON.parse(resp.getContentText());
  if (!parsed.candidates || !parsed.candidates.length)
    throw new Error('Gemini returned no candidates: ' + resp.getContentText().slice(0, 300));
  var text = parsed.candidates[0].content.parts[0].text;
  try { return JSON.parse(text); }
  catch (e) { throw new Error('Gemini returned non-JSON: ' + String(text).slice(0, 300)); }
}

function fetchWithRetry_(url, params) {
  var delay = 2000, lastCode = 0, lastBody = '';
  for (var attempt = 0; attempt < 4; attempt++) {
    var resp = UrlFetchApp.fetch(url, params);
    var code = resp.getResponseCode();
    if (code === 200) return resp;
    lastCode = code;
    lastBody = resp.getContentText().slice(0, 200);
    if (code === 429 || code >= 500) { Utilities.sleep(delay); delay *= 2; continue; }
    throw new Error('Gemini HTTP ' + code + ': ' + lastBody);
  }
  throw new Error('Gemini gave up after 4 tries — last was HTTP ' + lastCode +
                  (lastCode === 429 ? ' (QUOTA / RATE LIMIT)' : ' (SERVER BUSY)') +
                  ': ' + lastBody);
}

function apiKey_() {
  var k = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!k) throw new Error('GEMINI_API_KEY not set — run setupProperties() first.');
  return k;
}

/*════════════ LAUNDRYTRACK PRO — the third source for Type B ══════════*/
/*
 * Type B clients have no driver's signed copy, but staff also key the count
 * into LaundryTrack Pro, which drops one Google Sheet per delivery date into
 * a folder — "28th August 2026". Two shapes, both handled:
 *
 *   Imperial   outlets across the top (TCL SPD YDX MBS AS), items down the
 *              side (TC_240, NAPKINS, CHEF_TOP …). Cells may read
 *              "4 (Gray 2+Black 2)" — the leading number is the count.
 *   Coliwoo    one outlet column, items as _Clean / _Stain / _Total_Pcs
 *              triplets. Only _Total_Pcs is billable.
 *
 * Row labels are matched to billing columns through the same SYNONYMS tab
 * the OCR uses. Where several labels map to one column (SHIRT and BLOUSE
 * both mean Blouse/Shirt) the values are added together.
 */

/*═════════════════ LAUNDRYTRACK PRO — THIRD SOURCE ════════════════════
 *
 * The file NAME is not the delivery date, and the two clients disagree
 * about what it means:
 *
 *   Imperial  "22nd August 2026"   keyed 22/08 22:16   →  23 Aug delivery
 *   Coliwoo   "24th August 2026"   keyed 24/08 00:16   →  24 Aug delivery
 *
 * What is consistent is the Last_Updated stamp inside the outlet's own
 * column. Staff key in at night whatever is ready for export, and it goes
 * out on the next morning's van. So: push the stamp forward six hours and
 * read off the date. An entry made at 22:16 lands on the following day; one
 * made at 00:16 stays where it is.
 *
 * We open the file named for the delivery day AND the one named for the day
 * before, and use whichever column's stamp actually resolves to this DO's
 * date. If neither does, there is no LaundryTrack entry for this delivery
 * and no comparison is made — better silent than a false MISMATCH.
 *═════════════════════════════════════════════════════════════════════*/

var _ltCache = {};

/* Anything keyed from 18:00 onwards belongs to the next day's delivery. */
var LT_NIGHT_SHIFT_HOURS = 6;

/** "28th August 2026" */
function ordinalDate_(d) {
  var day = d.getDate();
  var suffix = (day % 10 === 1 && day !== 11) ? 'st'
             : (day % 10 === 2 && day !== 12) ? 'nd'
             : (day % 10 === 3 && day !== 13) ? 'rd' : 'th';
  return day + suffix + ' ' + Utilities.formatDate(d, CONFIG.TIMEZONE, 'MMMM yyyy');
}

/** "22/08/2026 22:16" → a Date. Handles a real Date cell too. */
function ltParseStamp_(v) {
  if (v instanceof Date) return new Date(v.getTime());
  var m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\D+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]),
                  Number(m[4]), Number(m[5]));
}

/** Which delivery this keying session was for. */
function ltDeliveryDate_(stamp) {
  var d = ltParseStamp_(stamp);
  if (!d) return null;
  d.setHours(d.getHours() + LT_NIGHT_SHIFT_HOURS);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Opens the LaundryTrack file literally named for this day, or null. */
function ltFileNamed_(client, d) {
  if (!client.laundrytrackFolderId) return null;
  var key = client.laundrytrackFolderId + '|' + fmtDate_(d);
  if (_ltCache[key] !== undefined) return _ltCache[key];
  var found = null;
  try {
    var it = DriveApp.getFolderById(client.laundrytrackFolderId)
                     .getFilesByName(ordinalDate_(d));
    if (it.hasNext()) found = SpreadsheetApp.openById(it.next().getId());
  } catch (e) { found = null; }
  _ltCache[key] = found;
  return found;
}

/** "4 (Gray 2+Black 2)" → 4 · blank → null · 0 → 0 */
function ltNumber_(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  var m = String(v).match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/* Rows that are totals, notes or audit trail rather than a billable item. */
var LT_SKIP = /^(TC_Total|TC_Summary|Item|General_Remarks|Last_Updated|Updated_By)$|^(GRAND_TOTAL|Stained|Total)/i;

/**
 * Reads one outlet's column out of one LaundryTrack sheet.
 * Returns null when the outlet has no column here.
 */
function ltReadColumn_(ss, client, outletCode) {
  var sh = ss.getSheets()[0];
  if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() < 2) return null;

  var data = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  var header = data[0];
  var col = -1;
  for (var i = 1; i < header.length; i++)
    if (normCode_(header[i]) === normCode_(outletCode)) { col = i; break; }
  if (col === -1) return null;               // this outlet isn't on the sheet

  var qty = client.items.map(function () { return null; });
  var unknown = [];
  var delivers = '';

  for (var r = 1; r < data.length; r++) {
    var label = String(data[r][0] || '').trim();

    if (/^Last_Updated$/i.test(label)) {
      var dd = ltDeliveryDate_(data[r][col]);
      if (dd) delivers = fmtDate_(dd);
      continue;
    }
    if (!label || LT_SKIP.test(label)) continue;
    if (/_(clean|stain|bag)$/i.test(label)) continue;      // only the totals bill

    var name = label.replace(/_Total_Pcs$/i, '');
    var val = ltNumber_(data[r][col]);
    if (val === null) continue;

    var hit = -1;
    for (var k = 0; k < client.items.length; k++)
      if (matchItem_(name, client.items[k], client)) { hit = k; break; }

    if (hit === -1) { if (val > 0) unknown.push(name + ' = ' + val); continue; }
    qty[hit] = (qty[hit] === null ? 0 : qty[hit]) + val;    // many-to-one adds up
  }
  return { qty: qty, unknown: unknown, url: ss.getUrl(), delivers: delivers };
}

/**
 * What LaundryTrack Pro holds for this outlet's delivery on this date,
 * aligned to the client's billing columns. null when there is no entry
 * whose keying session resolves to this delivery day.
 */
/**
 * The LaundryTrack column for this outlet's delivery on this date.
 *
 * The sheet's FILE NAME is only a hint — the app names it for whenever it
 * rolled over, so one outlet's delivery can sit in the file named for the
 * day before or the day after. Each outlet column carries its own
 * Last_Updated, and that is the authority. So: open the files around the
 * date, and take the first column whose own delivery date matches.
 */
function laundrytrackLookup_(client, outletCode, d) {
  if (!client.laundrytrackFolderId)
    return { qty: null, why: 'no LaundryTrack folder set for this client' };

  var want = fmtDate_(d);
  var offsets = [0, 1, -1, 2, -2];      // likeliest first, so the normal case is one open
  var sawFile = false, sawColumn = false, sawDates = [];

  for (var i = 0; i < offsets.length; i++) {
    var cand = new Date(d.getTime());
    cand.setDate(cand.getDate() + offsets[i]);

    var ss = ltFileNamed_(client, cand);
    if (!ss) continue;
    sawFile = true;

    var got = ltReadColumn_(ss, client, outletCode);
    if (!got) continue;                 // this outlet has no column on that sheet
    sawColumn = true;

    if (got.delivers === want) return { qty: got, why: '' };
    if (got.delivers && sawDates.indexOf(got.delivers) === -1) sawDates.push(got.delivers);
  }

  if (!sawFile)
    return { qty: null, why: 'no LaundryTrack sheet within 2 days of ' + want };
  if (!sawColumn)
    return { qty: null, why: 'LaundryTrack sheets found, but no "' + outletCode + '" column on any of them' };
  return { qty: null, why: 'LaundryTrack has "' + outletCode + '" dated ' +
                           sawDates.join(' / ') + ', not ' + want };
}

/** Kept for any other caller: the column itself, or null. */
function laundrytrackQty_(client, outletCode, d) {
  return laundrytrackLookup_(client, outletCode, d).qty;
}

/*═════════════════════════ TYPE B WRITE ═══════════════════════════════*/

function writeTypeB_(client, clientKey, outletCode, file, r, meta) {
  var tab = outletTab_(client, clientKey, outletCode, meta.date);
  var qty = mapQuantities_(r, client, outletCode);
  var doNo = padDo_(r.do_number);
  var rowIdx = findOrInsertRow_(tab, client, outletCode, meta.date, meta.session);
  var existing = readRow_(tab, client, outletCode, rowIdx);

  if (existing.factoryPhoto && existing.factoryPhoto !== file.getUrl()) {
    flagDuplicate_(tab, client, outletCode, rowIdx, 'factory', file, doNo);
    notify_('Duplicate DO photo — ' + client.displayName + ' ' + outletCode,
      fmtDate_(meta.date) + ' already has a factory DO photo. A second, different ' +
      'one was uploaded.\n\nRow keeps the first reading (DO ' + (existing.doNo || '?') + ').\n' +
      'First:  ' + existing.factoryPhoto + '\nSecond: ' + file.getUrl() +
      '\n\nCheck which is right, fix the row, then set Status to RESOLVED.');
    return;
  }

    /* THIRD SOURCE: what staff keyed into LaundryTrack Pro that day. */
   var ltLook = crossCheckLookup_(client, clientKey, outletCode, meta.date);
  var lt = ltLook.qty;
  var ltDiffs = [];
    var ltTorn = '';          // machine-readable torn note, read back by LtReconcile
  if (lt) {
        var torn = mapTorn_(r, client, outletCode);
    var tornNote = [];
    for (var i = 0; i < client.items.length; i++) {
      if (lt.qty[i] === null) continue;          // LaundryTrack has no row for it
      var t = Number(torn[i] || 0);
      if (t) tornNote.push(client.items[i] + ' ' + t);
      // The DO bills torn; LaundryTrack counts Clean + Stain only. Compare
      // like with like, and keep billing the full DO figure.
      var a = Number(qty[i] || 0) - t;
      var b = Number(lt.qty[i] || 0);
      if (a !== b)
        ltDiffs.push(client.items[i] + ': DO ' + Number(qty[i] || 0) +
                     (t ? ' (incl ' + t + ' torn)' : '') +
                     ' vs ' + CHECK_SRC + ' '+ b);
    }
    if (tornNote.length) ltTorn = 'TORN: ' + tornNote.join('; ');
        ltDiffs = regroupDiffs_(ltDiffs, client, clientKey, qty, torn, lt);
    (lt.unknown || []).forEach(function (u) {
      ltDiffs.push(CHECK_SRC + ' has an item with no billing column: ' + u);
    });
  }

  var bad = assessQuality_(r, client, outletCode);
  var status = bad ? 'REVIEW' : ltDiffs.length ? 'MISMATCH' : 'OK';

  var detail = ltDiffs.length
    ? ltDiffs.join('; ') + ' — billing on the DO'
    : qualityDetail_(r, client, outletCode);
    // Always say so. The old version hid this whenever the row was already
  // REVIEW, which is how a dead folder went unnoticed for eleven days.
  if (!lt) detail = (detail ? detail + '; ' : '') + 'NO CROSS-CHECK — ' + ltLook.why;
    if (ltTorn) detail = (detail ? detail + '; ' : '') + ltTorn;

  writeRow_(tab, client, outletCode, rowIdx, {
    doNo: doNo, qty: qty, status: status,
    conf: r.overall_confidence, detail: detail,
    factoryPhoto: file.getUrl(), factoryJson: JSON.stringify(qty),
    driverPhoto: lt ? lt.url : '',
    driverJson: lt ? JSON.stringify(lt.qty) : ''
  });

  if (status === 'MISMATCH')
    notify_('🚨 MISMATCH — ' + client.displayName + ' ' + outletCode + ' ' + fmtDate_(meta.date),
      'The DO and the ' + CHECK_SRC + ' entry disagree. 24-HOUR DISPUTE WINDOW APPLIES.\n' +
      'The row bills on the DO.\n\n' + ltDiffs.join('\n') +
      '\n\nDO No.: ' + (doNo || '?') +
      '\nDO photo:      ' + file.getUrl() +
      '\nLaundryTrack:  ' + (lt ? lt.url : 'n/a') +
      '\nTracker: ' + tab.getParent().getUrl() +
      '\n\nSettle which count is right, correct the row, then set Status to RESOLVED.');
}

/*═════════════════════════ TYPE A MERGE ═══════════════════════════════*/
// Factory quantities ALWAYS bill. Driver differences are reported, never adopted.

function mergeTypeA_(client, clientKey, outletCode, file, r, meta, source) {
  var tab = outletTab_(client, clientKey, outletCode, meta.date);
  var qty = mapQuantities_(r, client, outletCode);
  var doNo = padDo_(r.do_number);

  var session = meta.session || '';
  var topUp = source === 'DRIVER' && r.is_top_up === true;
  // The 3rd trip's form is marked as an extra delivery, so the reader used to
  // call every 3rd-trip driver photo a top up and bill that trip twice. It is
  // only a top up if the trip's own row already has its driver photo, or the
  // DO number is a different one.
  if (topUp && !looksLikeTopUp_(tab, client, outletCode, meta.date, session, doNo, file)) topUp = false;
  if (topUp) session = ('TOP UP ' + session).trim();

  var rowIdx = findOrInsertRow_(tab, client, outletCode, meta.date, session);
  var existing = readRow_(tab, client, outletCode, rowIdx);

  if (topUp) {
    writeRow_(tab, client, outletCode, rowIdx, {
      doNo: doNo, qty: qty, status: 'TOP UP', conf: r.overall_confidence,
      detail: 'Driver-issued top up — billed as written. ' + qualityDetail_(r, client, outletCode),
      driverPhoto: file.getUrl(), driverJson: JSON.stringify(qty) });
    return;
  }

  var already = source === 'FACTORY' ? existing.factoryPhoto : existing.driverPhoto;
  if (already && already !== file.getUrl()) {
    flagDuplicate_(tab, client, outletCode, rowIdx, source.toLowerCase(), file, doNo);
    notify_('Duplicate DO photo — ' + client.displayName + ' ' + outletCode,
      fmtDate_(meta.date) + ' ' + session + ' already has a ' + source.toLowerCase() +
      ' DO photo. A second, different one arrived.\n\nRow keeps the first reading.\n' +
      'First:  ' + already + '\nSecond: ' + file.getUrl() +
      '\n\nCheck which is right, fix the row, then set Status to RESOLVED.');
    return;
  }

  var factoryQty = source === 'FACTORY' ? qty : existing.factoryQty;
  var driverQty  = source === 'DRIVER'  ? qty : existing.driverQty;

  var diffs = [];
  if (factoryQty && driverQty) {
    for (var i = 0; i < client.items.length; i++) {
      var a = Number(factoryQty[i] || 0), b = Number(driverQty[i] || 0);
      if (a !== b) diffs.push(client.items[i] + ': factory ' + a + ' vs driver ' + b);
    }
  }

  var haveBoth = !!(factoryQty && driverQty);
  var status = assessQuality_(r, client, outletCode) ? 'REVIEW'
             : !haveBoth ? (factoryQty ? 'PENDING-DRIVER' : 'PENDING-FACTORY')
             : diffs.length ? 'MISMATCH' : 'OK';

  var driverNo = source === 'DRIVER' ? doNo : existing.doNo;

  writeRow_(tab, client, outletCode, rowIdx, {
    doNo: driverNo, status: status, conf: r.overall_confidence,
    detail: diffs.length ? diffs.join('; ') + ' — billing on the factory figures'
                         : qualityDetail_(r, client, outletCode),
    factoryPhoto: source === 'FACTORY' ? file.getUrl() : '',
    driverPhoto:  source === 'DRIVER'  ? file.getUrl() : '',
    factoryJson:  factoryQty ? JSON.stringify(factoryQty) : '',
    driverJson:   driverQty  ? JSON.stringify(driverQty)  : '',
    qty: factoryQty || driverQty        // FACTORY IS THE SOURCE OF TRUTH
  });

  if (status === 'MISMATCH')
    notify_('🚨 MISMATCH — ' + client.displayName + ' ' + outletCode + ' ' +
            fmtDate_(meta.date) + ' ' + session,
      'Factory DO and driver DO disagree. 24-HOUR DISPUTE WINDOW APPLIES.\n' +
      'The row bills on the FACTORY figures.\n\n' + diffs.join('\n') +
      '\n\nDriver DO No.: ' + (driverNo || '?') +
      '\nTracker: ' + tab.getParent().getUrl() +
      '\n\nSettle with the outlet today, then set the row to RESOLVED.');
}

/** False when a "top up" driver photo is really the normal driver photo for
    its trip: the trip's row has no driver photo yet and the DO numbers agree. */
function looksLikeTopUp_(tab, client, outletCode, d, session, doNo, file) {
  if (!session) return true;
  var c = cols_(client, outletCode), last = tab.getLastRow();
  if (last < DATA_START) return true;
  var ds = fmtDate_(d);
  var data = tab.getRange(DATA_START, 1, last - DATA_START + 1, c.session).getValues();
  for (var i = 0; i < data.length; i++) {
    if (rowDateText_(data[i][c.date - 1]) !== ds || String(data[i][c.session - 1]) !== session) continue;
    var ex = readRow_(tab, client, outletCode, DATA_START + i);
    if (ex.driverPhoto && ex.driverPhoto !== file.getUrl()) return true;
    if (ex.doNo && doNo && ex.doNo !== doNo) return true;
    return false;
  }
  return true;
}

/*═══════════════════════ TRACKER SHEET I/O ════════════════════════════*/
/*
 * One BOOK per client per month:   DO OCR TRACKER — Fitness First — AUG 2026
 * One TAB per outlet inside it, laid out exactly like the Master
 * Consolidated Summary so the left-hand block pastes straight into billing:
 *
 *   r1  FITNESS FIRST                        (billing entity)
 *   r2  DAILY TRANSACTIONS FOR THE MONTH OF AUGUST 2026
 *   r3  Outlet | Westgate |  | WG
 *   r4                        <unit prices>
 *   r5  Date  |  |  | Item / Quantity        | BT Min Charge | PH Charge
 *   r6           |  |  | DO number | Bath Towel | ...        | SGD | SGD
 *   r7  1 Aug | Saturday | AM | ...          <- day 1, ascending
 *   ...
 *       Total Quantity / Unit Price / Total Price
 *
 * The month is pre-populated on creation from each outlet's delivery
 * schedule, so the dates are in order from day one and a slot with no photo
 * is visibly empty rather than absent. The pipeline fills rows in; it never
 * appends out of order.
 *
 * Everything the pipeline needs for itself sits to the RIGHT of a blank
 * spacer column, well clear of the billing block.
 */

var DATA_START = 7;   // first data row on every outlet tab

function chargeCols_(client, outletCode) {
  var o = client.outlets[outletCode] || {};
  return (o.chargeColumns && o.chargeColumns.length)
    ? o.chargeColumns : ['BT Min Charge', 'PH Charge'];
}

/** Column positions for one outlet's tab. */
function cols_(client, outletCode) {
  var n = client.items.length;
  var m = chargeCols_(client, outletCode).length;
  var base = 4 + n + m;                 // last billing column
  return {
    date: 1, day: 2, session: 3, doNo: 4,
    firstItem: 5, n: n,
    firstCharge: 5 + n, m: m,
    spacer: base + 1,
    total: base + 2, status: base + 3, conf: base + 4, detail: base + 5,
    ph: base + 6, fPhoto: base + 7, dPhoto: base + 8,
    resolvedBy: base + 9, notes: base + 10,
    fJson: base + 11, dJson: base + 12,
    width: base + 12
  };
}

/*──────────────────── the monthly book ────────────────────*/

function monthKey_(d) { return Utilities.formatDate(d, CONFIG.TIMEZONE, 'MMM yyyy').toUpperCase(); }

/* The name a month's book is supposed to have. */
function trackerBookName_(client, d) {
  return 'DO OCR TRACKER — ' + client.displayName + ' — ' + monthKey_(d);
}

/* Loose enough to survive you renaming a book by hand, strict enough that a
   book for the wrong month or the wrong client is never adopted. */
function nameFits_(name, client, d) {
  var n = String(name || '').toUpperCase();
  if (/^\s*SKU COUNT/.test(n)) return false;   // the LTP app's SKU sheet, not a tracker
  return n.indexOf(monthKey_(d)) > -1 &&
         n.indexOf(String(client.displayName || '').toUpperCase()) > -1;
}

/*
 * Opens a stored id, but only when it is genuinely the book we want.
 * Returns null — meaning "look elsewhere" — for a file that is gone, in the
 * bin, or carrying another month's name. A trashed spreadsheet opens and
 * writes perfectly happily, which is how a fortnight of rows can disappear
 * into the bin without a single error; that is what isTrashed() is for.
 * Anything else is Drive having a moment and is rethrown, because failing
 * this run is always better than creating a second book.
 */
function openIfUsable_(id, client, d) {
  var file;
  try { file = DriveApp.getFileById(id); }
  catch (e) {
    var msg = String((e && e.message) || e);
    if (/not found|No item|does not exist|Invalid argument/i.test(msg)) return null;
    throw e;
  }
  if (file.isTrashed()) return null;
  if (!nameFits_(file.getName(), client, d)) return null;
  return SpreadsheetApp.open(file);
}

/* Looks in the client's own folder for a book that fits. This is the step the
   old code was missing, and the reason it could never find a book it had not
   made itself. */
function findBookByName_(client, d) {
  var folder;
  try { folder = DriveApp.getFolderById(client.rootFolderId); }
  catch (e) { return null; }

  var hits = [];
  var it = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    if (nameFits_(f.getName(), client, d)) hits.push(f);
  }
  if (!hits.length) return null;
  if (hits.length === 1) return SpreadsheetApp.open(hits[0]);

  /* Two or more already exist. Keep the fullest, and say so rather than
     picking one in silence. */
  var best = null, bestRows = -1, names = [];
  hits.forEach(function (f) {
    var rows = 0;
    try {
      SpreadsheetApp.open(f).getSheets().forEach(function (s) { rows += s.getLastRow(); });
    } catch (e) { /* count it as empty */ }
    names.push(f.getName() + '  (' + rows + ' rows)  ' + f.getUrl());
    if (rows > bestRows) { bestRows = rows; best = f; }
  });
  notify_('Two books for ' + client.displayName + ' ' + monthKey_(d),
    'More than one tracker book exists for this client and month. The pipeline\n' +
    'is using the fullest one and ignoring the rest:\n\n' + names.join('\n') +
    '\n\nRun checkBooks() to see the detail, mergeBooks() to fold one into the\n' +
    'other, then bin the loser.');
  return SpreadsheetApp.open(best);
}

function trackerSs_(client, clientKey, d) {
  var props = PropertiesService.getScriptProperties();
  var key   = 'tracker_' + clientKey + '_' + monthKey_(d).replace(' ', '');

  /* Fast path — the stored book, if it is still the right book. */
  var id = props.getProperty(key);
  if (id) {
    var ss = openIfUsable_(id, client, d);
    if (ss) return ss;
  }

  /* Past here we might create something, so only one execution at a time. */
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); }
  catch (e) { throw new Error('BUSY: another run is setting up ' +
                              client.displayName + '’s book. Try again shortly.'); }
  try {
    /* Someone may have sorted it out while we queued. */
    id = props.getProperty(key);
    if (id) {
      var again = openIfUsable_(id, client, d);
      if (again) return again;
    }

    /* Adopt the one that already exists. */
    var found = findBookByName_(client, d);
    if (found) {
      props.setProperty(key, found.getId());
      Logger.log('Adopted existing book ' + found.getName() + ' → ' + found.getUrl());
      return found;
    }

    /* Genuinely absent. Build it — and claim the property BEFORE the slow
       summary tab, so a timeout cannot leave an orphan behind. */
    var made = SpreadsheetApp.create(trackerBookName_(client, d));
    props.setProperty(key, made.getId());
    try {
      var file = DriveApp.getFileById(made.getId());
      DriveApp.getFolderById(client.rootFolderId).addFile(file);
      DriveApp.getRootFolder().removeFile(file);
    } catch (e) { Logger.log('Could not file ' + made.getName() + ': ' + e.message); }

    buildSummaryTab_(made, client, d);
    var first = made.getSheetByName('Sheet1');
    if (first) made.deleteSheet(first);

    Logger.log('Created ' + made.getName() + ' → ' + made.getUrl());
    return made;
  } finally {
    lock.releaseLock();
  }
}

/*──────────────────── one outlet's tab ────────────────────*/

function outletTab_(client, clientKey, outletCode, d) {
  var ss = trackerSs_(client, clientKey, d);
  var tab = ss.getSheetByName(outletCode);
  if (tab) return tab;

  tab = ss.insertSheet(outletCode);
  var c = cols_(client, outletCode);
  var charges = chargeCols_(client, outletCode);
  var outlet = client.outlets[outletCode] || {};

  // ── header block ──
  tab.getRange(1, 1).setValue(client.billingEntity || client.displayName);
  tab.getRange(2, 1).setValue('DAILY TRANSACTIONS FOR THE MONTH OF ' +
    Utilities.formatDate(d, CONFIG.TIMEZONE, 'MMMM yyyy').toUpperCase());
  tab.getRange(3, 1).setValue('Outlet');
  tab.getRange(3, 2).setValue(outlet.name || outletCode);
  tab.getRange(3, 4).setValue(outletCode);

  tab.getRange(5, 1).setValue('Date');
  tab.getRange(5, c.firstItem - 1).setValue('Item / Quantity');
  tab.getRange(6, c.doNo).setValue('DO number');
  tab.getRange(6, c.firstItem, 1, c.n).setValues([client.items]);
  charges.forEach(function (name, i) {
    tab.getRange(5, c.firstCharge + i).setValue(name);
    tab.getRange(6, c.firstCharge + i).setValue('SGD');
  });

  // ── the pipeline's own columns, past the spacer ──
  var secondSource = client.type === 'A' ? 'Driver Photo' : 'LaundryTrack';
  var secondQty    = client.type === 'A' ? '_DRIVER_QTY'  : '_LAUNDRYTRACK_QTY';
  tab.getRange(6, c.total, 1, 11).setValues([[
    'Total', 'Status', 'OCR Conf.', 'Exception / Detail', 'Public Holiday',
    'Factory Photo', secondSource, 'Resolved By', 'Notes',
    '_FACTORY_QTY', secondQty]]);

  tab.getRange(1, 1, 6, c.width).setFontWeight('bold');
  tab.getRange(5, 1, 2, c.width).setBackground('#D6E8F7').setFontColor('#1E3A5F');
  tab.getRange(6, c.total, 1, 11).setBackground('#E8EBEF').setFontColor('#5A6673');
  tab.setFrozenRows(6);
  tab.setFrozenColumns(4);
  tab.hideColumns(c.fJson, 2);

  prefillMonth_(tab, client, outletCode, d);
  return tab;
}

/** Every scheduled delivery slot in the month, day 1 downwards. */
function prefillMonth_(tab, client, outletCode, d) {
  var outlet = client.outlets[outletCode] || {};
  var sched = outlet.schedule || client.schedule;
  var year = d.getFullYear(), month = d.getMonth();
  var daysInMonth = new Date(year, month + 1, 0).getDate();
  var c = cols_(client, outletCode);
  var rows = [];

  for (var day = 1; day <= daysInMonth; day++) {
    var date = new Date(year, month, day);
    var dow = Utilities.formatDate(date, CONFIG.TIMEZONE, 'EEE');
    if (sched.days.indexOf(dow) === -1) continue;
    var ph = publicHoliday_(date);
    if (outlet.closedSundayPH && (dow === 'Sun' || ph)) continue;

    var sessions = sched.sessions.slice();
    if (sched.extraSessions)
      Object.keys(sched.extraSessions).forEach(function (extra) {
        if (sched.extraSessions[extra].indexOf(dow) > -1) sessions.push(extra);
      });

    sessions.forEach(function (session) {
      var row = new Array(c.width).fill('');
      row[c.date - 1]    = fmtDate_(date);
      row[c.day - 1]     = Utilities.formatDate(date, CONFIG.TIMEZONE, 'EEEE');
      row[c.session - 1] = session || '';
      row[c.ph - 1]      = ph || '';
      rows.push(row);
    });
  }

  if (!rows.length) return;
  tab.getRange(DATA_START, 1, rows.length, rows[0].length).setValues(rows);

  // amber the public holidays
  rows.forEach(function (r, i) {
    if (r[c.ph - 1])
      tab.getRange(DATA_START + i, 1, 1, c.width).setBackground(CONFIG.PH_HIGHLIGHT);
  });

  writeTotalsBlock_(tab, client, outletCode, DATA_START + rows.length);
}

/** Total Quantity / Unit Price / Total Price, as live formulas. */
function writeTotalsBlock_(tab, client, outletCode, afterRow) {
  var c = cols_(client, outletCode);
  var last = afterRow - 1;
  var rQty = afterRow + 1, rPrice = rQty + 1, rTotal = rPrice + 1;

  tab.getRange(rQty, 1).setValue('Total Quantity');
  tab.getRange(rPrice, 1).setValue('Unit Price');
  tab.getRange(rTotal, 1).setValue('Total Price');

  var wide = c.n + c.m;
  var qty = [], price = [], total = [];
  for (var i = 0; i < wide; i++) {
    var L = colLetter_(c.firstItem + i);
    qty.push('=SUM(' + L + DATA_START + ':' + L + last + ')');
    price.push('=' + L + '4');
    total.push('=' + L + rQty + '*' + L + rPrice);
  }
  tab.getRange(rQty, c.firstItem, 1, wide).setValues([qty]);
  tab.getRange(rPrice, c.firstItem, 1, wide).setValues([price]);
  tab.getRange(rTotal, c.firstItem, 1, wide).setValues([total]);
  tab.getRange(rQty, 1, 3, c.firstItem + wide - 1).setFontWeight('bold');
}

function colLetter_(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; }
  return s;
}

/*──────────────────── SUMMARY tab ────────────────────*/

function buildSummaryTab_(ss, client, d) {
  var tab = ss.insertSheet('SUMMARY');
  tab.getRange(1, 1).setValue('TINY LAUNDRIES PTE. LTD.');
  tab.getRange(2, 1).setValue(client.billingEntity || client.displayName);
  tab.getRange(3, 1).setValue('Consolidated Summary for ' +
    Utilities.formatDate(d, CONFIG.TIMEZONE, 'MMMM yyyy'));
  tab.getRange(5, 1).setValue('Outlet');
  tab.getRange(5, 2, 1, client.items.length).setValues([client.items]);
  tab.getRange(1, 1, 5, 1 + client.items.length).setFontWeight('bold');
  tab.getRange(5, 1, 1, 1 + client.items.length).setBackground('#D6E8F7');
  tab.setFrozenRows(5);
  return tab;
}

/** Pulls each outlet's Total Quantity row into SUMMARY. Cheap, so run often. */
function refreshSummary_(ss, client) {
  var tab = ss.getSheetByName('SUMMARY');
  if (!tab) return;
  var rows = [];
  ss.getSheets().forEach(function (sh) {
    var code = sh.getName();
    if (code === 'SUMMARY' || !client.outlets[code]) return;
    var c = cols_(client, code);
    var qtyRow = -1;
    var col = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
    for (var i = 0; i < col.length; i++)
      if (String(col[i][0]) === 'Total Quantity') { qtyRow = i + 1; break; }
    if (qtyRow < 0) return;
    var formulas = client.items.map(function (_, i) {
      return "='" + code + "'!" + colLetter_(c.firstItem + i) + qtyRow;
    });
    rows.push([code].concat(formulas));
  });
  if (!rows.length) return;
  tab.getRange(6, 1, rows.length, rows[0].length).setValues(rows);
}

/*──────────────────── reading and writing rows ────────────────────*/

/** The row for this delivery. Inserts one in date order if it isn't there. */
function findOrInsertRow_(tab, client, outletCode, d, session) {
  var c = cols_(client, outletCode);
  var last = tab.getLastRow();
  var ds = fmtDate_(d), ses = session || '';
  var stamp = d.getTime();

  var data = last >= DATA_START
    ? tab.getRange(DATA_START, 1, last - DATA_START + 1, c.session).getValues() : [];

  var insertAt = -1;
  for (var i = 0; i < data.length; i++) {
        var rowDate = rowDateText_(data[i][c.date - 1]);
    if (!rowDate || rowDate === 'Total Quantity' || rowDate === 'Unit Price' ||
        rowDate === 'Total Price') { insertAt = DATA_START + i; break; }
    if (rowDate === ds && String(data[i][c.session - 1]) === ses) return DATA_START + i;
    var t = dateOfRow_(rowDate);
    if (t !== null && t > stamp && insertAt === -1) insertAt = DATA_START + i;
  }
  if (insertAt === -1) insertAt = Math.max(DATA_START, last + 1);

  tab.insertRowBefore(insertAt);
  var fresh = new Array(c.width).fill('');
  fresh[c.date - 1]    = ds;
  fresh[c.day - 1]     = Utilities.formatDate(d, CONFIG.TIMEZONE, 'EEEE');
  fresh[c.session - 1] = ses;
  fresh[c.ph - 1]      = publicHoliday_(d) || '';
  tab.getRange(insertAt, 1, 1, c.width).setValues([fresh]);
  if (fresh[c.ph - 1])
    tab.getRange(insertAt, 1, 1, c.width).setBackground(CONFIG.PH_HIGHLIGHT);
  return insertAt;
}

/* Sheets converts a written "28 Aug 26" into a real date, so reading it back
   gives a Date object, not the text we wrote. Every date read off a tab must
   come through here or nothing will ever match. */
function rowDateText_(v) {
  return (v instanceof Date) ? fmtDate_(v) : String(v || '').trim();
}
/** "27 Aug 26" → epoch ms, or null if it isn't a date. */
function dateOfRow_(s) {
  var m = String(s).match(/^(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{2,4})$/);
  if (!m) return null;
  var mon = MONTHS.indexOf(m[2].toUpperCase());
  if (mon < 0) return null;
  var y = Number(m[3]); if (y < 100) y += 2000;
  return new Date(y, mon, Number(m[1])).getTime();
}

function writeRow_(tab, client, outletCode, rowIdx, p) {
  var c = cols_(client, outletCode);
  if (p.doNo) tab.getRange(rowIdx, c.doNo).setValue("'" + p.doNo);
    if (p.qty) {
    // Always write exactly c.n cells. A stored array can be the wrong length
    // whenever the client's item list has changed since it was written —
    // pad it, do not let setValues throw and take the whole run down.
    var q = [];
    for (var qi = 0; qi < c.n; qi++) {
      var qv = p.qty[qi];
      q.push(qv === undefined || qv === null ? '' : qv);
    }
    tab.getRange(rowIdx, c.firstItem, 1, c.n).setValues([q]);
    tab.getRange(rowIdx, c.total).setValue(sum_(q));
  }
  if (p.status) tab.getRange(rowIdx, c.status).setValue(p.status);
  if (p.conf !== undefined) tab.getRange(rowIdx, c.conf).setValue(Math.round((p.conf || 0) * 100) + '%');
  if (p.detail !== undefined) tab.getRange(rowIdx, c.detail).setValue(p.detail);
  if (p.factoryPhoto) tab.getRange(rowIdx, c.fPhoto).setValue(p.factoryPhoto);
  if (p.driverPhoto)  tab.getRange(rowIdx, c.dPhoto).setValue(p.driverPhoto);
  if (p.factoryJson)  tab.getRange(rowIdx, c.fJson).setValue(p.factoryJson);
  if (p.driverJson)   tab.getRange(rowIdx, c.dJson).setValue(p.driverJson);
}

function readRow_(tab, client, outletCode, rowIdx) {
  var c = cols_(client, outletCode);
  var v = tab.getRange(rowIdx, 1, 1, c.width).getValues()[0];
    function j(s) {
    var a;
    try { a = s ? JSON.parse(s) : null; } catch (e) { return null; }
    if (!a || !a.length) return a;
    // an array stored before the item list changed is the wrong length
    var out = [];
    for (var k = 0; k < c.n; k++) out.push(a[k] === undefined ? '' : a[k]);
    return out;
  }
  return {
    doNo: String(v[c.doNo - 1] || '').replace(/^'/, ''),
    status: String(v[c.status - 1] || ''),
    factoryPhoto: String(v[c.fPhoto - 1] || ''),
    driverPhoto: String(v[c.dPhoto - 1] || ''),
    factoryQty: j(v[c.fJson - 1]),
    driverQty: j(v[c.dJson - 1])
  };
}

function flagDuplicate_(tab, client, outletCode, rowIdx, source, file, seenDoNo) {
  var c = cols_(client, outletCode);
  var detail = String(tab.getRange(rowIdx, c.detail).getValue() || '');
  var note = 'Second ' + source + ' photo uploaded for this delivery' +
             (seenDoNo ? ' (reads DO ' + seenDoNo + ')' : '') +
             ' — row keeps the first reading. Check: ' + file.getUrl();
  tab.getRange(rowIdx, c.detail).setValue(detail ? detail + '; ' + note : note);
  tab.getRange(rowIdx, c.status).setValue('REVIEW');
}

/*──────────── processed-file state — kept in the CONTROL sheet ────────*/
/* Deliberately not inside the monthly books: a photo for 31 Aug can be
   uploaded on 1 Sep, and the memory has to span both. */

var _stateCache = {};

function stateSheet_(clientKey) {
  var ss = controlSs_();
  var name = '_STATE_' + clientKey;
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(['File ID', 'Content Hash', 'Processed At', 'Note']);
    sh.hideSheet();
  }
  return sh;
}

var MAX_ATTEMPTS = 3;


/*
 * A note in _STATE means one of three things, and the difference matters:
 *
 *   BUSY:   the OCR service was unavailable — out of credit, over the spend
 *           cap, rate limited. Nothing was learned about this photo, so it
 *           is neither done nor a strike against it. It comes round again.
 *   ERROR:  the photo itself defeated us. Counts as a strike; three and it
 *           is retired so one bad scan cannot burn OCR spend forever.
 *   anything else — read, or deliberately skipped. Done.
 */

/* Set the first time in a run that Gemini refuses work outright. After that
   the run stops asking: every other photo would fail the same way, and each
   failure used to add another BUSY row to _STATE. That is how 54 photos
   became a thousand rows in four days. */
var OCR_DOWN = '';

function noteOcrDown_(note) {
  if (OCR_DOWN) return;
  OCR_DOWN = note;
  /* Tell a human — but at most once every six hours, not once every run. */
  var props = PropertiesService.getScriptProperties();
  var last = Number(props.getProperty('ocrDownMailed') || 0);
  if (Date.now() - last > 6 * 3600 * 1000) {
    props.setProperty('ocrDownMailed', String(Date.now()));
        var apiish = /HTTP \d|QUOTA|RATE.?LIMIT|credits|spend cap|API key|SERVER BUSY|gave up after/i
                   .test(String(note));
    notify_(apiish ? 'OCR has stopped — Gemini is refusing requests'
                   : 'Pipeline has stopped — script error, NOT credits',
      String(note).slice(0, 600) +
      '\n\nNothing is lost. Every unread photo stays queued and will be read ' +
      'automatically once this is fixed.\n\n' +
      (apiish
        ? 'Check AI Studio → Billing (prepaid balance) and → Spend (monthly cap). Both need room.'
        : 'This is NOT a credits problem. The message above came from the script, ' +
          'before Gemini was asked. Fix the code, then run runPipeline.'));
  }
}

/* Reset at the start of every run by runPipeline. Counts failures in a row;
   a success anywhere clears it. Several different photos failing back to
   back is not bad luck, it is something systemic. */
var CONSECUTIVE_FAILS = 0;

/*
 * Turns an exception into the note that goes in _STATE. noteKind_ reads it back.
 *
 *   BUSY:  nothing was learned about this photo — the service was refusing
 *          work, or the fault is clearly ours. No strike, retried forever.
 *   ERROR: the photo itself defeated us. One of its three strikes.
 *
 * A refusal (no credit, over cap, rate limited, bad key) is systemic from the
 * first one. A 400 might be one unreadable image OR a malformed request, so
 * it only counts as systemic once failures stack up — which is the difference
 * between losing one photo and losing a day.
 */
function errNote_(e) {
  var m = String((e && e.message) || e);

  var refused = /HTTP (401|402|403|429)|QUOTA|RATE.?LIMIT|credits are depleted|spend cap|API key/i
                  .test(m);

  CONSECUTIVE_FAILS++;
  var systemic = refused || CONSECUTIVE_FAILS >= 2;

  var busy = systemic || /HTTP 5\d\d|SERVER BUSY|gave up after/i.test(m);
  var note = (busy ? 'BUSY: ' : 'ERROR: ') + m;

  if (systemic) noteOcrDown_(CONSECUTIVE_FAILS >= 2 && !refused
    ? 'Two reads in a row failed, so this is the request and not the photos: ' + m
    : note);
  return note;
}
function noteKind_(note) {
  var n = String(note || '');
  if (n.indexOf('BUSY:') === 0)  return 'retry';
  if (n.indexOf('ERROR:') === 0) return 'error';
  return 'done';
}

/* "2026-09-01" → a Date at midnight, or null when the cell is blank. */
function startDate_(v) {
  if (!v) return null;
  if (v instanceof Date) { var dd = new Date(v.getTime()); dd.setHours(0,0,0,0); return dd; }
  var m = String(v).match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/* True for anything in the closed period. August is done — billed by hand —
   so a DO dated before the cutoff must never be read, written or chased. */
function beforeStart_(d) {
  return !!(CONFIG && CONFIG.START_FROM && d && d.getTime() < CONFIG.START_FROM.getTime());
}

function loadState_(clientKey) {
  if (_stateCache[clientKey]) return _stateCache[clientKey];
  var s = stateSheet_(clientKey);
  var st = { done: {}, errors: {}, hashes: {} };
  var last = s.getLastRow();
  if (last > 1) {
    s.getRange(2, 1, last - 1, 4).getValues().forEach(function (r) {
      var id = String(r[0] || '');
      if (!id) return;
      var kind = noteKind_(r[3]);
      if (kind === 'error') st.errors[id] = (st.errors[id] || 0) + 1;
      else if (kind === 'done') st.done[id] = true;
      /* 'retry' is deliberately neither — the photo was never actually read */
      if (r[1]) st.hashes[String(r[1])] = true;
    });
  }
  _stateCache[clientKey] = st;
  return st;
}

function seenFile_(clientKey, fileId) {
  if (DRY) return false;
  var st = loadState_(clientKey);
  return st.done[fileId] === true || (st.errors[fileId] || 0) >= MAX_ATTEMPTS;
}

function attemptsSoFar_(clientKey, fileId) {
  return DRY ? 0 : (loadState_(clientKey).errors[fileId] || 0);
}

function seenHash_(clientKey, hash) { return (DRY || !hash) ? false : !!loadState_(clientKey).hashes[hash]; }

function markState_(clientKey, fileId, hash, note) {
  if (DRY) return;
  stateSheet_(clientKey).appendRow([fileId, hash || '', new Date(), note || '']);
  var st = _stateCache[clientKey];
  if (!st) return;
  var kind = noteKind_(note);
  if (kind === 'error') st.errors[fileId] = (st.errors[fileId] || 0) + 1;
  else if (kind === 'done') st.done[fileId] = true;
  if (hash) st.hashes[hash] = true;
}

function contentHash_(file) {
  try {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, file.getBlob().getBytes())
      .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
  } catch (e) { return ''; }
}

function pruneState() {
  var cfg = loadConfig_();
  var cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 120);
  Object.keys(cfg.CLIENTS).forEach(function (key) {
    var s = stateSheet_(key), last = s.getLastRow();
    if (last < 2) return;
    var vals = s.getRange(2, 1, last - 1, 4).getValues();
    var keep = vals.filter(function (r) { return r[2] && new Date(r[2]) >= cutoff; });
    s.getRange(2, 1, last - 1, 4).clearContent();
    if (keep.length) s.getRange(2, 1, keep.length, 4).setValues(keep);
    Logger.log(key + ': pruned ' + (vals.length - keep.length) + ' state rows.');
  });
}

/*═══════════════════ QUALITY / ITEM MAPPING ═══════════════════════════*/

function outletItems_(client, outletCode) {
  var o = client.outlets[outletCode] || {};
  return (o.items && o.items.length) ? o.items : client.items;
}
/**
 * How many of this reading were marked torn.
 *
 * Staff write "87+(1 Torn)" or "21+(1stain+1Torn)". Torn pieces ARE billed,
 * so they are already inside the item quantity — but LaundryTrack counts
 * only Clean + Stain, so the torn count has to come back out before the two
 * are compared, or every torn piece reads as a mismatch.
 */
function tornFromRaw_(raw) {
  var s = String(raw || '');
  var n = 0, m;
  var re = /(\d+)\s*(?:pcs?)?\s*[\(\[]?\s*torn/gi;
  while ((m = re.exec(s)) !== null) n += Number(m[1]) || 0;
  return n;
}

/** Torn counts per billing column, lined up with mapQuantities_(). */
/**
 * Items that bill at one rate and may be split differently on the DO and in
 * LaundryTrack. Compared as a single total, never line by line.
 *
 * Imperial's table cloth sizes exist because some outlets want them
 * separated on the DO. The rate is the same for all of them, so a size-by-
 * size comparison invents mismatches that cost nothing and hide the real
 * ones.
 */
var COMPARE_GROUPS = {
  IMPERIAL: [ { label: 'Table Cloth (all sizes)', test: /^table\s*cloth/i } ]
};

/**
 * Collapse a group's per-size differences into one total-vs-total line.
 * Nothing is reported unless the group totals themselves disagree.
 */
function regroupDiffs_(diffs, client, clientKey, qty, torn, lt) {
  var groups = COMPARE_GROUPS[String(clientKey || '').toUpperCase()] || [];
  if (!groups.length || !lt) return diffs;

  groups.forEach(function (g) {
    var doSum = 0, ltSum = 0, tracked = false;

    for (var i = 0; i < client.items.length; i++) {
      if (!g.test.test(client.items[i])) continue;
      doSum += Number(qty[i] || 0) - Number((torn && torn[i]) || 0);
      if (lt.qty[i] !== null) { tracked = true; ltSum += Number(lt.qty[i] || 0); }
    }
    if (!tracked) return;               // LaundryTrack tracks none of them

    // drop the size-by-size lines, then report the group only if it differs
    diffs = diffs.filter(function (d) { return !g.test.test(String(d)); });
    if (doSum !== ltSum)
      diffs.push(g.label + ': DO ' + doSum + ' vs ' + CHECK_SRC + ' ' + ltSum);
  });

  return diffs;
}
function mapTorn_(r, client, outletCode) {
  return client.items.map(function (colName) {
    var n = 0;
    (r.items || []).forEach(function (i) {
      if (matchItem_(i.name, colName, client)) n += tornFromRaw_(i.raw);
    });
    return n;
  });
}
function mapQuantities_(r, client, outletCode) {
  return client.items.map(function (colName) {
    // An item can be written on more than one printed row — shirts and jackets
    // are routinely split by colour or size. Add every row that maps to this
    // column. Taking only the first one silently under-bills the difference.
    var hits = (r.items || []).filter(function (i) {
      return matchItem_(i.name, colName, client) &&
             i.value !== undefined && i.value !== null && i.value !== '';
    });
    if (!hits.length) return '';
    var sum = 0;
    hits.forEach(function (i) { sum += Number(i.value) || 0; });
    return sum;
  });
}

function assessQuality_(r, client, outletCode) {
  var expected = outletItems_(client, outletCode);
  var low = (r.items || []).some(function (i) { return Number(i.confidence) < CONFIG.CONFIDENCE_THRESHOLD; });
  var flagged = (r.flags || []).some(function (f) {
        return /correction_visible|multiple_slips_in_photo|unreadable_field|date_unreadable|date_mismatch|multiple_(factory|driver)_photos|filename_variant/.test(String(f));
  });
  var insane = (r.items || []).some(function (i) { return Number(i.value) > CONFIG.QTY_SANITY_MAX; });
  var unknown = (r.items || []).some(function (i) {
    return !expected.some(function (n) { return matchItem_(i.name, n, client); });
  });
  return low || flagged || insane || unknown || !r.do_number ||
         Number(r.overall_confidence || 0) < CONFIG.CONFIDENCE_THRESHOLD;
}

function qualityDetail_(r, client, outletCode) {
  var expected = outletItems_(client, outletCode);
  var out = [];
  if (!r.do_number) out.push('DO number not readable');

  var sums = [];
  (r.items || []).forEach(function (i) {
    if (i.raw && /[+]/.test(String(i.raw)))
      sums.push(i.name + ' = ' + i.value + ' (written ' + i.raw + ')');
  });
    if (sums.length) out.push('Split entries: ' + sums.join(', '));

  var perCol = {};
  (r.items || []).forEach(function (i) {
    if (i.value === undefined || i.value === null || i.value === '') return;
    for (var k = 0; k < client.items.length; k++) {
      if (matchItem_(i.name, client.items[k], client)) {
        perCol[client.items[k]] = (perCol[client.items[k]] || 0) + 1;
        break;
      }
    }
  });
  Object.keys(perCol).forEach(function (n) {
    if (perCol[n] > 1) out.push(n + ' written on ' + perCol[n] + ' rows — added together');
  });

  (r.items || []).forEach(function (i) {
    if (Number(i.confidence) < CONFIG.CONFIDENCE_THRESHOLD)
      out.push(i.name + " read '" + i.raw + "' at " + Math.round(Number(i.confidence) * 100) + '%');
    if (Number(i.value) > CONFIG.QTY_SANITY_MAX)
      out.push(i.name + ' value ' + i.value + ' exceeds sanity limit');
    if (!expected.some(function (n) { return matchItem_(i.name, n, client); }))
      out.push('Unexpected item for this outlet: ' + i.name + ' = ' + i.value);
  });
  (r.flags || []).forEach(function (f) {
    if (/correction_visible|multiple_slips_in_photo|unreadable_field|date_mismatch|multiple_(factory|driver)_photos|filename_variant/.test(String(f)))
      out.push(String(f).replace(/_/g, ' '));
  });
  return out.join('; ');
}

function matchItem_(ocrName, colName, client) {
  var a = norm_(ocrName), b = norm_(colName);
  if (!a) return false;
  if (a === b) return true;
  var syn = (client.synonyms || {})[a];
  return syn ? norm_(syn) === b : false;
}

function norm_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9()"]/g, ''); }

/*═════════ MISSING CHECK — NOON, AUDITS YESTERDAY ═════════════════════*/

function checkYesterdayMissing() {
  var cfg = loadConfig_();
  var y = new Date(); y.setDate(y.getDate() - 1);
    if (beforeStart_(y)) return;      // the closed period is not audited
  var dow = Utilities.formatDate(y, cfg.TIMEZONE, 'EEE');
  var ph = publicHoliday_(y);

  Object.keys(cfg.CLIENTS).forEach(function (clientKey) {
    var c = cfg.CLIENTS[clientKey];
    Object.keys(c.outlets).forEach(function (outletCode) {
      var o = c.outlets[outletCode];
      var sched = o.schedule || c.schedule;
      if (sched.days.indexOf(dow) === -1) return;
      if (o.closedSundayPH && (dow === 'Sun' || ph)) return;

      var tab = outletTab_(c, clientKey, outletCode, y);
      var cc = cols_(c, outletCode);

      var expected = sched.sessions.slice();
      if (sched.extraSessions)
        Object.keys(sched.extraSessions).forEach(function (sx) {
          if (sched.extraSessions[sx].indexOf(dow) > -1) expected.push(sx);
        });

      expected.forEach(function (session) {
        var idx = findOrInsertRow_(tab, c, outletCode, y, session);
        var row = readRow_(tab, c, outletCode, idx);

        // The slot is pre-filled but nothing ever arrived for it.
        if (!row.factoryPhoto && !row.driverPhoto) {
          if (!row.status) {
            tab.getRange(idx, cc.status).setValue('MISSING');
            tab.getRange(idx, cc.detail).setValue('No DO photo by next-day 12pm cutoff');
          }
          noteOnly_('MISSING DO — ' + c.displayName + ' ' + outletCode + ' ' + session,
            fmtDate_(y) + ' ' + session + ' has no DO photo at all by the noon cutoff.');
          return;
        }
        if (c.type !== 'A') return;
        if (row.status === 'PENDING-DRIVER')
          noteOnly_('MISSING driver DO — ' + c.displayName + ' ' + outletCode + ' ' + session,
            fmtDate_(y) + ' ' + session + ': factory DO in, no Auto Estate photo by noon.');
        if (row.status === 'PENDING-FACTORY')
          noteOnly_('MISSING factory DO — ' + c.displayName + ' ' + outletCode + ' ' + session,
            fmtDate_(y) + ' ' + session + ': driver signed copy in, but NO FACTORY DO by noon. ' +
            'Cannot be billed until the factory upload arrives.');
      });
    });
  });
}

/*══════════════════════════ DAILY DIGEST ══════════════════════════════*/

function sendDailyDigest() {
  var cfg = loadConfig_();
  var today = new Date();
  var todayStr = Utilities.formatDate(today, cfg.TIMEZONE, 'd MMM yy');

  var work = [], mismatches = [], open = {}, links = [];
  var totRead = 0, totErr = 0, totDupe = 0;

  Object.keys(cfg.CLIENTS).forEach(function (clientKey) {
    var c = cfg.CLIENTS[clientKey];

    // throughput today, from the state tab in the control sheet
    var read = 0, errs = 0, dupes = 0;
    var st = stateSheet_(clientKey);
    if (st.getLastRow() > 1) {
      st.getRange(2, 1, st.getLastRow() - 1, 4).getValues().forEach(function (r) {
        if (!r[2]) return;
        if (Utilities.formatDate(new Date(r[2]), cfg.TIMEZONE, 'd MMM yy') !== todayStr) return;
        var note = String(r[3] || '');
        if (note.indexOf('ERROR:') === 0) errs++;
        else if (note.indexOf('duplicate') > -1) dupes++;
        else if (note === 'ok') read++;
      });
    }
    totRead += read; totErr += errs; totDupe += dupes;
    work.push('  ' + dpad2_(c.displayName, 34) + lpad2_(read, 4) + ' read  ' +
              lpad2_(errs, 3) + ' errors  ' + lpad2_(dupes, 3) + ' duplicate uploads skipped');

    // outstanding rows in this month's book
    var ss; try { ss = trackerSs_(c, clientKey, today); } catch (e) { return; }
    links.push('  ' + dpad2_(c.displayName, 34) + ss.getUrl());

    Object.keys(c.outlets).forEach(function (code) {
      var tab = ss.getSheetByName(code);
      if (!tab || tab.getLastRow() < DATA_START) return;
      var cc = cols_(c, code);
      tab.getRange(DATA_START, 1, tab.getLastRow() - DATA_START + 1, cc.width)
         .getValues().forEach(function (row, i) {
        var status = String(row[cc.status - 1]);
        if (['OK', 'RESOLVED', 'TOP UP', ''].indexOf(status) > -1) return;
                var where = c.displayName + ' ' + code + '  ' + rowDateText_(row[cc.date - 1]) + ' ' +
                    (row[cc.session - 1] || '') + '  DO ' +
                    String(row[cc.doNo - 1] || '?').replace(/^'/, '');
        if (status === 'MISMATCH') {
          mismatches.push('  ' + where + '   (row ' + (DATA_START + i) + ')' +
                                                    daysOpen_(rowDateText_(row[cc.date - 1]), today, cfg) + '\n' +
                          '      ' + String(row[cc.detail - 1] || '') + '\n' +
                          '      ' + ss.getUrl());
        } else {
          if (!open[status]) open[status] = [];
          open[status].push('    ' + where + '   (row ' + (DATA_START + i) + ')' +
                            (row[cc.detail - 1] ? '\n        ' + row[cc.detail - 1] : ''));
        }
      });
    });
  });

  var out = [];
  out.push('PROCESSED TODAY');
  out.push(work.join('\n'));
  out.push('  ' + dpad2_('TOTAL', 34) + lpad2_(totRead, 4) + ' read  ' +
           lpad2_(totErr, 3) + ' errors  ' + lpad2_(totDupe, 3) + ' duplicate uploads skipped');
  out.push('');

  if (mismatches.length) {
    out.push('*** UNRESOLVED MISMATCHES (' + mismatches.length + ') ***');
    out.push('Factory and driver DOs disagree. Rows bill on the FACTORY figures.');
    out.push('Settle with the outlet, correct the row, then set Status to RESOLVED.');
    out.push('');
    out.push(mismatches.join('\n\n'));
    out.push('');
  } else {
    out.push('No unresolved mismatches.');
    out.push('');
  }

  var openKeys = Object.keys(open).sort();
  var openCount = openKeys.reduce(function (n, k) { return n + open[k].length; }, 0);
  if (openCount) {
    out.push('OTHER OPEN ITEMS (' + openCount + ')');
    openKeys.forEach(function (k) {
      out.push('  ' + k + ' (' + open[k].length + ')');
      out.push(open[k].join('\n'));
    });
    out.push('');
  }

  if (totErr) {
    out.push('NOTE: ' + totErr + ' photo(s) failed to read today. Each is retried on the');
    out.push('next hourly run, up to ' + MAX_ATTEMPTS + ' attempts, then reported as given up on.');
    out.push('');
  }

  out.push('TRACKERS — ' + monthKey_(today));
  out.push(links.join('\n'));
  out.push('');
  out.push('Billing export counts OK / RESOLVED / TOP UP rows only.');

  notify_('Daily DO summary — ' + todayStr + ' — ' + totRead + ' read, ' +
          mismatches.length + ' mismatch' + (mismatches.length === 1 ? '' : 'es') +
          ', ' + openCount + ' other open',
          out.join('\n'));
}

function daysOpen_(dateStr, today, cfg) {
  var m = String(dateStr).match(/^(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{2,4})$/);
  if (!m) return '';
  var mon = MONTHS.indexOf(m[2].toUpperCase());
  if (mon < 0) return '';
  var y = Number(m[3]); if (y < 100) y += 2000;
  var d = new Date(y, mon, Number(m[1]));
  var days = Math.round((today - d) / 86400000);
  if (days < 1) return '   [today]';
  return '   [open ' + days + ' day' + (days === 1 ? '' : 's') + ']';
}

function dpad2_(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
function lpad2_(s, n) { s = String(s); while (s.length < n) s = ' ' + s; return s; }

/*═════════════════════════════ HELPERS ════════════════════════════════*/

function publicHoliday_(d) {
  return CONFIG.PUBLIC_HOLIDAYS[Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd')] || '';
}

/**
 * Not urgent. Goes in the log and shows up in the 6pm summary via the row's
 * status — no email. Only MISMATCH interrupts anyone's day.
 */
function noteOnly_(subject, body) {
  var lines = String(body).split('\n');
  Logger.log('[for the digest] ' + subject + ' | ' + lines[0] +
             (lines[1] ? '  —  ' + lines[1] : ''));
}

function notify_(subject, body) {
  if (DRY) { Logger.log('[DRY][EMAIL] ' + subject); return; }
  var to = (CONFIG && CONFIG.ALERT_EMAILS.length) ? CONFIG.ALERT_EMAILS.join(',')
                                                  : Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, '[TL-DO] ' + subject, body);
}

function isImage_(file) { return /^image\/(jpeg|jpg|png|heic|heif)$/i.test(file.getMimeType()); }

function getOrCreateSub_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sum_(qty) { return (qty || []).reduce(function (s, v) { return s + (Number(v) || 0); }, 0); }

function padDo_(v) {
  var digits = String(v == null ? '' : v).replace(/\D/g, '');
  if (!digits) return '';
  return digits.length < 6 ? ('000000' + digits).slice(-6) : digits;
}

function fmtDate_(d) { return Utilities.formatDate(d, CONFIG.TIMEZONE, 'd MMM yy'); }

function ddmmyy_(s) {
  return new Date(2000 + Number(String(s).slice(4, 6)),
                  Number(String(s).slice(2, 4)) - 1,
                  Number(String(s).slice(0, 2)));
}

function parseLooseDate_(s) {
  var m = String(s || '').match(/(\d{1,2})\D+(\d{1,2})\D+(\d{2,4})/);
  if (!m) return null;
  var y = Number(m[3]); if (y < 100) y += 2000;
  var d = new Date(y, Number(m[2]) - 1, Number(m[1]));
  return isNaN(d.getTime()) ? null : d;
}

function normaliseSession_(raw, client, outletCode) {
  var sched = (client.outlets[outletCode] || {}).schedule || client.schedule;
  var list  = (sched && sched.sessions) || [];
  var extra = (sched && sched.extraSessions) || {};

  var s = String(raw || '').toUpperCase().trim();
  if (/^(3RD|THIRD|3)$/.test(s) || /ORQ\s*3/.test(s)) s = '3RD';

  /* Only honour a session written on the filename if this outlet actually
     runs it. Evolve and Pure deliver once a day and their rows carry no
     session, so an "AM" would otherwise build a twin row below the table. */
  if (s && (list.indexOf(s) > -1 || extra[s])) return s;
  return list[0] || '';
}

var MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

function recentMonthFolderNames_(howMany) {
  var out = [];
  for (var i = 0; i < howMany; i++) {
    var d = new Date(); d.setMonth(d.getMonth() - i);
    var stamp = Utilities.formatDate(d, CONFIG.TIMEZONE, 'MMM yyyy').toUpperCase();
    out.push('DO ' + stamp);
    out.push('DO EVOLVE ' + stamp);
  }
  return out;
}

function recentMonthTokens_(howMany) {
  var out = [];
  for (var i = 0; i < howMany; i++) { var d = new Date(); d.setMonth(d.getMonth() - i); out.push(MONTHS[d.getMonth()]); }
  return out;
}

function monthToken_(folderName) {
  var n = String(folderName).toUpperCase();
  for (var i = 0; i < 12; i++) if (n.indexOf(MONTHS[i]) > -1) return MONTHS[i];
  return null;
}

function dayFolderKey_(d) { return MONTHS[d.getMonth()] + '-' + d.getDate(); }

function dayFolderKeyFromName_(name, monthToken) {
  var m = String(name).match(/(\d{1,2})/);
  return m ? monthToken + '-' + Number(m[1]) : null;
}

/*═════════════════════════════════════════════════════════════════════
 *  SEED — used ONCE, to fill an empty control sheet.
 *  After that the control sheet is the only source of truth and this
 *  block is dead weight you can ignore.
 *═══════════════════════════════════════════════════════════════════*/

function SEED() {
  var FF_ITEMS = ['Bath Towel','Hand Towel/Face Towel','T-shirt','Short','Hammock'];
  var FF_SYNS = {
    'bt':'Bath Towel', 'bathtowel':'Bath Towel',
    'ht':'Hand Towel/Face Towel', 'ft':'Hand Towel/Face Towel',
    'handtowel':'Hand Towel/Face Towel', 'facetowel':'Hand Towel/Face Towel',
    'handtowelfacetowel':'Hand Towel/Face Towel',
    'tshirt':'T-shirt', 'top':'T-shirt', 'tee':'T-shirt',
    'short':'Short', 'shorts':'Short', 'bottom':'Short',
    'yoga':'Hammock', 'yogapants':'Hammock', 'hammock':'Hammock',
        'yogahammock':'Hammock'
  };

  return {
    settings: {
          GEMINI_MODEL: str_(S['Gemini Model'], 'gemini-3.6-flash'),
      'Alert Emails': 'admin@tinylaundries.com, zarith@tinylaundries.com',
      'Confidence Threshold': 0.95,
      'Qty Sanity Max': 2000,
      'Timezone': 'Asia/Singapore',
      'Max Runtime Minutes': 4.5,
      'PH Row Highlight': '#FFF1D0',
      'Auto Estate Year Folders': '1m0YmjVG_CHxC6vGdA5SziDCuSfq-j3Ux',
      'Auto Estate Lookback Days': 4,
      'Only Process Last N Days': ''
    },
    settingNotes: {
      'Gemini Model': 'Run listModels() to see what your key can reach',
      'Alert Emails': 'Comma separated',
      'Confidence Threshold': 'Below this, the row goes to REVIEW. Strict on purpose.',
      'Auto Estate Year Folders': 'Add the 2027 folder here on 1 Jan. URL or ID both work.',
      'Auto Estate Lookback Days': 'How many day-folders back to re-check each run',
      'Only Process Last N Days': 'Blank = everything. Set to e.g. 4 to trial on recent DOs only.'
    },

    holidays: [
      ['2026-01-01', "New Year's Day"], ['2026-02-17', 'Chinese New Year'],
      ['2026-02-18', 'Chinese New Year'], ['2026-03-21', 'Hari Raya Puasa'],
      ['2026-04-03', 'Good Friday'], ['2026-05-01', 'Labour Day'],
      ['2026-05-27', 'Hari Raya Haji'], ['2026-05-31', 'Vesak Day'],
      ['2026-06-01', 'Vesak Day (observed)'], ['2026-08-09', 'National Day'],
      ['2026-08-10', 'National Day (observed)'], ['2026-11-08', 'Deepavali'],
      ['2026-11-09', 'Deepavali (observed)'], ['2026-12-25', 'Christmas Day']
    ],

    clients: {

      FITNESSFIRST: {
        displayName: 'Fitness First', billingEntity: 'FITNESS FIRST SINGAPORE',
        type: 'A', rootFolderId: '1Luvloyltw6AumOBZmMrPMU1p56F-vUAU',
        aeFolderNames: ['FF', 'FITNESS FIRST'],
        schedule: { days: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], sessions: ['AM','PM'] },
        items: FF_ITEMS, synonyms: FF_SYNS,
        outlets: {
          WG:      { name:'Westgate',         factoryFolderId:'1EBxsvUUTNvkVBSDkMPLMBcEEHMYrZ9UW' },
          '100AM': { name:'100AM',            factoryFolderId:'1CKfH6R5NvDKWL3s-IDxLDEUgRMlEkko1' },
          MT:      { name:'Marina Tower',     factoryFolderId:'1sZxSM6pRACkiPMPj6PZyxwyPkzEcrHV4', closedSundayPH:true },
          PG:      { name:'Paragon',          factoryFolderId:'15uafnwx4lhG_AClaXOp8S7JpByc1cWYz' },
          AMK:     { name:'Ang Mo Kio',       factoryFolderId:'1wFNorZ3fojWqeIkyNy3Qi5IQC6DATkwh',
                     items:['Bath Towel','Hand Towel/Face Towel','Hammock'] },
          OGS:     { name:'Orchard Gateway',  factoryFolderId:'1cJwRJO-6oh2fvNs4VHz3GtztvJUDk4AG' },
          ORQ:     { name:'One Raffles Quay', factoryFolderId:'11e_OdbaeZs_DnkUGq9oS6hKiLZ0zk7eY',
                     chargeColumns:['BT Min Charge','Extra Trip Charge','PH Charge'],
                     schedule:{ days:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], sessions:['AM','PM'],
                                extraSessions:{ '3RD':['Mon','Tue','Wed','Thu','Fri'] } } },
          CT:      { name:'Cross Street',     factoryFolderId:'1EcLmaMnLxl3lBImHHhshOF42QtwaZzgl', closedSundayPH:true },
          MP:      { name:'Millenia Point',   factoryFolderId:'1wDDjMRR-H72w8zkVoIT_Br_dS4eroXnw', closedSundayPH:true },
          FP:      { name:'Funan Point',      factoryFolderId:'1lxFKHyOrUDNVLBbFjrFr4FJmWD1fizpa' },
          BG:      { name:'Bugis',            factoryFolderId:'1gffkbc0hXMzPd4Q0uao0Q0-zX7b9XrR7' },
          TM:      { name:'Tampines',         factoryFolderId:'1e_gdk5UsLDfWIPEo-c1cMe0sBcnbnoPJ',
                     items:['Bath Towel','Hand Towel/Face Towel','Hammock'] },
          PL:      { name:'Plaza',            factoryFolderId:'1EiLHk0d8H4ATfCfM4Lypja4L_eKq459S' }
        }
      },

      /* Junction 10 — same operation, separate billing entity, own tracker */
      CELEBRITYFITNESS: {
        displayName: 'Celebrity Fitness — Junction 10',
        billingEntity: 'CELEBRITY FITNESS SINGAPORE',
        type: 'A', rootFolderId: '1Luvloyltw6AumOBZmMrPMU1p56F-vUAU',
        aeFolderNames: ['FF', 'FITNESS FIRST'],
        schedule: { days: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], sessions: ['AM'] },
        items: FF_ITEMS, synonyms: FF_SYNS,
        outlets: {
          J10: { name:'Junction 10', factoryFolderId:'1bquxJVIdym6Qy0VfU-yR-46UmJO_33fK',
                 items:['Bath Towel','Hand Towel/Face Towel','Hammock'] }
        }
      },

      EVOLVE: {
        displayName: 'Evolve MMA', billingEntity: 'EMMA II PTE LTD',
        type: 'A', rootFolderId: '13on3dzbnYjbBhhZsWW8t-h4cg05SxALE',
        aeFolderNames: ['EVOLVE'],
        schedule: { days: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], sessions: [''] },
        items: ['Bath Towel'],
        synonyms: { 'bt':'Bath Towel', 'bathtowel':'Bath Towel', 'towel':'Bath Towel' },
        outlets: {
          RAFFLES:   { name:'Raffles',     factoryFolderId:'1uWSxc2Fihn_aNAY8mz3dvoqpv_nVz5XG', aliases:['EVOLVER','EVR'] },
          ORCHARD:   { name:'Orchard',     factoryFolderId:'1UXNx_ciFKMTNVANO3jtc-MVf07K4kWbI', aliases:['EVOLVEO','EVO'] },
          STARVISTA: { name:'Star Vista',  factoryFolderId:'1UhX6kNp8FGX9yVL_c-M0kpQryYE3H7ZI', aliases:['EVOLVES','EVS'] }
        }
      },

      COLIWOOAS: {
        displayName: 'Coliwoo (Arab Street)', billingEntity: 'COLIWOO (ARAB) PTE LTD',
        type: 'B', rootFolderId: '16qvgfxMV2oQkDXU8rJCBwq7lKars4Ba0',
        aeFolderNames: [], splitQuantities: true,
        schedule: { days: ['Mon','Wed','Fri'], sessions: [''] },
        items: ['Bed Sheet (K)','Bed Sheet (Q)','Bed Sheet (S)',
                'Duvet Cover (K)','Duvet Cover (Q)','Duvet Cover (S)',
                'Duvet Insert (Q)','Duvet Insert (S)','Duvet Insert (K)',
                'Mattress Protector (Q)','Mattress Protector (S)','Mattress Protector (K)',
                'Pillow Case','Pillow Cushion','Pillow protector',
                'Bath Towel','Hand Towel','Bath Mat'],
        synonyms: { 'pillow':'Pillow Cushion', 'pillowcushion':'Pillow Cushion',
                    'pillowprotector':'Pillow protector', 'pillowcase':'Pillow Case',
                    'bathmat':'Bath Mat', 'bt':'Bath Towel', 'ht':'Hand Towel' },
        outlets: { AS: { name:'Arab Street', factoryFolderId:'1xKJNDY7Tp9Js_rUDjGJGcyt8GNV_MJHW' } }
      },

      IMPERIAL: {
        displayName: 'Imperial Treasure', billingEntity: 'IMPERIAL TREASURE',
        type: 'B', rootFolderId: '1plHllxWokezWdZStskHGtW3h1BBpuMXS',
        aeFolderNames: [],
        schedule: { days: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], sessions: ['AM'] },
        items: ['Table Cloth','Napkin','Cook Jacket/ Chef Top','T-Shirt','Blouse/Shirt',
                'Skirt','Trousers/ Pants','Blazer/ Jacket D/C','Apron','Scarf',
                'Table Cloth (180S)','Table Cloth (72")','Table Cloth (S)',
                'Table Cloth (205)','Table Cloth (240)','Table Cloth (270)',
                'Table Cloth (275)','Table Cloth (305)','Table Cloth (345)',
                'Chef Hat','Waitress Top','Sofa cover'],
        synonyms: { 'tablecloth':'Table Cloth', 'tc':'Table Cloth',
                    'cookjacket':'Cook Jacket/ Chef Top', 'cheftop':'Cook Jacket/ Chef Top',
                    'chefjacket':'Cook Jacket/ Chef Top', 'cookjacketcheftop':'Cook Jacket/ Chef Top',
                    'blouse':'Blouse/Shirt', 'shirt':'Blouse/Shirt', 'blouseshirt':'Blouse/Shirt',
                    'trousers':'Trousers/ Pants', 'pants':'Trousers/ Pants',
                    'trouserspants':'Trousers/ Pants', 'blazer':'Blazer/ Jacket D/C',
                    'jacket':'Blazer/ Jacket D/C', 'blazerjacketdc':'Blazer/ Jacket D/C',
                    'chefhat':'Chef Hat', 'waitresstop':'Waitress Top', 'sofacover':'Sofa cover' },
        outlets: {
          TCL: { name:'MBS Teochew (TCL1)', factoryFolderId:'1MR1kn7NrAK5HVPtb93hmYo2pQ58QdkiH',
                 items:['Table Cloth','Napkin','Cook Jacket/ Chef Top','T-Shirt','Blouse/Shirt','Skirt',
                        'Trousers/ Pants','Blazer/ Jacket D/C','Apron','Scarf',
                        'Table Cloth (240)','Table Cloth (275)','Table Cloth (305)','Chef Hat'] },
          MBS: { name:'Marina Bay Sands (MBSL2)', factoryFolderId:'10CQSoDFLKxc5uugY3zbnyMriL7CAnN3I',
                 items:['Table Cloth','Napkin','Cook Jacket/ Chef Top','T-Shirt','Blouse/Shirt','Skirt',
                        'Trousers/ Pants','Blazer/ Jacket D/C','Apron',
                        'Table Cloth (180S)','Table Cloth (72")','Table Cloth (S)','Waitress Top'] },
          AS:  { name:'Asia Square', factoryFolderId:'1p-ixDLRo_wkzSum8Cz9iiRhPuU_jjBBi',
                 items:['Table Cloth','Napkin','Cook Jacket/ Chef Top','T-Shirt','Blouse/Shirt','Skirt',
                        'Trousers/ Pants','Blazer/ Jacket D/C','Apron','Scarf',
                        'Table Cloth (180S)','Table Cloth (72")','Table Cloth (S)','Chef Hat'] },
          SPD: { name:'Jewel Super Peking Duck (SPDJ)', factoryFolderId:'1xOsNjL-coREnO7xhor2F64n3XOBfCZAD',
                 items:['Table Cloth','Napkin','Cook Jacket/ Chef Top','T-Shirt','Blouse/Shirt','Skirt',
                        'Trousers/ Pants','Blazer/ Jacket D/C','Apron',
                        'Table Cloth (205)','Table Cloth (240)','Table Cloth (270)','Table Cloth (345)',
                        'Scarf','Sofa cover'] },
          YDX: { name:'Jewel Yi Dian Xin (YDXJ)', factoryFolderId:'1qKRXCLHTi_bmaVq_2yno8581hCzWCAPM',
                 items:['Table Cloth','Napkin','Cook Jacket/ Chef Top','T-Shirt','Blouse/Shirt','Skirt',
                        'Trousers/ Pants','Blazer/ Jacket D/C','Apron',
                        'Table Cloth (180S)','Table Cloth (72")','Table Cloth (S)','Chef Hat'] }
        }
      }
    }
  };
}

/* Proves the thinking setting is reaching the API rather than silently
   falling back to the default. Run it after any change to SETTINGS. */
function checkThinking() {
  loadConfig_();
  Logger.log('Model          : ' + CONFIG.GEMINI_MODEL);
  Logger.log('Thinking level : ' + (CONFIG.THINKING_LEVEL ||
             '*** NOT SET — Gemini will use its default, medium ***'));
  Logger.log('Sent to Gemini : ' + JSON.stringify(genConfig_()));
}

/*
 * One real photo, one real call. Proves the request shape is accepted before
 * the hourly run finds out the hard way and strikes out a day's DOs.
 * Costs about one read. Writes nothing.
 */
function testOneRead() {
  loadConfig_();
  Logger.log('Model          : ' + CONFIG.GEMINI_MODEL);
  Logger.log('Thinking level : ' + (CONFIG.THINKING_LEVEL || '(not set — Gemini default)'));
  Logger.log('Sent to Gemini : ' + JSON.stringify(genConfig_()));
  Logger.log('');

  /* Any recent factory photo will do. */
  var file = null, client = null, code = null;
  var keys = Object.keys(CONFIG.CLIENTS);
  for (var i = 0; i < keys.length && !file; i++) {
    var c = CONFIG.CLIENTS[keys[i]];
    var codes = Object.keys(c.outlets);
    for (var j = 0; j < codes.length && !file; j++) {
      var fid = c.outlets[codes[j]].factoryFolderId;
      if (!fid) continue;
      try {
        var files = DriveApp.getFolderById(fid).getFiles();
        while (files.hasNext()) {
          var f = files.next();
          if (isImage_(f)) { file = f; client = c; code = codes[j]; break; }
        }
      } catch (e) { /* try the next outlet */ }
    }
  }
  if (!file) { Logger.log('No photo found to test with.'); return; }

  Logger.log('Testing on : ' + file.getName());
  try {
    var r = extractDO_(file, client, outletItems_(client, code));
    Logger.log('');
    Logger.log('✓ THE REQUEST WORKS.');
    Logger.log('   DO number : ' + (r.do_number || '(not read)'));
    Logger.log('   date      : ' + (r.date || '(not read)'));
    Logger.log('   items     : ' + ((r.items || []).length));
    Logger.log('   confidence: ' + r.overall_confidence);
    Logger.log('');
    Logger.log('Safe to run runPipeline.');
  } catch (e) {
    Logger.log('');
    Logger.log('✗ THE REQUEST FAILED — do NOT run runPipeline yet.');
    Logger.log('   ' + e.message);
    Logger.log('');
    Logger.log('An HTTP 400 here means the request body is wrong — check the last');
    Logger.log('thing you changed. Nothing has been written and nothing struck out.');
  }
}