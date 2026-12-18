/**
 * One-off clean-up: driver photos for a 3rd (or 2nd) trip that the reader
 * wrongly filed as a "TOP UP" row, billing that trip twice.
 *
 * For every tracker book of this month and last month, on every outlet tab:
 * a "TOP UP <trip>" row is moved back onto its own <trip> row when
 *   - that row is for the same date and trip,
 *   - that row has no driver photo yet, and
 *   - the DO numbers agree (or one of them is blank).
 * The driver photo and figures go onto the trip's row, it is re-checked
 * against the factory figures, and the duplicate TOP UP row is deleted.
 * Real top ups (the trip's row already has its driver photo, or a different
 * DO number) are left alone.
 *
 * Safe to run more than once. Every change is written to the log. If anything
 * looks wrong, File → Version history on the tracker puts it back.
 */
function fixTopUpTrips() {
  var cfg = loadConfig_();
  var now = new Date();
  var months = [new Date(now.getFullYear(), now.getMonth(), 1),
                new Date(now.getFullYear(), now.getMonth() - 1, 1)];
  var moved = 0, kept = 0;

  Object.keys(cfg.CLIENTS).forEach(function (key) {
    var client = cfg.CLIENTS[key];
    months.forEach(function (d) {
      var ss = findBookByName_(client, d);
      if (!ss) return;
      ss.getSheets().forEach(function (tab) {
        var code = tab.getName();
        if (code === 'SUMMARY' || !client.outlets[code]) return;
        var r = fixTopUpTab_(tab, client, code, ss.getName());
        moved += r.moved; kept += r.kept;
      });
    });
  });

  Logger.log('Done. ' + moved + ' driver photo(s) moved back onto their trip row; ' +
             kept + ' real top up(s) left as they are.');
}

function fixTopUpTab_(tab, client, code, book) {
  var c = cols_(client, code);
  var items = outletItems_(client, code);
  var last = tab.getLastRow();
  var out = { moved: 0, kept: 0 };
  if (last < DATA_START) return out;
  var v = tab.getRange(DATA_START, 1, last - DATA_START + 1, c.width).getValues();

  function cell(row, col) { return v[row][col - 1]; }
  function json(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function doOf(row) { return String(cell(row, c.doNo) || '').replace(/^'/, '').trim(); }

  var drop = [];
  for (var i = 0; i < v.length; i++) {
    var ses = String(cell(i, c.session) || '');
    if (!/^TOP UP /.test(ses) || String(cell(i, c.status)) !== 'TOP UP') continue;
    var trip = ses.replace(/^TOP UP /, '');
    var date = rowDateText_(cell(i, c.date));

    var own = -1;
    for (var k = 0; k < v.length; k++)
      if (k !== i && rowDateText_(cell(k, c.date)) === date && String(cell(k, c.session)) === trip) { own = k; break; }

    var tu = doOf(i), mine = own < 0 ? '' : doOf(own);
    if (own < 0 || String(cell(own, c.dPhoto) || '') || (tu && mine && tu !== mine)) {
      out.kept++;
      Logger.log('Kept as a real top up: ' + book + ' / ' + code + ' ' + date + ' ' + ses + ' DO ' + tu);
      continue;
    }

    var fq = json(cell(own, c.fJson)), dq = json(cell(i, c.dJson));
    var diffs = [];
    if (fq && dq) for (var n = 0; n < c.n; n++) {
      var a = Number(fq[n] || 0), b = Number(dq[n] || 0);
      if (a !== b) diffs.push((items[n] || client.items[n]) + ': factory ' + a + ' vs driver ' + b);
    }
    var row = DATA_START + own;
    var status = String(cell(own, c.status) || '');
    var detail = String(cell(own, c.detail) || '');
    if (status === 'PENDING-DRIVER' || status === 'OK' || status === '') {
      status = diffs.length ? 'MISMATCH' : 'OK';
      if (diffs.length) detail = diffs.join('; ') + ' — billing on the factory figures';
    } else if (diffs.length) {
      detail = (detail ? detail + '; ' : '') + 'Driver DO: ' + diffs.join('; ');
    }
    tab.getRange(row, c.dPhoto).setValue(cell(i, c.dPhoto));
    tab.getRange(row, c.dJson).setValue(cell(i, c.dJson));
    if (!mine && tu) tab.getRange(row, c.doNo).setValue("'" + tu);
    tab.getRange(row, c.status).setValue(status);
    tab.getRange(row, c.detail).setValue(detail);
    drop.push(DATA_START + i);
    out.moved++;
    Logger.log('Moved: ' + book + ' / ' + code + ' ' + date + ' ' + trip + ' DO ' + (tu || mine) +
               ' → ' + status + (diffs.length ? '  (' + diffs.join('; ') + ')' : ''));
  }

  drop.sort(function (a, b) { return b - a; }).forEach(function (r) { tab.deleteRow(r); });
  return out;
}
