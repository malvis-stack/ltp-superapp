# Problem reports of 3–4 Dec: Sorting redesign (one clear state per outlet, Undo, tap Verified/Flagged to list them),
# whole photo always fits the screen, Settings → Problems photos open, Wash/Dry "Show all".
import re
P='/Users/mal/Desktop/LTP app/app/web/index.html';s=open(P,encoding='utf-8').read()
def rep(a,b,n=1):
    global s; assert s.count(a)==n,(s.count(a),a[:90]); s=s.replace(a,b)
def cut(start,end,new):
    global s; assert s.count(start)==1,(s.count(start),start); i=s.index(start); j=s.index(end,i); s=s[:i]+new+s[j:]

# ---- photo viewers: the row must be a real height, or a tall photo overflows the screen
rep(".viewer .vi{display:grid;place-items:center;min-height:0;",".viewer .vi{display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;min-height:0;min-width:0;")
rep("z-index:40;display:grid;grid-template-rows:auto 1fr auto;color:#fff}","z-index:40;display:grid;grid-template-rows:auto minmax(0,1fr) auto;grid-template-columns:minmax(0,1fr);color:#fff}")
rep(".zoomv{position:fixed;inset:0;background:rgba(20,16,30,.88);display:grid;",".zoomv{position:fixed;inset:0;background:rgba(20,16,30,.88);display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);")
rep(".zoomv img{max-width:100%;max-height:100%;",".zoomv img{max-width:100%;max-height:100%;object-fit:contain;")
rep("${zoomV()}`;","`;",2)
rep("+VIEWS[tab]());","+VIEWS[tab]()+zoomV());")
rep(" tab(v){tab=v;U.menu=false;"," tab(v){tab=v;U.menu=false;U.zoom=null;")
rep("addEventListener('online',flush);","addEventListener('online',flush);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&U.zoom){U.zoom=null;render()}});")

# ---- Wash / Dry: the whole day's list
rep("function tbl(h,rows){","const more=(k,n,total)=>total>n?`<button class=\"mini\" data-a=\"more\" data-v=\"${k}\" style=\"margin-top:10px\">${U['all_'+k]?L1('Show fewer','အနည်းငယ်သာ ပြပါ'):L1('Show all','အားလုံး ပြပါ')+' '+total}</button>`:'';\nfunction tbl(h,rows){")
rep("done.slice(0,15).map(e=>[e.time,e.v.washer,e.v.item,e.v.prog,e.by]))}","(U.all_was?done:done.slice(0,15)).map(e=>[e.time,e.v.washer,e.v.item,e.v.prog,e.by]))}${more('was',15,done.length)}")
rep("done.slice(0,12).map(e=>[e.time,e.v.dryer,e.v.item,e.v.mins,e.v.dry+'/'+e.v.smell]))}","(U.all_dry?done:done.slice(0,12)).map(e=>[e.time,e.v.dryer,e.v.item,e.v.mins,e.v.dry+'/'+e.v.smell]))}${more('dry',12,done.length)}")
rep(" zoom(v){U.zoom=v;render()},"," zoom(v){U.zoom=v;render()},more(v){U['all_'+v]=!U['all_'+v];render()},")

# ---- Sorting
rep(".goneimg{",".goneimg{",1) if s.count(".goneimg{")==1 else None
rep(".viewer .stamp{",""".scard{border-left:8px solid var(--line)}.scard.ok{border-left-color:var(--ok);background:color-mix(in srgb,var(--ok) 13%,var(--card))}.scard.bad{border-left-color:var(--bad);background:color-mix(in srgb,var(--bad) 13%,var(--card))}.scard.re{border-left-color:#d98a00;background:color-mix(in srgb,#d98a00 13%,var(--card))}
.scard .st{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center}.scard .big{font:800 24px/1.2 Nunito,sans-serif}.scard.ok .big{color:var(--ok)}.scard.bad .big{color:var(--bad)}.scard .sbtn{display:flex;gap:8px;flex-wrap:wrap;align-items:end}
button.kpi{font:inherit;color:inherit;text-align:left;cursor:pointer}button.kpi.on{outline:3px solid var(--ink)}
.srow{display:flex;justify-content:space-between;gap:10px;width:100%;text-align:left;font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px;cursor:pointer}.srow small{display:block;color:var(--mute)}.srow>b{white-space:nowrap}
.viewer .stamp{""")
cut(" sorting(){"," wash(){",r""" sorting(){const all=sortRows(),n=f=>all.filter(x=>sortIn(x,f)).length,rows=all.filter(x=>x.l===U.so_l);
  const kpi=(f,en,my,c)=>`<button class="panel zone kpi ${U.so_f===f?'on':''}" data-a="sortlist" data-v="${f}" aria-expanded="${U.so_f===f}"><small>${L1(en,my)}</small><b style="${c?'color:var(--'+c+')':''}">${n(f)}</b><small>${U.so_f===f?L1('tap to close','ပိတ်ရန် နှိပ်ပါ'):L1('tap to see','ကြည့်ရန် နှိပ်ပါ')}</small></button>`;
  const list=U.so_f?all.filter(x=>sortIn(x,U.so_f)):[];
  return `<div class="panel"><h2>Sorting · verify bags against Import</h2>
  <div class="grid kpis" style="margin:0 0 12px">${kpi('bad','Flagged','အမှတ်အသားပြထား','bad')}${kpi('todo','Not checked','မစစ်ရသေး','')}${kpi('ok','Verified','စစ်ပြီး','ok')}</div>
  ${U.so_f?`<p class="note">${L1('All lorries today. Tap one to go to it.','ယနေ့ လော်ရီ အားလုံး။ သွားရန် တစ်ခုကို နှိပ်ပါ။')}</p><div style="display:grid;gap:8px;margin-bottom:14px">${list.map(x=>`<button class="srow" data-a="sortgo" data-v="${esc(x.k)}"><span class="notr"><b>${esc(x.o)}</b> · ${esc(x.l)}<small>${sortWho(x)||L1('Not checked','မစစ်ရသေး')}</small></span><b class="notr" style="${x.st==='bad'?'color:var(--bad)':''}">${sortLine(x)}</b></button>`).join('')||`<p class="empty">${L1('None today.','ယနေ့ မရှိပါ။')}</p>`}</div>`:''}
  <div class="lbl">Lorry</div>${pick1('so_l',D.cfg.lorries,{ord:'cfg.lorries'})}
  <div style="display:grid;gap:10px;margin-top:12px">${U.so_l?rows.map(sortCard).join('')||'<p class="empty">Nothing imported on this lorry yet.</p>':'<p class="empty">Tap a lorry to see what Import counted.</p>'}</div>
  ${U.so_l?`<div class="lbl">Outlet arrived but not on the import list</div>${pick1('so_x',D.cfg.importOutlets,{ord:'cfg.importOutlets'})}<div style="display:flex;gap:8px;align-items:end;margin-top:8px">${NF('so_xn','Actual bags',{sm:1})}<button class="btn ghost sm" data-a="sortextra" ${U.so_x?'':'disabled'}>Add as FLAG</button></div>`:''}</div>${sortUnusual()}`},
""")
rep("function sortUnusual(){",r"""/* Sorting: one row per lorry + outlet today. Import lines for the same outlet on one lorry are added up.
   st: new = not checked · ok · bad = flagged · re = Import's count changed after it was checked */
function sortRows(){const m=new Map();
 todayLog('imp').slice().reverse().forEach(e=>{const l=e.v.lorry,o=e.v.outlet,k=l+'|'+o,x=m.get(k)||{k,l,o,exp:0,imp:true};x.exp+=+e.v.BAGS||0;m.set(k,x)});
 Object.entries(D.sortv).forEach(([k,r])=>{if(!k.startsWith(TD+'|'))return;const [,l,o]=k.split('|'),kk=l+'|'+o;const x=m.get(kk)||{k:kk,l,o,exp:0,imp:false};x.r=r;m.set(kk,x)});
 return [...m.values()].map(x=>{const r=x.r;x.st=!r?'new':(+r.exp||0)!==x.exp?'re':+r.act===x.exp&&x.imp?'ok':'bad';return x})}
const sortIn=(x,f)=>f==='todo'?x.st==='new'||x.st==='re':x.st===f;
const sortWho=x=>x.r?esc((x.r.by||'')+' · '+(x.r.at||'')):'';
const sortDiff=x=>{const d=(+x.r.act||0)-x.exp;return (d>0?'+':d<0?'−':'')+Math.abs(d)};
const sortLine=x=>x.st==='new'?L1('Import','သွင်း')+' '+x.exp:x.st==='ok'?'✓ '+x.exp:x.st==='re'?L1('check again','ပြန်စစ်ပါ'):x.imp?`${L1('Actual','အမှန်')} ${esc(x.r.act)} · ${L1('Import','သွင်း')} ${x.exp} · ${sortDiff(x)}`:`${L1('Actual','အမှန်')} ${esc(x.r.act)} · ${L1('not on import','သွင်းစာရင်း မရှိ')}`;
function sortCard(x){const k=esc(x.k),ed=U.so_e===x.k;const b=(a,t,c)=>`<button class="${c||'btn ghost sm'}" data-a="${a}" data-v="${k}">${t}</button>`;
 const edit=`<div class="sbtn">${NF('so_n_'+x.k,L1('Actual bags','အမှန် အိတ်အရေအတွက်'),{sm:1})}${b('sortflag','💾 '+L1('Save count','အရေအတွက် သိမ်းမည်'),'btn sm')}${b('sortedit',L1('Cancel','မလုပ်တော့'))}</div>`;
 const first=`<div class="sbtn">${x.imp?b('sortok',L1(`✓ ${x.exp} correct`,`✓ ${x.exp} မှန်သည်`),'btn sm'):''}${b('sortedit',L1('Different number','အရေအတွက် မတူပါ'))}</div>`;
 const undo=b('sortundo','↺ '+L1('Undo','ပြန်ဖျက်'));
 const bags=L1(' bags',' အိတ်'),imp=`${L1('Import','သွင်း')}: <b>${x.exp}</b>${bags}`;
 const body=x.st==='ok'?`<div class="big">✓ ${x.exp}${bags}</div><small>${sortWho(x)}</small>${ed?edit:`<div class="sbtn">${undo}</div>`}`
  :x.st==='bad'?`<div class="big">⚑ ${L1('Actual','အမှန်')} ${esc(x.r.act)}${x.imp?' <span>('+sortDiff(x)+')</span>':''}</div><small>${sortWho(x)}</small>${ed?edit:`<div class="sbtn">${b('sortedit','✎ '+L1('Change','ပြင်မည်'))}${undo}</div>`}`
  :x.st==='re'?`<div><b>⚠ ${L1('Import changed, check again','သွင်းအရေအတွက် ပြောင်းသွားသည်၊ ပြန်စစ်ပါ')}</b><br>${L1('Import was','ယခင် သွင်း')} ${esc(x.r.exp??0)} → <b>${x.exp}</b> · ${L1('Sorting counted','Sorting ရေတွက်')} <b>${esc(x.r.act)}</b></div><small>${sortWho(x)}</small>${ed?edit:first}${ed?'':`<div class="sbtn">${undo}</div>`}`
  :ed?edit:first;
 return `<div class="card2 scard ${x.st} notr" data-sk="${k}" style="display:grid;gap:8px"><div class="st"><b>${esc(x.o)}</b><span>${x.imp?imp:L1('Not on import list','သွင်းစာရင်းတွင် မရှိ')}</span></div>${body}</div>`}
function sortSave(k,act,extra){const [l,o]=k.split('|'),x=sortRows().find(r=>r.k===k),exp=x?x.exp:0,ok=!!(x&&x.imp)&&act===exp;
 D.sortv[TD+'|'+k]={exp,act,ok,by:me.name,at:hhmm()};sortPut(l,o,{exp,act,ok,...(extra||(x&&!x.imp)?{extra:true}:{})});U.so_e=null;delete U['so_n_'+k];closeNP();
 toast(ok?L1(o+' verified',o+' စစ်ပြီး'):L1(`${o} flagged · import ${exp} vs ${act}`,`${o} အမှတ်အသားပြပြီး · သွင်း ${exp} · အမှန် ${act}`));render()}
function sortUnusual(){""")
cut(" sortok(o){"," sounusave(o){",r""" sortok(k){const x=sortRows().find(r=>r.k===k);if(x&&x.imp)sortSave(k,x.exp)},
 sortedit(k){closeNP();if(U.so_e===k){U.so_e=null;delete U['so_n_'+k]}else{U.so_e=k;delete U['so_n_'+k]}render();if(U.so_e===k){const el=root.querySelector(`[data-n="${CSS.escape('so_n_'+k)}"]`);if(el){el.focus({preventScroll:true});openNP(el)}}},
 sortflag(k){const a=num('so_n_'+k);if(a===null||isNaN(a)){toast(L1('Tap the box and key in the actual bags','အကွက်ကို နှိပ်ပြီး အမှန် အိတ်အရေအတွက် ထည့်ပါ'));return}sortSave(k,a)},
 sortundo(k){const x=sortRows().find(r=>r.k===k);if(!x||!x.r)return;const [l,o]=k.split('|');const go=()=>{sortPut(l,o,{undone:true,was:(x.r.ok?'OK ':'FLAG ')+x.r.act+' vs import '+(x.r.exp||0)});delete D.sortv[TD+'|'+k];U.so_e=null;delete U['so_n_'+k];toast(L1(o+': check undone',o+': ပြန်ဖျက်ပြီး'));render()};
  if(x.st==='bad')ask(L1('Undo this flag?','ဤအမှတ်အသားကို ပြန်ဖျက်မလား?'),L1(`${o} (${l}): the count of ${x.r.act} is cleared and can be checked again.`,`${o} (${l}): အရေအတွက် ${x.r.act} ကို ဖျက်ပြီး ပြန်စစ်နိုင်သည်။`),L1('Undo','ပြန်ဖျက်'),go,true);else go()},
 sortlist(f){U.so_f=U.so_f===f?null:f;render()},
 sortgo(k){U.so_l=k.split('|')[0];U.so_f=null;render();root.querySelector(`[data-sk="${CSS.escape(k)}"]`)?.scrollIntoView({block:'center'})},
""")
cut(" sortextra(){"," drystart(){",r""" sortextra(){const a=num('so_xn'),k=U.so_l+'|'+U.so_x;if(sortRows().some(r=>r.k===k)){toast(L1(U.so_x+' is already on this list','ဤစာရင်းတွင် ရှိပြီးသား'));return}
  if(!a){toast(L1('Tap the box and key in the actual bags','အကွက်ကို နှိပ်ပြီး အမှန် အိတ်အရေအတွက် ထည့်ပါ'));return}U.so_x=undefined;delete U.so_xn;sortSave(k,a,true)},
""")
rep("if(id==='sor'){const v=Object.entries(D.sortv).filter(([k])=>k.startsWith(TD));return [v.filter(([,x])=>!x.ok).length,'bag flags']}","if(id==='sor')return [sortRows().filter(x=>x.st==='bad').length,'bag flags']")
# last person to change it is shown; undone checks are blank; checks still waiting to send stay on screen; other phones' changes redraw
rep("if(r.dept==='sor'){D.sortv[r.work_date+'|'+r.section+'|'+r.item]={...(r.value||{}),...base};return}",
 "if(r.dept==='sor'){if((r.value||{}).undone)return;D.sortv[r.work_date+'|'+r.section+'|'+r.item]={...(r.value||{}),by:nmOf(r.amended_by||r.by),at:tOf(r.amended_at||r.created_at)};return}")
rep("  const sec=(dp(r.dept)||{secs:[]}).secs.find(x=>x.id===r.section);if(!sec)return;\n  if(sec.t==='slots'){slots[r.work_date","  const sec=(dp(r.dept)||{secs:[]}).secs.find(x=>x.id===r.section);if(!sec)return;\n  if(sec.t==='slots'){slots[r.work_date")
rep(" D.sortv={};const secs={},slots={};"," D.sortv={};const secs={},slots={};")
i=s.index("if(r.dept==='sor'){if((r.value"); j=s.index("const sig=JSON",i)
rep("Object.keys(D.sortv).length,Object.keys(D.secs)","JSON.stringify(D.sortv),Object.keys(D.secs)")
m=re.search(r"\n (D\.secs=secs|Object\.assign\(D,\{secs)",s)
assert m,'secs assign'
s=s[:m.start()]+"\n OUT.filter(o=>o.t==='checks'&&o.row&&o.row.dept==='sor').forEach(({row,at})=>{const k=row.work_date+'|'+row.section+'|'+row.item;if(row.value.undone)delete D.sortv[k];else D.sortv[k]={...row.value,by:me.name,at:tOf(at)}});"+s[m.start():]

# ---- guide + Burmese
G=[("Different number? Tap Different number, key the real count, tap Save count.","အရေအတွက် မတူပါက Different number ကို နှိပ်၊ အမှန် အရေအတွက် ထည့်ပြီး Save count ကို နှိပ်ပါ။"),
   ("Tapped wrongly? Tap Undo on the card. Tap Flagged at the top to see every flag today.","မှားနှိပ်မိပါက ကတ်ပေါ်ရှိ Undo ကို နှိပ်ပါ။ ယနေ့ အမှတ်အသားအားလုံး ကြည့်ရန် အပေါ်ရှိ Flagged ကို နှိပ်ပါ။")]
rep("['Different number? Key the real number, then tap Flag actual.',['Flag actual']]",f"['{G[0][0]}',['Different number','💾 Save count']],['{G[1][0]}',['↺ Undo']]")
rep('const MY=/*MY_DICT*/{','const MY=/*MY_DICT*/{'+''.join(f'"{a}":"{b}",' for a,b in G)+'"Different number":"အရေအတွက် မတူပါ","💾 Save count":"💾 အရေအတွက် သိမ်းမည်","↺ Undo":"↺ ပြန်ဖျက်",')
open(P,'w',encoding='utf-8').write(s);print('p22 applied')
s=open(P,encoding='utf-8').read()
rep('<div class="grid kpis" style="margin:0 0 12px">${kpi(','<div class="grid kpis" style="margin:0 0 12px;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${kpi(')
rep("button.kpi{font:inherit;","body:has(.viewer) .rpb{bottom:96px}button.kpi{padding:12px!important;font:inherit;")
open(P,'w',encoding='utf-8').write(s)
