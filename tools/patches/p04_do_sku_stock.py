# DO upload (with photo), SKU count, stock take and DO cross-check resolutions save to Supabase.
import json
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

# ---- DO upload
rep("if(pid)D.photos.push({id:pid,upDate:ymd(new Date()),kind:'do',dept:'do',label:c.name+' · '+U.do_o,what:(U.do_am?'AMENDED DO':'DO')+(U.do_s?' · '+U.do_s:''),date:U.do_d,at:hhmm(),by:me.name,taken:P[i].taken,path:c.folder,file:f,drive:'Saved'});",
    "if(pid){const pm={id:pid,upDate:ymd(new Date()),kind:'do',dept:'do',label:c.name+' · '+U.do_o,what:(U.do_am?'AMENDED DO':'DO')+(U.do_s?' · '+U.do_s:''),date:U.do_d,at:hhmm(),by:me.name,taken:P[i].taken,path:c.folder,file:f,drive:'Waiting'};D.photos.push(pm);sb({op:'photo',id:pid,row:{id:pid,kind:'do',dept:'do',label:pm.label,what:pm.what,photo_date:U.do_d,taken_at:pm.taken||null,drive_path:c.folder+'/'+U.do_o+'/'+f}})}")
rep("const bg=c.bags;const d={id:'d'+Date.now()+i,","const bg=c.bags;const d={id:uid(),")
rep("D.dos.push(d);if(!bg)simulate(d.id)});",
    "D.dos.push(d);sb({op:'insert',t:'dos',row:{id:d.id,client:d.client,outlet:d.outlet,do_date:d.date,session:d.session,file_name:f,replacement:d.amended,photo_id:pid||null,state:d.state,conf:d.conf,ocr:d.ocr,torn:{}}})});")
rep("toast((U.do_ph||[]).length+' DO photo(s) uploaded to '+c.folder+(U.do_am?' · marked as amendment':''));U.do_ph=[];delete PEND.do_ph_n;U.do_am=false;U.do_d=undefined;save();render()},",
    "toast((U.do_ph||[]).length+' DO photo(s) uploaded to '+c.folder+(U.do_am?' · marked as amendment':''));U.do_ph=[];delete PEND.do_ph_n;U.do_am=false;U.do_d=undefined;render()},")
rep("if(d.state!=='read')return {s:'Reading',c:'',why:'OCR is reading the photo',rows:[]};",
    "if(d.state!=='read')return {s:'Reading',c:'',why:'Waiting for the DO reader. It starts once Google Drive is connected.',rows:[]};")

# ---- SKU count (one count per client + outlet + delivery date; a re-count fixes it and is marked amended)
rep("tcOnly:num('sk_tct'),bags:num('sk_bags')||0,remark:U.sk_rem||''});",
    "tcOnly:num('sk_tct'),bags:num('sk_bags')||0,remark:U.sk_rem||''});{const x=D.counts[D.counts.length-1];sb({op:'upsert',t:'sku_counts',on:'client,outlet,count_date',row:{client:x.client,outlet:x.outlet,count_date:x.date,qty:x.qty,tc:{sizes:x.tc,tcOnly:x.tcOnly,bags:x.bags,remark:x.remark}}})}")
rep("const k=c.key;clr('sk_');U.sk_c=k;save();render()},","const k=c.key;clr('sk_');U.sk_c=k;render()},")

# ---- stock take (one per day)
rep("D.stockCount[TD]={by:me.name,at:hhmm(),vals:Object.fromEntries(D.stock.map(s=>[s.code,num('st_'+s.code)]))};save();",
    "D.stockCount[TD]={by:me.name,at:hhmm(),vals:Object.fromEntries(D.stock.map(s=>[s.code,num('st_'+s.code)]))};sb({op:'upsert',t:'stock_counts',on:'count_date',row:{count_date:TD,vals:D.stockCount[TD].vals}});")

# ---- DO cross-check: resolve a mismatch
rep(" resolve(v){D.resolved[U.xc_o]={by:me.name,note:(U.xc_note||'').trim()||v};save();",
    " resolve(v){D.resolved[U.xc_o]={by:me.name,note:(U.xc_note||'').trim()||v};sb({op:'upsert',t:'do_resolutions',on:'do_id',row:{do_id:U.xc_o,note:D.resolved[U.xc_o].note}});")

# ---- loading DOs (2 weeks), resolutions, SKU counts (2 months), stock takes (4 months)
rep("let lastSig='';",r'''async function loadRecent(){
 const R=await Promise.all([
  SB.from('dos').select('*').eq('void',false).gte('do_date',addDays(TD,-14)).order('created_at'),
  SB.from('do_resolutions').select('*'),
  SB.from('sku_counts').select('*').gte('count_date',addDays(TD,-62)).order('count_date'),
  SB.from('stock_counts').select('*').gte('count_date',addDays(TD,-120)).order('count_date')]);
 R.forEach(r=>{if(r.error)throw r.error});const [ds,rs,cs,st]=R.map(r=>r.data);
 const wDo=new Set(OUT.filter(o=>o.t==='dos').map(o=>o.row.id));
 const dos=ds.map(r=>({id:r.id,client:r.client,outlet:r.outlet,date:r.do_date,session:r.session||'',doNo:r.do_no||'',by:nmOf(r.by),at:tOf(r.created_at),state:r.state,conf:+r.conf||0,ocr:r.ocr||{},torn:r.torn||{},driver:r.driver||undefined,file:r.file_name,amended:r.replacement,ph:r.photo_id?[r.photo_id]:[],ts:r.created_at})).filter(x=>!wDo.has(x.id));
 D.dos=[...dos,...D.dos.filter(x=>wDo.has(x.id))];
 /* an earlier DO counts as replaced once a later replacement exists for the same client, outlet, date and session */
 D.dos.forEach(x=>{x.replaced=D.dos.some(y=>y!==x&&y.amended&&y.client===x.client&&y.outlet===x.outlet&&y.date===x.date&&(y.session||'')===(x.session||'')&&(y.ts||'9')>(x.ts||''))});
 D.resolved={};rs.forEach(r=>{D.resolved[r.do_id]={by:nmOf(r.by),note:r.note}});
 const ck=x=>x.client+'|'+x.outlet+'|'+x.date,wSk=new Set(OUT.filter(o=>o.t==='sku_counts').map(o=>o.row.client+'|'+o.row.outlet+'|'+o.row.count_date));
 D.counts=[...cs.map(r=>{const t=r.tc||{};return {id:r.id,client:r.client,outlet:r.outlet,date:r.count_date,by:nmOf(r.by),at:tOf(r.created_at),qty:r.qty||{},tc:t.sizes||{},tcOnly:t.tcOnly??null,bags:t.bags||0,remark:t.remark||'',amended:r.amend_count>0}}).filter(x=>!wSk.has(ck(x))),...D.counts.filter(x=>wSk.has(ck(x)))];
 const wSt=new Set(OUT.filter(o=>o.t==='stock_counts').map(o=>o.row.count_date));const keep=Object.fromEntries(Object.entries(D.stockCount).filter(([k])=>wSt.has(k)));
 D.stockCount={};st.forEach(r=>{D.stockCount[r.count_date]={by:nmOf(r.by),at:tOf(r.created_at),vals:r.vals||{}}});Object.assign(D.stockCount,keep);
}
let lastSig='',ticks=0;''')
rep("async function refresh(){if(!me||document.hidden)return;try{await loadToday()}catch(e){return}",
    "async function refresh(){if(!me||document.hidden)return;try{await loadToday();if(++ticks%3===0||OUT.some(o=>/dos|sku|stock|resol/.test(o.t||'')))await loadRecent()}catch(e){return}")
rep("const sig=JSON.stringify([D.entries.length,",
    "const sig=JSON.stringify([D.dos.map(x=>x.state+x.id.slice(0,4)).join(),D.counts.length,Object.keys(D.stockCount).length,Object.keys(D.resolved).length,D.entries.length,")
rep(" try{await loadAll();await loadToday();"," try{await loadAll();await Promise.all([loadToday(),loadRecent()]);")

# ---- banner wording
old="Daily department work, checklists and photos now save for real. DO upload, SKU count and stock take are being connected next."
new="Everything you key in now saves for real. Still to come: copying photos and DOs to Google Drive, the DO reader, and adding staff from Settings."
rep(old,new,2)
k=json.dumps(new,ensure_ascii=False);i=s.index(k+':');j=s.index('",',i+len(k)+2)+2
s=s[:i]+k+':'+json.dumps("ရိုက်ထည့်သမျှ ယခု တကယ် သိမ်းပြီ။ နောက်တွင်: ဓာတ်ပုံနှင့် DO များကို Google Drive သို့ ကူးခြင်း၊ DO ဖတ်စက်နှင့် ဆက်တင်မှ ဝန်ထမ်းထည့်ခြင်း။",ensure_ascii=False)+','+s[j:]
open(P,'w',encoding='utf-8').write(s);print('ok')
