# A missing table (schedule_exports before 011 was run) stopped every run at the first check, photos included.
# Each "anything waiting?" check now fails on its own, and photos always go first.
P='/Users/mal/Desktop/LTP app/app/drive-sync/Code.gs'
s=open(P,encoding='utf-8').read()
a="""    const photosWaiting = sb_('photos?select=id&drive_status=eq.pending&limit=1').length > 0;
    const schedWaiting = sb_('schedule_exports?select=id&drive_status=eq.pending&limit=1').length > 0;"""
b="""    const waiting = path => { try { return sb_(path).length > 0; } catch (e) { console.error(e); return false; } };   // one missing table must not stop the rest
    const photosWaiting = waiting('photos?select=id&drive_status=eq.pending&limit=1');
    const schedWaiting = waiting('schedule_exports?select=id&drive_status=eq.pending&limit=1');"""
assert s.count(a)==1; s=s.replace(a,b)
a="""    if (photosWaiting) syncPhotos_(ctx);
    if (schedWaiting) syncSchedules_(ctx);"""
b="""    if (photosWaiting) try { syncPhotos_(ctx); } catch (e) { console.error('syncPhotos_: ' + e); }
    if (schedWaiting) try { syncSchedules_(ctx); } catch (e) { console.error('syncSchedules_: ' + e); }"""
assert s.count(a)==1; s=s.replace(a,b)
open(P,'w',encoding='utf-8').write(s);print('p16 applied')
