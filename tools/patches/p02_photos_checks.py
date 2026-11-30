# Photos to Supabase storage (and shown on every phone) + department checklists and timed checks.
import json
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

# photo ids become real ids so they can be stored
rep("for(const f of fs){const id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);","for(const f of fs){const id=crypto.randomUUID();")
# saving a photo's label queues the upload
rep("function commit(k,base){const ids=[];(PEND[k]||[]).forEach(p=>{D.photos.push({id:p.id,...base,date:base.date||ymd(new Date()),upDate:ymd(new Date()),at:hhmm(),by:me.name,taken:p.taken,drive:'Saved'});ids.push(p.id)});delete PEND[k];return ids}",
    "function commit(k,base){const ids=[];(PEND[k]||[]).forEach(p=>{const m={id:p.id,...base,date:base.date||ymd(new Date()),upDate:ymd(new Date()),at:hhmm(),by:me.name,taken:p.taken,drive:'Saved'};D.photos.push(m);ids.push(p.id);sb({op:'photo',id:p.id,row:{id:p.id,kind:m.kind,dept:m.dept||null,label:m.label||null,what:m.what||null,sub:m.sub||null,photo_date:m.date,taken_at:m.taken||null}})});delete PEND[k];return ids}")
# a photo shows from this phone if it has it, else from storage
rep("const imgOf=m=>m?(PH[m.id]||(m.sample?simg(m):'')):'';","const imgOf=m=>m?(PH[m.id]||photoUrl(m.id)||(m.sample?simg(m):'')):'';")

# ---- in the sync layer: photo upload, photo URLs, checks
rep("const eRow=e=>({id:e.id,dept:e.dept,work_date:e.date,delivery_date:e.dd||null,session:(e.v&&e.v.session)||'',outlet:(e.v&&e.v.outlet)||null,data:{...e.v,time:e.time}});",
    "const isId=x=>/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(String(x));\nconst eRow=e=>({id:e.id,dept:e.dept,work_date:e.date,delivery_date:e.dd||null,session:(e.v&&e.v.session)||'',outlet:(e.v&&e.v.outlet)||null,data:{...e.v,time:e.time},photo_ids:(e.ph||[]).filter(isId)});")
rep("const fixEntry=e=>{const r=eRow(e);sb({op:'update',t:'entries',v:e.id,row:{data:r.data,session:r.session,outlet:r.outlet,delivery_date:r.delivery_date}})};",
    "const fixEntry=e=>{const r=eRow(e);sb({op:'update',t:'entries',v:e.id,row:{data:r.data,session:r.session,outlet:r.outlet,delivery_date:r.delivery_date,photo_ids:r.photo_ids}})};\n"
    "const ckPut=(dept,section,item,value,ids)=>sb({op:'upsert',t:'checks',on:'work_date,dept,section,item',row:{work_date:TD,dept,section,item,value:value||{},photo_ids:(ids||[]).filter(isId)}});\n"
    "/* photos kept in storage: fetch short-lived links in batches, then redraw */\n"
    "const PURL={},PWANT=new Set();let purlT=null;\n"
    "function photoUrl(id){if(!isId(id))return '';const u=PURL[id];if(u&&u.exp>Date.now())return u.url;PWANT.add(id);clearTimeout(purlT);purlT=setTimeout(fetchUrls,60);return ''}\n"
    "async function fetchUrls(){const ids=[...PWANT];PWANT.clear();if(!ids.length||!me)return;const r=await SB.storage.from('photos').createSignedUrls(ids.map(i=>i+'.jpg'),3600);if(r.error||!r.data)return;let got=0;r.data.forEach((x,i)=>{if(x.signedUrl){PURL[ids[i]]={url:x.signedUrl,exp:Date.now()+55*60000};got++}});if(got&&!document.querySelector('.modal'))render();else if(got){const v=document.querySelector('.viewer .vi img');if(v&&!v.getAttribute('src')){const m=PM(U.vw&&U.vw.ids[U.vw.i]);if(m&&PURL[m.id])v.src=PURL[m.id].url}}}")
# outbox: photo = upload the picture, then save its label
rep("   if(o.op==='insert')r=await SB.from(o.t).insert(o.row);",
    "   if(o.op==='photo'){const data=PH[o.id];if(!data){OUT.shift();continue}\n"
    "    const blob=await (await fetch(data)).blob();const up=await SB.storage.from('photos').upload(o.id+'.jpg',blob,{contentType:'image/jpeg',upsert:false});\n"
    "    if(up.error&&!/exists|Duplicate/i.test(up.error.message||'')){if(/row-level|not allowed|Unauthorized|403/i.test(up.error.message||'')){console.error(up.error);OUT.shift();continue}break}\n"
    "    r=await SB.from('photos').insert(o.row)}\n"
    "   else if(o.op==='insert')r=await SB.from(o.t).insert(o.row);")

# ---- loading: all of today's checks, photo labels, packing photo ids
rep("  SB.from('checks').select('*').eq('dept','sor').gte('work_date',from)]);",
    "  SB.from('checks').select('*').gte('work_date',from),\n  SB.from('photos').select('*').gte('photo_date',from).eq('cleared',false)]);")
rep(" R.forEach(r=>{if(r.error)throw r.error});const [en,ex,dl,ck]=R.map(r=>r.data);"," R.forEach(r=>{if(r.error)throw r.error});const [en,ex,dl,ck,ph]=R.map(r=>r.data);")
rep("return {id:r.id,dept:r.dept,date:r.work_date,dd:r.delivery_date||undefined,time:time||tOf(r.created_at),by:nmOf(r.by),v,amended:r.amend_count>0}}",
    "return {id:r.id,dept:r.dept,date:r.work_date,dd:r.delivery_date||undefined,time:time||tOf(r.created_at),by:nmOf(r.by),v,amended:r.amend_count>0,ph:r.photo_ids||[]}}")
rep(" D.sortv={};ck.forEach(r=>{D.sortv[r.work_date+'|'+r.section+'|'+r.item]={...(r.value||{}),by:nmOf(r.by),at:tOf(r.created_at)}});",
    " D.sortv={};const secs={},slots={};\n"
    " ck.forEach(r=>{const base={by:nmOf(r.by),at:tOf(r.created_at)},ids=r.photo_ids||[];\n"
    "  if(r.dept==='sor'){D.sortv[r.work_date+'|'+r.section+'|'+r.item]={...(r.value||{}),...base};return}\n"
    "  const sec=(dp(r.dept)||{secs:[]}).secs.find(x=>x.id===r.section);if(!sec)return;\n"
    "  if(sec.t==='slots'){slots[r.work_date+'|'+r.dept+'|'+r.section+'|'+r.item]={...base,val:(r.value||{}).val??null,photos:ids.length,ids};return}\n"
    "  const key=r.work_date+'|'+r.dept+'|'+r.section;\n"
    "  if(r.item==='_all'){secs[key]={...base,photos:ids.length,ids};return}\n"
    "  const rec=secs[key]=secs[key]||{items:{},ids:[]};rec.items[r.item.slice(1)]={...base,ids};rec.ids=[...rec.ids,...ids];rec.photos=rec.ids.length;rec.by=base.by;rec.at=base.at});\n"
    " const wC=new Set(OUT.filter(o=>o.t==='checks').map(o=>o.row.work_date+'|'+o.row.dept+'|'+o.row.section));\n"
    " Object.entries(D.secs).forEach(([k,v])=>{if(wC.has(k)&&!secs[k])secs[k]=v});Object.entries(D.slots).forEach(([k,v])=>{if(wC.has(k.split('|').slice(0,3).join('|'))&&!slots[k])slots[k]=v});\n"
    " D.secs=secs;D.slots=slots;\n"
    " const wP=new Set(OUT.filter(o=>o.op==='photo').map(o=>o.id));\n"
    " D.photos=[...ph.map(r=>({id:r.id,kind:r.kind,dept:r.dept,label:r.label,what:r.what,sub:r.sub,date:r.photo_date,upDate:String(r.created_at).slice(0,10),at:tOf(r.created_at),by:nmOf(r.by),taken:r.taken_at,drive:r.drive_status==='saved'?'Saved':'Waiting'})).filter(m=>!wP.has(m.id)),...D.photos.filter(m=>wP.has(m.id))];")

# ---- checklists: whole section, per-item ticks, timed slots, water level, slot photos
rep("rec.items[i]={by:me.name,at:hhmm(),ids};rec.ids=[...(rec.ids||[]),...ids];n++}",
    "rec.items[i]={by:me.name,at:hhmm(),ids};rec.ids=[...(rec.ids||[]),...ids];ckPut(k,v,'i'+i,{text:t},ids);n++}")
rep("D.secs[TD+'|'+k+'|'+v]={by:me.name,at:hhmm(),photos:ids.length,ids};clr('ck|'+k+'|'+v+'|');save();",
    "D.secs[TD+'|'+k+'|'+v]={by:me.name,at:hhmm(),photos:ids.length,ids};ckPut(k,v,'_all',{},ids);clr('ck|'+k+'|'+v+'|');")
rep("  if(sec.rec==='tick'){D.slots[TD+'|'+k+'|'+t]={by:me.name,at:hhmm(),val:null};save();render();return}",
    "  if(sec.rec==='tick'){D.slots[TD+'|'+k+'|'+t]={by:me.name,at:hhmm(),val:null};ckPut(d,s,t,{val:null});render();return}")
rep("D.slots[TD+'|'+U.wl_k+'|'+U.wl_t]={by:me.name,at:hhmm(),val:[b,s]};save();",
    "D.slots[TD+'|'+U.wl_k+'|'+U.wl_t]={by:me.name,at:hhmm(),val:[b,s]};{const [wd,ws]=U.wl_k.split('|');ckPut(wd,ws,U.wl_t,{val:[b,s]})}")
rep("D.slots[TD+'|'+U.sp_k+'|'+U.sp_t]={by:me.name,at:hhmm(),val:null,photos:ids.length,ids};save();",
    "D.slots[TD+'|'+U.sp_k+'|'+U.sp_t]={by:me.name,at:hhmm(),val:null,photos:ids.length,ids};ckPut(sd,ss,U.sp_t,{val:null},ids);")

# refresh signature also notices new checks and photos
rep("const sig=JSON.stringify([D.entries.length,D.exports.length,D.dry.map(x=>x.id),Object.keys(D.sortv).length,D.entries.map(e=>e.id).slice(-5)]);",
    "const sig=JSON.stringify([D.entries.length,D.exports.length,D.dry.map(x=>x.id),Object.keys(D.sortv).length,Object.keys(D.secs).length,Object.keys(D.slots).length,D.photos.length,D.entries.map(e=>e.id).slice(-5)]);")
# banner wording
rep("Import, Sorting, Wash, Dry, Attires, Gas, Packing and Export now save for real. Checklists, DO upload, SKU count, stock take and photo upload are being connected next.",
    "Daily department work, checklists and photos now save for real. DO upload, SKU count and stock take are being connected next.",2)
i=s.index('/*MY_DICT*/{')+len('/*MY_DICT*/{')
s=s[:i]+json.dumps("Daily department work, checklists and photos now save for real. DO upload, SKU count and stock take are being connected next.",ensure_ascii=False)+':'+json.dumps("ဌာနနေ့စဉ်အလုပ်၊ စစ်ဆေးစာရင်းနှင့် ဓာတ်ပုံများ ယခု တကယ် သိမ်းပြီ။ DO တင်ခြင်း၊ SKU ရေတွက်ခြင်းနှင့် ကုန်လက်ကျန်ကို နောက်တွင် ချိတ်ဆက်မည်။",ensure_ascii=False)+','+s[i:]
open(P,'w',encoding='utf-8').write(s);print('ok')
