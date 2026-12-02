# syncSku_: after a full page of 200, carry on from the last created_at (as pull_ does), so a backlog can't skip counts
P='/Users/mal/Desktop/LTP app/app/drive-sync/Code.gs';s=open(P,encoding='utf-8').read()
a="""  if (feed.length) writeAppSku_(feed);
  setCursor_('SKU', last);"""
assert s.count(a)==1
s=s.replace(a,"""  if (feed.length) writeAppSku_(feed);
  setCursor_('SKU', rows.length === 200 ? rows[rows.length - 1].created_at : last);   // full page: more are waiting""")
open(P,'w',encoding='utf-8').write(s);print('p20 applied')
