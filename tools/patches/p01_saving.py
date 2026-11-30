# Connects saving for Import, Sorting, Wash, Attires, Gas, Dry (loads + finished), Packing and Export.
import sys
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

# ---- sync layer, placed before the start-up code
SYNC=r'''
/* ================= saving to Supabase =================
   Every save goes into a small waiting list on this phone (the outbox) and is sent straight away.
   If the Wi-Fi drops, it stays on the phone and is sent when the connection comes back, so nothing is lost.
   Today's records are reloaded every 20 seconds so every phone sees what the others keyed in. */
const uid=()=>crypto.randomUUID();
const OUTK='ltp-outbox';let OUT=[];try{OUT=JSON.parse(localStorage.getItem(OUTK)||'[]')}catch(e){}
const outSave=()=>{try{localStorage.setItem(OUTK,JSON.stringify(OUT))}catch(e){}syncBadge()};
let flushing=false;
function sb(op){OUT.push({...op,at:Date.now()});outSave();flush()}
async function flush(){if(flushing||!OUT.length||!me)return;flushing=true;
 try{while(OUT.length){const o=OUT[0];let r;
   if(o.op==='insert')r=await SB.from(o.t).insert(o.row);
   else if(o.op==='upsert')r=await SB.from(o.t).upsert(o.row,{onConflict:o.on});
   else r=await SB.from(o.t).update(o.row).eq(o.k||'id',o.v);
   if(r.error){const c=String(r.error.code||'');
    if(c==='23505'&&o.op==='insert'){OUT.shift();continue}                 // already saved earlier
    if(/^(22|23|42|P0|PGRST)/.test(c)){console.error(r.error,o);toast('Could not save: '+(r.error.message||c));OUT.shift();continue}
    break}                                                                  // no connection: try again later
   OUT.shift()}}
 catch(e){}finally{flushing=false;outSave()}}
function syncBadge(){let b=document.getElementById('syncb');if(!b){b=document.createElement('div');b.id='syncb';document.body.appendChild(b)}
 b.textContent=OUT.length?'⏳ '+OUT.length+' '+(lang==='my'?'မပို့ရသေး':OUT.length===1?'entry waiting to send':'entries waiting to send'):'';b.style.display=OUT.length?'block':'none'}
setInterval(flush,15000);addEventListener('online',flush);
const eRow=e=>({id:e.id,dept:e.dept,work_date:e.date,delivery_date:e.dd||null,session:(e.v&&e.v.session)||'',outlet:(e.v&&e.v.outlet)||null,data:{...e.v,time:e.time}});
const putEntry=e=>sb({op:'insert',t:'entries',row:eRow(e)});
const fixEntry=e=>{const r=eRow(e);sb({op:'update',t:'entries',v:e.id,row:{data:r.data,session:r.session,outlet:r.outlet,delivery_date:r.delivery_date}})};
const nmOf=id=>(D.staff.find(x=>x.id===id)||{}).name||'';
const tOf=ts=>new Date(ts).toTimeString().slice(0,5);
async function loadToday(){
 const from=addDays(TD,-1),dd=deliveryDate();
 const R=await Promise.all([
  SB.from('entries').select('*').eq('void',false).or(`work_date.gte.${from},delivery_date.gte.${from}`).order('created_at'),
  SB.from('exports').select('*').eq('void',false).eq('delivery_date',dd).order('created_at'),
  SB.from('dryer_loads').select('*').is('done_at',null).order('started_at'),
  SB.from('checks').select('*').eq('dept','sor').gte('work_date',from)]);
 R.forEach(r=>{if(r.error)throw r.error});const [en,ex,dl,ck]=R.map(r=>r.data);
 const waiting=t=>new Set(OUT.filter(o=>o.t===t).map(o=>o.row.id||o.v));
 const wE=waiting('entries'),wX=waiting('exports'),wD=waiting('dryer_loads');
 D.entries=[...en.map(r=>{const {time,...v}=r.data||{};return {id:r.id,dept:r.dept,date:r.work_date,dd:r.delivery_date||undefined,time:time||tOf(r.created_at),by:nmOf(r.by),v,amended:r.amend_count>0}}).filter(e=>!wE.has(e.id)),...D.entries.filter(e=>wE.has(e.id))];
 D.exports=[...ex.map(r=>({id:r.id,lorry:r.lorry,by:nmOf(r.by),at:tOf(r.created_at),items:r.items})).filter(x=>!wX.has(x.id)),...D.exports.filter(x=>wX.has(x.id))];
 const doneHere=new Set(OUT.filter(o=>o.t==='dryer_loads'&&o.op==='update').map(o=>o.v));
 D.dry=[...dl.filter(r=>!wD.has(r.id)&&!doneHere.has(r.id)).map(r=>{const due=Date.parse(r.due_at);return {id:r.id,dryer:r.dryer,item:(r.items||[]).join(' + '),session:r.session||'',start:tOf(r.started_at),by:nmOf(r.by),mins:Math.round((due-Date.parse(r.started_at))/60000),due:tOf(due),dueAt:due,rang:(D.dry.find(x=>x.id===r.id)||{}).rang}}),...D.dry.filter(x=>wD.has(x.id)&&!doneHere.has(x.id))];
 D.sortv={};ck.forEach(r=>{D.sortv[r.work_date+'|'+r.section+'|'+r.item]={...(r.value||{}),by:nmOf(r.by),at:tOf(r.created_at)}});
}
let lastSig='';
async function refresh(){if(!me||document.hidden)return;try{await loadToday()}catch(e){return}
 const sig=JSON.stringify([D.entries.length,D.exports.length,D.dry.map(x=>x.id),Object.keys(D.sortv).length,D.entries.map(e=>e.id).slice(-5)]);
 const busy=document.querySelector('.modal')||npTarget||(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
 if(sig!==lastSig&&!busy){lastSig=sig;render()}else lastSig=sig}
setInterval(refresh,20000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){flush();refresh()}});
'''
rep("\nasync function pinLogin(id,pin){",SYNC+"\nasync function pinLogin(id,pin){")
# load today's records after the setup
rep(" try{await loadAll();const {data}=await SB.auth.getUser();"," try{await loadAll();await loadToday();const {data}=await SB.auth.getUser();")
rep("  if(!me){await SB.auth.signOut();await loadNames();toast('This login is not active. Ask your manager.')}}",
    "  if(!me){await SB.auth.signOut();await loadNames();toast('This login is not active. Ask your manager.')}else flush()}")

# ---- generic saves: Import, Wash, Attires, Gas
rep(" save(v){const e={id:'e'+Date.now(),date:TD,time:hhmm(),by:me.name};"," save(v){const e={id:uid(),date:TD,time:hhmm(),by:me.name};")
rep("  D.entries.push(e);save();render()},","  D.entries.push(e);putEntry(e);render()},")

# ---- Sorting checks (one row per lorry + outlet per day)
for fn in ['sortok','sortflag','sortextra']:
    pass
s=s.replace("D.sortv[TD+'|'+U.so_l+'|'+o]={exp,act:exp,ok:true,by:me.name,at:hhmm()};save();",
            "D.sortv[TD+'|'+U.so_l+'|'+o]={exp,act:exp,ok:true,by:me.name,at:hhmm()};sortPut(U.so_l,o,{exp,act:exp,ok:true});")
s=s.replace("D.sortv[TD+'|'+U.so_l+'|'+o]={exp,act:a,ok:a===exp,by:me.name,at:hhmm()};delete U['so_n_'+o];save();",
            "D.sortv[TD+'|'+U.so_l+'|'+o]={exp,act:a,ok:a===exp,by:me.name,at:hhmm()};sortPut(U.so_l,o,{exp,act:a,ok:a===exp});delete U['so_n_'+o];")
rep("D.sortv[TD+'|'+U.so_l+'|'+U.so_x]={exp:0,act:a,ok:false,by:me.name,at:hhmm()};U.so_x=undefined;delete U.so_xn;save();",
    "D.sortv[TD+'|'+U.so_l+'|'+U.so_x]={exp:0,act:a,ok:false,by:me.name,at:hhmm()};sortPut(U.so_l,U.so_x,{exp:0,act:a,ok:false,extra:true});U.so_x=undefined;delete U.so_xn;")
assert s.count("sortPut(")==3
rep("const putEntry=e=>","const sortPut=(lorry,o,val)=>sb({op:'upsert',t:'checks',on:'work_date,dept,section,item',row:{work_date:TD,dept:'sor',section:lorry,item:o,value:val}});\nconst putEntry=e=>")

# ---- Dryer: start a load, finish a load
rep("D.dry.push({id:'r'+Date.now(),dryer:U.dr_m,item:U.dr_i.join(' + '),session:U.dr_s||'',start:hhmm(),by:me.name,mins,due,dueAt:Date.now()+mins*60000});",
    "const did=uid(),dueAt=Date.now()+mins*60000;D.dry.push({id:did,dryer:U.dr_m,item:U.dr_i.join(' + '),session:U.dr_s||'',start:hhmm(),by:me.name,mins,due,dueAt});sb({op:'insert',t:'dryer_loads',row:{id:did,dryer:U.dr_m,items:U.dr_i,session:U.dr_s||'',started_at:new Date().toISOString(),due_at:new Date(dueAt).toISOString()}});")
rep("D.entries.push({id:'e'+Date.now(),dept:'dry',date:TD,time:hhmm(),by:me.name,v:{dryer:r.dryer,item:r.item,session:r.session,mins,dry:'Yes',smell:'Yes'}});D.dry=D.dry.filter(x=>x.id!==r.id);save();",
    "const de={id:uid(),dept:'dry',date:TD,time:hhmm(),by:me.name,v:{dryer:r.dryer,item:r.item,session:r.session,mins,dry:'Yes',smell:'Yes'}};D.entries.push(de);D.dry=D.dry.filter(x=>x.id!==r.id);sb({op:'update',t:'dryer_loads',v:r.id,row:{done_at:new Date().toISOString()}});putEntry(de);")

# ---- Packing: first save inserts; saving the same outlet again fixes that row (marked amended)
a=s.index("  D.entries=D.entries.filter(x=>!((x.dd||x.date)===deliveryDate()&&x.dept==='pck'&&(x.v.session||'')===ps&&x.v.outlet===o));D.entries.push({id:'e'+Date.now(),dept:'pck',date:ymd(new Date()),dd:deliveryDate(),time:hhmm(),by:me.name,v,ph:ids,phn});")
old="  D.entries=D.entries.filter(x=>!((x.dd||x.date)===deliveryDate()&&x.dept==='pck'&&(x.v.session||'')===ps&&x.v.outlet===o));D.entries.push({id:'e'+Date.now(),dept:'pck',date:ymd(new Date()),dd:deliveryDate(),time:hhmm(),by:me.name,v,ph:ids,phn});"
new="  D.entries=D.entries.filter(x=>!((x.dd||x.date)===deliveryDate()&&x.dept==='pck'&&(x.v.session||'')===ps&&x.v.outlet===o));const pe={id:old?old.id:uid(),dept:'pck',date:ymd(new Date()),dd:deliveryDate(),time:hhmm(),by:me.name,v:{...v,photos:ids.length},ph:ids,phn};D.entries.push(pe);old?fixEntry(pe):putEntry(pe);"
rep(old,new)
rep("toast(o+' saved'+(nx?' · next '+nx:' · all outlets done'));save();","toast(o+' saved'+(nx?' · next '+nx:' · all outlets done'));")

# ---- Export: load a lorry
rep("D.exports.push({id:'x'+Date.now(),lorry:U.ex_l,by:me.name,at:hhmm(),items});",
    "const xid=uid();D.exports.push({id:xid,lorry:U.ex_l,by:me.name,at:hhmm(),items});sb({op:'insert',t:'exports',row:{id:xid,lorry:U.ex_l,delivery_date:deliveryDate(),items}});")

# ---- banner + waiting badge style
a=s.index('<div class="tbar">');b=s.index('</div>`+VIEWS[tab]()',a)
s=s[:a]+'<div class="tbar">🧪 <b>Test build.</b> <span>Import, Sorting, Wash, Dry, Attires, Gas, Packing and Export now save for real. Checklists, DO upload, SKU count, stock take and photo upload are being connected next.</span>'+s[b:]
rep(".tbar{",'#syncb{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:8px 14px;border-radius:999px;font-size:13px;font-weight:700;z-index:90;display:none;box-shadow:0 4px 14px rgba(0,0,0,.2)}\n.tbar{')
k='/*MY_DICT*/{';i=s.index(k)+len(k)
import json
my={"Import, Sorting, Wash, Dry, Attires, Gas, Packing and Export now save for real. Checklists, DO upload, SKU count, stock take and photo upload are being connected next.":"ပစ္စည်းဝင်၊ ခွဲခြင်း၊ လျှော်၊ အခြောက်ခံ၊ ဝတ်စုံ၊ ဓာတ်ငွေ့၊ ထုပ်ပိုးခြင်းနှင့် ပစ္စည်းထွက် ယခု တကယ် သိမ်းပြီ။ စစ်ဆေးစာရင်း၊ DO တင်ခြင်း၊ SKU ရေတွက်ခြင်း၊ ကုန်လက်ကျန်နှင့် ဓာတ်ပုံတင်ခြင်းကို နောက်တွင် ချိတ်ဆက်မည်။"}
s=s[:i]+''.join(json.dumps(a2,ensure_ascii=False)+':'+json.dumps(b2,ensure_ascii=False)+',' for a2,b2 in my.items())+s[i:]
open(P,'w',encoding='utf-8').write(s);print('ok')
