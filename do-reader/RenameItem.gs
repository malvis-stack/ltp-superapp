/*
 * One-off: rename a billing item everywhere the DO reader keeps it, so the
 * name matches what the LTP app sends.
 *   ITEMS tab · SYNONYMS "Maps To" · row-6 headers on this month's outlet tabs · summary
 * Older months' books keep the old header (already billed).
 *
 * Run fixImperialTableCloth() once.
 */
function fixImperialTableCloth() {
  renameItem_('IMPERIAL', 'Table Cloth (180S)', 'Table Cloth (180)');
  renameItem_('IMPERIAL', 'Table Cloth (72")', 'Table Cloth (72)');
}

function renameItem_(key, from, to) {
  var ctl = controlSs_(), n = 0;
  [['ITEMS', 1, 2], ['SYNONYMS', 1, 3]].forEach(function (t) {
    var sh = ctl.getSheetByName(t[0]), v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++)
      if (String(v[i][t[1] - 1]).trim() === key && String(v[i][t[2] - 1]).trim() === from) {
        sh.getRange(i + 1, t[2]).setValue(to); n++;
      }
  });
  Logger.log(key + ': ' + from + ' → ' + to + ' in ' + n + ' control row(s)');

  CONFIG = null; loadConfig_();
  var c = CONFIG.CLIENTS[key], now = new Date(), ss = trackerSs_(c, key, now);
  Object.keys(c.outlets).forEach(function (code) {
    var tab = ss.getSheetByName(code);
    if (!tab) return;
    var hdr = tab.getRange(6, 1, 1, tab.getLastColumn()).getValues()[0];
    var j = hdr.map(function (h) { return String(h).trim(); }).indexOf(from);
    if (j > -1) { tab.getRange(6, j + 1).setValue(to); Logger.log('  ' + ss.getName() + ' / ' + code + ' header fixed'); }
  });
  refreshSummary_(ss, c);
}
