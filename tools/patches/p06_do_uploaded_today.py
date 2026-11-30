# DO upload: "Uploaded today" lists what was uploaded today (by upload time), not DOs dated today.
# After 6pm a DO gets the next day's date, so the old list hid every evening upload.
import json
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)
old="""<div class="panel"><h2>Uploaded today</h2>${(()=>{const ids=dayPhotos(TD).filter(id=>PM(id).kind==='do');return ids.length?`<p class="note">Tap a photo to open it.</p>${thumbs(ids)}`:''})()}${tbl(['Outlet','DO no.','OCR','Status'],D.dos.filter(d=>d.date===TD&&!d.void).slice().reverse().map(d=>{const k=check(d);return [cl(d.client).name+' '+d.outlet+(d.session?' '+d.session:''),d.doNo||'…',d.state==='read'?Math.round(d.conf*100)+'%':'reading',k.s]}))}</div></div>`;"""
new="""<div class="panel"><h2>Uploaded today</h2>${(()=>{const up=D.dos.filter(d=>!d.void&&ymd(new Date(d.ts||Date.now()))===ymd(new Date()));const ids=up.flatMap(d=>d.ph||[]).filter(id=>PM(id));
 return (ids.length?`<p class="note">Tap a photo to open it.</p>${thumbs(ids)}`:'')+tbl(['Outlet','DO date','DO no.','Read','Status'],up.slice().reverse().map(d=>{const k=check(d);return [cl(d.client).name+' '+d.outlet+(d.session?' '+d.session:''),nice(d.date),d.doNo||'…',d.state==='read'?Math.round(d.conf*100)+'%':'waiting',k.s]}))})()}</div></div>`;"""
rep(old,new)
# new uploads carry their upload time so they show at once
rep("const bg=c.bags;const d={id:uid(),","const bg=c.bags;const d={ts:new Date().toISOString(),id:uid(),")
k='/*MY_DICT*/{';i=s.index(k)+len(k)
my={"DO date":"DO ရက်စွဲ","Read":"ဖတ်ပြီး","waiting":"စောင့်နေသည်"}
s=s[:i]+''.join(json.dumps(a,ensure_ascii=False)+':'+json.dumps(b,ensure_ascii=False)+',' for a,b in my.items())+s[i:]
open(P,'w',encoding='utf-8').write(s);print('ok')
