# "Report a problem": a button on every screen (note + optional photo), and Settings → Problems for managers.
import json
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)
# button on every screen
rep("${dryAlarm()}<div class=\"mob-who\">","${dryAlarm()}<button class=\"rpb\" data-a=\"report\" aria-label=\"Report a problem\">⚑ <span>Report a problem</span></button><div class=\"mob-who\">")
# the report pop-up
rep("if(kind==='startpin'){",r"""if(kind==='report'){const n=pend('rp_ph');const scr=(TABS.find(t=>t[0]===tab&&t.length>1)||[,tab])[1]+(tab==='dept'?' · '+((dp(dept)||{}).name||''):'');
  modal.innerHTML=`<div class="modal"><div class="panel"><h2>⚑ <span>Report a problem</span></h2><p class="sub" style="margin-top:0"><span>Tell us what went wrong or what is confusing. Your manager sees it with your name and this screen:</span> <b class="notr">${esc(scr)}</b></p>
  <textarea id="rpn" class="tin" rows="4" style="width:100%" placeholder="${esc(L1('What happened? What did you expect?','ဘာဖြစ်ခဲ့သလဲ? ဘာဖြစ်မယ်လို့ ထင်ခဲ့သလဲ?'))}">${esc(U.rp_note||'')}</textarea>
  <div class="lbl"><span>Photo (optional)</span> <span>${n.length} added</span></div>${thumbs(n,'rp_ph')}${n.length?'':`<div class="bg" style="grid-template-columns:1fr 1fr"><button type="button" class="ph" id="rpcam">📷 <span>Camera</span></button><button type="button" class="ph alb" id="rpalb">🖼 <span>Album</span></button></div>`}
  <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="mok">Send</button><button class="btn ghost" id="mx">Cancel</button></div></div></div>`;
  const ta=modal.querySelector('#rpn');ta.oninput=()=>{U.rp_note=ta.value};setTimeout(()=>ta.focus(),50);
  const pick=src=>{U.rp_note=ta.value;U.rp_scr=scr;takePhotos('rp_ph',src)};
  if(modal.querySelector('#rpcam')){modal.querySelector('#rpcam').onclick=()=>pick('cam');modal.querySelector('#rpalb').onclick=()=>pick('alb')}
  modal.querySelector('#mx').onclick=()=>{U.rp_note='';delete PEND.rp_ph;close()};
  modal.querySelector('#mok').onclick=()=>{const note=ta.value.trim();if(!note){toast(L1('Write a few words first','အရင် စာနည်းနည်း ရေးပါ'));return}
   const ids=commit('rp_ph',{kind:'problem',label:'Problem',what:scr});sb({op:'insert',t:'problems',row:{id:uid(),screen:scr,note,photo_id:ids[0]||null}});
   U.rp_note='';close();toast(L1('Sent · thank you','ပို့ပြီး · ကျေးဇူးတင်ပါသည်'))}}
 if(kind==='startpin'){""")
# photo picked for the report → reopen the pop-up with it
rep(" if(key==='ws_ph'){"," if(key==='rp_ph'){openModal('report');return}\n if(key==='ws_ph'){")
rep(" zoom(v){U.zoom=v;render()},"," zoom(v){U.zoom=v;render()},\n report(){U.menu=false;openModal('report')},\n probfix(v){const r=(U.probs||[]).find(x=>x.id===v);if(!r)return;sb({op:'update',t:'problems',v,row:{status:r.status==='fixed'?'open':'fixed',fixed_at:r.status==='fixed'?null:new Date().toISOString(),fixed_by:r.status==='fixed'?null:me.id}});r.status=r.status==='fixed'?'open':'fixed';render()},")
# Settings → Problems (managers)
rep("['Storage & clean-up',4]];","['Problems',3],['Storage & clean-up',4]];")
rep(" if(t==='Staff'){const cur="," if(t==='Problems'){if(!U.probs&&!U.probL){U.probL=1;SB.from('problems').select('*').order('created_at',{ascending:false}).limit(200).then(r=>{U.probL=0;U.probs=(r.data||[]);render()})}\n  const L_=U.probs||[];const open=L_.filter(x=>x.status!=='fixed'),done=L_.filter(x=>x.status==='fixed');\n  const card=x=>`<div class=\"card2\" style=\"display:grid;gap:6px;${x.status==='fixed'?'opacity:.6':''}\"><div style=\"display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap\"><b class=\"notr\">${esc(nmOf(x.by))} · ${esc(x.screen||'')}</b><small style=\"color:var(--mute)\">${esc(new Date(x.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}</small></div><p class=\"notr\" style=\"margin:0;white-space:pre-wrap\">${esc(x.note)}</p>${x.photo_id?`<button class=\"mini\" data-a=\"zoom\" data-v=\"ph:${esc(x.photo_id)}\" style=\"justify-self:start\">📷 <span>Photo</span></button>`:''}<button class=\"mini\" style=\"justify-self:end\" data-a=\"probfix\" data-v=\"${esc(x.id)}\">${x.status==='fixed'?'↺ <span>Reopen</span>':'✓ <span>Mark fixed</span>'}</button></div>`;\n  body=`<p class=\"sub\" style=\"margin-top:0\">What staff reported with the ⚑ button. Newest first.</p>${U.probs?'':'<p class=\"empty\">Loading…</p>'}<div class=\"lbl\"><span>Open</span> <span>${open.length}</span></div>${open.map(card).join('')||'<p class=\"empty\">Nothing open.</p>'}${done.length?`<div class=\"lbl\"><span>Fixed</span> <span>${done.length}</span></div>${done.map(card).join('')}`:''}<button class=\"mini\" data-a=\"probload\" style=\"margin-top:10px\">↻ <span>Refresh</span></button>`}\n if(t==='Staff'){const cur=")
rep(" report(){U.menu=false;openModal('report')},"," report(){U.menu=false;openModal('report')},\n probload(){U.probs=null;U.probL=0;render()},")
# a problem photo: photoUrl works through isrc for 'ph:' ids
rep("const isrc=x=>String(x||'').startsWith('ph:')?(PH[String(x).slice(3)]||''):x;","const isrc=x=>String(x||'').startsWith('ph:')?(PH[String(x).slice(3)]||photoUrl(String(x).slice(3))||''):x;")
# style
rep(".tbar{",".rpb{position:fixed;right:14px;bottom:14px;z-index:80;border:0;border-radius:999px;padding:9px 14px;font:700 13px Inter,sans-serif;background:var(--card);color:var(--bad);box-shadow:0 3px 12px rgba(0,0,0,.18);cursor:pointer}\n@media(max-width:760px){.rpb span{display:none}.rpb{padding:10px 13px;font-size:16px}}\n.tbar{")
k='/*MY_DICT*/{';i=s.index(k)+len(k)
my={"Report a problem":"ပြဿနာ တိုင်ကြားရန်","Tell us what went wrong or what is confusing. Your manager sees it with your name and this screen:":"ဘာမှားသွားသလဲ သို့မဟုတ် ဘာရှုပ်ထွေးသလဲ ပြောပါ။ မန်နေဂျာသည် သင့်အမည်နှင့် ဤစခရင်ကို မြင်ရမည်:",
 "Photo (optional)":"ဓာတ်ပုံ (မဖြစ်မနေ မဟုတ်)","Send":"ပို့မည်","Problems":"ပြဿနာများ","What staff reported with the ⚑ button. Newest first.":"⚑ ခလုတ်ဖြင့် ဝန်ထမ်းများ တိုင်ကြားထားသည်များ။ အသစ်ဆုံး အရင်။",
 "Open":"ဖွင့်ထား","Fixed":"ပြင်ပြီး","Nothing open.":"ဖွင့်ထားသည် မရှိပါ။","Mark fixed":"ပြင်ပြီး မှတ်မည်","Reopen":"ပြန်ဖွင့်မည်","Refresh":"ပြန်ဖွင့်ရန်"}
s=s[:i]+''.join(json.dumps(a,ensure_ascii=False)+':'+json.dumps(b,ensure_ascii=False)+',' for a,b in my.items())+s[i:]
open(P,'w',encoding='utf-8').write(s);print('ok')
