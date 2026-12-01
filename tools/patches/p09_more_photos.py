# Soft-launch photo changes:
#  Sorting: per outlet, optional "anything unusual?" photos (up to 15) + a remark.
#  Import:  per outlet, optional photos (up to 3).
#  Packing: up to 5 proof photos (was 3).
#  Photos carry client + outlet so Drive Sync can name them  date_client_outlet_dept.
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

CAMS=lambda k:f'<div class="bg" style="grid-template-columns:1fr 1fr"><button type="button" class="ph" data-a="photo" data-k="{k}" data-v="cam">📷 Camera</button><button type="button" class="ph alb" data-a="photo" data-k="{k}" data-v="alb">🖼 Album</button></div>'

# ---------- Packing: 3 → 5 ----------
rep("<div class=\"lbl\">Proof photos <span>${n} / 3 · at least 1</span></div>","<div class=\"lbl\">Proof photos <span>${n} / 5 · at least 1</span></div>")
rep("${n<3?`<div class=\"bg\" style=\"grid-template-columns:1fr 1fr\"><button type=\"button\" class=\"ph\" data-a=\"photo\" data-k=\"pk_ph\"","${n<5?`<div class=\"bg\" style=\"grid-template-columns:1fr 1fr\"><button type=\"button\" class=\"ph\" data-a=\"photo\" data-k=\"pk_ph\"")
rep("'<p class=\"note\">3 photos added. Remove one to take another.</p>'","'<p class=\"note\">5 photos added. Remove one to take another.</p>'")
# packing photos remember their client (for the Drive file name)
rep("commit('pk_ph',{kind:'packing',dept:'pck',label:o,","commit('pk_ph',{kind:'packing',dept:'pck',label:o,sub:outClient(o),")

# ---------- photo limits ----------
rep(":key==='pk_ph'?3-have-packSaved().length:",":key==='pk_ph'?5-have-packSaved().length:key==='im_ph'?3-have:key.startsWith('so_ph|')?15-have-soSaved(key.slice(6)).flatMap(e=>e.ph||[]).length:")

# ---------- Import: optional photos ----------
rep("""<div class="lbl">Count</div><div class="nf">${f.map(x=>NF('im_n_'+x,x)).join('')}</div>
  <button class="btn full" data-a="save" data-v="import\"""",
"""<div class="lbl">Count</div><div class="nf">${f.map(x=>NF('im_n_'+x,x)).join('')}</div>
  ${(()=>{const pn=pend('im_ph'),n=pn.length;return `<div class="lbl">Photos <span>${n} / 3 · optional</span></div>${thumbs(pn,'im_ph')}${n<3?`"""+CAMS('im_ph')+"""`:''}`})()}
  <button class="btn full" data-a="save" data-v="import\"""")
rep("${tbl(['Lorry','Outlet',...f,'By'],done.map(e=>[e.v.lorry,e.v.outlet,...f.map(x=>e.v[x]||0),e.by+' '+e.time]))}",
    "${tbl(['Lorry','Outlet',...f,'📷','By'],done.map(e=>[e.v.lorry,e.v.outlet,...f.map(x=>e.v[x]||0),(e.ph||[]).length||'',e.by+' '+e.time]))}${thumbs(done.flatMap(e=>e.ph||[]))}")
rep("if(v==='import'){e.dept='imp';e.v={lorry:U.im_l,outlet:U.im_o};",
    "if(v==='import'){e.dept='imp';e.v={lorry:U.im_l,outlet:U.im_o};e.ph=commit('im_ph',{kind:'task',dept:'imp',label:outClient(U.im_o)+' · '+U.im_o,what:'Import photo',sub:'Import photo'});if(e.ph.length)e.v.photos=e.ph.length;")

# ---------- Sorting: anything unusual? (own panel, every outlet, works even if Import wasn't keyed) ----------
rep("""Add as FLAG</button></div>`:'<p class="empty">Tap a lorry to see what Import counted.</p>'}</div>`},""",
    """Add as FLAG</button></div>`:'<p class="empty">Tap a lorry to see what Import counted.</p>'}</div>${sortUnusual()}`},""")
rep("const dropPend=k=>{",r"""const soSaved=o=>D.entries.filter(e=>e.date===TD&&e.dept==='sor'&&e.v&&e.v.outlet===o);
function sortUnusual(){const o=U.so_uo,all=D.entries.filter(e=>e.date===TD&&e.dept==='sor'),cnt={};all.forEach(e=>cnt[e.v.outlet]=(cnt[e.v.outlet]||0)+Math.max(1,(e.ph||[]).length));
 const card=e=>`<div class="card2" style="display:grid;gap:6px"><div class="notr"><b>${esc(e.v.outlet)}</b> · ${esc(e.by)} ${esc(e.time)}${(e.ph||[]).length?' · 📷 '+e.ph.length:''}</div>${e.v.note?`<p class="notr" style="margin:0;white-space:pre-wrap">📝 ${esc(e.v.note)}</p>`:''}${thumbs(e.ph||[])}</div>`;
 let form='';if(o){const k='so_ph|'+o,rk='so_rm_'+o,n0=soSaved(o).flatMap(e=>e.ph||[]).length,pn=pend(k),n=n0+pn.length;
  form=`<div class="lbl">${L1('Photos','ဓာတ်ပုံများ')} <span>${n} / 15 · ${L1('optional','မဖြစ်မနေ မဟုတ်')}</span></div>${thumbs(pn,k)}${n<15?`"""+CAMS("${esc(k)}")+r"""`:`<p class="note">${L1('15 photos is the most for one outlet.','ဆိုင်ခွဲ တစ်ခုလျှင် ဓာတ်ပုံ ၁၅ ပုံ အများဆုံး။')}</p>`}
  <div class="lbl">${L1('Remark','မှတ်ချက်')} <span>${L1('optional','မဖြစ်မနေ မဟုတ်')}</span></div><textarea class="tin" rows="2" style="width:100%" data-t="${esc(rk)}" placeholder="${esc(L1('What did you find?','ဘာတွေ့ခဲ့သလဲ?'))}">${esc(U[rk]||'')}</textarea>
  <button class="btn full" style="margin-top:10px" data-a="sounusave" data-v="${esc(o)}">💾 ${L1('Save photos & remark','ဓာတ်ပုံနှင့် မှတ်ချက် သိမ်းမည်')}</button>`}
 return `<div class="panel"><h2>${L1('Anything unusual?','ထူးခြားတာ တွေ့လား?')}</h2><p class="sub" style="margin-top:0">${L1('Optional. Found something odd while sorting (damage, stains, foreign objects, wrong items)? Tap the outlet, add up to 15 photos and a remark.','မဖြစ်မနေ မဟုတ်ပါ။ ခွဲနေစဉ် ထူးခြားတာ (ပျက်စီး၊ အစွန်းအထင်း၊ ပြင်ပပစ္စည်း၊ ပစ္စည်းမှား) တွေ့လား? ဆိုင်ခွဲကို နှိပ်ပြီး ဓာတ်ပုံ ၁၅ ပုံအထိ နှင့် မှတ်ချက် ထည့်ပါ။')}</p>
 <div class="lbl">${L1('Outlet','ဆိုင်ခွဲ')}</div>${pick1('so_uo',D.cfg.importOutlets.map(x=>({v:x,l:x,s:cnt[x]?'📷 '+cnt[x]:''})),{ord:'cfg.importOutlets'})}${form}
 ${all.length?`<div class="lbl">${L1('Today','ယနေ့')} <span>${all.length}</span></div>${all.slice().reverse().map(card).join('')}`:''}</div>`}
const dropPend=k=>{""")
rep(" sortextra(){",r""" sounusave(o){const k='so_ph|'+o,rk='so_rm_'+o,note=(U[rk]||'').trim();if(!pend(k).length&&!note){toast(L1('Add a photo or write a remark first','ဓာတ်ပုံ သို့မဟုတ် မှတ်ချက် အရင် ထည့်ပါ'));return}
  const ids=commit(k,{kind:'task',dept:'sor',label:outClient(o)+' · '+o,what:'Unusual found'+(note?' · '+note.slice(0,80):''),sub:'Unusual found'});
  const e={id:uid(),dept:'sor',date:TD,time:hhmm(),by:me.name,v:{lorry:U.so_l||'',outlet:o,note,photos:ids.length},ph:ids};D.entries.push(e);putEntry(e);
  delete U[rk];toast(L1(o+' · saved',o+' · သိမ်းပြီး'));render()},
 sortextra(){""")

# ---------- Photos screen: today's import + sorting photos ----------
rep(" D.entries.filter(e=>(e.dd||e.date)===d&&e.dept==='pck').forEach(e=>packIds(e).forEach(id=>out.push(id)));",
    " D.entries.filter(e=>(e.dd||e.date)===d&&e.dept==='pck').forEach(e=>packIds(e).forEach(id=>out.push(id)));\n D.entries.filter(e=>e.date===d&&(e.dept==='imp'||e.dept==='sor')).forEach(e=>(e.ph||[]).forEach(id=>{if(PM(id))out.push(id)}));")

# ---------- Burmese for the static labels ----------
rep('"Proof photos":"သက်သေ ဓာတ်ပုံများ"','"Proof photos":"သက်သေ ဓာတ်ပုံများ","5 photos added. Remove one to take another.":"ဓာတ်ပုံ ၅ ပုံ ထည့်ပြီး။ နောက်တစ်ပုံ ရိုက်ရန် တစ်ပုံ ဖယ်ပါ။"')

# ---------- photos waiting to be saved show a preview (they had no label yet, so thumbs skipped them) ----------
rep("putPh(id,data);(PEND[key]=PEND[key]||[]).push(","putPh(id,data);PMETA[id]={id,kind:'task',label:L1('Not saved yet','မသိမ်းရသေး'),what:'',date:TD,at:hhmm(),by:me?me.name:''};(PEND[key]=PEND[key]||[]).push(")
rep("function commit(k,base){const ids=[];(PEND[k]||[]).forEach(p=>{","function commit(k,base){const ids=[];(PEND[k]||[]).forEach(p=>{delete PMETA[p.id];")
rep("const pid=P[i]&&P[i].id;if(pid){const pm=","const pid=P[i]&&P[i].id;if(pid){delete PMETA[pid];const pm=")

# ---------- How to → Sorting: one more step ----------
rep("['Outlet came but is not on the list? Tap it, key the bags, tap Add as FLAG.',['Add as FLAG']]]},",
    "['Outlet came but is not on the list? Tap it, key the bags, tap Add as FLAG.',['Add as FLAG']],['Found something unusual? Under Anything unusual?, tap the outlet, add up to 15 photos and a remark, then tap Save.',['📷 Camera','💾 Save photos & remark']]]},")
rep('"Outlet came but is not on the list? Tap it, key the bags, tap Add as FLAG.":',
    '"Found something unusual? Under Anything unusual?, tap the outlet, add up to 15 photos and a remark, then tap Save.":"ထူးခြားတာ တွေ့လား? ထူးခြားတာ တွေ့လား? အောက်တွင် ဆိုင်ခွဲကို နှိပ်ပြီး ဓာတ်ပုံ ၁၅ ပုံအထိ နှင့် မှတ်ချက် ထည့်ကာ သိမ်းမည် ကို နှိပ်ပါ။","Outlet came but is not on the list? Tap it, key the bags, tap Add as FLAG.":')
open(P,'w',encoding='utf-8').write(s);print('p09 applied')
