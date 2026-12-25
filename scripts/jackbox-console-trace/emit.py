"""Writes console.svg (the traced layers, by id) and prints the measures the page needs."""
import json,sys
d=json.load(open('layers.json')); P=d['paths']; meta=d['meta']
import numpy as np
PAL=['#%02x%02x%02x'%tuple(p) for p in np.load('pal2.npy')]
def snap(f):
    c=[int(f[i:i+2],16) for i in (1,3,5)]
    best=min(PAL,key=lambda p:sum(abs(int(p[i:i+2],16)-c[(i-1)//2]) for i in (1,3,5)))
    dist=sum(abs(int(best[i:i+2],16)-c[(i-1)//2]) for i in (1,3,5))
    if dist>0: print('snap',f,best,dist)
    return best if dist<=6 else f
VARS={'#eab780':'--jbx-face','#7e9fb8':'--jbx-top','#42425e':'--jbx-side','#83a27e':'--jbx-ring'}
def g(k,tint=False,bare=False):
    o=''
    for f,dd in P[k]:
        f=snap(f.lower())
        if bare: o+='<path d="%s"/>'%dd
        elif tint and f in VARS: o+='<path style="fill:var(%s,%s)" d="%s"/>'%(VARS[f],f,dd)
        else: o+='<path fill="%s" d="%s"/>'%(f,dd)
    return o
ids=[('base','base',0),('cart','cart',1),('eject-seat','ejectSeat',0),('eject-top','ejectTop',0),('play-seat','playSeat',0),('play-top','playTop',0)]
body=''.join('<g id="%s">%s</g>'%(i,g(k,t)) for i,k,t in ids)
body+=''.join('<g id="%s">%s</g>'%(i,g(k,bare=True)) for i,k in (('slot-a','slotA'),('slot-b','slotB'),('window','window')))
svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 740"><defs>%s</defs></svg>\n'%body
open(sys.argv[1],'w').write(svg)
print(len(svg),'bytes')
meta['labelClip']=' '.join(dd for _,dd in P['labelClip'])
json.dump(meta,open('meta.json','w'),indent=1)
print(json.dumps(meta)[:3000])
