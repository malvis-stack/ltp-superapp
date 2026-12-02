# The work day runs 06:00 → 06:00 (the night shift's 1AM–4AM checks belong to the evening before).
# TD used to be the calendar date when the page was opened and never changed, so one shift could be saved
# under two dates depending on when each phone was opened. Now TD = the shift's date, and an open phone
# reloads itself (after sending its outbox) when a new work day starts at 06:00.
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a);assert n==cnt,(a[:100],n);s=s.replace(a,b)

rep("const now=new Date();const TD=ymd(now);",
    "const now=new Date();\nconst SHIFT_H=6;                                     // the work day starts at 06:00; 00:00–05:59 still belongs to yesterday's shift\nconst workDay=()=>ymd(new Date(Date.now()-SHIFT_H*36e5));\nconst TD=workDay();")
# packing saved its work date as the calendar date
rep("const pe={id:old?old.id:uid(),dept:'pck',date:ymd(new Date()),dd:deliveryDate(),",
    "const pe={id:old?old.id:uid(),dept:'pck',date:old?old.date:TD,dd:deliveryDate(),")
# a phone left open overnight starts the new work day by itself
rep("async function refresh(){if(!me||document.hidden)return;try{",
    "async function refresh(){if(!me||document.hidden)return;\n if(workDay()!==TD&&Date.now()-lastTap>120000&&!document.querySelector('.modal')){try{await flush()}catch(e){}if(!OUT.length){location.reload();return}}   // nobody has touched the screen for 2 minutes: nothing half-keyed is lost\n try{")
rep("const deliveryDate=()=>{", "let lastTap=Date.now();document.addEventListener('pointerdown',()=>{lastTap=Date.now()},true);\nconst deliveryDate=()=>{")
# photos without a date of their own take the work day too
rep("const m={id:p.id,...base,date:base.date||ymd(new Date()),","const m={id:p.id,...base,date:base.date||TD,")
open(P,'w',encoding='utf-8').write(s);print('p14 applied')
