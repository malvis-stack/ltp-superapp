# Settings → Staff works for real: add people, reset PINs, change roles, rename, resign/restore and
# Roster builder access all go through the staff-admin function (which enforces who may do what).
import json
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

# ---- the Staff tab
a=s.index(" if(t==='Staff'){const cur=");b=s.index("  <div class=\"lbl\">Who can do what</div>${accessTable()}`}",a)
NEW=r''' if(t==='Staff'){const cur=D.staff.map((s,i)=>[s,i]).filter(([s])=>!s.left),gone=D.staff.map((s,i)=>[s,i]).filter(([s])=>s.left);const SA=me.role==='Superadmin';
  body=`<p class="sub" style="margin-top:0">Changes here take effect straight away on every phone. New people and PIN resets get a start PIN that you hand over; they choose their own PIN at first login.</p>
  <div class="le" style="margin:0 0 12px"><span class="add"><input data-ladd="newstaff" placeholder="New staff name"><button data-a="newstaff">Add staff</button></span></div>
  <div class="scroll"><table><thead><tr><th>Name</th><th>Role</th>${SA?'<th>Roster builder</th>':''}<th></th></tr></thead><tbody>${cur.map(([s,i])=>`<tr><td class="notr"><input class="tin" style="min-width:150px" data-sname="${i}" value="${esc(s.name)}" ${canRole(s.role,s)?'':'disabled'}></td><td><div class="bg" style="grid-template-columns:repeat(4,minmax(70px,1fr))">${Object.keys(LEVEL).map(r=>`<button class="b ${s.role===r?'on':''}" style="min-height:38px" data-a="role" data-k="${i}" data-v="${r}" ${s.role!==r&&!canRole(r,s)?'disabled':''}>${r}</button>`).join('')}</div></td>${SA?`<td><button class="b ${s.roster?'on':''}" style="min-height:38px" data-a="sroster" data-v="${i}">${s.roster?'✓ Yes':'No'}</button></td>`:''}<td style="white-space:nowrap"><button class="mini" data-a="pin" data-v="${i}" ${canRole(s.role,s)?'':'disabled'}>Reset PIN</button> ${can(3)&&s.id!==me.id&&canRole(s.role,s)?`<button class="mini" style="color:var(--bad)" data-a="resign" data-v="${i}">Resigned</button>`:''}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">Reset PIN gives a new start PIN and unlocks a locked name. Resigned removes them from the login screen; their past entries and photos keep their name.${SA?'':' Only the Superadmin can change Managers, the Superadmin and Roster builder access.'}</p>
  ${gone.length?`<div class="lbl">Former staff (${gone.length})</div>${gone.map(([s,i])=>`<div class="card2" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span><b class="notr">${esc(s.name)}</b><br><small style="color:var(--mute)">Left ${nice(s.left)}</small></span>${can(3)&&canRole(s.role,s)?`<button class="mini" data-a="restore" data-v="${i}">Restore</button>`:''}</div>`).join('')}<p class="note">They cannot log in. Restoring gives them a new start PIN.</p>`:''}
'''
s=s[:a]+NEW+s[b:]

# ---- calls to staff-admin
rep(" role(r,i){D.staff[i].role=r;save();render()},",
    " role(r,i){const x=D.staff[i];if(x.role===r)return;staffCall({action:'update',id:x.id,role:r},x.name+' is now '+r)},\n"
    " sroster(i){const x=D.staff[i];staffCall({action:'update',id:x.id,roster:!x.roster},x.name+(x.roster?' can no longer':' can now')+' open the Roster builder')},")
rep(" pin(i){const s=D.staff[i];s.pin=null;s.lock=false;s.tries=0;save();toast('PIN reset to 0000 · they choose a new one at next login');render()}",
    " pin(i){const x=D.staff[i];ask('Reset PIN for '+x.name+'?','They get a new start PIN from you and choose their own at next login. This also unlocks a locked name.','Reset PIN',()=>{const p=startPin();staffCall({action:'reset_pin',id:x.id,pin:p},null,()=>showPin(x.name,p))})}")
i=s.index(" resign(i){const s=D.staff[i];");j=s.index("\n",i)
s=s[:i]+" resign(i){const x=D.staff[i];ask('Remove '+x.name+'?','Use this when someone resigns. They can no longer log in, and their name leaves the login screen. Their past entries and photos keep their name. You can restore them later.','Remove',()=>staffCall({action:'update',id:x.id,active:false},'Removed · past entries keep their name'),true)},"+s[j:]
i=s.index(" restore(i){const s=D.staff[i];");j=s.index("\n",i)
s=s[:i]+" restore(i){const x=D.staff[i];const p=startPin();staffCall({action:'update',id:x.id,active:true},null,()=>staffCall({action:'reset_pin',id:x.id,pin:p},null,()=>showPin(x.name,p)))},"+s[j:]
rep(" newstaff(){const inp=root.querySelector('[data-ladd=\"newstaff\"]');const n=inp.value.trim().toUpperCase();if(!n)return;D.staff.push({id:'s'+Date.now(),name:n,role:'Staff',active:true,pin:null});save();toast('Added · first PIN is 0000');render()},",
    " newstaff(){const inp=root.querySelector('[data-ladd=\"newstaff\"]');const n=inp.value.trim().replace(/\\s+/g,' ').toUpperCase();if(!n)return;if(D.staff.some(x=>x.name===n)){toast(n+' is already on the list');return}const p=startPin();staffCall({action:'add',name:n,role:'Staff',pin:p},null,()=>showPin(n,p))},")

# ---- helpers: random start PIN, call the function, show the PIN once, reload the list
rep("async function pinLogin(id,pin){",r'''const startPin=()=>{let p;do{p=String(crypto.getRandomValues(new Uint16Array(1))[0]%10000).padStart(4,'0')}while(/^(\d)\1{3}$|^0123$|^1234$/.test(p));return p};
async function staffCall(body,okMsg,then){
 toast(lang==='my'?'သိမ်းနေသည်…':'Saving…');
 const r=await SB.functions.invoke('staff-admin',{body});
 let err=r.error?(r.data&&r.data.error)||'':(r.data&&r.data.error)||'';
 if(r.error&&!err){try{err=(await r.error.context.json()).error}catch(e){err='No connection. Try again.'}}
 if(err){toast(err);return}
 await reloadStaff();if(okMsg)toast(okMsg);if(then)then();render();
}
async function reloadStaff(){const r=await SB.from('staff').select('*').order('name');if(r.error)return;
 D.staff=r.data.map(x=>({id:x.id,name:x.name,role:x.role,active:x.active,left:x.left_at||false,roster:x.roster}));D.cfg.rosterUsers=D.staff.filter(x=>x.roster).map(x=>x.name);
 const m=D.staff.find(x=>x.id===me.id);if(m)me=m}
function showPin(name,pin){U.sp={name,pin};openModal('startpin')}
async function pinLogin(id,pin){''')
rep("if(kind==='confirm'){",
    "if(kind==='startpin'){const c=U.sp;modal.innerHTML=`<div class=\"modal\"><div class=\"panel\" style=\"text-align:center\"><h2><span>Start PIN for</span> <span class=\"notr\">${esc(c.name)}</span></h2><div class=\"notr\" style=\"font:800 48px Nunito,sans-serif;letter-spacing:.3em;margin:10px 0\">${esc(c.pin)}</div><p class=\"sub\">Give this to them in person. It is shown only once. At their first login they choose their own PIN.</p><button class=\"btn full\" id=\"mok\">Done</button></div></div>`;modal.querySelector('#mok').onclick=()=>{U.sp=null;close()}}\n if(kind==='confirm'){")
# login screen lists only active names: left_at → left
rep(" D.staff=st.map(x=>({id:x.id,name:x.name,role:x.role,active:x.active,left:!!x.left_at,roster:x.roster}));",
    " D.staff=st.map(x=>({id:x.id,name:x.name,role:x.role,active:x.active,left:x.left_at||false,roster:x.roster}));")
# rename: save when the name box loses focus
rep("root.addEventListener('change',e=>{","root.addEventListener('change',e=>{if(e.target.dataset.sname!==undefined){const x=D.staff[+e.target.dataset.sname],n=e.target.value.trim().replace(/\\s+/g,' ').toUpperCase();if(x&&n&&n!==x.name)staffCall({action:'update',id:x.id,name:n},'Renamed to '+n);return}")

k='/*MY_DICT*/{';i=s.index(k)+len(k)
my={"Changes here take effect straight away on every phone. New people and PIN resets get a start PIN that you hand over; they choose their own PIN at first login.":"ဤနေရာရှိ ပြောင်းလဲမှုများ ဖုန်းတိုင်းတွင် ချက်ချင်း သက်ရောက်သည်။ ဝန်ထမ်းသစ်နှင့် PIN ပြန်သတ်မှတ်ခြင်းအတွက် စတင် PIN ကို သင်ပေးရမည်၊ ပထမဆုံးဝင်ချိန်တွင် ကိုယ်ပိုင် PIN ရွေးမည်။",
 "Roster builder":"အလုပ်ချိန်ဇယား ပြုလုပ်ရန်","Reset PIN gives a new start PIN and unlocks a locked name. Resigned removes them from the login screen; their past entries and photos keep their name.":"PIN ပြန်သတ်မှတ်လျှင် စတင် PIN အသစ်ရပြီး ပိတ်ထားသော အမည်ကို ဖွင့်ပေးသည်။ နုတ်ထွက်လျှင် ဝင်ရောက်မျက်နှာပြင်မှ ဖယ်ရှားသည်၊ ယခင်စာရင်းနှင့် ဓာတ်ပုံများတွင် အမည် ကျန်ရှိမည်။",
 " Only the Superadmin can change Managers, the Superadmin and Roster builder access.":" မန်နေဂျာ၊ စူပါအက်ဒမင်နှင့် အလုပ်ချိန်ဇယား ဝင်ခွင့်ကို စူပါအက်ဒမင်သာ ပြောင်းနိုင်သည်။",
 "They cannot log in. Restoring gives them a new start PIN.":"သူတို့ ဝင်၍မရပါ။ ပြန်ထည့်လျှင် စတင် PIN အသစ် ရမည်။","Start PIN for":"စတင် PIN —","Give this to them in person. It is shown only once. At their first login they choose their own PIN.":"ဤ PIN ကို လူကိုယ်တိုင် ပေးပါ။ တစ်ကြိမ်သာ ပြမည်။ ပထမဆုံးဝင်ချိန်တွင် ကိုယ်ပိုင် PIN ရွေးမည်။","Done":"ပြီးပြီ","Reset PIN":"PIN ပြန်သတ်မှတ်","Resigned":"နုတ်ထွက်","Restore":"ပြန်ထည့်","Add staff":"ဝန်ထမ်းထည့်"}
s=s[:i]+''.join(json.dumps(a2,ensure_ascii=False)+':'+json.dumps(b2,ensure_ascii=False)+',' for a2,b2 in my.items())+s[i:]
open(P,'w',encoding='utf-8').write(s);print('ok')
