# Audit round 2: dryer loads are filed under the work day in Drive; the DO status text names the real wait.
A='/Users/mal/Desktop/LTP app/app/drive-sync/Code.gs'
s=open(A,encoding='utf-8').read()
a="      const day = Utilities.formatDate(new Date(r.started_at), TZ, 'yyyy-MM-dd');"
assert s.count(a)==1
s=s.replace(a,"      const day = Utilities.formatDate(new Date(Date.parse(r.started_at) - 6 * 3600000), TZ, 'yyyy-MM-dd');   // the work day: a 2am load belongs to the evening shift before")
open(A,'w',encoding='utf-8').write(s)
P='/Users/mal/Desktop/LTP app/app/web/index.html'
s=open(P,encoding='utf-8').read()
a="why:'Waiting for the DO reader. It starts once Google Drive is connected.'"
assert s.count(a)==1
s=s.replace(a,"why:'Waiting for the DO reader. It reads new DOs every hour; the result shows here within 5 minutes after that.'")
open(P,'w',encoding='utf-8').write(s);print('p15 applied')
