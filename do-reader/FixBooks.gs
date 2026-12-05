/*
 * One-off repair: the reader adopted the LTP app's "SKU COUNT — …" sheet as a
 * DO OCR TRACKER book, because nameFits_ only checked client name + month.
 *
 * Run ONLY after the nameFits_ edit in Code.gs is saved (see EDITS.md, Edit F).
 *
 *   checkSkuBooks()   – read-only. Logs every stored tracker that is really a
 *                       SKU COUNT file. Safe to run any time.
 *   fixSkuBooks()     – for each one: makes a proper DO OCR TRACKER book, copies
 *                       the outlet tabs across, then removes them from the SKU file.
 *                       Sheet1 (the app's SKU counts) is never touched.
 */

function skuBooks_() {
  var props = PropertiesService.getScriptProperties().getProperties(), out = [];
  Object.keys(props).forEach(function (k) {
    if (k.indexOf('tracker_') !== 0) return;
    var name;
    try { name = DriveApp.getFileById(props[k]).getName(); } catch (e) { return; }
    if (/^\s*SKU COUNT/i.test(name)) out.push({ prop: k, id: props[k], name: name });
  });
  return out;
}

function checkSkuBooks() {
  var bad = skuBooks_();
  if (!bad.length) { Logger.log('All tracker books are real DO OCR TRACKER books.'); return; }
  bad.forEach(function (b) { Logger.log('WRONG BOOK  ' + b.prop + '  →  ' + b.name); });
}

function fixSkuBooks() {
  CONFIG = null; loadConfig_();
  var props = PropertiesService.getScriptProperties();
  skuBooks_().forEach(function (b) {
    // prop is tracker_<CLIENTKEY>_<MMMYYYY>
    var m = b.prop.match(/^tracker_(.+)_([A-Z]{3})(\d{4})$/);
    if (!m) { Logger.log('Skip ' + b.prop); return; }
    var key = m[1], c = CONFIG.CLIENTS[key];
    if (!c) { Logger.log('Skip ' + b.prop + ': no client ' + key); return; }
    var d = new Date(+m[3], 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.indexOf(m[2]) / 3, 15);

    var old = SpreadsheetApp.openById(b.id);
    props.deleteProperty(b.prop);
    var ss = trackerSs_(c, key, d);
    if (ss.getId() === b.id) {
      props.setProperty(b.prop, b.id);
      throw new Error('Still picking the SKU file. Save the nameFits_ edit in Code.gs first.');
    }

    Object.keys(c.outlets).forEach(function (code) {
      var src = old.getSheetByName(code);
      if (!src) return;
      var had = ss.getSheetByName(code);
      if (had) ss.deleteSheet(had);          // empty prefilled tab, replace with the real one
      src.copyTo(ss).setName(code);
      old.deleteSheet(src);
      Logger.log('Moved ' + code + ' → ' + ss.getName());
    });
    refreshSummary_(ss, c);

    var left = old.getSheets().map(function (s) { return s.getName(); });
    Logger.log('Fixed ' + key + ': ' + ss.getUrl() + '\n  SKU file now has: ' + left.join(', '));
  });
  Logger.log('Done.');
}
