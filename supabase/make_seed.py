# Builds 003_seed.sql from seed-data.json (exported from the prototype). Re-run after changing the prototype setup.
import json
v=json.load(open('seed-data.json'))
J=lambda x:"$j$"+json.dumps(x,ensure_ascii=False)+"$j$::jsonb"
T=lambda x:"$t$"+str(x)+"$t$"
out=["-- LTP Factory Superapp — starting setup copied from the prototype. Run after 002_security.sql.",
     "-- Re-running only fills in what is missing; it never overwrites changes made in the app.",""]
for k,val in v['cfg'].items():
    out.append(f"insert into app_config(key,value) values ({T(k)},{J(val)}) on conflict (key) do nothing;")
out.append(f"insert into app_config(key,value) values ('stockGroups',{J(v['stockGroups'])}) on conflict (key) do nothing;")
for i,c in enumerate(v['clients']):
    base={k:c.get(k) for k in ['key','name','type','folder']}
    extra={k:val for k,val in c.items() if k not in('key','name','type','bags','sku','stain','tc','sessions','folder','outlets','items')}
    out.append("insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ("+
      ",".join([T(c['key']),T(c['name']),T(c['type']),str(bool(c.get('bags'))).lower(),str(bool(c.get('sku'))).lower(),str(bool(c.get('stain'))).lower(),str(bool(c.get('tc'))).lower(),
      J(c.get('sessions',[])),T(c.get('folder','')),J(c.get('outlets',[])),J(c.get('items',[])),J(extra),str(i)])+") on conflict (key) do nothing;")
for i,d in enumerate(v['depts']):
    out.append(f"insert into departments(id,name,log,secs,sort) values ({T(d['id'])},{T(d['name'])},{T(d.get('log') or '')},{J(d.get('secs',[]))},{i}) on conflict (id) do nothing;")
for i,s in enumerate(v['stock']):
    out.append(f"insert into stock_items(code,name,grp,uom,min,sort) values ({T(s['code'])},{T(s['name'])},{T(s['grp'])},{T(s.get('uom',''))},{s.get('min',0)},{i}) on conflict (code) do nothing;")
for i,d in enumerate(v['docs']):
    out.append(f"insert into manuals(code,doc,sort) values ({T(d['code'])},{J(d)},{i}) on conflict (code) do nothing;")
open('003_seed.sql','w').write("\n".join(out)+"\n")
# staff list for the first-time setup (created through the staff-admin function, which also makes their logins)
L={'Staff':1,'Supervisor':2,'Manager':3,'Superadmin':4};best={}
for s in v['staff']:
    n=s['name'].strip().upper()
    if n not in best or L[s['role']]>L[best[n]['role']]: best[n]=s  # one row per name, highest role wins
json.dump([{'name':s['name'],'role':s['role'],'roster':s['name'] in v['cfg']['rosterUsers']} for s in best.values()],open('staff-start.json','w'),ensure_ascii=False,indent=1)
print(len(out),'lines;',len(v['staff']),'staff')
