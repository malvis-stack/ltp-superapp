# Drive Sync: every minute ask the push function to ring due dryer loads / gas emergencies,
# email a GAS EMERGENCY to the report list, and send the Monday report (C2–C4).
P='/Users/mal/Desktop/LTP app/app/drive-sync/Code.gs'
s=open(P,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:80]); s=s.replace(a,b)

rep(""" *   DO OCR CONTROL (the DO reader's settings sheet)""",""" *   Email (to Settings → Reports → "Email every Monday" addresses)
 *     every Monday morning: last week's report · at once: any GAS EMERGENCY pressed in the app
 *   Phone alarms: every minute it asks the app's "push" function to ring due dryer loads and gas emergencies
 *
 *   DO OCR CONTROL (the DO reader's settings sheet)""")
rep("""    const schedWaiting = waiting('schedule_exports?select=id&drive_status=eq.pending&limit=1');
    if (!photosWaiting && !schedWaiting && !sheetsDue) return;""",
"""    const schedWaiting = waiting('schedule_exports?select=id&drive_status=eq.pending&limit=1');
    try { pingPush_(); } catch (e) { console.error('pingPush_: ' + e); }
    if (waiting('alerts?select=id&mailed_at=is.null&limit=1')) try { mailAlerts_(); } catch (e) { console.error('mailAlerts_: ' + e); }
    try { weeklyReport_(false); } catch (e) { console.error('weeklyReport_: ' + e); }
    if (!photosWaiting && !schedWaiting && !sheetsDue) return;""")
rep("""function sbFile_(path) {""","""function sbRpc_(name, args) {
  const c = cfg_();
  const r = UrlFetchApp.fetch(c.url + '/rest/v1/rpc/' + name, { method: 'post', contentType: 'application/json', payload: JSON.stringify(args || {}),
    headers: { apikey: c.key }, muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Supabase ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function sbFile_(path) {""")
s=s.rstrip('\n')+"""

/* ---------- phone alarms, gas emergency email, Monday report ---------- */
// The push function only sends what is due and marks it sent, so calling it every minute is safe.
function pingPush_() {
  const c = cfg_();
  const r = UrlFetchApp.fetch(c.url + '/functions/v1/push', { method: 'post', contentType: 'application/json', payload: '{}',
    headers: { apikey: c.key }, muteHttpExceptions: true });
  const code = r.getResponseCode();
  if (code >= 300 && code !== 404) console.error('push ' + code + ': ' + r.getContentText().slice(0, 200));   // 404 = not deployed yet
}
function mailList_() {
  const r = sb_('app_config?select=value&key=eq.reportMail');
  const v = r.length ? r[0].value : [];
  return (Array.isArray(v) ? v : []).map(String).filter(e => /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(e));
}
function mailAlerts_() {
  const list = sb_('alerts?select=*&mailed_at=is.null&order=at.asc&limit=10');
  if (!list.length) return;
  const to = mailList_();
  list.forEach(a => {
    const who = (sb_('staff?select=name&id=eq.' + a.by)[0] || {}).name || 'someone';
    const when = Utilities.formatDate(new Date(a.at), TZ, 'd MMM yyyy, HH:mm');
    if (to.length && Date.now() - new Date(a.at).getTime() < 6 * 3600000) {
      MailApp.sendEmail({ to: to.join(','), subject: '🚨 GAS EMERGENCY pressed at the factory · ' + hm_(a.at),
        body: 'GAS EMERGENCY was pressed in LaundryTrack by ' + who + ' at ' + when + '.\\n\\n' +
              'Staff are told to switch OFF all dryers, close the gas valve and message the supervisor.\\n' +
              (a.closed_at ? 'It has already been marked all clear.\\n' : 'It shows on every phone until a supervisor taps "All clear".\\n') +
              '\\nhttps://app.tinylaundries.com' });
    }
    sbPatch_('alerts?id=eq.' + a.id, { mailed_at: new Date().toISOString() });
  });
}
function addDays_(ymd, n) { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// Monday from 07:00: last week's work days (Monday 06:00 → Monday 06:00), once.
function weeklyReport_(force) {
  const now = new Date(), P = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  if (!force && (Utilities.formatDate(now, TZ, 'u') !== '1' || +Utilities.formatDate(now, TZ, 'H') < 7 || P.getProperty('REPORT_SENT') === today)) return;
  const to = mailList_();
  if (!to.length) { if (!force) P.setProperty('REPORT_SENT', today); Logger.log('No report addresses set in the app (Reports → Email every Monday).'); return; }
  const d0 = addDays_(today, -7), d1 = addDays_(today, -1);
  const by = {}; sbRpc_('report_days', { d_from: d0, d_to: d1 }).forEach(r => by[r.day] = r);
  const cfg = {}; sb_('app_config?select=key,value&key=in.(washerKg,lpgKg)').forEach(r => cfg[r.key] = r.value);
  const lpgKg = Number(cfg.lpgKg) || 50, size = w => Number((cfg.washerKg || {})[w]) || 0;
  const nice = d => Utilities.formatDate(new Date(d + 'T12:00:00Z'), TZ, 'EEE d MMM');
  const f = (n, dp) => (Math.round(n * Math.pow(10, dp || 0)) / Math.pow(10, dp || 0)).toLocaleString('en-GB');
  const rows = [], tot = { imp: 0, was: 0, t: 0, dry: 0, pck: 0, lpg: 0 };
  for (let d = d0; d <= d1; d = addDays_(d, 1)) {
    const x = by[d] || {}, w = x.washers || {};
    const r = { d, imp: +x.imp || 0, was: Object.keys(w).reduce((a, k) => a + w[k], 0),
      t: Object.keys(w).reduce((a, k) => a + w[k] * size(k), 0) / 1000, dry: +x.dry || 0, pck: +x.pck || 0, lpg: +x.lpg || 0 };
    Object.keys(tot).forEach(k => tot[k] += r[k]); rows.push(r);
  }
  const perT = r => r.t ? f(r.lpg * lpgKg / r.t, 1) : '–';
  const head = ['Work day', 'Bags in', 'Washer loads', 'Tonnes', 'Dryer loads', 'Packed (bags · trolleys · hangers)', 'LPG cylinders', 'LPG kg per tonne'];
  const line = (r, b) => [b ? 'Total' : nice(r.d), f(r.imp), f(r.was), f(r.t, 2), f(r.dry), f(r.pck), f(r.lpg), perT(r)];
  const td = (v, b, i) => '<td style="padding:4px 10px;border-bottom:1px solid #ddd;' + (i ? 'text-align:right;' : '') + (b ? 'font-weight:bold;' : '') + '">' + v + '</td>';
  const html = '<p>LTP factory report for the week ' + nice(d0) + ' to ' + nice(d1) + ' (work days run 06:00 to 06:00).</p>' +
    '<table style="border-collapse:collapse;font:14px Arial"><tr>' + head.map(h => '<th style="padding:4px 10px;text-align:left;background:#ece6ff">' + h + '</th>').join('') + '</tr>' +
    rows.map(r => '<tr>' + line(r).map((v, i) => td(v, false, i)).join('') + '</tr>').join('') +
    '<tr>' + line(tot, true).map((v, i) => td(v, true, i)).join('') + '</tr></table>' +
    '<p style="color:#666">Tonnes = washer loads × washer size (Settings → Machines & lists). LPG at ' + lpgKg + ' kg a cylinder. ' +
    'DO mismatches are in the app (DO cross-check) and in the DO reader\\'s MISMATCH emails.<br>Open the app for the full report: https://app.tinylaundries.com</p>';
  const text = head.join(' | ') + '\\n' + rows.map(r => line(r).join(' | ')).join('\\n') + '\\n' + line(tot, true).join(' | ');
  MailApp.sendEmail({ to: to.join(','), subject: 'LTP weekly report · ' + nice(d0) + ' – ' + nice(d1), body: text, htmlBody: html });
  if (!force) P.setProperty('REPORT_SENT', today);
  Logger.log('Weekly report sent to ' + to.join(', '));
}
// Run this once from the editor: it asks for permission to send email and sends last week's report now.
function sendWeeklyReportNow() { weeklyReport_(true); }
"""
open(P,'w',encoding='utf-8').write(s);print('p18 applied')
