# One-time conversion: prototype/index.html -> app/web/index.html
# Keeps every screen, wording, Burmese text and style; swaps the prototype's local storage for Supabase
# (real login, real setup data). Saving each screen's entries is connected screen by screen after this.
import re,shutil,os,json
SRC='/Users/mal/Desktop/LTP app/prototype/index.html'
DST='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(SRC).read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

# 1. Supabase library + project settings, loaded before the app script
i=s.index('<script>\n{\n/* ================= helpers')
s=s[:i]+'<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>\n<script src="config.js"></script>\n'+s[i:]

# 2. data layer: replace local storage + sample data + prototype upgrades with Supabase loading
a=s.index("let D;try{D=JSON.parse(localStorage.getItem('ltp-proto-v5'))}catch(e){}")
b=s.index("let me=null;try{const m=localStorage.getItem('ltp-proto-user5')");b=s.index('\n',b)+1
DATA=r'''/* ================= data: Supabase =================
   Setup (clients, departments, lists, stock, manuals, staff) comes from the database after login.
   Daily records start empty and are connected screen by screen. */
const SB=window.supabase.createClient(LTP_CONFIG.supabaseUrl,LTP_CONFIG.supabaseKey,{auth:{persistSession:true,storageKey:'ltp-auth',autoRefreshToken:true}});
let D={...defaults(),docs:[],entries:[],secs:{},slots:{},sortv:{},dry:[],exports:[],dos:[],counts:[],resolved:{},stockCount:{},hist:[],photos:[],i18n:{},purge:{log:[],gone:{},auto:'12 months'},ws:[]};
D.stockV=2;D.docsV=6;D.staffV=2;D.skuHistV=1;D.staff=[];
Object.assign(D.cfg,{dryMins:{},washerKg:{},dryWarn:5,lpgKg:50,priority:[],rosterUsers:[]});
let LOGIN_NAMES=[],READY=false;
const save=()=>{};                       // each screen saves its own rows to Supabase as it is connected
let me=null;
async function loadNames(){const r=await SB.rpc('login_names');if(r.error)throw r.error;LOGIN_NAMES=r.data||[]}
async function loadAll(){
 const q=t=>SB.from(t).select('*');
 const R=await Promise.all([q('app_config'),q('clients').order('sort'),q('departments').order('sort'),q('staff').order('name'),q('stock_items').order('sort'),q('manuals').order('sort'),q('i18n'),q('work_schedules')]);
 R.forEach(r=>{if(r.error)throw r.error});const [cfg,cl,dp,st,sk,mn,i18,ws]=R.map(r=>r.data);
 cfg.forEach(r=>D.cfg[r.key]=r.value);
 D.clients=cl.filter(c=>c.active).map(c=>({key:c.key,name:c.name,type:c.type,bags:c.bags,sku:c.sku,stain:c.stain,tc:c.tc,sessions:c.sessions||[],folder:c.folder,outlets:c.outlets||[],items:c.items||[],...(c.extra||{})}));
 D.depts=dp.map(d=>({id:d.id,name:d.name,log:d.log||null,secs:d.secs||[]}));
 D.staff=st.map(x=>({id:x.id,name:x.name,role:x.role,active:x.active,left:!!x.left_at,roster:x.roster}));
 D.cfg.rosterUsers=D.staff.filter(x=>x.roster).map(x=>x.name);
 D.stock=sk.filter(x=>x.active).map(x=>({code:x.code,name:x.name,grp:x.grp,uom:x.uom||'',min:+x.min||0}));
 D.docs=mn.map(m=>m.doc);
 D.i18n=Object.fromEntries(i18.map(r=>[r.en,r.my]));
 const nm=id=>(D.staff.find(x=>x.id===id)||{}).name||'';
 D.ws=ws.map(w=>({week:w.week,team:w.team,groups:w.groups,src:w.src||'',by:nm(w.by),at:String(w.updated_at||'').slice(0,16).replace('T',' ')}));
 READY=true;
}
'''
s=s[:a]+DATA+s[b:]
rep("if(!out.length&&d<TD)sampleDay(d).forEach(id=>out.push(id));","")

# 3. login screen: names from the database, lock shown from the server
rep(" const act=D.staff.filter(s=>s.active&&!s.left);const u=act.find(s=>s.id===U.lg_u);"," const act=LOGIN_NAMES;const u=act.find(s=>s.id===U.lg_u);")
rep("  if(u.lock){root.innerHTML=`<div class=\"login\"><div class=\"lcard\" style=\"max-width:380px;text-align:center\">${top}<h1 style=\"display:inline-block\">PIN locked</h1><p class=\"sub\" style=\"margin:10px auto 16px\">5 wrong PINs in a row. Ask your supervisor to reset your PIN in Settings → Staff.</p>",
    "  if(U.lg_lock){root.innerHTML=`<div class=\"login\"><div class=\"lcard\" style=\"max-width:380px;text-align:center\">${top}<h1 style=\"display:inline-block\">PIN locked</h1><p class=\"sub\" style=\"margin:10px auto 16px\"><span>5 wrong PINs in a row. Try again after</span> <b class=\"notr\">${esc(U.lg_lock)}</b>, <span>or ask your manager to reset your PIN.</span></p>")
rep("${st==='pin'&&!u.pin?'<p class=\"note\">First time, or your PIN was just reset? Your PIN is 0000.</p>':''}",
    "${U.lg_busy?'<p class=\"note\">Checking…</p>':st==='pin'?'<p class=\"note\">First time, or your PIN was just reset? Use the start PIN on your slip.</p>':''}")
rep("${s.role!=='Staff'?`<small>${esc(s.role)}</small>`:''}","")

# 4. PIN keypad: check the PIN in the database, then sign in; first login chooses a new PIN
a=s.index(" lgk(k){");b=s.index(" enter(id){",a)
LGK=r''' lgk(k){if(U.lg_busy)return;let p=U.lg_p||'';p=k==='⌫'?p.slice(0,-1):k==='C'?'':(p+k).slice(0,4);U.lg_p=p;if(p.length<4){render();return}
  const st=U.lg_st||'pin';U.lg_p='';
  if(st==='pin'){U.lg_busy=true;render();pinLogin(U.lg_u,p).finally(()=>{U.lg_busy=false;if(!me)render()});return}
  if(st==='new1'){if(p==='0000'||p===U.lg_old){toast(p==='0000'?'Pick a PIN that is not 0000':'Pick a different PIN from your start PIN');render();return}U.lg_new=p;U.lg_st='new2';render();return}
  if(p!==U.lg_new){toast('The PINs did not match. Try again');U.lg_st='new1';render();return}
  U.lg_busy=true;render();SB.rpc('change_my_pin',{p_old:U.lg_old,p_new:p}).then(r=>{U.lg_busy=false;if(r.error||!r.data){toast('Could not save your PIN. Try again');U.lg_st='new1';render();return}toast('Your PIN is saved');U.lg_old=null;A.enter(U.lg_u)})},
'''
s=s[:a]+LGK+s[b:]
rep(" enter(id){recent=[id,...recent.filter(x=>x!==id)].slice(0,6);try{localStorage.setItem('ltp-recent',JSON.stringify(recent))}catch(e){}U.lg_u=null;U.lg_st=null;U.lg_new=null;A.login(id)},",
    " enter(id){recent=[id,...recent.filter(x=>x!==id)].slice(0,6);try{localStorage.setItem('ltp-recent',JSON.stringify(recent))}catch(e){}U.lg_u=null;U.lg_st=null;U.lg_new=null;U.lg_lock=null;startApp()},")
rep(" login(v){me=D.staff.find(s=>s.id===v);try{localStorage.setItem('ltp-proto-user5',v)}catch(e){}tab='home';render(false)},",
    " login(v){me=D.staff.find(s=>s.id===v)||null;tab='home';render(false)},")
rep("lgback(){U.lg_u=null;U.lg_st=null;U.lg_p='';render()},","lgback(){U.lg_u=null;U.lg_st=null;U.lg_p='';U.lg_lock=null;U.lg_old=null;if(U.lg_signed){U.lg_signed=false;SB.auth.signOut()}render()},")
rep(" logout(){me=null;U.menu=false;try{localStorage.removeItem('ltp-proto-user5')}catch(e){}closeNP();render(false)},",
    " logout(){me=null;U.menu=false;closeNP();SB.auth.signOut().finally(()=>loadNames().catch(()=>{}).finally(()=>render(false)))},")

# 5. start-up: restore the session if there is one, else show the name list
rep("\nrender();\n",r'''
async function pinLogin(id,pin){
 const r=await SB.rpc('pin_login',{p_id:id,p_pin:pin});
 if(r.error){toast('No connection. Check the internet and try again');return}
 const x=r.data||{};
 if(!x.ok){if(x.why==='locked'){U.lg_lock=new Date(x.until).toTimeString().slice(0,5)}else if(x.why==='wrong'){toast(x.left>0?'Wrong PIN · '+x.left+' tries left':'PIN locked for 15 minutes')}else toast('This name cannot log in. Ask your manager.');return}
 const s=await SB.auth.signInWithPassword({email:x.email,password:x.pw});
 if(s.error){toast('Could not sign in. Try again');return}
 if(x.must_change){U.lg_old=pin;U.lg_signed=true;U.lg_st='new1';return}
 A.enter(id);
}
async function startApp(){
 root.innerHTML='<div class="login"><div class="lcard" style="text-align:center"><p class="sub">Loading…</p></div></div>';
 try{await loadAll();const {data}=await SB.auth.getUser();me=D.staff.find(s=>s.id===(data.user||{}).id&&s.active)||null;U.lg_signed=false;
  if(!me){await SB.auth.signOut();await loadNames();toast('This login is not active. Ask your manager.')}}
 catch(e){console.error(e);toast('Could not load. Check the internet and try again')}
 tab='home';render(false);
}
(async()=>{root.innerHTML='<div class="login"><div class="lcard" style="text-align:center"><p class="sub">Loading…</p></div></div>';
 try{const {data}=await SB.auth.getSession();if(data.session){await startApp();return}await loadNames()}
 catch(e){console.error(e);root.innerHTML='<div class="login"><div class="lcard" style="text-align:center"><h1>No connection</h1><p class="sub">Check the internet, then reload the page.</p></div></div>';return}
 render();
})();
''')

# 6. this build's banner: setup and login are real, entries not saved yet
rep("GR=[];root.innerHTML=shell(VIEWS[tab]());","GR=[];root.innerHTML=shell(`<div class=\"tbar\">🧪 <b>Test build.</b> <span>Login, staff and your setup are live. Saving entries is being connected screen by screen, so anything you key in is not kept yet.</span></div>`+VIEWS[tab]());")
rep(".gsteps{list-style:none;padding:0;margin:16px 0 0}",".tbar{background:var(--warns);color:var(--warn);border-radius:12px;padding:8px 12px;font-size:13px;margin:0 0 12px}\n.gsteps{list-style:none;padding:0;margin:16px 0 0}")

# 7. Burmese for the new messages
k='/*MY_DICT*/{';i=s.index(k)+len(k)
my={"5 wrong PINs in a row. Try again after":"PIN မှား ၅ ကြိမ် ဆက်တိုက်။ နောက်တစ်ကြိမ် ကြိုးစားရန်","or ask your manager to reset your PIN.":"သို့မဟုတ် မန်နေဂျာကို PIN ပြန်သတ်မှတ်ပေးရန် ပြောပါ။",
 "First time, or your PIN was just reset? Use the start PIN on your slip.":"ပထမဆုံးအကြိမ် သို့မဟုတ် PIN ပြန်သတ်မှတ်ထားလျှင် စာရွက်ပေါ်ရှိ စတင် PIN ကို သုံးပါ။","Checking…":"စစ်ဆေးနေသည်…","Loading…":"ဖွင့်နေသည်…",
 "Pick a different PIN from your start PIN":"စတင် PIN နှင့် မတူသော PIN ကို ရွေးပါ","Could not save your PIN. Try again":"PIN မသိမ်းနိုင်ပါ။ ထပ်ကြိုးစားပါ","No connection. Check the internet and try again":"အင်တာနက် မရှိပါ။ စစ်ပြီး ထပ်ကြိုးစားပါ",
 "PIN locked for 15 minutes":"PIN ၁၅ မိနစ် ပိတ်ထားသည်","This name cannot log in. Ask your manager.":"ဤအမည်ဖြင့် ဝင်မရပါ။ မန်နေဂျာကို မေးပါ။","Could not sign in. Try again":"ဝင်မရပါ။ ထပ်ကြိုးစားပါ",
 "Test build.":"စမ်းသပ်ဗားရှင်း။","Login, staff and your setup are live. Saving entries is being connected screen by screen, so anything you key in is not kept yet.":"ဝင်ရောက်ခြင်း၊ ဝန်ထမ်းနှင့် ဆက်တင်များ အသက်ဝင်ပြီ။ စာရင်းသိမ်းခြင်းကို စခရင်တစ်ခုချင်း ချိတ်ဆက်နေဆဲဖြစ်၍ ယခု ရိုက်ထည့်သမျှ မသိမ်းရသေးပါ။"}
s=s[:i]+''.join(json.dumps(a2,ensure_ascii=False)+':'+json.dumps(b2,ensure_ascii=False)+',' for a2,b2 in my.items())+s[i:]
s=s.replace('<title>LTP Factory Superapp</title>','<title>LaundryTrack · Tiny Laundries</title>')
open(DST,'w').write(s)
for x in ['wb','roster.html']:
    p='/Users/mal/Desktop/LTP app/prototype/'+x;q='/Users/mal/Desktop/LTP app/app/web/'+x
    (shutil.copytree(p,q,dirs_exist_ok=True) if os.path.isdir(p) else shutil.copy(p,q))
print('ok',len(s))
