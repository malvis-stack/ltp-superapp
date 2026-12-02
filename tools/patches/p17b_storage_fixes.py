# After p17: stop clearing when storage removes nothing (e.g. not allowed); sizes under 1 GB shown in MB.
P='/Users/mal/Desktop/LTP app/app/web/index.html';s=open(P,encoding='utf-8').read()
def rep(a,b):
    global s; assert s.count(a)==1,a[:80]; s=s.replace(a,b)
rep("const rm=await SB.storage.from('photos').remove(ids.map(i=>i+'.jpg'));if(rm.error){err=rm.error.message;break}",
    "const rm=await SB.storage.from('photos').remove(ids.map(i=>i+'.jpg'));if(rm.error||!(rm.data||[]).length){err=rm.error?rm.error.message:'storage did not remove anything';break}")
rep("let STG=null,PLOG=[],STGAT=0;","let STG=null,PLOG=[],STGAT=0;\nconst sz=b=>b<1073741824?fmt(b/1048576)+' MB':fmt(b/1073741824)+' GB';")
rep("const K=(STG||{}).kinds||{};const GB=k=>((K[k]||{}).bytes||0)/1073741824;const tp=GB('task')+GB('packing');const doGb=GB('do');const used=((STG||{}).total||0)/1073741824;",
    "const K=(STG||{}).kinds||{};const by=k=>(K[k]||{}).bytes||0;const used=((STG||{}).total||0)/1073741824;")
rep("<b>${fmt(used)} GB</b>","<b>${sz((STG||{}).total||0)}</b>")
rep("<b>${fmt(tp)} GB</b>","<b>${sz(by('task')+by('packing'))}</b>")
rep("<b>${fmt(doGb)} GB</b>","<b>${sz(by('do'))}</b>")
rep("photos · ${fmt(b.gb)} GB · ${wait?","photos · ${sz(b.bytes)} · ${wait?")
open(P,'w',encoding='utf-8').write(s);print('p17b applied')

# also: an expired login token (PGRST30x) is not a bad row; keep the entry and retry after the token refreshes
s=open(P,encoding='utf-8').read()
rep("if(/^(22|23|42|P0|PGRST)/.test(c)){console.error(r.error,o);","if(/^(22|23|42|P0|PGRST)/.test(c)&&!/^PGRST30/.test(c)){console.error(r.error,o);")
open(P,'w',encoding='utf-8').write(s)
