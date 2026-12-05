# Drive Sync → DO OCR CONTROL: compare with what the DO reader actually has on every check, instead of only
# noticing changes since a baseline. Anything in the app the reader is missing (a client, or an outlet) is queued
# in FROM APP once. An outlet of a client whose outlets are billed separately (Coliwoo: one reader client per
# outlet, each its own billing entity) becomes its own reader client, e.g. COLIWOO_ORCHARD.
P='/Users/mal/Desktop/LTP app/app/drive-sync/Code.gs'
s=open(P,encoding='utf-8').read()
def rep(a,b):
    global s; assert s.count(a)==1,(s.count(a),a[:80]); s=s.replace(a,b)
rep("""  apps.forEach(c => {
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
    items.filter(i => w.i.indexOf(i) === -1).forEach(i => (rk.length ? rk : [home]).forEach(k => {""",
"""  // queued before (any status) → not again. To retry one, delete its FROM APP row.
  const fa0 = ss.getSheetByName('FROM APP'), seen = {};
  if (fa0 && fa0.getLastRow() > 1) fa0.getRange(2, 2, fa0.getLastRow() - 1, 3).getValues()
    .forEach(r => { seen[r[0] + '|' + r[1]] = 1; seen[r[0] + '|' + r[1] + '|' + r[2]] = 1; });
  const title = o => String(o).toLowerCase().replace(/\\b[a-z]/g, x => x.toUpperCase());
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
    items.filter(i => w.i.indexOf(i) === -1).forEach(i => (rk.length ? rk : [home]).forEach(k => {""")
rep(""" *     FROM APP   clients / outlets / items added in the app, carried out by the DO reader's next run""",
""" *     FROM APP   clients / outlets in the app that the DO reader does not have yet (checked every run, so a new
 *                outlet is picked up whenever it is added), and items added in the app; the DO reader carries
 *                them out on its next hourly run and builds every month's tracker for them from then on""")
open(P,'w',encoding='utf-8').write(s);print('p23 applied')
