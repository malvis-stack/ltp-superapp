# A1 Work schedule upload: Excel is really read (SheetJS, loaded on demand), and every schedule is saved to work_schedules
#    (with its photo uploaded), so every phone sees it.
# A2 Roster builder: setup shared through roster_setup (was this browser only); Publish saves the weeks to Work schedule
#    and queues the tab for Google Sheets (schedule_exports → LTP Drive Sync writes 16. WORK SCHEDULE).
# A3 Manuals: the chosen PDF / Word / image / video is uploaded to storage and opens from the manual.
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

# ---------- A1: save schedules ----------
rep("D.ws=D.ws.filter(x=>x!==old);D.ws.push(e);U.ws_w=week;U.ws_t=team;save();",
    "D.ws=D.ws.filter(x=>x!==old);D.ws.push(e);wsPut(e);U.ws_w=week;U.ws_t=team;")
rep("function wsSave(groups,src,photo){",
r"""function wsPut(e){const ph=e.photo&&String(e.photo).startsWith('ph:')?String(e.photo).slice(3):null;
 sb({op:'upsert',t:'work_schedules',on:'week,team',row:{week:e.week,team:e.team,groups:e.groups||[],src:e.src||null,photo_id:ph,by:me.id,updated_at:new Date().toISOString()}})}
function wsSave(groups,src,photo){""")
rep(" D.ws=ws.map(w=>({week:w.week,team:w.team,groups:w.groups,src:w.src||'',by:nm(w.by),",
    " D.ws=ws.map(w=>({week:w.week,team:w.team,groups:w.groups,src:w.src||'',photo:w.photo_id?'ph:'+w.photo_id:undefined,by:nm(w.by),")
# the HR photo is uploaded like every other photo (it was only kept on this phone)
rep("if(key==='ws_ph'){const ids=(PEND[key]||[]).splice(0).map(x=>'ph:'+x.id);if(ids.length)wsSave(null,'Photo',ids[0]);return}",
    "if(key==='ws_ph'){const ids=commit('ws_ph',{kind:'task',dept:null,label:'Work schedule',what:'Work schedule · '+((U.wsu_t||'factory')==='factory'?'Factory':'Logistics')+' · week of '+wsMon(U.wsu_w||wsMon(addDays(TD,7))),sub:'Work schedule'});if(ids.length)wsSave(null,'Photo','ph:'+ids[0]);return}")
# Excel really read; CSV and Excel share one parser
rep("""function wsRead(f){if(!/\\.csv$/i.test(f.name)){toast('Prototype reads CSV. The real app reads Excel too: using the sample for now');const s=WS_SAMPLE.find(x=>x.team===(U.wsu_t||'factory'));wsSave(JSON.parse(JSON.stringify(s.groups)),'Excel');return}
 const rd=new FileReader();rd.onload=()=>{const rows=wsCSV(String(rd.result)).filter(r=>r.some(x=>x.trim()));const h=rows.findIndex(r=>/name/i.test(r.join(' ')));const body=rows.slice(h+1);const groups=[];let g=null;
  body.forEach(r=>{const dep=(r[0]||'').trim(),name=(r[1]||'').trim();if(dep&&(!g||g.g!==dep)){g={g:dep,rows:[]};groups.push(g)}if(!name)return;if(!g){g={g:'STAFF',rows:[]};groups.push(g)}g.rows.push([name,...Array.from({length:7},(_,i)=>(r[i+2]||'').trim())])});
  if(!groups.some(x=>x.rows.length)){toast('No names found. Check the sheet layout below.');return}wsSave(groups,'CSV')};rd.readAsText(f)}""",
r"""function wsParse(all,src){const rows=all.map(r=>r.map(x=>String(x??'').trim())).filter(r=>r.some(x=>x));const h=rows.findIndex(r=>/name/i.test(r.join(' ')));const body=rows.slice(h+1);const groups=[];let g=null;
  body.forEach(r=>{const dep=(r[0]||'').trim(),name=(r[1]||'').trim();if(dep&&(!g||g.g!==dep)){g={g:dep,rows:[]};groups.push(g)}if(!name)return;if(!g){g={g:'STAFF',rows:[]};groups.push(g)}g.rows.push([name,...Array.from({length:7},(_,i)=>(r[i+2]||'').trim())])});
  if(!groups.some(x=>x.rows.length)){toast(L1('No names found. Check the sheet layout below.','အမည်များ မတွေ့ပါ။ အောက်ပါ ဇယားပုံစံကို စစ်ပါ။'));return}wsSave(groups.filter(x=>x.rows.length),src)}
let XLSXP=null;const xlsxLib=()=>XLSXP=XLSXP||new Promise((ok,no)=>{if(window.XLSX)return ok(window.XLSX);const sc=document.createElement('script');sc.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';sc.onload=()=>ok(window.XLSX);sc.onerror=()=>{XLSXP=null;no(new Error('offline'))};document.head.appendChild(sc)});
async function wsRead(f){
 if(/\.csv$/i.test(f.name)){const rd=new FileReader();rd.onload=()=>wsParse(wsCSV(String(rd.result)),'CSV');rd.readAsText(f);return}
 if(!/\.xlsx?$/i.test(f.name)){toast(L1('Choose an Excel (.xlsx) or CSV file','Excel (.xlsx) သို့မဟုတ် CSV ဖိုင် ရွေးပါ'));return}
 toast(L1('Reading the Excel file…','Excel ဖိုင်ကို ဖတ်နေသည်…'));
 try{const X=await xlsxLib();const wb=X.read(await f.arrayBuffer(),{type:'array'});const nm=wb.SheetNames.find(n=>/work|schedule|roster/i.test(n))||wb.SheetNames[0];
  wsParse(X.utils.sheet_to_json(wb.Sheets[nm],{header:1,raw:false,defval:''}),'Excel')}
 catch(e){toast(L1('Could not read that Excel file. Check the internet, or save it as CSV and try again.','Excel ဖိုင်ကို ဖတ်မရပါ။ အင်တာနက် စစ်ပါ၊ သို့မဟုတ် CSV အဖြစ် သိမ်းပြီး ထပ်ကြိုးစားပါ။'))}}""")

# settings refresh must not overwrite a schedule that is still waiting to send
rep("!OUT.some(o=>CTABLES.includes(o.t))","!OUT.some(o=>CTABLES.includes(o.t)||o.t==='work_schedules')")

# ---------- A2: Roster builder ----------
rep("function rosterPublish(p,by){if(!p||!/work/i.test(p.tabName||'')){toast('Break times saved');return}",
r"""/* the Roster builder (roster.html, same origin) reads and saves its shared setup through these */
const fmtTs=t=>t?new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'';
window.LTP_ROSTER={
 async load(){const r=await SB.from('roster_setup').select('*').eq('id',1).maybeSingle();if(r.error)throw r.error;
  if(!r.data){let m={};try{m=JSON.parse(localStorage.getItem('ltp-roster-v1'))||{}}catch(e){}return {user:me.name,data:m.data||null,version:0,updatedAt:'',updatedBy:''}}   // first time: start from this browser's old copy
  return {user:me.name,data:JSON.stringify(r.data.data),version:r.data.version,updatedAt:fmtTs(r.data.updated_at),updatedBy:nmOf(r.data.updated_by)}},
 async version(){const r=await SB.from('roster_setup').select('version,updated_at,updated_by').eq('id',1).maybeSingle();if(r.error)throw r.error;const x=r.data||{};return {version:x.version||0,updatedAt:fmtTs(x.updated_at),updatedBy:nmOf(x.updated_by)}},
 async save(json,base){const c=await SB.from('roster_setup').select('version').eq('id',1).maybeSingle();if(c.error)throw c.error;const v=c.data?c.data.version:0;
  if(base!=null&&v!==base){const r=await window.LTP_ROSTER.load();r.conflict=true;return r}
  const row={id:1,data:JSON.parse(json),version:v+1,updated_by:me.id,updated_at:new Date().toISOString()};const w=await SB.from('roster_setup').upsert(row);if(w.error)throw w.error;
  return {version:v+1,updatedAt:fmtTs(row.updated_at),updatedBy:me.name}}};
function rosterPublish(p,by){if(!p)return;sb({op:'insert',t:'schedule_exports',row:{id:uid(),payload:p}});
 if(!/work/i.test(p.tabName||'')){toast(L1('Break times saved · copying to Google Sheets','အနားယူချိန်များ သိမ်းပြီး · Google Sheets သို့ ကူးနေသည်'));return}""")
rep("D.ws=D.ws.filter(x=>!(x.week===w&&x.team==='factory'));D.ws.push({week:w,team:'factory',groups,by:by||me.name,at:TD.split('-').reverse().join('/')+' '+hhmm(),src:'Roster builder'});n++});\n save();toast(n+' week'+(n===1?'':'s')+' published to Work schedule')}",
    "D.ws=D.ws.filter(x=>!(x.week===w&&x.team==='factory'));const e={week:w,team:'factory',groups,by:by||me.name,at:TD.split('-').reverse().join('/')+' '+hhmm(),src:'Roster builder'};D.ws.push(e);wsPut(e);n++});\n toast(n+' week'+(n===1?'':'s')+' published to Work schedule · copying to Google Sheets')}")

# ---------- A3: manual files ----------
rep("docIn.onchange=()=>{const f=docIn.files[0];docIn.value='';if(f){U.mu_f=f.name;render()}};",
    "let MU_FILE=null;docIn.onchange=()=>{const f=docIn.files[0];docIn.value='';if(!f)return;if(f.size>50*1024*1024){toast(L1('That file is over 50 MB. Make it smaller or upload it to Drive and paste the link in a step.','ဖိုင်သည် 50 MB ထက် ကြီးသည်။'));return}MU_FILE=f;U.mu_f=f.name;render()};")
rep(" docadd(){D.docs.unshift({code:'NEW-'+(D.docs.length+1),title:U.mu_t,dept:U.mu_g,kind:U.mu_k,ver:'v1 · '+nice(TD),file:U.mu_f});clr('mu_');save();toast('Manual uploaded · staff can open it now');render()},",
r""" async docadd(){const f=MU_FILE;if(!f){toast('Choose the file again');return}if(U.mu_busy)return;U.mu_busy=1;render();toast(L1('Uploading '+f.name+'…',f.name+' တင်နေသည်…'));
  const id=uid(),ext=(f.name.match(/\.[a-z0-9]{1,5}$/i)||[''])[0].toLowerCase(),path='manuals/'+id+ext;
  const up=await SB.storage.from('photos').upload(path,f,{contentType:f.type||'application/octet-stream',upsert:false});U.mu_busy=0;
  if(up.error){toast(L1('Upload failed. Check the internet and try again.','တင်၍ မရပါ။ အင်တာနက် စစ်ပြီး ထပ်ကြိုးစားပါ။'));render();return}
  let code='NEW-'+(D.docs.length+1);while(D.docs.some(d=>d.code===code))code+='X';
  D.docs.unshift({code,title:U.mu_t,dept:U.mu_g,kind:U.mu_k,ver:'v1 · '+nice(TD),file:f.name,path,mime:f.type||''});MU_FILE=null;clr('mu_');save();toast('Manual uploaded · staff can open it now');render()},
 async docfile(v){const d=D.docs.find(x=>x.code===v);if(!d||!d.path)return;const w=window.open('','_blank');const r=await SB.storage.from('photos').createSignedUrl(d.path,3600);
  if(r.error||!r.data){if(w)w.close();toast(L1('Could not open the file. Check the internet.','ဖိုင်ကို ဖွင့်မရပါ။'));return}if(w)w.location=r.data.signedUrl;else location.href=r.data.signedUrl},""")
rep("${empty?'<p class=\"note\">(Sample. In the real app this opens the uploaded PDF, Word file or video.)</p>':''}",
    "${od.path?`<button class=\"btn full\" style=\"margin-top:12px\" data-a=\"docfile\" data-v=\"${esc(od.code)}\">📄 <span>Open</span> <span class=\"notr\">${esc(od.file||'file')}</span></button>`:empty?'<p class=\"note\">This manual has no steps yet.</p>':''}")
rep("<button class=\"btn full\" data-a=\"docadd\" ${U.mu_t&&U.mu_f&&U.mu_g&&U.mu_k?'':'disabled'}>Upload manual</button>",
    "<button class=\"btn full\" data-a=\"docadd\" ${U.mu_t&&U.mu_f&&U.mu_g&&U.mu_k&&!U.mu_busy?'':'disabled'}>${U.mu_busy?'Uploading…':'Upload manual'}</button>")
open(P,'w',encoding='utf-8').write(s);print('p11 applied')
