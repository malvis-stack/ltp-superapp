# Part C: the last prototype features made real.
#  C1 Reports load past work days from the database (report_days in 012), Day no longer shows 30 days
#  C2 "Email every Monday" keeps the recipients list (app_config reportMail); the Drive Sync sends it
#  C3 GAS EMERGENCY is logged (alerts), shown on every phone, pushed to supervisors, emailed
#  C4 Dryer alarm rings when the app is closed (service worker + push function)
#  C5 Storage & clean-up shows real figures and really clears photos already copied to Drive
#  Also: lists over 1000 rows are read in pages (Supabase returns at most 1000 rows per request),
#        and the in-app alarm uses the service worker (new Notification() is not allowed on Android).
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,n=1):
    global s
    c=s.count(a); assert c==n,(c,a[:90]); s=s.replace(a,b)

# ---------- head: installable app (needed for alarms on iPhone) ----------
rep('<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n<link rel="manifest" href="/manifest.webmanifest">\n<meta name="theme-color" content="#6a55d6">\n<link rel="apple-touch-icon" href="/icon-192.png">\n<meta name="apple-mobile-web-app-capable" content="yes">')

# ---------- defaults ----------
rep("Object.assign(D.cfg,{dryMins:{},washerKg:{},dryWarn:5,lpgKg:50,priority:[],rosterUsers:[]});",
    "Object.assign(D.cfg,{dryMins:{},washerKg:{},dryWarn:5,lpgKg:50,priority:[],rosterUsers:[],reportMail:[]});")

# ---------- paging + shared DO mapping ----------
old_map="""const dos=ds.map(r=>({id:r.id,client:r.client,outlet:r.outlet,date:r.do_date,session:r.session||'',doNo:r.do_no||'',by:nmOf(r.by),at:tOf(r.created_at),state:r.state,conf:+r.conf||0,ocr:r.ocr||{},torn:r.torn||{},driver:r.driver||undefined,file:r.file_name,amended:r.replacement,ph:r.photo_id?[r.photo_id]:[],ts:r.created_at})).filter(x=>!wDo.has(x.id));"""
rep(old_map,"const dos=ds.map(doOf).filter(x=>!wDo.has(x.id));")
rep("const tOf=ts=>new Date(ts).toTimeString().slice(0,5);\n",
"""const tOf=ts=>new Date(ts).toTimeString().slice(0,5);
const doOf=r=>({id:r.id,client:r.client,outlet:r.outlet,date:r.do_date,session:r.session||'',doNo:r.do_no||'',by:nmOf(r.by),at:tOf(r.created_at),state:r.state,conf:+r.conf||0,ocr:r.ocr||{},torn:r.torn||{},driver:r.driver||undefined,file:r.file_name,amended:r.replacement,ph:r.photo_id?[r.photo_id]:[],ts:r.created_at});
/* Supabase hands back at most 1000 rows per request; longer lists are read 1000 at a time */
async function allRows(mk){let out=[];for(let i=0;;i+=1000){const r=await mk().range(i,i+999);if(r.error)return r;out=out.concat(r.data);if(r.data.length<1000)return {data:out,error:null}}}
""")
rep("""  SB.from('entries').select('*').eq('void',false).or(`work_date.gte.${from},delivery_date.gte.${from}`).order('created_at'),""",
    """  allRows(()=>SB.from('entries').select('*').eq('void',false).or(`work_date.gte.${from},delivery_date.gte.${from}`).order('created_at').order('id')),""")
rep("""  SB.from('checks').select('*').gte('work_date',from),
  SB.from('photos').select('*').gte('photo_date',from).eq('cleared',false)]);
 R.forEach(r=>{if(r.error)throw r.error});const [en,ex,dl,ck,ph]=R.map(r=>r.data);""",
"""  allRows(()=>SB.from('checks').select('*').gte('work_date',from).order('created_at').order('id')),
  allRows(()=>SB.from('photos').select('*').gte('photo_date',from).eq('cleared',false).order('created_at').order('id')),
  SB.from('alerts').select('*').is('closed_at',null).gte('at',new Date(Date.now()-12*3600000).toISOString()).order('at',{ascending:false})]);
 R.forEach((r,i)=>{if(r.error&&i<5)throw r.error});const [en,ex,dl,ck,ph]=R.map(r=>r.data);
 if(!R[5].error)gotAlerts(R[5].data);""")
rep("""  SB.from('dos').select('*').eq('void',false).gte('do_date',addDays(TD,-14)).order('created_at'),""",
    """  allRows(()=>SB.from('dos').select('*').eq('void',false).gte('do_date',addDays(TD,-14)).order('created_at').order('id')),""")
rep("""  SB.from('sku_counts').select('*').gte('count_date',addDays(TD,-62)).order('count_date'),""",
    """  allRows(()=>SB.from('sku_counts').select('*').gte('count_date',addDays(TD,-62)).order('count_date').order('id')),""")

# ---------- C1 reports ----------
rep("""function report(){
 const per=U.rp||'Week';const n={Day:1,Week:7,Month:30}[per];const h=D.hist.slice(-Math.max(0,n-1));""",
"""/* past work days come from report_days (supabase/012); today is counted live on this phone */
async function loadHist(){U.histAt=Date.now();U.histErr=0;const from=addDays(TD,-30),to=addDays(TD,-1),cut=addDays(TD,-14);
 try{const [r,od]=await Promise.all([SB.rpc('report_days',{d_from:from,d_to:to}),allRows(()=>SB.from('dos').select('*').eq('void',false).gte('do_date',from).lt('do_date',cut).order('created_at').order('id'))]);
  if(r.error)throw r.error;if(od.error)throw od.error;
  const pool=[...od.data.map(doOf),...D.dos.filter(x=>x.date>=cut)];const by={};r.data.forEach(x=>by[x.day]=x);const H=[];
  for(let b=30;b>=1;b--){const d=addDays(TD,-b),x=by[d]||{},w=x.washers||{},cap={};Object.entries(w).forEach(([k,n])=>{const c=capOf(k);cap[c]=(cap[c]||0)+n});
   H.push({date:d,imp:+x.imp||0,was:Object.values(w).reduce((a,n)=>a+n,0),dry:+x.dry||0,exp:+x.pck||0,cap,lpg:+x.lpg||0,mis:pool.filter(o=>o.date===d&&!o.void&&check(o).c==='bad').length})}
  D.hist=H}
 catch(e){console.error(e);U.histErr=1;U.histAt=Date.now()-540000}   // try again in about a minute
 if(me)render()}
const histRows=n=>n>1?D.hist.slice(-(n-1)):[];
function report(){
 const per=U.rp||'Week';const n={Day:1,Week:7,Month:30}[per];if(!U.histAt||Date.now()-U.histAt>600000||U.histFor!==TD){U.histFor=TD;loadHist()}const h=histRows(n);""")
rep("mis:D.dos.filter(d=>check(d).c==='bad').length,cap:tcap,","mis:D.dos.filter(d=>d.date===TD&&!d.void&&check(d).c==='bad').length,cap:tcap,")
rep(""" const rows=[...h,todayRow];const sum=k=>""",""" const rows=[...h,todayRow];U.rpRows=rows;const sum=k=>""")
rep("""<p class="sub">Built live from what staff tapped in. Copy into Excel or email it out.</p>""",
    """<p class="sub">Built live from what staff tapped in. Copy into Excel or email it out.</p>${per!=='Day'&&U.histErr?'<p class="note" style="color:var(--bad)">Past days could not be loaded. Trying again in a minute.</p>':per!=='Day'&&!D.hist.length?'<p class="note">Loading past days…</p>':''}""")
rep("""csvton(){const per=U.rp||'Week';const n={Day:1,Week:7,Month:30}[per];const rows=D.hist.slice(-Math.max(0,n-1));""",
    """csvton(){const rows=U.rpRows||[];""")
# C2 recipients
rep("""<button class="b" data-a="mailrep">Email every Monday</button></div></section></div>`;""",
"""<button class="b ${U.rpm?'on':''}" data-a="mailrep">Email every Monday${(D.cfg.reportMail||[]).length?' · '+D.cfg.reportMail.length:''}</button></div>
 ${U.rpm?`<div class="card2" style="margin-top:10px"><div class="lbl">Report emails</div><p class="note" style="margin-top:0">Every Monday morning the Drive Sync emails last week's report (Monday to Sunday) to these addresses. A GAS EMERGENCY is emailed to them too.</p>${can(3)?LE('cfg.reportMail','name@tinylaundries.com'):`<p class="note notr">${esc((D.cfg.reportMail||[]).join(', ')||'–')}</p><p class="note">Only a manager can change this list.</p>`}</div>`:''}</section></div>`;""")
rep("""mailrep(){toast('Prototype: scheduled emails come with the real build')},""","""mailrep(){U.rpm=!U.rpm;render()},""")
rep("""a.push(/synonyms$|\\.syn$/.test(k)?val.split(/\\s*[=→]\\s*/).slice(0,2):val);""",
    """if(k==='cfg.reportMail'&&!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(val)){toast(L1('That is not an email address','အီးမေးလ် လိပ်စာ မဟုတ်ပါ'));return}a.push(/synonyms$|\\.syn$/.test(k)?val.split(/\\s*[=→]\\s*/).slice(0,2):val);""")

# ---------- C3 gas emergency ----------
rep("""<p class="note">In the real app this also alerts every supervisor's phone and logs the time.</p>""",
    """<p class="note"><span>Logged at</span> <b class="notr">${esc(hhmm())}</b>. <span>Supervisors' phones are alerted now, and the managers on the report list get an email.</span></p>""")
rep(""" emergency(){openModal('emergency')},""",
""" emergency(){const id=uid();(D.alerts=D.alerts||[]).unshift({id,by:me.name,at:hhmm()});ALSEEN.add(id);sb({op:'insert',t:'alerts',row:{id,kind:'gas'}});pingPush('alerts');openModal('emergency');render()},
 gasclear(v){ask(L1('All clear?','ဘေးကင်းပြီလား?'),L1('Only press this when the gas is safe again. It is logged with your name.','ဓာတ်ငွေ့ ဘေးကင်းမှသာ နှိပ်ပါ။ သင့်အမည်ဖြင့် မှတ်တမ်းတင်မည်။'),L1('All clear','ဘေးကင်းပြီ'),()=>{sb({op:'update',t:'alerts',v,row:{closed_at:new Date().toISOString(),closed_by:me.id}});D.alerts=(D.alerts||[]).filter(a=>a.id!==v);toast(L1('All clear · logged with your name','ဘေးကင်းပြီ · သင့်အမည်ဖြင့် မှတ်တမ်းတင်ပြီး'));render()})},
 pushon(){enablePush(true).then(ok=>{toast(ok?L1('Phone alarms are on for this phone','ဤဖုန်းတွင် သတိပေးသံ ဖွင့်ပြီး'):L1('Alarms are blocked. Allow notifications for this app in the phone settings.','သတိပေးချက်များ ပိတ်ထားသည်။ ဖုန်း ဆက်တင်တွင် ဤအက်ပ်အတွက် အသိပေးချက်များကို ခွင့်ပြုပါ။'));render()})},""")

# ---------- C4 alarms: service worker + push ----------
rep("""const askNotify=()=>{try{if('Notification' in window&&Notification.permission==='default')Notification.requestPermission()}catch(e){}};""",
"""/* Phone alarms. The "push" function (supabase/functions/push) rings dryer loads and gas emergencies even when the
   app is closed; this phone only has to say "send my alarms here". A shared phone rings for whoever logged in last. */
const PUSHKEY=(window.LTP_CONFIG||{}).vapidPublicKey;
let SWREG=null;try{if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').then(r=>{SWREG=r}).catch(e=>console.warn('sw',e))}catch(e){}
const pushable=()=>!!(PUSHKEY&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
const b64u=s=>{const b=atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))};
async function enablePush(askNow){if(!pushable()||!me)return false;try{
 let perm=Notification.permission;if(perm==='default'&&askNow)perm=await Notification.requestPermission();if(perm!=='granted')return false;
 const reg=await Promise.race([navigator.serviceWorker.ready,new Promise((_,no)=>setTimeout(()=>no(new Error('service worker not ready')),8000))]);
 const sub=(await reg.pushManager.getSubscription())||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(PUSHKEY)});
 const r=await SB.rpc('save_push',{p_sub:sub.toJSON(),p_ua:navigator.userAgent.slice(0,200)});if(r.error)throw r.error;U.pushOn=true;return true}
 catch(e){console.warn('push',e);return false}}
const askNotify=()=>{enablePush(true)};
/* ask the push function to send now (it only sends what is due, so an extra call is harmless) */
async function pingPush(t){for(let i=0;i<40&&OUT.some(o=>o.t===t);i++)await new Promise(r=>setTimeout(r,500));try{await SB.functions.invoke('push',{body:{}})}catch(e){}}
function showNote(title,body,tag){try{if(!('Notification' in window)||Notification.permission!=='granted')return;if(SWREG&&SWREG.showNotification)SWREG.showNotification(title,{body,tag,renotify:true,icon:'/icon-192.png'});else new Notification(title,{body,tag})}catch(e){}}
const pushBtn=()=>pushable()&&!U.pushOn&&Notification.permission!=='denied'?`<button class="mini" data-a="pushon" style="margin-top:8px">🔔 Turn on phone alarms</button>`:'';
/* gas emergency: open alerts from the last 12 hours, on every phone */
const ALSEEN=new Set();
function gotAlerts(rows){const waitIns=new Set(OUT.filter(o=>o.t==='alerts'&&o.op==='insert').map(o=>o.row.id)),waitClose=new Set(OUT.filter(o=>o.t==='alerts'&&o.op==='update').map(o=>o.v));
 const list=[...rows.map(r=>({id:r.id,by:nmOf(r.by),at:tOf(r.at)})),...(D.alerts||[]).filter(a=>waitIns.has(a.id))].filter(a=>!waitClose.has(a.id));
 const fresh=list.filter(a=>!ALSEEN.has(a.id));fresh.forEach(a=>ALSEEN.add(a.id));D.alerts=list;
 if(fresh.length&&me){beep();toast('🚨 '+L1('GAS EMERGENCY','ဓာတ်ငွေ့ အရေးပေါ်')+' · '+fresh[0].by+' '+fresh[0].at)}}
const gasAlarm=()=>{const a=(D.alerts||[])[0];return a?`<div class="alarm" role="alert" style="background:var(--bad);color:#fff"><span>🚨 <b>GAS EMERGENCY</b> · <span>pressed by</span> <span class="notr">${esc(a.by)} ${esc(a.at)}</span> · <span>Dryers OFF, gas valve closed.</span></span>${can(2)?`<button class="mini" data-a="gasclear" data-v="${a.id}">All clear</button>`:''}</div>`:''};""")
rep("""try{if('Notification' in window&&Notification.permission==='granted')new Notification('LaundryTrack · Dryer',{body:msg,tag:r.id})}catch(e){}""",
    """showNote('LaundryTrack · Dryer',msg,r.id)""")
rep("""/* ================= dryer alarms =================""","""/* ================= dryer alarms (also rung by the push function when the app is closed) =================""")
rep("""${dryAlarm()}""","""${gasAlarm()}${dryAlarm()}""")
rep("""<br><button class="mini" data-a="logout" style="margin-top:8px">Switch user</button></div></nav>""",
    """<br><button class="mini" data-a="logout" style="margin-top:8px">Switch user</button>${pushBtn()}</div></nav>""")
rep("""<button class="mini" data-a="logout">Switch user</button></div>${inner}""","""<button class="mini" data-a="logout">Switch user</button>${pushBtn()}</div>${inner}""")
rep("""toast('This login is not active. Ask your manager.')}else flush()}""","""toast('This login is not active. Ask your manager.')}else{flush();enablePush(false)}}""")

# ---------- C5 storage ----------
a=s.index("const dayCount=d=>");b=s.index("const accessTable=()=>")
old=s[a:b]
assert old.count('function pgBlocks')==1 and old.count('const blab=')==1
blab=old[old.index('const blab='):old.index('const pgDoGb=')]
s=s[:a]+"""/* Settings → Storage & clean-up: real figures from storage_stats (supabase/012), Superadmin only */
let STG=null,PLOG=[],STGAT=0;
async function loadStorage(force){if(!me||!can(4)||(!force&&Date.now()-STGAT<600000))return;STGAT=Date.now();
 const [a,b]=await Promise.all([SB.rpc('storage_stats'),SB.from('purge_log').select('*').order('at',{ascending:false}).limit(40)]);
 if(a.error){console.error(a.error);STGAT=Date.now()-540000;return}STG=a.data||{};PLOG=b.error?[]:b.data;render()}
function pgBlocks(){if(!STG)return [];const out={};(STG.days||[]).forEach(x=>{const b=blockOf(x.d);const o=out[b.k]=out[b.k]||{...b,n:0,bytes:0,saved:0};o.n+=x.n;o.bytes+=x.bytes;o.saved+=x.saved});
 return Object.values(out).sort((x,y)=>x.from<y.from?-1:1).map(b=>({...b,lab:blab(b),gb:b.bytes/1073741824,free:addDays(b.to,14),st:b.to<=addDays(TD,-14)?'ready':'keep'}))}
"""+blab+s[b:]
rep("""${can(4)&&pgBlocks().some(b=>b.st==='ready')?""","""${can(4)&&(loadStorage(),pgBlocks().some(b=>b.st==='ready'&&b.saved))?""")
a=s.index("if(t==='Storage & clean-up'){const BL=pgBlocks();");b=s.index("<div class=\"lbl\">DO photos</div>",a)
s=s[:a]+"""if(t==='Storage & clean-up'){loadStorage();const BL=pgBlocks();const K=(STG||{}).kinds||{};const GB=k=>((K[k]||{}).bytes||0)/1073741824;const tp=GB('task')+GB('packing');const doGb=GB('do');const used=((STG||{}).total||0)/1073741824;const nx=BL.find(b=>b.st==='keep');
  body=`<p class="sub" style="margin-top:0">Admin only. Every photo is saved in the app and copied to Google Drive. Every 2 weeks, clear the older task and packing photos from the app. The last 14 days always stay. DO photos are never cleared here.</p>
  ${!STG?'<p class="note">Loading storage figures…</p>':`<div class="grid kpis"><div class="panel zone kpi"><small>Photo storage</small><b>${fmt(used)} GB</b><div class="meter"><i style="width:${Math.min(100,used)}%"></i></div><span>of 100 GB on the Supabase Pro plan</span></div><div class="panel zone kpi"><small>Task + packing photos</small><b>${fmt(tp)} GB</b><span>in the app now</span></div><div class="panel zone kpi"><small>DO photos</small><b>${fmt(doGb)} GB</b><span>kept for audit</span></div></div>
  <div class="lbl">Task and packing photos · by 2 weeks</div>
  ${BL.length?BL.slice().reverse().map(b=>{const wait=b.n-b.saved;return `<div class="card2 blk"><div><b>${esc(b.lab)}</b><br><small>${b.n.toLocaleString('en-GB')} photos · ${fmt(b.gb)} GB · ${wait?'☁️ '+b.saved.toLocaleString('en-GB')+' copied to Google Drive · '+wait.toLocaleString('en-GB')+' waiting':'☁️ all copied to Google Drive'}</small>${b.st==='keep'?`<br><small>Kept: inside the last 14 days. Can be cleared from ${nice(b.free)}.</small>`:''}</div>
   ${b.st==='ready'&&b.saved?`<button class="btn" style="background:var(--bad);margin:0" data-a="pgclr" data-v="${b.k}">Clear</button>`:`<span class="pill ok">Keep</span>`}</div>`}).join(''):'<p class="note">No task or packing photos in the app.</p>'}
  <p class="note">Weeks run 1st–14th and 15th–end of the month. A block can be cleared once its last day is more than 14 days old.${nx?' Next one ready on '+nice(nx.free)+'.':''} Nothing is cleared automatically. Only photos already copied to Google Drive are cleared; any still waiting stay in the app.</p>`}
  """+s[b:]
rep("""<div class="lbl">Clean-up log</div>${tbl(['When','By','Weeks','Removed','Copy'],D.purge.log.slice().reverse().map(l=>[nice(l.date),l.by,l.bk?blab(blockOf(l.bk.slice(0,7)+(l.bk.endsWith('a')?'-01':'-15'))):l.months,l.what,l.copy]))}`}""",
    """<div class="lbl">Clean-up log</div>${PLOG.length?tbl(['When','By','Weeks','Removed','Copy'],PLOG.map(l=>[nice(ymd(new Date(l.at))),nmOf(l.by),l.months||l.block,(+l.removed||0).toLocaleString('en-GB')+' · '+(l.what||''),'Google Drive'])):'<p class="note">Nothing cleared yet.</p>'}`}""")
a=s.index(" pgclr(v){");b=s.index("\n resolve(v){",a)
s=s[:a]+""" pgclr(v){const b=pgBlocks().find(x=>x.k===v);if(!b||b.st!=='ready')return;ask(L1('Clear '+b.lab+'?',b.lab+' ကို ရှင်းမလား?'),L1('This removes '+b.saved.toLocaleString('en-GB')+' task and packing photos from the app. DO photos are not touched. The copies in Google Drive stay.','အက်ပ်မှ အလုပ်နှင့် ထုပ်ပိုး ဓာတ်ပုံ '+b.saved.toLocaleString('en-GB')+' ပုံ ကို ဖယ်ရှားမည်။ DO ဓာတ်ပုံများကို မထိပါ။ Google Drive ရှိ မိတ္တူများ ကျန်ရှိမည်။'),'Clear photos',async()=>{
  toast(L1('Clearing…','ရှင်းနေသည်…'));let removed=0,err='';
  for(;;){const r=await SB.from('photos').select('id').in('kind',['task','packing']).eq('cleared',false).eq('drive_status','saved').gte('photo_date',b.from).lte('photo_date',b.to).limit(200);
   if(r.error){err=r.error.message;break}if(!r.data.length)break;const ids=r.data.map(x=>x.id);
   const rm=await SB.storage.from('photos').remove(ids.map(i=>i+'.jpg'));if(rm.error){err=rm.error.message;break}
   const up=await SB.from('photos').update({cleared:true}).in('id',ids).select('id');if(up.error||!up.data.length){err=up.error?up.error.message:'not allowed';break}
   removed+=up.data.length;ids.forEach(delPh)}
  if(removed){const lg=await SB.from('purge_log').insert({block:b.k,months:b.lab,what:'Task + packing photos',removed});if(lg.error)console.error(lg.error)}
  toast(err?L1('Stopped after '+removed+' photos: ','ဓာတ်ပုံ '+removed+' ပုံ အပြီး ရပ်သွားသည်: ')+err:L1('Cleared '+removed+' photos · logged with your name','ဓာတ်ပုံ '+removed+' ပုံ ရှင်းပြီး · သင့်အမည်ဖြင့် မှတ်တမ်းတင်ပြီး'));loadStorage(true)},true)},"""+s[b:]
a=s.index(" pgq(v){");b=s.index("\n csvton(",a);s=s[:a]+s[b+1:]
rep("multi(v,k){if(k==='pg_m'||k==='pg_w')U.pg_arch=null;let a=","multi(v,k){let a=")
rep("const gone=m=>m.kind!=='do'&&!!(D.purge.blocks||{})[blockOf(m.date).k];","const gone=m=>m.kind!=='do'&&!!m.cleared;")
rep("const g=GR.push(ids)-1;const cd=(D.purge.blocks||{})[blockOf(d).k];","const g=GR.push(ids)-1;const cd=ids.some(id=>gone(PM(id)));")
rep("""<div class="warnbox">Task and packing photos for this day were cleared from the app on ${nice(cd)}. The copies are in Google Drive. DO photos are kept.</div>""",
    """<div class="warnbox">Task and packing photos for this day were cleared from the app. The copies are in Google Drive. DO photos are kept.</div>""")
rep("const off=gone(m);const cd=(D.purge.blocks||{})[blockOf(m.date).k];","const off=gone(m);")
rep("""<div class="goneimg">Cleared from the app on ${nice(cd)}.<br>The copy is in Google Drive:""","""<div class="goneimg">Cleared from the app.<br>The copy is in Google Drive:""")
rep("purge:{log:[],gone:{},auto:'12 months'},","")
assert 'D.purge' not in s and 'pgMonths' not in s and 'pgDoGb' not in s and 'dayCount' not in s, [x for x in ['D.purge','pgMonths','pgDoGb','dayCount'] if x in s]

# ---------- Burmese for the new wording ----------
MYNEW={
 "GAS EMERGENCY":"ဓာတ်ငွေ့ အရေးပေါ်","pressed by":"နှိပ်သူ","Dryers OFF, gas valve closed.":"အခြောက်ခံစက်များ ပိတ်၊ ဓာတ်ငွေ့ အဆို့ ပိတ်ပါ။","All clear":"ဘေးကင်းပြီ",
 "Logged at":"မှတ်တမ်းတင်ချိန်","Supervisors' phones are alerted now, and the managers on the report list get an email.":"ကြီးကြပ်ရေးမှူးများ၏ ဖုန်းများသို့ ယခု သတိပေးပြီး၊ အစီရင်ခံစာ စာရင်းရှိ မန်နေဂျာများထံ အီးမေးလ် ပို့မည်။",
 "🔔 Turn on phone alarms":"🔔 ဖုန်း သတိပေးသံ ဖွင့်မည်",
 "Past days could not be loaded. Trying again in a minute.":"ယခင်ရက်များကို မဖွင့်နိုင်ပါ။ တစ်မိနစ်အတွင်း ထပ်ကြိုးစားမည်။","Loading past days…":"ယခင်ရက်များ ဖွင့်နေသည်…",
 "Report emails":"အစီရင်ခံစာ အီးမေးလ်များ","Every Monday morning the Drive Sync emails last week's report (Monday to Sunday) to these addresses. A GAS EMERGENCY is emailed to them too.":"တနင်္လာနေ့ မနက်တိုင်း Drive Sync က ပြီးခဲ့သော အပတ်၏ အစီရင်ခံစာ (တနင်္လာ မှ တနင်္ဂနွေ) ကို ဤလိပ်စာများသို့ အီးမေးလ် ပို့သည်။ ဓာတ်ငွေ့ အရေးပေါ်ကိုလည်း ၎င်းတို့ထံ ပို့သည်။",
 "Only a manager can change this list.":"ဤစာရင်းကို မန်နေဂျာသာ ပြောင်းနိုင်သည်။",
 "Loading storage figures…":"သိုလှောင်မှု ကိန်းဂဏန်းများ ဖွင့်နေသည်…","No task or packing photos in the app.":"အက်ပ်တွင် အလုပ် သို့မဟုတ် ထုပ်ပိုး ဓာတ်ပုံ မရှိပါ။","Nothing cleared yet.":"မရှင်းရသေးပါ။",
 "Task and packing photos for this day were cleared from the app. The copies are in Google Drive. DO photos are kept.":"ဤနေ့၏ အလုပ်နှင့် ထုပ်ပိုး ဓာတ်ပုံများကို အက်ပ်မှ ရှင်းပြီး။ မိတ္တူများ Google Drive တွင် ရှိသည်။ DO ဓာတ်ပုံများကို ထားရှိသည်။",
 "Cleared from the app.":"အက်ပ်မှ ရှင်းပြီး။","The copy is in Google Drive:":"မိတ္တူ Google Drive တွင် ရှိသည်:",
}
import json
ins=','.join(json.dumps(k,ensure_ascii=False)+':'+json.dumps(v,ensure_ascii=False) for k,v in MYNEW.items())
rep('const MY=/*MY_DICT*/{','const MY=/*MY_DICT*/{'+ins+',')
open(P,'w',encoding='utf-8').write(s);print('p17 applied')
