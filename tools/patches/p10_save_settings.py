# Settings were only changed on the screen of whoever edited them (save() was a no-op in the real app).
# Now save() works out which settings rows changed and sends them to Supabase through the outbox,
# and every phone re-reads the settings about once a minute (not while someone is editing on that phone).
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

rep("const save=()=>{};                       // each screen saves its own rows to Supabase as it is connected",
r"""/* Settings → Supabase. CROWS turns what is on screen into table rows; save() sends only the rows that changed
   since the last load/save, and removes rows that were deleted. */
const CBASE=['key','name','type','bags','sku','stain','tc','sessions','folder','outlets','items'];
const CROWS=()=>({
 app_config:Object.entries(D.cfg).filter(([k,v])=>k!=='rosterUsers'&&v!==undefined).map(([key,value])=>({key,value})),
 clients:D.clients.map((c,i)=>{const extra={};Object.keys(c).forEach(k=>{if(!CBASE.includes(k))extra[k]=c[k]});return {key:c.key,name:c.name,type:c.type||'B',bags:!!c.bags,sku:!!c.sku,stain:!!c.stain,tc:!!c.tc,sessions:c.sessions||[],folder:c.folder||null,outlets:c.outlets||[],items:c.items||[],extra,sort:i,active:true}}),
 departments:D.depts.map((d,i)=>({id:d.id,name:d.name,log:d.log||null,secs:d.secs||[],sort:i})),
 stock_items:D.stock.map((x,i)=>({code:x.code,name:x.name,grp:x.grp,uom:x.uom||'',min:+x.min||0,sort:i,active:true})),
 manuals:D.docs.filter(d=>d&&d.code).map((doc,i)=>({code:doc.code,doc,sort:i})),
 i18n:Object.entries(D.i18n||{}).map(([en,my])=>({en,my}))});
const CKEY={app_config:'key',clients:'key',departments:'id',stock_items:'code',manuals:'code',i18n:'en'};
const CSOFT={clients:1,stock_items:1};                      // these are switched off, not deleted (old records point at them)
let CSNAP=null;
const csnap=()=>{const r=CROWS(),o={};Object.keys(r).forEach(t=>{o[t]={};r[t].forEach(x=>o[t][x[CKEY[t]]]=JSON.stringify(x))});return o};
const save=()=>{if(!READY||!CSNAP)return;const now=csnap();
 Object.keys(now).forEach(t=>{const k=CKEY[t];
  Object.entries(now[t]).forEach(([id,j])=>{if(CSNAP[t][id]!==j)sb({op:'upsert',t,on:k,row:JSON.parse(j)})});
  Object.keys(CSNAP[t]).forEach(id=>{if(now[t][id]===undefined)sb(CSOFT[t]?{op:'update',t,k,v:id,row:{active:false}}:{op:'delete',t,k,v:id})})});
 CSNAP=now};
const CTABLES=Object.keys(CKEY);""")

# snapshot right after the settings are loaded
rep(" D.ws=ws.map(w=>({week:w.week,team:w.team,groups:w.groups,src:w.src||'',by:nm(w.by),at:String(w.updated_at||'').slice(0,16).replace('T',' ')}));\n READY=true;\n}",
    " D.ws=ws.map(w=>({week:w.week,team:w.team,groups:w.groups,src:w.src||'',by:nm(w.by),at:String(w.updated_at||'').slice(0,16).replace('T',' ')}));\n READY=true;CSNAP=csnap();\n}")

# the outbox can delete
rep("   else if(o.op==='upsert')r=await SB.from(o.t).upsert(o.row,{onConflict:o.on});",
    "   else if(o.op==='upsert')r=await SB.from(o.t).upsert(o.row,{onConflict:o.on});\n   else if(o.op==='delete')r=await SB.from(o.t).delete().eq(o.k,o.v);")

# every ~minute, pick up settings changed on other phones (skipped while this phone is editing settings or a manual)
rep("async function refresh(){if(!me||document.hidden)return;try{await loadToday();if(++ticks%3===0||OUT.some(o=>/dos|sku|stock|resol/.test(o.t||'')))await loadRecent()}catch(e){return}",
    "async function refresh(){if(!me||document.hidden)return;try{await loadToday();if(++ticks%3===0||OUT.some(o=>/dos|sku|stock|resol/.test(o.t||'')))await loadRecent();\n  if(ticks%3===0&&tab!=='set'&&!U.dd&&!OUT.some(o=>CTABLES.includes(o.t))){const before=JSON.stringify(CSNAP);await loadAll();me=D.staff.find(x=>x.id===me.id)||me;if(JSON.stringify(CSNAP)!==before)render()}}catch(e){return}")
open(P,'w',encoding='utf-8').write(s);print('p10 applied')
