# Pop-ups whose message includes names, dates or numbers are written in both languages
# (the translation dictionary can only match fixed sentences).
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1,(a[:90],s.count(a));s=s.replace(a,b)
rep("const ask=(title,body,ok,fn,danger)=>","const L1=(en,my)=>lang==='my'?my:en;\nconst ask=(title,body,ok,fn,danger)=>")
# DO already uploaded
rep("""ask('Already uploaded','A DO for '+c.name+' '+U.do_o+(U.do_s?' '+U.do_s:'')+' on '+nice(U.do_d)+' was uploaded at '+dup.at+' by '+dup.by+'. Upload another one anyway? If it replaces the first one, tick "This is an amended DO" instead.','Upload anyway',""",
    """ask('Already uploaded',L1('A DO for '+c.name+' '+U.do_o+(U.do_s?' '+U.do_s:'')+' on '+nice(U.do_d)+' was uploaded at '+dup.at+' by '+dup.by+'. Upload another one anyway? If it replaces the first one, tick "This is an amended DO" instead.',c.name+' '+U.do_o+(U.do_s?' '+U.do_s:'')+' အတွက် '+nice(U.do_d)+' ရက်စွဲပါ DO ကို '+dup.by+' က '+dup.at+' တွင် တင်ပြီးဖြစ်သည်။ နောက်တစ်ခု ထပ်တင်မလား? ပထမ DO ကို အစားထိုးမည်ဆိုလျှင် "ယခင်တင်ထားသည်ကို အစားထိုးမည့် ပြင်ဆင်ထားသော DO ဖြစ်သည်" ကို အမှန်ခြစ်ပါ။'),'Upload anyway',""")
# storage clean-up
rep("""ask('Clear '+b.lab+'?','This removes '+b.n.toLocaleString('en-GB')+' task and packing photos ('+fmt(b.gb)+' GB) from the app. DO photos are not touched. The copies in Google Drive stay.','Clear photos',""",
    """ask(L1('Clear '+b.lab+'?',b.lab+' ကို ရှင်းမလား?'),L1('This removes '+b.n.toLocaleString('en-GB')+' task and packing photos ('+fmt(b.gb)+' GB) from the app. DO photos are not touched. The copies in Google Drive stay.','အက်ပ်မှ အလုပ်နှင့် ထုပ်ပိုး ဓာတ်ပုံ '+b.n.toLocaleString('en-GB')+' ပုံ ('+fmt(b.gb)+' GB) ကို ဖယ်ရှားမည်။ DO ဓာတ်ပုံများကို မထိပါ။ Google Drive ရှိ မိတ္တူများ ကျန်ရှိမည်။'),'Clear photos',""")
rep("""ask('Delete for good?','This removes '+w.join(', ')+' for '+lab+' from the app. It cannot be undone. Your copy stays in '+(U.pg_arch==='drive'?'Google Drive':'the ZIP file')+'.','Delete',""",
    """ask('Delete for good?',L1('This removes '+w.join(', ')+' for '+lab+' from the app. It cannot be undone. Your copy stays in '+(U.pg_arch==='drive'?'Google Drive':'the ZIP file')+'.',lab+' အတွက် '+w.join(', ')+' ကို အက်ပ်မှ ဖယ်ရှားမည်။ ပြန်ယူ၍ မရပါ။ သင့်မိတ္တူသည် '+(U.pg_arch==='drive'?'Google Drive':'ZIP ဖိုင်')+' တွင် ကျန်ရှိမည်။'),'Delete',""")
# staff
rep("""ask('Reset PIN for '+x.name+'?','They get a new start PIN from you and choose their own at next login. This also unlocks a locked name.','Reset PIN',""",
    """ask(L1('Reset PIN for '+x.name+'?',x.name+' အတွက် PIN ပြန်သတ်မှတ်မလား?'),L1('They get a new start PIN from you and choose their own at next login. This also unlocks a locked name.','သူတို့သည် သင်ထံမှ စတင် PIN အသစ် ရပြီး နောက်တစ်ကြိမ် ဝင်ချိန်တွင် ကိုယ်ပိုင် PIN ရွေးမည်။ ပိတ်ထားသော အမည်ကိုလည်း ဖွင့်ပေးမည်။'),'Reset PIN',""")
rep("""ask('Remove '+x.name+'?','Use this when someone resigns. They can no longer log in, and their name leaves the login screen. Their past entries and photos keep their name. You can restore them later.','Remove',""",
    """ask(L1('Remove '+x.name+'?',x.name+' ကို ဖယ်ရှားမလား?'),L1('Use this when someone resigns. They can no longer log in, and their name leaves the login screen. Their past entries and photos keep their name. You can restore them later.','တစ်စုံတစ်ယောက် နုတ်ထွက်သည့်အခါ သုံးပါ။ သူတို့ ဝင်၍ မရတော့ဘဲ ဝင်ရောက်မျက်နှာပြင်မှ အမည် ပျောက်မည်။ ယခင်စာရင်းနှင့် ဓာတ်ပုံများတွင် အမည် ကျန်ရှိမည်။ နောက်မှ ပြန်ထည့်နိုင်သည်။'),'Remove',""")
open(P,'w',encoding='utf-8').write(s);print('ok')
