# Audit round 3 (app side):
#  - an update the database refuses quietly (0 rows changed) now says so, instead of looking saved
#  - Settings → Staff: only Managers+ see "Add staff" (the staff-admin function refuses anyone else)
P='/Users/mal/Desktop/LTP app/app/web/index.html';s=open(P,encoding='utf-8').read()
def rep(a,b):
    global s; assert s.count(a)==1,a[:90]; s=s.replace(a,b)
rep("   else r=await SB.from(o.t).update(o.row).eq(o.k||'id',o.v);",
    "   else{r=await SB.from(o.t).update(o.row).eq(o.k||'id',o.v).select(o.k||'id');\n    if(!r.error&&Array.isArray(r.data)&&!r.data.length){console.error('update refused',o);toast(L1('Not saved: only a supervisor can change what someone else entered.','မသိမ်းရပါ: အခြားသူ ထည့်ထားသည်ကို ကြီးကြပ်ရေးမှူးသာ ပြောင်းနိုင်သည်။'));OUT.shift();continue}}")
rep("""  <div class="le" style="margin:0 0 12px"><span class="add"><input data-ladd="newstaff" placeholder="New staff name"><button data-a="newstaff">Add staff</button></span></div>""",
    """  ${can(3)?`<div class="le" style="margin:0 0 12px"><span class="add"><input data-ladd="newstaff" placeholder="New staff name"><button data-a="newstaff">Add staff</button></span></div>`:'<p class="note">Adding people and resetting PINs is done by a manager.</p>'}""")
rep('const MY=/*MY_DICT*/{','const MY=/*MY_DICT*/{"Adding people and resetting PINs is done by a manager.":"လူသစ်ထည့်ခြင်းနှင့် PIN ပြန်သတ်မှတ်ခြင်းကို မန်နေဂျာက ပြုလုပ်သည်။",')
open(P,'w',encoding='utf-8').write(s);print('p19 applied')
