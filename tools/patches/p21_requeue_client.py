# One-off: pass a client that was already in the app (before FROM APP existed) to the DO reader as if just added.
P='/Users/mal/Desktop/LTP app/app/drive-sync/Code.gs';s=open(P,encoding='utf-8').read()
a="/* ---------- production entries → Production tracker"
assert s.count(a)==1
s=s.replace(a,"""/* One-off, run from the editor: a client that was in the app before FROM APP existed is not in the DO reader.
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

""" + a)
open(P,'w',encoding='utf-8').write(s);print('p21 applied')
