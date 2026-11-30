# Photos screen: days older than yesterday load their photo labels from the database when opened.
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)
rep("function dayPhotos(d){const out=[];",
"""const PDAY={};
async function loadPhotoDay(d){PDAY[d]='loading';const r=await SB.from('photos').select('*').eq('photo_date',d);if(r.error){PDAY[d]=null;return}
 PDAY[d]=r.data.map(x=>{const m={id:x.id,kind:x.kind,dept:x.dept,label:x.label,what:x.what,sub:x.sub,date:x.photo_date,upDate:String(x.created_at).slice(0,10),at:tOf(x.created_at),by:nmOf(x.by),taken:x.taken_at,drive:x.drive_status==='saved'?'Saved':'Waiting',cleared:x.cleared};PMETA[x.id]=m;return x.id});render()}
function dayPhotos(d){if(d<addDays(TD,-1)){if(PDAY[d]===undefined&&me)loadPhotoDay(d);return Array.isArray(PDAY[d])?PDAY[d].slice().sort((a,b)=>tkey(PM(b).at)-tkey(PM(a).at)):[]}
 const out=[];""")
open(P,'w',encoding='utf-8').write(s);print('ok')
